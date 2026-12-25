import {
  createMissingEpisodes,
  getConnectedEpisodeCount,
  getEpisodeByShowIdAndNumbers,
  getEpisodeCount,
  getEpisodeLastUpdatedAt,
  getEpisodeMissingInfoCount,
  getEpisodesWithMissingInfo,
  getIgnoredEpisodeCount,
  getLast12MonthsStats,
  getRecentlyWatchedEpisodes,
  getTotalWatchTimeForUser,
  getUnwatchedEpisodesCountForUser,
  getUpcomingEpisodeCount,
  getUpcomingEpisodes,
  getWatchedEpisodeCount,
  getWatchedEpisodesCountForUser,
  markAllEpisodesAsWatched,
  markEpisodeAsIgnored,
  markEpisodeAsUnignored,
  markEpisodeAsUnwatched,
  markEpisodeAsWatched,
} from "./episode.server";
import { prisma } from "../__mocks__/db.server";

vi.mock("../db.server");

const EPISODE = {
  createdAt: new Date(),
  updatedAt: new Date(),
  id: "1",
  airDate: new Date(),
  imageUrl: "https://example.com/image.png",
  mazeId: "1",
  name: "Test Episode 1",
  number: 1,
  season: 1,
  runtime: 30,
  showId: "1",
  summary: "Test Summary",
};

const EPISODE2 = {
  createdAt: new Date(),
  updatedAt: new Date(),
  id: "2",
  airDate: new Date(),
  imageUrl: "https://example.com/image.png",
  mazeId: "2",
  name: "Test Episode 2",
  number: 2,
  season: 1,
  runtime: 30,
  showId: "1",
  summary: "Test Summary",
};

const EPISODE_ON_USER = {
  createdAt: new Date(),
  updatedAt: new Date(),
  id: "1",
  userId: "1",
  showId: "1",
  episodeId: "1",
  ignored: false,
  episode: EPISODE,
  show: {},
};

