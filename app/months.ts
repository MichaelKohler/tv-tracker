export const WATCH_HISTORY_MONTHS = 12;

const monthLabelFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const shortMonthFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

export function getWatchHistoryStart(now: Date) {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - (WATCH_HISTORY_MONTHS - 1),
      1
    )
  );
}

export function getMonthKey(date: Date) {
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${date.getUTCFullYear()}-${month}`;
}

function monthKeyToDate(monthKey: string) {
  return new Date(`${monthKey}-01T00:00:00Z`);
}

export function formatMonthLabel(date: Date) {
  return monthLabelFormat.format(date);
}

export function formatMonthKeyLabel(monthKey: string) {
  return formatMonthLabel(monthKeyToDate(monthKey));
}

export function formatMonthKeyShort(monthKey: string) {
  return shortMonthFormat.format(monthKeyToDate(monthKey));
}
