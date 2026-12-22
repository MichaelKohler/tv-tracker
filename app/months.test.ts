import { describe, expect, it } from "vite-plus/test";

import {
  formatMonthKeyLabel,
  formatMonthKeyShort,
  formatMonthLabel,
  getMonthKey,
  getWatchHistoryStart,
} from "./months";

describe("months", () => {
  it("starts the watch history 11 months before the current month", () => {
    expect(getWatchHistoryStart(new Date("2026-12-22T10:00:00Z"))).toEqual(
      new Date("2026-01-01T00:00:00Z")
    );
  });

  it("covers 12 distinct calendar months from the start to now", () => {
    const now = new Date("2026-12-22T10:00:00Z");
    const start = getWatchHistoryStart(now);
    const monthKeys = new Set<string>();

    for (
      let date = new Date(start);
      date <= now;
      date.setUTCMonth(date.getUTCMonth() + 1)
    ) {
      monthKeys.add(formatMonthKeyShort(getMonthKey(date)));
    }

    expect(monthKeys.size).toBe(12);
  });

  it("handles the start across a year boundary on the 31st", () => {
    expect(getWatchHistoryStart(new Date("2026-10-31T23:59:59Z"))).toEqual(
      new Date("2025-11-01T00:00:00Z")
    );
  });

  it("builds sortable month keys in UTC", () => {
    expect(getMonthKey(new Date("2025-12-31T23:30:00Z"))).toBe("2025-12");
    expect(getMonthKey(new Date("2026-01-01T00:30:00Z"))).toBe("2026-01");
    expect(getMonthKey(new Date("2025-12-31T23:30:00-05:00"))).toBe("2026-01");
  });

  it("formats month labels in English and UTC", () => {
    expect(formatMonthLabel(new Date("2026-01-31T23:30:00Z"))).toBe(
      "January 2026"
    );
    expect(formatMonthKeyLabel("2025-12")).toBe("December 2025");
    expect(formatMonthKeyShort("2025-12")).toBe("Dec");
  });
});
