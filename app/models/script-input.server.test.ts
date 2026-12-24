import { parseWholeNumber } from "./script-input.server";

describe("parseWholeNumber", () => {
  it.each([
    ["1", 1],
    ["012", 12],
    [" 3 ", 3],
  ])("parses %j", (rawValue, expected) => {
    expect(parseWholeNumber("SEASON", rawValue, 1)).toBe(expected);
  });

  it.each(["", " ", "abc", "1abc", "1.5", "-1", "1e3", "NaN"])(
    "rejects %j",
    (rawValue) => {
      expect(() => parseWholeNumber("SEASON", rawValue, 0)).toThrow(
        `SEASON "${rawValue}" must be a whole number of at least 0`
      );
    }
  );

  it("applies the minimum", () => {
    expect(parseWholeNumber("NUMBER", "0", 0)).toBe(0);
    expect(() => parseWholeNumber("SEASON", "0", 1)).toThrow(
      'SEASON "0" must be a whole number of at least 1'
    );
  });
});
