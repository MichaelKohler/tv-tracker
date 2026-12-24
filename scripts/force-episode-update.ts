import type { Episode, Show } from "../app/generated/prisma/client";

import { FLAGS, evaluateBooleanFromScripts } from "../app/flags.server";
import {
  fetchJSONWithRateLimitRetry,
  fetchShowWithEmbededEpisodes,
} from "../app/models/maze.server";
import { type TVMazeEpisodeResponse } from "../app/types/tvmaze";
import { TV_EPISODE_API_PREFIX } from "../app/constants";
import { getOnlyShowByName } from "../app/models/show.server";
import { htmlToPlainText } from "../app/models/html-entities.server";
import { parseWholeNumber } from "../app/models/script-input.server";
import { prisma } from "../app/db.server";

async function updateEpisode(
  showName: Show["name"],
  season: Episode["season"],
  number: Episode["number"]
) {
  const fetchFromSource = await evaluateBooleanFromScripts(
    FLAGS.FETCH_FROM_SOURCE
  );
  if (!fetchFromSource) {
    console.log("Feature flag for fetching from source is disabled, skipping");
    return;
  }

  console.log(`Fetching show ${showName} from DB..`);
  const show = await getOnlyShowByName(showName);

  console.log(`Fetching episode (${season}, ${number}) from DB..`);
  const episode = await prisma.episode.findFirst({
    where: {
      showId: show.id,
      season,
      number,
    },
  });

  if (!episode) {
    console.log(`Episode not found, fetching info from TVMaze..`);
    const showWithEpisodes = await fetchShowWithEmbededEpisodes(show.mazeId);

    if (!showWithEpisodes._embedded) {
      console.error("Show does not have embedded episodes");
      return;
    }

    const fetchedEpisode = showWithEpisodes._embedded.episodes.find(
      (episode: TVMazeEpisodeResponse) => {
        return episode.season === season && episode.number === number;
      }
    );

    if (!fetchedEpisode) {
      console.error(`Episode not found for season ${season}, number ${number}`);
      return;
    }

    console.log("Fetched episode", fetchedEpisode);

    const newRecord = {
      mazeId: `${fetchedEpisode.id}`,
      name: fetchedEpisode.name,
      season: fetchedEpisode.season,
      number: fetchedEpisode.number,
      airDate: new Date(fetchedEpisode.airstamp),
      runtime: fetchedEpisode.runtime || 0,
      imageUrl: fetchedEpisode.image?.medium,
      summary: htmlToPlainText(fetchedEpisode.summary),
    };

    console.log(`Creating new episode in DB (${season}, ${number})..`);
    await prisma.episode.create({
      data: {
        ...newRecord,
        showId: show.id,
      },
    });

    return;
  }

  console.log(`Fetching latest episode info from maze ${episode.mazeId}`);
  const episodeResult =
    await fetchJSONWithRateLimitRetry<TVMazeEpisodeResponse | null>(
      `${TV_EPISODE_API_PREFIX}${episode.mazeId}`
    );

  if (!episodeResult) {
    throw new Error("EPISODE_NOT_FOUND");
  }

  console.log("Updating episode in DB...");
  await prisma.episode.update({
    data: {
      name: episodeResult.name,
      airDate: new Date(episodeResult.airstamp),
      runtime: episodeResult.runtime || 0,
      imageUrl: episodeResult.image?.medium,
      summary: htmlToPlainText(episodeResult.summary),
    },
    where: {
      id: episode.id,
    },
  });

  console.log("Done!");
}

const { DATABASE_URL, TV_SHOW_NAME, TV_EPISODE_SEASON, TV_EPISODE_NUMBER } =
  process.env;

if (!DATABASE_URL) {
  console.error("DATABASE_URL not provided");
  process.exit(1);
}

if (!TV_SHOW_NAME) {
  console.error("TV_SHOW_NAME not provided");
  process.exit(1);
}

if (!TV_EPISODE_SEASON) {
  console.error("TV_EPISODE_SEASON not provided");
  process.exit(1);
}

if (!TV_EPISODE_NUMBER) {
  console.error("TV_EPISODE_NUMBER not provided");
  process.exit(1);
}

let season: number;
let number: number;

try {
  season = parseWholeNumber("TV_EPISODE_SEASON", TV_EPISODE_SEASON, 1);
  number = parseWholeNumber("TV_EPISODE_NUMBER", TV_EPISODE_NUMBER, 0);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

updateEpisode(TV_SHOW_NAME, season, number).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
