import { FLAGS, evaluateBooleanFromScripts } from "../app/flags.server";
import {
  fetchRatedShows,
  replaceRatedShows,
} from "../app/models/rated-show.server";

async function updateRatedShows() {
  const fetchFromSource = await evaluateBooleanFromScripts(
    FLAGS.FETCH_FROM_SOURCE
  );
  if (!fetchFromSource) {
    console.log("Feature flag for fetching from source is disabled, skipping");
    return;
  }

  console.log("Fetching IMDb ratings and the TVMaze show index...");
  const ratedShows = await fetchRatedShows();

  console.log(`Storing ${ratedShows.length} rated shows...`);
  await replaceRatedShows(ratedShows);

  console.log("Rated shows updated successfully");
}

const { DATABASE_URL } = process.env;

if (!DATABASE_URL) {
  console.error("DATABASE_URL must be set");
  process.exit(1);
}

updateRatedShows().catch((error) => {
  console.error("Updating rated shows failed:", error);
  process.exit(1);
});
