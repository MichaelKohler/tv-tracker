import { processEach, reportFailures } from "./batch-job.server";

describe("batch-job.server", () => {
  describe("processEach", () => {
    it("keeps processing items after one fails", async () => {
      const processed: number[] = [];

      const failures = await processEach(
        [1, 2, 3],
        (item) => `item ${item}`,
        async (item) => {
          if (item === 2) {
            throw new Error("404 Not Found");
          }
          processed.push(item);
        }
      );

      expect(processed).toEqual([1, 3]);
      expect(failures).toEqual([{ label: "item 2", error: "404 Not Found" }]);
    });

    it("records non-Error rejections as strings", async () => {
      const failures = await processEach(
        ["a"],
        (item) => item,
        async () => {
          throw "boom";
        }
      );

      expect(failures).toEqual([{ label: "a", error: "boom" }]);
    });

    it("returns no failures when every item succeeds", async () => {
      const failures = await processEach([1, 2], String, async () => {});

      expect(failures).toEqual([]);
    });
  });

  describe("reportFailures", () => {
    it("returns false when nothing failed", () => {
      expect(reportFailures([], 3)).toBe(false);
    });

    it("lists every failure and returns true", () => {
      const failures = [
        { label: "item 1", error: "404 Not Found" },
        { label: "item 2", error: "Still rate limited" },
      ];

      expect(reportFailures(failures, 5)).toBe(true);
      expect(console.error).toHaveBeenCalledWith("\n2 of 5 item(s) failed:");
      expect(console.error).toHaveBeenCalledWith("  - item 1: 404 Not Found");
      expect(console.error).toHaveBeenCalledWith(
        "  - item 2: Still rate limited"
      );
    });
  });
});
