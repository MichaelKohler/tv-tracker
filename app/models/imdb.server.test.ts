import { gzipSync } from "node:zlib";

import { fetchRatings, parseRatings } from "./imdb.server";

const TSV =
  "tconst\taverageRating\tnumVotes\ntt0903747\t9.5\t2718767\ntt0000001\t5.7\t2100\n";

describe("imdb.server", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses ratings by IMDb ID", () => {
    const ratings = parseRatings(TSV);

    expect(ratings.size).toBe(2);
    expect(ratings.get("tt0903747")).toEqual({ rating: 9.5, votes: 2718767 });
  });

  it("rejects a file with an unexpected header", () => {
    expect(() => parseRatings("<html>\ntt1\t9.5\t10\n")).toThrow(
      "Unexpected header"
    );
  });

  it("rejects a line without numbers", () => {
    expect(() =>
      parseRatings("tconst\taverageRating\tnumVotes\ntt1\t\\N\t10\n")
    ).toThrow("Unexpected line");
  });

  it("downloads and decompresses the ratings", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(new Uint8Array(gzipSync(TSV))))
    );

    const ratings = await fetchRatings();

    expect(ratings.get("tt0000001")).toEqual({ rating: 5.7, votes: 2100 });
  });

  it("throws if the download fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status: 503 }))
    );

    await expect(fetchRatings()).rejects.toThrow("503");
  });
});