describe("Episode Model", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getEpisodeByShowIdAndNumbers should return episode", async () => {
    prisma.episode.findFirst.mockResolvedValue(EPISODE);
    const episode = await getEpisodeByShowIdAndNumbers({
      showId: "1",
      season: 1,
      episode: 1,
    });
    expect(episode).toStrictEqual(EPISODE);
    expect(prisma.episode.findFirst).toHaveBeenCalledWith({
      where: {
        showId: "1",
        season: 1,
        number: 1,
      },
      select: {
        id: true,
      },
    });
  });

  it("markEpisodeAsWatched should throw error if user not connected to show", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue(null);
    const error = await markEpisodeAsWatched({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(Response);
    expect(error.status).toBe(404);
  });

  it("markAllEpisodesAsWatched should throw error if user not connected to show", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue(null);
    const error = await markAllEpisodesAsWatched({
      userId: "userId",
      showId: "showId",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(Response);
    expect(error.status).toBe(404);
  });

  it("getEpisodesWithMissingInfo should return episodes", async () => {
    prisma.episode.findMany.mockResolvedValue([EPISODE]);
    const episodes = await getEpisodesWithMissingInfo();
    expect(episodes).toStrictEqual([EPISODE]);
  });

  it("getUpcomingEpisodes should return episodes", async () => {
    prisma.episode.findMany.mockResolvedValue([EPISODE]);
    const episodes = await getUpcomingEpisodes("1");
    expect(episodes).toStrictEqual([EPISODE]);
  });

  it("getRecentlyWatchedEpisodes should return episodes", async () => {
    prisma.episodeOnUser.findMany.mockResolvedValue([EPISODE_ON_USER]);
    const episodes = await getRecentlyWatchedEpisodes("1");
    expect(episodes).toStrictEqual([
      {
        ...EPISODE,
        date: EPISODE_ON_USER.createdAt,
        show: {},
      },
    ]);
  });

  it("getRecentlyWatchedEpisodes should be called with correct params", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));

    prisma.episodeOnUser.findMany.mockResolvedValue([]);
    await getRecentlyWatchedEpisodes("1");
    expect(prisma.episodeOnUser.findMany).toHaveBeenCalledWith({
      where: {
        createdAt: {
          lt: new Date("2026-12-22T10:00:00Z"),
          gte: new Date("2026-01-01T00:00:00Z"),
        },
        userId: "1",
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

    vi.useRealTimers();
  });

  it("getRecentlyWatchedEpisodes should start the window on the first of the month 11 months ago on the 31st", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-31T12:00:00Z"));

    prisma.episodeOnUser.findMany.mockResolvedValue([]);
    await getRecentlyWatchedEpisodes("1");

    const [query] = vi.mocked(prisma.episodeOnUser.findMany).mock.lastCall!;
    expect(query?.where?.createdAt).toMatchObject({
      gte: new Date("2025-11-01T00:00:00Z"),
    });

    vi.useRealTimers();
  });

  it("getEpisodeCount should return count", async () => {
    prisma.episode.count.mockResolvedValue(2);
    const count = await getEpisodeCount();
    expect(count).toBe(2);
  });

  it("getConnectedEpisodeCount should return count", async () => {
    prisma.episode.count.mockResolvedValue(1);
    const count = await getConnectedEpisodeCount();
    expect(count).toBe(1);
    expect(prisma.episode.count).toHaveBeenCalledWith({
      where: {
        users: {
          some: {},
        },
      },
    });
  });

  it("getWatchedEpisodeCount should return count", async () => {
    vi.mocked(prisma.episodeOnUser.count).mockResolvedValue(3);
    expect(await getWatchedEpisodeCount()).toBe(3);
    expect(prisma.episodeOnUser.count).toHaveBeenCalledWith({
      where: { ignored: false },
    });
  });

  it("getIgnoredEpisodeCount should return count", async () => {
    vi.mocked(prisma.episodeOnUser.count).mockResolvedValue(3);
    expect(await getIgnoredEpisodeCount()).toBe(3);
    expect(prisma.episodeOnUser.count).toHaveBeenCalledWith({
      where: { ignored: true },
    });
  });

  it("getUpcomingEpisodeCount should return count", async () => {
    vi.mocked(prisma.episode.count).mockResolvedValue(3);
    expect(await getUpcomingEpisodeCount()).toBe(3);
    expect(prisma.episode.count).toHaveBeenCalledWith({
      where: { airDate: { gt: expect.any(Date) } },
    });
  });

  it("getEpisodeMissingInfoCount should count the episodes the update job selects", async () => {
    prisma.episode.count.mockResolvedValue(3);
    prisma.episode.findMany.mockResolvedValue([]);

    expect(await getEpisodeMissingInfoCount()).toBe(3);
    await getEpisodesWithMissingInfo();

    const where = {
      OR: [
        { imageUrl: "" },
        { imageUrl: null },
        { name: { in: ["", "TBA"] } },
        { summary: "" },
      ],
    };
    expect(prisma.episode.count).toHaveBeenCalledWith({ where });
    expect(prisma.episode.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where })
    );
  });

  it("getEpisodeLastUpdatedAt should return the latest update", async () => {
    const updatedAt = new Date("2026-01-01T00:00:00Z");
    prisma.episode.aggregate.mockResolvedValue({
      _max: { updatedAt },
    } as never);
    expect(await getEpisodeLastUpdatedAt()).toBe(updatedAt);
  });

  it("markEpisodeAsWatched should create entry", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue({
      id: "1",
      createdAt: new Date(),
      updatedAt: new Date(),
      showId: "showId",
      userId: "userId",
      archived: false,
    });
    prisma.episode.findFirst.mockResolvedValue(EPISODE);
    await markEpisodeAsWatched({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    });
    expect(prisma.episodeOnUser.upsert).toHaveBeenCalledWith({
      where: {
        episodeId_showId_userId: {
          episodeId: "episodeId",
          showId: "showId",
          userId: "userId",
        },
      },
      update: {
        ignored: false,
      },
      create: {
        ignored: false,
        show: {
          connect: {
            id: "showId",
          },
        },
        episode: {
          connect: {
            id: "episodeId",
          },
        },
        user: {
          connect: {
            id: "userId",
          },
        },
      },
    });
  });

  it.each([
    ["markEpisodeAsWatched", markEpisodeAsWatched],
    ["markEpisodeAsIgnored", markEpisodeAsIgnored],
  ])(
    "%s should throw when episode does not belong to show",
    async (_name, markEpisode) => {
      prisma.showOnUser.findFirst.mockResolvedValue({
        id: "1",
        createdAt: new Date(),
        updatedAt: new Date(),
        showId: "showId",
        userId: "userId",
        archived: false,
      });
      prisma.episode.findFirst.mockResolvedValue(null);

      const error = await markEpisode({
        userId: "userId",
        episodeId: "otherShowEpisodeId",
        showId: "showId",
      }).catch((e) => e);

      expect(error).toBeInstanceOf(Response);
      expect(error.status).toBe(404);
      expect(prisma.episode.findFirst).toHaveBeenCalledWith({
        where: {
          id: "otherShowEpisodeId",
          showId: "showId",
        },
        select: {
          id: true,
        },
      });
      expect(prisma.episodeOnUser.upsert).not.toHaveBeenCalled();
    }
  );

  it("markEpisodeAsUnwatched should remove entry", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue({
      id: "1",
      archived: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      showId: "showId",
      userId: "userId",
    });
    await markEpisodeAsUnwatched({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    });
    expect(prisma.episodeOnUser.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: "userId",
        showId: "showId",
        episodeId: "episodeId",
      },
    });
  });

  it("markEpisodeAsUnwatched should throw when user does not own show", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue(null);
    const error = await markEpisodeAsUnwatched({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(Response);
    expect(error.status).toBe(404);
  });

  it("markAllEpisodesAsWatched should add entry for not yet watched episodes", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue({
      id: "1",
      createdAt: new Date(),
      updatedAt: new Date(),
      showId: "showId",
      userId: "userId",
      archived: false,
    });
    prisma.episode.findMany.mockResolvedValue([EPISODE2]);

    await markAllEpisodesAsWatched({
      userId: "userId",
      showId: "showId",
    });

    expect(prisma.episode.findMany).toHaveBeenCalledWith({
      where: {
        showId: "showId",
        airDate: {
          lte: expect.any(Date),
        },
        users: {
          none: {
            userId: "userId",
          },
        },
      },
      select: {
        id: true,
      },
    });

    expect(prisma.episodeOnUser.createMany).toHaveBeenCalledWith({
      data: [
        {
          showId: "showId",
          userId: "userId",
          episodeId: "2",
          ignored: false,
        },
      ],
      skipDuplicates: true,
    });
  });

  it("getTotalWatchTimeForUser should return total runtime", async () => {
    prisma.episode.aggregate.mockResolvedValue({
      _sum: { runtime: 75 },
    } as Awaited<ReturnType<typeof prisma.episode.aggregate>>);

    const totalTime = await getTotalWatchTimeForUser("userId");
    expect(totalTime).toBe(75);
    expect(prisma.episode.aggregate).toHaveBeenCalledWith({
      where: {
        users: {
          some: {
            userId: "userId",
            ignored: false,
          },
        },
      },
      _sum: {
        runtime: true,
      },
    });
  });

  it("getTotalWatchTimeForUser should return 0 without watched episodes", async () => {
    prisma.episode.aggregate.mockResolvedValue({
      _sum: { runtime: null },
    } as Awaited<ReturnType<typeof prisma.episode.aggregate>>);

    const totalTime = await getTotalWatchTimeForUser("userId");
    expect(totalTime).toBe(0);
  });

  it("getWatchedEpisodesCountForUser should return count", async () => {
    vi.mocked(prisma.episodeOnUser.count).mockResolvedValue(42);

    const count = await getWatchedEpisodesCountForUser("userId");
    expect(count).toBe(42);
  });

  it("getUnwatchedEpisodesCountForUser should return difference", async () => {
    // Mock total aired episodes
    vi.mocked(prisma.episode.count).mockResolvedValue(100);
    // Mock watched episodes count (first call) and ignored episodes count (second call)
    vi.mocked(prisma.episodeOnUser.count)
      .mockResolvedValueOnce(30) // watched count
      .mockResolvedValueOnce(10); // ignored count

    const unwatchedCount = await getUnwatchedEpisodesCountForUser("userId");
    expect(unwatchedCount).toBe(60); // 100 - 30 - 10
  });

  it("getLast12MonthsStats should return monthly stats", async () => {
    // Mock the current date to be within 12 months of our test data
    const mockCurrentDate = new Date("2023-12-15"); // 6 months after our test episode
    vi.useFakeTimers();
    vi.setSystemTime(mockCurrentDate);

    const mockDate = new Date("2023-06-15");
    const mockEpisodesOnUser = [
      {
        id: "1",
        userId: "userId",
        showId: "showId1",
        episodeId: "episode1",
        ignored: false,
        createdAt: mockDate,
        updatedAt: mockDate,
        episode: { runtime: 30, showId: "showId1" },
        show: { id: "showId1", name: "Show 1" },
      },
      {
        id: "2",
        userId: "userId",
        showId: "showId2",
        episodeId: "episode2",
        ignored: false,
        createdAt: mockDate,
        updatedAt: mockDate,
        episode: { runtime: 45, showId: "showId2" },
        show: { id: "showId2", name: "Show 2" },
      },
    ];
    vi.mocked(prisma.episodeOnUser.findMany).mockResolvedValue(
      mockEpisodesOnUser
    );

    const stats = await getLast12MonthsStats("userId");
    expect(stats).toHaveLength(1);
    expect(stats[0]).toEqual({
      monthKey: "2023-06",
      month: "June 2023",
      episodes: 2,
      runtime: 75,
      showCount: 2,
    });

    vi.useRealTimers();
  });

  it("getLast12MonthsStats should not cap the number of rows it reads", async () => {
    vi.mocked(prisma.episodeOnUser.findMany).mockResolvedValue([]);

    await getLast12MonthsStats("userId");

    const [query] = vi.mocked(prisma.episodeOnUser.findMany).mock.lastCall!;
    expect(query).not.toHaveProperty("take");
  });

  it("getLast12MonthsStats should cover 12 calendar months including the current one on a leap day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2028-02-29T12:00:00Z"));

    vi.mocked(prisma.episodeOnUser.findMany).mockResolvedValue([]);
    await getLast12MonthsStats("userId");

    const [query] = vi.mocked(prisma.episodeOnUser.findMany).mock.lastCall!;
    expect(query?.where?.createdAt).toMatchObject({
      gte: new Date("2027-03-01T00:00:00Z"),
    });

    vi.useRealTimers();
  });

  it("getLast12MonthsStats should format January 2026 correctly", async () => {
    const mockCurrentDate = new Date("2026-01-24");
    vi.useFakeTimers();
    vi.setSystemTime(mockCurrentDate);

    const jan2026Date = new Date("2026-01-15");
    const dec2025Date = new Date("2025-12-20");
    const mockEpisodesOnUser = [
      {
        id: "1",
        userId: "userId",
        showId: "showId1",
        episodeId: "episode1",
        ignored: false,
        createdAt: dec2025Date,
        updatedAt: dec2025Date,
        episode: { runtime: 30, showId: "showId1" },
        show: { id: "showId1", name: "Show 1" },
      },
      {
        id: "2",
        userId: "userId",
        showId: "showId2",
        episodeId: "episode2",
        ignored: false,
        createdAt: jan2026Date,
        updatedAt: jan2026Date,
        episode: { runtime: 45, showId: "showId2" },
        show: { id: "showId2", name: "Show 2" },
      },
      {
        id: "3",
        userId: "userId",
        showId: "showId1",
        episodeId: "episode3",
        ignored: false,
        createdAt: jan2026Date,
        updatedAt: jan2026Date,
        episode: { runtime: 60, showId: "showId1" },
        show: { id: "showId1", name: "Show 1" },
      },
    ];
    vi.mocked(prisma.episodeOnUser.findMany).mockResolvedValue(
      mockEpisodesOnUser
    );

    const stats = await getLast12MonthsStats("userId");
    expect(stats).toHaveLength(2);

    const jan2026Stats = stats.find((s) => s.month === "January 2026");
    const dec2025Stats = stats.find((s) => s.month === "December 2025");

    expect(jan2026Stats).toBeDefined();
    expect(jan2026Stats).toEqual({
      monthKey: "2026-01",
      month: "January 2026",
      episodes: 2,
      runtime: 105,
      showCount: 2,
    });

    expect(dec2025Stats).toBeDefined();
    expect(dec2025Stats).toEqual({
      monthKey: "2025-12",
      month: "December 2025",
      episodes: 1,
      runtime: 30,
      showCount: 1,
    });

    // Cleanup
    vi.useRealTimers();
  });

  it("markEpisodeAsIgnored should create entry with ignored: true", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue({
      id: "1",
      createdAt: new Date(),
      updatedAt: new Date(),
      showId: "showId",
      userId: "userId",
      archived: false,
    });
    prisma.episode.findFirst.mockResolvedValue(EPISODE);

    await markEpisodeAsIgnored({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    });

    expect(prisma.episodeOnUser.upsert).toHaveBeenCalledWith({
      where: {
        episodeId_showId_userId: {
          episodeId: "episodeId",
          showId: "showId",
          userId: "userId",
        },
      },
      update: {
        ignored: true,
      },
      create: {
        ignored: true,
        show: {
          connect: {
            id: "showId",
          },
        },
        episode: {
          connect: {
            id: "episodeId",
          },
        },
        user: {
          connect: {
            id: "userId",
          },
        },
      },
    });
  });

  it("markEpisodeAsIgnored should throw when show not found", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue(null);

    const error = await markEpisodeAsIgnored({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(Response);
    expect(error.status).toBe(404);
  });

  it("markEpisodeAsUnignored should delete ignored entry", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue({
      id: "1",
      createdAt: new Date(),
      updatedAt: new Date(),
      showId: "showId",
      userId: "userId",
      archived: false,
    });
    prisma.episodeOnUser.findFirst.mockResolvedValue({
      id: "episodeOnUserId",
      createdAt: new Date(),
      updatedAt: new Date(),
      episodeId: "episodeId",
      showId: "showId",
      userId: "userId",
      ignored: true,
    });

    await markEpisodeAsUnignored({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    });

    expect(prisma.episodeOnUser.delete).toHaveBeenCalledWith({
      where: {
        id: "episodeOnUserId",
      },
    });
  });

  it("markEpisodeAsUnignored should throw when show not found", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue(null);

    const error = await markEpisodeAsUnignored({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(Response);
    expect(error.status).toBe(404);
  });

  it("markEpisodeAsUnignored should throw when episode not ignored", async () => {
    prisma.showOnUser.findFirst.mockResolvedValue({
      id: "1",
      createdAt: new Date(),
      updatedAt: new Date(),
      showId: "showId",
      userId: "userId",
      archived: false,
    });
    prisma.episodeOnUser.findFirst.mockResolvedValue(null);

    const error = await markEpisodeAsUnignored({
      userId: "userId",
      episodeId: "episodeId",
      showId: "showId",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(Response);
    expect(error.status).toBe(404);
  });

  describe("createMissingEpisodes", () => {
    const newEpisode = {
      mazeId: "2",
      name: "Test Episode 2",
      season: 1,
      number: 2,
      airDate: new Date(),
      runtime: 30,
      imageUrl: null,
      summary: "",
    };

    it("creates only the episodes that do not exist yet", async () => {
      prisma.episode.findMany.mockResolvedValue([EPISODE]);
      prisma.episode.createMany.mockResolvedValue({ count: 1 });

      const count = await createMissingEpisodes("showId", [
        { ...newEpisode, mazeId: EPISODE.mazeId },
        newEpisode,
      ]);

      expect(count).toBe(1);
      expect(prisma.episode.createMany).toHaveBeenCalledTimes(1);
      expect(prisma.episode.createMany).toHaveBeenCalledWith({
        data: [{ ...newEpisode, showId: "showId" }],
      });
    });

    it("does not write when nothing is missing", async () => {
      prisma.episode.findMany.mockResolvedValue([EPISODE]);

      const count = await createMissingEpisodes("showId", [
        { ...newEpisode, mazeId: EPISODE.mazeId },
      ]);

      expect(count).toBe(0);
      expect(prisma.episode.createMany).not.toHaveBeenCalled();
    });
  });
});
