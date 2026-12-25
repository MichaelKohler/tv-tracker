import type { RatedShow, User } from "../generated/prisma/client";
import type { SearchResultShow } from "../types/show";
import type { TVMazeShowResponse } from "../types/tvmaze";
import { prisma } from "../db.server";

import { type ImdbTitleRating, fetchRatings } from "./imdb.server";
import { fetchShowIndexPage } from "./maze.server";
import { getAddedShowsMazeIds } from "./show.server";
import { htmlToPlainText } from "./html-entities.server";

export const RECOMMENDATIONS_PER_PAGE = 100;

const DEFAULT_PAGE_DELAY_MS = 250;
const INSERT_CHUNK_SIZE = 2000;
const MINIMUM_REMAINING_SHARE = 0.5;
const REPLACE_TIMEOUT_MS = 5 * 60 * 1000;
const REPLACE_MAX_WAIT_MS = 10 * 1000;

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function toRatedShow(
  show: TVMazeShowResponse,
  ratings: Map<string, ImdbTitleRating>
): RatedShow | null {
  const imdbId = show.externals?.imdb;
  const imdbRating = imdbId ? ratings.get(imdbId) : undefined;

  if (!imdbId || !imdbRating) {
    return null;
  }

  return {
    mazeId: show.id,
    name: show.name,
    premiered: show.premiered ? new Date(show.premiered) : null,
    ended: show.ended ? new Date(show.ended) : null,
    imageUrl: show.image?.medium ?? null,
    summary: htmlToPlainText(show.summary),
    genres: show.genres ?? [],
    imdbId,
    imdbRating: imdbRating.rating,
    imdbVotes: imdbRating.votes,
  };
}

export async function fetchRatedShows({
  pageDelayMs = DEFAULT_PAGE_DELAY_MS,
}: { pageDelayMs?: number } = {}): Promise<RatedShow[]> {
  const ratings = await fetchRatings();
  const ratedShows = new Map<number, RatedShow>();

  for (let page = 0; ; page++) {
    const shows = await fetchShowIndexPage(page);

    if (!shows) {
      return [...ratedShows.values()];
    }

    for (const show of shows) {
      const ratedShow = toRatedShow(show, ratings);
      if (ratedShow) {
        ratedShows.set(ratedShow.mazeId, ratedShow);
      }
    }

    await wait(pageDelayMs);
  }
}

export async function replaceRatedShows(ratedShows: RatedShow[]) {
  const existingCount = await prisma.ratedShow.count();

  if (
    ratedShows.length === 0 ||
    ratedShows.length < existingCount * MINIMUM_REMAINING_SHARE
  ) {
    throw new Error(
      `Refusing to replace ${existingCount} rated shows with only ${ratedShows.length}`
    );
  }

  await prisma.$transaction(
    async (transaction) => {
      await transaction.ratedShow.deleteMany({});

      for (
        let start = 0;
        start < ratedShows.length;
        start += INSERT_CHUNK_SIZE
      ) {
        await transaction.ratedShow.createMany({
          data: ratedShows.slice(start, start + INSERT_CHUNK_SIZE),
        });
      }
    },
    { timeout: REPLACE_TIMEOUT_MS, maxWait: REPLACE_MAX_WAIT_MS }
  );
}

export async function hasRatedShows() {
  const ratedShow = await prisma.ratedShow.findFirst({
    select: { mazeId: true },
  });

  return ratedShow !== null;
}

export async function getRatedShowGenres(): Promise<string[]> {
  const rows = await prisma.$queryRaw<
    { genre: string }[]
  >`SELECT DISTINCT unnest("genres") AS "genre" FROM "RatedShow" ORDER BY "genre"`;

  return rows.map(({ genre }) => genre);
}

function toSearchResultShow({
  genres: _genres,
  imdbId,
  imdbRating,
  imdbVotes,
  ...show
}: RatedShow): SearchResultShow {
  return {
    ...show,
    rating: null,
    imdb: { id: imdbId, rating: imdbRating, votes: imdbVotes },
  };
}

export async function getRecommendations({
  userId,
  minRating,
  minVotes,
  genre,
  page,
}: {
  userId: User["id"];
  minRating: number;
  minVotes: number;
  genre: string;
  page: number;
}) {
  const addedShowIds = await getAddedShowsMazeIds(userId);
  const where = {
    imdbRating: { gte: minRating },
    imdbVotes: { gte: minVotes },
    mazeId: { notIn: addedShowIds.map(Number) },
    ...(genre ? { genres: { has: genre } } : {}),
  };

  const total = await prisma.ratedShow.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / RECOMMENDATIONS_PER_PAGE));
  const currentPage = Math.min(Math.max(1, page), totalPages);

  const ratedShows = await prisma.ratedShow.findMany({
    where,
    orderBy: [{ imdbRating: "desc" }, { imdbVotes: "desc" }, { mazeId: "asc" }],
    skip: (currentPage - 1) * RECOMMENDATIONS_PER_PAGE,
    take: RECOMMENDATIONS_PER_PAGE,
  });

  return {
    shows: ratedShows.map(toSearchResultShow),
    total,
    totalPages,
    page: currentPage,
  };
}
