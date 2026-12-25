import type { Show, User } from "../generated/prisma/client";

import {
  TVMazeEpisodeResponse,
  TVMazeSearchResult,
  TVMazeShowResponse,
} from "../types/tvmaze";
import { SearchResultShow } from "../types/show";
import { prisma } from "../db.server";

import {
  fetchSearchResults,
  fetchShowWithEmbededEpisodes,
} from "./maze.server";
import { htmlToPlainText } from "./html-entities.server";
import { isUniqueConstraintError } from "./prisma-errors.server";

// Used to update the episodes of shows in the GitHub action
// We only want to return currently ongoing shows as we otherwise
// do not care about new episodes..
export async function getAllRunningShowIds() {
  const shows = await prisma.show.findMany({
    select: {
      mazeId: true,
    },
    where: {
      ended: null,
    },
  });
  const showIds = shows.map((show: (typeof shows)[number]) => show.mazeId);

  return showIds;
}

export async function getShowByUserIdAndName({
  userId,
  name,
}: {
  userId: User["id"];
  name: Show["name"];
}) {
  const show = await prisma.show.findFirst({
    where: {
      name,
      users: {
        some: {
          userId,
        },
      },
    },
    select: {
      id: true,
      name: true,
    },
  });

  return show;
}

export async function getOnlyShowByName(name: Show["name"]) {
  const shows = await prisma.show.findMany({
    where: {
      name,
    },
  });

  if (shows.length === 0) {
    throw new Error("EXISTING_SHOW_NOT_FOUND");
  }

  if (shows.length > 1) {
    throw new Error(`MULTIPLE_SHOWS_FOUND: ${name}`);
  }

  return shows[0];
}

