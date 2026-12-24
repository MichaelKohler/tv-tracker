import type { Episode, Show } from "../app/generated/prisma/client";

import { getOnlyShowByName } from "../app/models/show.server";
import { parseWholeNumber } from "../app/models/script-input.server";
import { prisma } from "../app/db.server";

async function deleteSeason(showName: Show["name"], season: Episode["season"]) {
  console.log(`Fetching show ${showName} from DB..`);
  const show = await getOnlyShowByName(showName);

  console.log(`Deleting season ${season} for show ${showName} in DB...`);
  const { count } = await prisma.episode.deleteMany({
    where: {
      showId: show.id,
      season,
    },
  });

  console.log(`Deleted ${count} episodes.`);
  console.log("Done!");
}

const { DATABASE_URL, TV_SHOW_NAME, TV_EPISODE_SEASON } = process.env;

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

let season: number;

try {
  season = parseWholeNumber("TV_EPISODE_SEASON", TV_EPISODE_SEASON, 1);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

deleteSeason(TV_SHOW_NAME, season).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
