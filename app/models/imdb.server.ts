import { gunzipSync } from "node:zlib";

import { IMDB_RATINGS_URL } from "../constants";

const DOWNLOAD_TIMEOUT_MS = 120000;
const RATINGS_HEADER = "tconst\taverageRating\tnumVotes";

export interface ImdbTitleRating {
  rating: number;
  votes: number;
}

export function parseRatings(tsv: string): Map<string, ImdbTitleRating> {
  const [header, ...lines] = tsv.trimEnd().split("\n");

  if (header.trimEnd() !== RATINGS_HEADER) {
    throw new Error(`Unexpected header in IMDb ratings file: ${header}`);
  }

  const ratings = new Map<string, ImdbTitleRating>();

  for (const line of lines) {
    const [imdbId, rawRating, rawVotes] = line.split("\t");
    const rating = Number.parseFloat(rawRating);
    const votes = Number.parseInt(rawVotes, 10);

    if (Number.isNaN(rating) || Number.isNaN(votes)) {
      throw new Error(`Unexpected line in IMDb ratings file: ${line}`);
    }

    ratings.set(imdbId, { rating, votes });
  }

  return ratings;
}

export async function fetchRatings(): Promise<Map<string, ImdbTitleRating>> {
  const response = await fetch(IMDB_RATINGS_URL, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `Failed to download IMDb ratings: ${response.status} ${response.statusText}`
    );
  }

  const compressedRatings = Buffer.from(await response.arrayBuffer());

  return parseRatings(gunzipSync(compressedRatings).toString("utf8"));
}