export async function getShowsByUserId(userId: User["id"], archived = false) {
  const now = new Date();
  const showsOnUser = await prisma.showOnUser.findMany({
    where: {
      userId,
      archived,
    },
    select: {
      showId: true,
      show: {
        select: {
          id: true,
          name: true,
          imageUrl: true,
          _count: {
            select: {
              episodes: {
                where: {
                  airDate: {
                    lte: now,
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!showsOnUser.length) {
    return [];
  }

  const showIds = showsOnUser.map(
    (s: (typeof showsOnUser)[number]) => s.showId
  );

  const [watchedEpisodesCount, ignoredEpisodesCount] = await Promise.all([
    prisma.episodeOnUser.groupBy({
      by: ["showId"],
      _count: {
        episodeId: true,
      },
      where: {
        userId,
        ignored: false,
        showId: {
          in: showIds,
        },
      },
    }),
    prisma.episodeOnUser.groupBy({
      by: ["showId"],
      _count: {
        episodeId: true,
      },
      where: {
        userId,
        ignored: true,
        showId: {
          in: showIds,
        },
        episode: {
          airDate: {
            lte: now,
          },
        },
      },
    }),
  ]);

  const watchedEpisodesCountMap = new Map<string, number>();
  for (const group of watchedEpisodesCount) {
    watchedEpisodesCountMap.set(group.showId, group._count.episodeId);
  }

  const ignoredEpisodesCountMap = new Map<string, number>();
  for (const group of ignoredEpisodesCount) {
    ignoredEpisodesCountMap.set(group.showId, group._count.episodeId);
  }

  const showsToReturn = showsOnUser.map(
    ({ show, showId }: (typeof showsOnUser)[number]) => {
      const pastEpisodesCount = show._count.episodes;
      const watchedCount = watchedEpisodesCountMap.get(showId) || 0;
      const ignoredCount = ignoredEpisodesCountMap.get(showId) || 0;
      const unwatchedEpisodesCount =
        pastEpisodesCount - watchedCount - ignoredCount;

      const { _count, ...showData } = show;

      return {
        ...showData,
        unwatchedEpisodesCount,
      };
    }
  );

  return showsToReturn;
}

export async function getArchivedShowsByUserId(userId: User["id"]) {
  return getShowsByUserId(userId, true);
}

export async function getSortedArchivedShowsByUserId(userId: User["id"]) {
  const shows = await getArchivedShowsByUserId(userId);

  shows.sort((showA: (typeof shows)[number], showB: (typeof shows)[number]) => {
    if (showB.name > showA.name) {
      return -1;
    }

    if (showB.name < showA.name) {
      return 1;
    }

    return 0;
  });

  return shows;
}

export async function getSortedShowsByUserId(userId: User["id"]) {
  const shows = await getShowsByUserId(userId);

  shows.sort((showA: (typeof shows)[number], showB: (typeof shows)[number]) => {
    if (showB.unwatchedEpisodesCount > showA.unwatchedEpisodesCount) {
      return 1;
    }

    if (showB.unwatchedEpisodesCount < showA.unwatchedEpisodesCount) {
      return -1;
    }

    return showA.name.localeCompare(showB.name, "en", {
      sensitivity: "base",
    });
  });

  return shows;
}

export async function getAddedShowsMazeIds(userId: User["id"]) {
  const addedShows = await prisma.show.findMany({
    where: {
      users: {
        some: {
          userId,
        },
      },
    },
    select: {
      mazeId: true,
    },
  });
  const addedShowsIds = addedShows.map(
    (show: (typeof addedShows)[number]) => show.mazeId
  );

  return addedShowsIds;
}

export async function getShowById(showId: Show["id"], userId: User["id"]) {
  const [showOnUser, watchedEpisodes, ignoredEpisodes] = await Promise.all([
    prisma.showOnUser.findFirst({
      where: {
        showId,
        userId,
      },
      include: {
        show: {
          select: {
            id: true,
            name: true,
            mazeId: true,
            premiered: true,
            ended: true,
            rating: true,
            imageUrl: true,
            summary: true,
            episodes: {
              select: {
                id: true,
                name: true,
                season: true,
                number: true,
                airDate: true,
                runtime: true,
                imageUrl: true,
              },
              orderBy: [
                {
                  season: "desc",
                },
                {
                  number: "desc",
                },
              ],
            },
          },
        },
      },
    }),
    prisma.episodeOnUser.findMany({
      where: {
        userId,
        showId,
        ignored: false,
      },
      select: {
        episodeId: true,
      },
    }),
    prisma.episodeOnUser.findMany({
      where: {
        userId,
        showId,
        ignored: true,
      },
      select: {
        episodeId: true,
      },
    }),
  ]);

  if (!showOnUser) {
    return {};
  }

  const show = {
    ...showOnUser?.show,
    archived: showOnUser?.archived,
  };

  return {
    show,
    watchedEpisodes: watchedEpisodes.map(
      (episode: (typeof watchedEpisodes)[number]) => episode.episodeId
    ),
    ignoredEpisodes: ignoredEpisodes.map(
      (episode: (typeof ignoredEpisodes)[number]) => episode.episodeId
    ),
  };
}

export async function removeShowFromUser({
  userId,
  showId,
}: {
  userId: User["id"];
  showId: Show["id"];
}) {
  await prisma.$transaction([
    prisma.showOnUser.deleteMany({
      where: {
        showId,
        userId,
      },
    }),
    prisma.episodeOnUser.deleteMany({
      where: {
        showId,
        userId,
      },
    }),
  ]);
}

export async function searchShows(
  query: string | null,
  userId: User["id"]
): Promise<SearchResultShow[]> {
  if (!query) {
    return [];
  }

  const addedShowsPromise = getAddedShowsMazeIds(userId);

  const showsResult: TVMazeSearchResult[] = await fetchSearchResults(query);
  const shows: SearchResultShow[] = showsResult.map(
    (showResult: TVMazeSearchResult) => ({
      mazeId: showResult.show.id,
      name: showResult.show.name,
      premiered: showResult.show.premiered
        ? new Date(showResult.show.premiered)
        : null,
      ended: showResult.show.ended ? new Date(showResult.show.ended) : null,
      rating: showResult.show.rating.average ?? null,
      imageUrl: showResult.show.image?.medium ?? null,
      summary: htmlToPlainText(showResult.show.summary),
    })
  );

  const addedShowIds = await addedShowsPromise;
  const filteredShows = shows.filter(
    (show) => !addedShowIds.includes(show.mazeId.toString())
  );

  return filteredShows;
}

export function prepareShow(showResult: TVMazeShowResponse) {
  const show = {
    mazeId: `${showResult.id}`,
    name: showResult.name,
    premiered: showResult.premiered ? new Date(showResult.premiered) : null,
    ended: showResult.ended ? new Date(showResult.ended) : null,
    rating: showResult.rating.average ?? null,
    imageUrl: showResult.image?.medium ?? null,
    summary: htmlToPlainText(showResult.summary),
  };

  const episodes = showResult._embedded?.episodes?.map(
    (episode: TVMazeEpisodeResponse) => ({
      mazeId: `${episode.id}`,
      name: episode.name,
      season: episode.season,
      number: episode.number,
      airDate: new Date(episode.airstamp),
      runtime: episode.runtime ?? 0,
      imageUrl: episode.image?.medium ?? null,
      summary: htmlToPlainText(episode.summary),
    })
  );

  return { show, episodes };
}

async function findShowIdByMazeId(mazeId: Show["mazeId"]) {
  return prisma.show.findUnique({
    where: { mazeId },
    select: {
      id: true,
    },
  });
}

async function connectShowToUser(userId: User["id"], showId: Show["id"]) {
  const alreadyAddedConnection = await prisma.showOnUser.findFirst({
    where: { userId, showId },
    select: {
      id: true,
    },
  });

  if (alreadyAddedConnection) {
    return;
  }

  try {
    await prisma.showOnUser.create({
      data: {
        showId,
        userId,
      },
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
  }
}

async function connectShowCreatedConcurrently(
  userId: User["id"],
  mazeId: Show["mazeId"],
  error: unknown
) {
  if (!isUniqueConstraintError(error)) {
    throw error;
  }

  const concurrentlyCreatedShow = await findShowIdByMazeId(mazeId);

  if (!concurrentlyCreatedShow) {
    throw error;
  }

  await connectShowToUser(userId, concurrentlyCreatedShow.id);
}

export async function addShow(userId: User["id"], showId: Show["mazeId"]) {
  const alreadyExistingShow = await findShowIdByMazeId(showId);

  if (alreadyExistingShow) {
    await connectShowToUser(userId, alreadyExistingShow.id);
    return;
  }

  const showResult = await fetchShowWithEmbededEpisodes(showId);

  if (!showResult) {
    throw new Error("SHOW_NOT_FOUND");
  }

  const { show, episodes } = prepareShow(showResult);

  try {
    await prisma.show.create({
      data: {
        ...show,
        users: {
          create: [
            {
              userId,
            },
          ],
        },
        episodes: {
          createMany: {
            data: episodes ?? [],
          },
        },
      },
    });
  } catch (error) {
    await connectShowCreatedConcurrently(userId, showId, error);
  }
}

export async function getShowCount() {
  return prisma.show.count();
}

export async function getRunningShowCount() {
  return prisma.show.count({ where: { ended: null } });
}

export async function getTrackedShowCount(archived: boolean) {
  return prisma.showOnUser.count({ where: { archived } });
}

export async function getConnectedShowCount() {
  return prisma.show.count({
    where: {
      users: {
        some: {},
      },
    },
  });
}

export async function archiveShowOnUser({
  userId,
  showId,
}: {
  userId: User["id"];
  showId: Show["id"];
}) {
  await prisma.showOnUser.updateMany({
    data: {
      archived: true,
    },
    where: {
      showId,
      userId,
    },
  });
}

export async function unarchiveShowOnUser({
  userId,
  showId,
}: {
  userId: User["id"];
  showId: Show["id"];
}) {
  await prisma.showOnUser.updateMany({
    data: {
      archived: false,
    },
    where: {
      showId,
      userId,
    },
  });
}

export async function getShowsTrackedByUser(userId: User["id"]) {
  const count = await prisma.showOnUser.count({
    where: {
      userId,
    },
  });

  return count;
}

export async function getArchivedShowsCountForUser(userId: User["id"]) {
  const count = await prisma.showOnUser.count({
    where: {
      userId,
      archived: true,
    },
  });

  return count;
}
