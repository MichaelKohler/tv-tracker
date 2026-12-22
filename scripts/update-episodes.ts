import type { TVMazeEpisodeResponse } from "../app/types/tvmaze";

import { FLAGS, evaluateBooleanFromScripts } from "../app/flags.server";
import { processEach, reportFailures } from "../app/models/batch-job.server";
import { TV_EPISODE_API_PREFIX } from "../app/constants";
import { fetchJSONWithRateLimitRetry } from "../app/models/maze.server";
import { getEpisodesWithMissingInfo } from "../app/models/episode.server";
import { htmlToPlainText } from "../app/models/html-entities.server";
import { prisma } from "../app/db.server";

async function update() {
  const fetchFromSource = await evaluateBooleanFromScripts(
    FLAGS.FETCH_FROM_SOURCE
  );
  if (!fetchFromSource) {
    console.log("Feature flag for fetching from source is disabled, skipping");
    process.exit(1);
  }

  console.log("Starting update..");

  console.log("Fetching episodes to update..");
  const episodesToUpdate = await getEpisodesWithMissingInfo();
  console.log(
    `Found ${episodesToUpdate.length} episodes to potentially update`
  );

  const failures = await processEach(
    episodesToUpdate,
    (episode) =>
      `${episode.id}, mazeId ${episode.mazeId}, ${episode.show.name} S${episode.season}E${episode.number}`,
    updateEpisode
  );

  if (reportFailures(failures, episodesToUpdate.length)) {
    process.exit(1);
  }
}

type EpisodeToUpdate = Awaited<
  ReturnType<typeof getEpisodesWithMissingInfo>
>[number];

async function updateEpisode(episode: EpisodeToUpdate) {
  console.log(`Fetching mazeId ${episode.mazeId}`);
  const episodeResult =
    await fetchJSONWithRateLimitRetry<TVMazeEpisodeResponse>(
      `${TV_EPISODE_API_PREFIX}${episode.mazeId}`
    );

  await prisma.episode.update({
    data: {
      name: episodeResult.name,
      airDate: new Date(episodeResult.airstamp),
      imageUrl: episodeResult.image?.medium,
      summary: htmlToPlainText(episodeResult.summary),
    },
    where: {
      id: episode.id,
    },
  });
}

const { DATABASE_URL } = process.env;

if (!DATABASE_URL) {
  console.error("DATABASE_URL must be set");
  process.exit(1);
}

update().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
