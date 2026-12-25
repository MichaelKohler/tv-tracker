import {
  parseCriteria,
  parsePage,
  readCriteriaInput,
  readRememberedCriteria,
  rememberCriteria,
} from "./recommendation-criteria.server";

const requestWithCookie = (cookie: string) =>
  new Request("http://localhost/tv/recommendations", {
    headers: { Cookie: cookie },
  });

describe("recommendation criteria", () => {
  it.each([
    ["0", "0"],
    ["8.5", "1000"],
    ["10", " 5 "],
  ])("accepts rating %j and votes %j", (minRating, minVotes) => {
    expect(parseCriteria({ minRating, minVotes, genre: "Drama" })).toEqual({
      criteria: {
        minRating: Number(minRating),
        minVotes: Number(minVotes),
        genre: "Drama",
      },
      errors: {},
    });
  });

  it.each(["", "abc", "-1", "10.1", "1e1", "NaN"])(
    "rejects rating %j",
    (minRating) => {
      const { criteria, errors } = parseCriteria({
        minRating,
        minVotes: "1",
        genre: "",
      });

      expect(criteria).toBeNull();
      expect(errors.minRating).toBeDefined();
      expect(errors.minVotes).toBeUndefined();
    }
  );

  it.each(["", "abc", "-1", "1.5", "99999999999"])(
    "rejects votes %j",
    (minVotes) => {
      const { criteria, errors } = parseCriteria({
        minRating: "8",
        minVotes,
        genre: "",
      });

      expect(criteria).toBeNull();
      expect(errors.minVotes).toBeDefined();
    }
  );

  it("reads the submitted input", () => {
    expect(readCriteriaInput(new URLSearchParams("page=2"))).toBeNull();
    expect(readCriteriaInput(new URLSearchParams("minRating=8"))).toEqual({
      minRating: "8",
      minVotes: "1000",
      genre: "",
    });
    expect(
      readCriteriaInput(new URLSearchParams("minRating=8&genre=Drama"))
    ).toMatchObject({ genre: "Drama" });
  });

  it.each([
    ["page=3", 3],
    ["page=0", 1],
    ["page=-1", 1],
    ["page=abc", 1],
    ["", 1],
  ])("reads the page from %j", (query, expected) => {
    expect(parsePage(new URLSearchParams(query))).toBe(expected);
  });

  it("remembers criteria in a cookie", async () => {
    const criteria = { minRating: 8.5, minVotes: 1000, genre: "Drama" };
    const setCookie = await rememberCriteria(criteria);

    expect(setCookie).toContain("Path=/tv;");
    await expect(
      readRememberedCriteria(requestWithCookie(setCookie.split(";")[0]))
    ).resolves.toEqual(criteria);
  });

  it("reads a cookie from before genres were added", async () => {
    const value = btoa('{"minRating":8.5,"minVotes":1000}');

    await expect(
      readRememberedCriteria(
        requestWithCookie(`recommendation-criteria=${value}`)
      )
    ).resolves.toEqual({ minRating: 8.5, minVotes: 1000, genre: "" });
  });

  it.each([
    ["other=1"],
    ["recommendation-criteria=garbage"],
    [`recommendation-criteria=${btoa('{"minRating":"x","minVotes":1}')}`],
    [`recommendation-criteria=${btoa("5")}`],
  ])("ignores the cookie %j", async (cookie) => {
    await expect(
      readRememberedCriteria(requestWithCookie(cookie))
    ).resolves.toBeNull();
  });
});
