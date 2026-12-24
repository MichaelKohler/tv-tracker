import type { Show } from "../app/generated/prisma/client";
import type { TVMazeShowResponse } from "../app/types/tvmaze";

import { FLAGS, evaluateBooleanFromScripts } from "../app/flags.server";
import { getAllRunningShowIds, prepareShow } from "../app/models/show.server";
import { processEach, reportFailures } from "../app/models/batch-job.server";
import { TV_GET_API_PREFIX } from "../app/constants";
import { createMissingEpisodes } from "../app/models/episode.server";
import { fetchJSONWithRateLimitRetry } from "../app/models/maze.server";
import { prisma } from "../app/db.server";

async function update() {
  const fetchFromSource = await evaluateBooleanFromScripts(
    FLAGS.FETCH_FROM_SOURCE
  );
  if (!fetchFromSource) {
    console.log("Feature flag for fetching from source is disabled, skipping");
    return;
  }

  console.log("Starting update..");

  console.log("Fetching existing shows to update..");
  const showsToUpdate = await getAllRunningShowIds();
  console.log(`Found ${showsToUpdate.length} shows to update`, showsToUpdate);

  const failures = await processEach(
    showsToUpdate,
    (id) => `mazeId ${id}`,
    updateEpisodes
  );

  if (reportFailures(failures, showsToUpdate.length)) {
    process.exit(1);
  }
}

async function updateEpisodes(showId: Show["mazeId"]) {
  console.log(`Fetching mazeId ${showId}`);
  const showResult = await fetchJSONWithRateLimitRetry<TVMazeShowResponse>(
    `${TV_GET_API_PREFIX}${showId}?&embed=episodes`
  );
  const { episodes } = prepareShow(showResult);

  const existingShow = await prisma.show.findUnique({
    where: {
      mazeId: showId,
    },
    select: {
      id: true,
      name: true,
    },
  });

  if (!existingShow) {
    console.error("SHOW_NOT_FOUND_IN_DB", { mazeId: showId });
    throw new Error("SHOW_NOT_FOUND_IN_DB");
  }

  console.log(
    `Found ${existingShow.name} in database, starting update of episodes`
  );

  const createdCount = await createMissingEpisodes(
    existingShow.id,
    episodes ?? []
  );

  console.log(`Added ${createdCount} episodes`);
}

const { DATABASE_URL } = process.env;

if (!DATABASE_URL) {
  console.error("DATABASE_URL must be set");
  process.exit(1);
}

update().catch((e) => {
  console.error(e);
  process.exit(1);
});
