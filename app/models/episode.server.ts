import type { Episode, Prisma, Show, User } from "../generated/prisma/client";

import {
  formatMonthKeyLabel,
  getMonthKey,
  getWatchHistoryStart,
} from "../months";
import { prisma } from "../db.server";

const MISSING_INFO_FILTER = {
  OR: [
    {
      imageUrl: "",
    },
    {
      imageUrl: null,
    },
    {
      name: {
        in: ["", "TBA"],
      },
    },
    {
      summary: "",
    },
  ],
} satisfies Prisma.EpisodeWhereInput;

async function verifyUserOwnsShow({
  userId,
  showId,
}: {
  userId: User["id"];
  showId: Show["id"];
}) {
  const showOnUser = await prisma.showOnUser.findFirst({
    where: {
      showId,
      userId,
    },
    select: {
      id: true,
    },
  });

  if (!showOnUser) {
    throw new Response("Not Found", {
      status: 404,
    });
  }
}

async function verifyEpisodeBelongsToShow({
  episodeId,
  showId,
}: {
  episodeId: Episode["id"];
  showId: Show["id"];
}) {
  const episode = await prisma.episode.findFirst({
    where: {
      id: episodeId,
      showId,
    },
    select: {
      id: true,
    },
  });

  if (!episode) {
    throw new Response("Not Found", {
      status: 404,
    });
  }
}

export async function getEpisodeByShowIdAndNumbers({
  showId,
  season,
  episode,
}: {
  showId: Show["id"];
  season: number;
  episode: number;
}) {
  const matchedEpisode = await prisma.episode.findFirst({
    where: {
      showId,
      season,
      number: episode,
    },
    select: {
      id: true,
    },
  });

  return matchedEpisode;
}

export async function getUpcomingEpisodes(userId: User["id"]) {
  const upcomingEpisodes = await prisma.episode.findMany({
    where: {
      airDate: {
        gt: new Date(),
      },
      show: {
        users: {
          some: {
            userId,
          },
        },
      },
    },
    select: {
      id: true,
      name: true,
      season: true,
      number: true,
      airDate: true,
      runtime: true,
      imageUrl: true,
      show: {
        select: {
          id: true,
          name: true,
          imageUrl: true,
        },
      },
    },
    orderBy: {
      airDate: "asc",
    },
    take: 30,
  });

  return upcomingEpisodes;
}

