import { gzipSync } from "node:zlib";

import {
  fetchRatedShows,
  getRatedShowGenres,
  getRecommendations,
  hasRatedShows,
  replaceRatedShows,
} from "./rated-show.server";
import type { RatedShow } from "../generated/prisma/client";
import { getAddedShowsMazeIds } from "./show.server";
import { prisma } from "../db.server";

vi.mock("../db.server");
vi.mock("./show.server", () => ({
  getAddedShowsMazeIds: vi.fn<typeof getAddedShowsMazeIds>(),
}));

const RATED_SHOW: RatedShow = {
  mazeId: 169,
  name: "Breaking Bad",
  premiered: new Date("2008-01-20"),
  ended: null,
  imageUrl: null,
  summary: "Chemistry",
  genres: ["Drama", "Crime"],
  imdbId: "tt0903747",
  imdbRating: 9.5,
  imdbVotes: 2718767,
};

const createMazeShow = (
  id: number,
  imdb: string | null,
  genres?: string[]
) => ({
  id,
  name: `Show ${id}`,
  premiered: "2008-01-20",
  ended: null,
  image: null,
  summary: "<p>Chemistry &amp; more</p>",
  genres,
  externals: { imdb },
});

describe("rated-show.server", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("fetchRatedShows", () => {
    it("joins all TVMaze pages with the IMDb ratings", async () => {
      const pages = [
        [createMazeShow(1, "tt1", ["Drama"]), createMazeShow(2, null)],
        [createMazeShow(3, "tt3"), createMazeShow(4, "tt-unrated")],
      ];
      vi.stubGlobal(
        "fetch",
        vi.fn<(url: string) => Promise<Response>>(async (url) => {
          if (url.includes("imdbws")) {
            return new Response(
              new Uint8Array(
                gzipSync(
                  "tconst\taverageRating\tnumVotes\ntt1\t9.5\t100\ntt3\t7.1\t20\n"
                )
              )
            );
          }
          const shows = pages[Number(new URL(url).searchParams.get("page"))];
          return shows
            ? Response.json(shows)
            : new Response(null, { status: 404 });
        })
      );

      const ratedShows = await fetchRatedShows({ pageDelayMs: 0 });

      expect(ratedShows).toEqual([
        {
          mazeId: 1,
          name: "Show 1",
          premiered: new Date("2008-01-20"),
          ended: null,
          imageUrl: null,
          summary: "Chemistry & more",
          genres: ["Drama"],
          imdbId: "tt1",
          imdbRating: 9.5,
          imdbVotes: 100,
        },
        expect.objectContaining({
          mazeId: 3,
          genres: [],
          imdbRating: 7.1,
          imdbVotes: 20,
        }),
      ]);
    });
  });

  describe("replaceRatedShows", () => {
    beforeEach(() => {
      vi.mocked(prisma.$transaction).mockImplementation(((
        run: (transaction: typeof prisma) => Promise<unknown>
      ) => run(prisma)) as never);
    });

    it("replaces the existing shows in chunks", async () => {
      vi.mocked(prisma.ratedShow.count).mockResolvedValue(3000);
      const ratedShows = Array.from({ length: 2500 }, (_, index) => ({
        ...RATED_SHOW,
        mazeId: index,
      }));

      await replaceRatedShows(ratedShows);

      expect(prisma.ratedShow.deleteMany).toHaveBeenCalledOnce();
      const chunkSizes = vi
        .mocked(prisma.ratedShow.createMany)
        .mock.calls.map(([args]) => (args?.data as RatedShow[]).length);
      expect(chunkSizes).toEqual([2000, 500]);
    });

    it.each([
      ["nothing was fetched", 0, 0],
      ["more than half of the shows would disappear", 1, 3],
    ])("keeps the existing shows if %s", async (_, newCount, existingCount) => {
      vi.mocked(prisma.ratedShow.count).mockResolvedValue(existingCount);

      await expect(
        replaceRatedShows(Array.from({ length: newCount }, () => RATED_SHOW))
      ).rejects.toThrow("Refusing to replace");

      expect(prisma.ratedShow.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe("hasRatedShows", () => {
    it.each([
      [RATED_SHOW, true],
      [null, false],
    ])("reports whether ratings are stored", async (show, expected) => {
      vi.mocked(prisma.ratedShow.findFirst).mockResolvedValue(show);

      await expect(hasRatedShows()).resolves.toBe(expected);
    });
  });

  describe("getRatedShowGenres", () => {
    it("lists the stored genres", async () => {
      vi.mocked(prisma.$queryRaw).mockResolvedValue([
        { genre: "Crime" },
        { genre: "Drama" },
      ]);

      await expect(getRatedShowGenres()).resolves.toEqual(["Crime", "Drama"]);
    });
  });

  describe("getRecommendations", () => {
    const search = (page: number, genre = "") =>
      getRecommendations({
        userId: "123",
        minRating: 8.5,
        minVotes: 10,
        genre,
        page,
      });

    beforeEach(() => {
      vi.mocked(getAddedShowsMazeIds).mockResolvedValue(["42"]);
      vi.mocked(prisma.ratedShow.findMany).mockResolvedValue([RATED_SHOW]);
      vi.mocked(prisma.ratedShow.count).mockResolvedValue(250);
    });

    it("finds shows by the criteria, best first, without added shows", async () => {
      const result = await search(2);

      const where = {
        imdbRating: { gte: 8.5 },
        imdbVotes: { gte: 10 },
        mazeId: { notIn: [42] },
      };
      expect(getAddedShowsMazeIds).toHaveBeenCalledWith("123");
      expect(prisma.ratedShow.count).toHaveBeenCalledWith({ where });
      expect(prisma.ratedShow.findMany).toHaveBeenCalledWith({
        where,
        orderBy: [
          { imdbRating: "desc" },
          { imdbVotes: "desc" },
          { mazeId: "asc" },
        ],
        skip: 100,
        take: 100,
      });
      expect(result).toMatchObject({ total: 250, totalPages: 3, page: 2 });
      expect(result.shows[0]).toEqual({
        mazeId: 169,
        name: "Breaking Bad",
        premiered: RATED_SHOW.premiered,
        ended: null,
        imageUrl: null,
        summary: "Chemistry",
        rating: null,
        imdb: { id: "tt0903747", rating: 9.5, votes: 2718767 },
      });
    });

    it("only finds shows of the chosen genre", async () => {
      await search(1, "Drama");

      const where = expect.objectContaining({ genres: { has: "Drama" } });
      expect(prisma.ratedShow.count).toHaveBeenCalledWith({ where });
      expect(prisma.ratedShow.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where })
      );
    });

    it.each([
      [99, 3],
      [0, 1],
    ])("clamps page %i to %i", async (requested, expected) => {
      const result = await search(requested);

      expect(result.page).toBe(expected);
      expect(prisma.ratedShow.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: (expected - 1) * 100 })
      );
    });

    it("has a single page without results", async () => {
      vi.mocked(prisma.ratedShow.count).mockResolvedValue(0);
      vi.mocked(prisma.ratedShow.findMany).mockResolvedValue([]);

      await expect(search(1)).resolves.toEqual({
        shows: [],
        total: 0,
        totalPages: 1,
        page: 1,
      });
    });
  });
});