export async function getRecentlyWatchedEpisodes(userId: User["id"]) {
  const now = new Date();
  const fromDate = getWatchHistoryStart(now);

  const recentlyWatchedEpisodes = await prisma.episodeOnUser.findMany({
    where: {
      createdAt: {
        lt: now,
        gte: fromDate,
      },
      userId,
      ignored: false,
    },
    select: {
      createdAt: true,
      show: {
        select: {
          id: true,
          name: true,
          imageUrl: true,
        },
      },
      episode: {
        select: {
          id: true,
          name: true,
          season: true,
          number: true,
          airDate: true,
          runtime: true,
          imageUrl: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  const recentlyWatchedEpisodeList = recentlyWatchedEpisodes.map(
    (episodeMapping: (typeof recentlyWatchedEpisodes)[number]) => ({
      ...episodeMapping.episode,
      date: episodeMapping.createdAt,
      show: episodeMapping.show,
    })
  );

  return recentlyWatchedEpisodeList;
}

export async function markEpisodeAsWatched({
  userId,
  episodeId,
  showId,
}: {
  userId: User["id"];
  episodeId: Episode["id"];
  showId: Show["id"];
}) {
  await verifyUserOwnsShow({ userId, showId });
  await verifyEpisodeBelongsToShow({ episodeId, showId });

  await prisma.episodeOnUser.upsert({
    where: {
      episodeId_showId_userId: {
        episodeId,
        showId,
        userId,
      },
    },
    update: {
      ignored: false,
    },
    create: {
      ignored: false,
      show: {
        connect: {
          id: showId,
        },
      },
      episode: {
        connect: {
          id: episodeId,
        },
      },
      user: {
        connect: {
          id: userId,
        },
      },
    },
  });
}

export async function markEpisodeAsUnwatched({
  userId,
  episodeId,
  showId,
}: {
  userId: User["id"];
  episodeId: Episode["id"];
  showId: Show["id"];
}) {
  await verifyUserOwnsShow({ userId, showId });
  await prisma.episodeOnUser.deleteMany({
    where: {
      userId,
      episodeId,
      showId,
    },
  });
}

export async function markEpisodeAsIgnored({
  userId,
  episodeId,
  showId,
}: {
  userId: User["id"];
  episodeId: Episode["id"];
  showId: Show["id"];
}) {
  await verifyUserOwnsShow({ userId, showId });
  await verifyEpisodeBelongsToShow({ episodeId, showId });

  await prisma.episodeOnUser.upsert({
    where: {
      episodeId_showId_userId: {
        episodeId,
        showId,
        userId,
      },
    },
    update: {
      ignored: true,
    },
    create: {
      ignored: true,
      show: {
        connect: {
          id: showId,
        },
      },
      episode: {
        connect: {
          id: episodeId,
        },
      },
      user: {
        connect: {
          id: userId,
        },
      },
    },
  });
}

export async function markEpisodeAsUnignored({
  userId,
  episodeId,
  showId,
}: {
  userId: User["id"];
  episodeId: Episode["id"];
  showId: Show["id"];
}) {
  await verifyUserOwnsShow({ userId, showId });

  // Check if episode is currently ignored
  const episodeOnUser = await prisma.episodeOnUser.findFirst({
    where: {
      userId,
      episodeId,
      showId,
      ignored: true,
    },
  });

  if (!episodeOnUser) {
    throw new Response("Episode not found or not ignored", {
      status: 404,
    });
  }

  // Delete the entry to return episode to unwatched state
  await prisma.episodeOnUser.delete({
    where: {
      id: episodeOnUser.id,
    },
  });
}

export async function markAllEpisodesAsWatched({
  userId,
  showId,
}: {
  userId: User["id"];
  showId: Show["id"];
}) {
  await verifyUserOwnsShow({ userId, showId });

  const episodesToMarkAsWatched = await prisma.episode.findMany({
    where: {
      showId,
      airDate: {
        lte: new Date(),
      },
      users: {
        none: {
          userId,
        },
      },
    },
    select: {
      id: true,
    },
  });

  await prisma.episodeOnUser.createMany({
    data: episodesToMarkAsWatched.map(
      (episode: (typeof episodesToMarkAsWatched)[number]) => ({
        userId,
        showId,
        episodeId: episode.id,
        ignored: false,
      })
    ),
    skipDuplicates: true,
  });
}

export async function getEpisodeCount() {
  return prisma.episode.count();
}

export async function getConnectedEpisodeCount() {
  return prisma.episode.count({
    where: {
      users: {
        some: {},
      },
    },
  });
}

export async function getWatchedEpisodeCount() {
  return prisma.episodeOnUser.count({ where: { ignored: false } });
}

export async function getIgnoredEpisodeCount() {
  return prisma.episodeOnUser.count({ where: { ignored: true } });
}

export async function getUpcomingEpisodeCount() {
  return prisma.episode.count({ where: { airDate: { gt: new Date() } } });
}

export async function getEpisodeMissingInfoCount() {
  return prisma.episode.count({ where: MISSING_INFO_FILTER });
}

export async function getEpisodeLastUpdatedAt() {
  const { _max } = await prisma.episode.aggregate({
    _max: { updatedAt: true },
  });
  return _max.updatedAt;
}

export async function getEpisodesWithMissingInfo() {
  const episode = await prisma.episode.findMany({
    where: MISSING_INFO_FILTER,
    select: {
      id: true,
      mazeId: true,
      name: true,
      season: true,
      number: true,
      summary: true,
      createdAt: true,
      updatedAt: true,
      showId: true,
      airDate: true,
      runtime: true,
      imageUrl: true,
      show: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  return episode;
}

export async function getTotalWatchTimeForUser(userId: User["id"]) {
  const { _sum } = await prisma.episode.aggregate({
    where: {
      users: {
        some: {
          userId,
          ignored: false,
        },
      },
    },
    _sum: {
      runtime: true,
    },
  });

  return _sum.runtime ?? 0;
}

export async function getWatchedEpisodesCountForUser(userId: User["id"]) {
  const count = await prisma.episodeOnUser.count({
    where: {
      userId,
      ignored: false,
    },
  });

  return count;
}

export async function getUnwatchedEpisodesCountForUser(userId: User["id"]) {
  const [totalAiredEpisodes, watchedCount, ignoredCount] = await Promise.all([
    prisma.episode.count({
      where: {
        airDate: {
          lte: new Date(),
        },
        show: {
          users: {
            some: {
              userId,
            },
          },
        },
      },
    }),
    getWatchedEpisodesCountForUser(userId),
    prisma.episodeOnUser.count({
      where: {
        userId,
        ignored: true,
        episode: {
          airDate: {
            lte: new Date(),
          },
        },
        show: {
          users: {
            some: {
              userId,
            },
          },
        },
      },
    }),
  ]);

  return totalAiredEpisodes - watchedCount - ignoredCount;
}

export async function getLast12MonthsStats(userId: User["id"]) {
  const fromDate = getWatchHistoryStart(new Date());

  const watchedEpisodes = await prisma.episodeOnUser.findMany({
    where: {
      userId,
      ignored: false,
      createdAt: {
        gte: fromDate,
      },
    },
    select: {
      createdAt: true,
      episode: {
        select: {
          runtime: true,
          showId: true,
        },
      },
      showId: true,
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  const monthlyStats = new Map<
    string,
    { episodes: number; runtime: number; shows: Set<string> }
  >();

  watchedEpisodes.forEach((episodeOnUser: (typeof watchedEpisodes)[number]) => {
    const monthKey = getMonthKey(episodeOnUser.createdAt);

    const existing = monthlyStats.get(monthKey) || {
      episodes: 0,
      runtime: 0,
      shows: new Set<string>(),
    };

    existing.episodes += 1;
    existing.runtime += episodeOnUser.episode.runtime || 0;
    existing.shows.add(episodeOnUser.episode.showId);

    monthlyStats.set(monthKey, existing);
  });

  const monthlyStatsArray = Array.from(monthlyStats.entries()).map(
    ([monthKey, stats]) => ({
      monthKey,
      month: formatMonthKeyLabel(monthKey),
      episodes: stats.episodes,
      runtime: stats.runtime,
      showCount: stats.shows.size,
    })
  );

  return monthlyStatsArray;
}

export async function createMissingEpisodes(
  showId: Show["id"],
  episodes: Omit<Prisma.EpisodeCreateManyInput, "showId">[]
) {
  const existingEpisodes = await prisma.episode.findMany({
    where: {
      showId,
    },
    select: {
      mazeId: true,
    },
  });
  const existingMazeIds = new Set(
    existingEpisodes.map(
      (episode: (typeof existingEpisodes)[number]) => episode.mazeId
    )
  );
  const missingEpisodes = episodes.filter(
    (episode) => !existingMazeIds.has(episode.mazeId)
  );

  if (missingEpisodes.length === 0) {
    return 0;
  }

  const { count } = await prisma.episode.createMany({
    data: missingEpisodes.map((episode) => ({ ...episode, showId })),
  });

  return count;
}
