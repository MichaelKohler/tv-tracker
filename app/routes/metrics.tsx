import {
  getActiveSessionCount,
  getExpiredSessionCount,
} from "../models/session.server";
import {
  getActiveUserCount,
  getUnusedInviteCount,
  getUserCount,
  getUserWithPasskeyCount,
  getUserWithPasswordCount,
} from "../models/user.server";
import {
  getConnectedEpisodeCount,
  getEpisodeCount,
  getEpisodeLastUpdatedAt,
  getEpisodeMissingInfoCount,
  getIgnoredEpisodeCount,
  getUpcomingEpisodeCount,
  getWatchedEpisodeCount,
} from "../models/episode.server";
import {
  getConnectedShowCount,
  getRunningShowCount,
  getShowCount,
  getTrackedShowCount,
} from "../models/show.server";
import { logInfo } from "../logger.server";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

interface Sample {
  labels?: string;
  value: number;
}

interface Metric {
  name: string;
  description: string;
  getSamples: () => Promise<Sample[]>;
}

const single = (getValue: () => Promise<number>) => async () => [
  { value: await getValue() },
];

const labelled =
  (label: string, getValues: Record<string, () => Promise<number>>) => () =>
    Promise.all(
      Object.entries(getValues).map(async ([labelValue, getValue]) => ({
        labels: `{${label}="${labelValue}"}`,
        value: await getValue(),
      }))
    );

const getActiveUserCountForDays = (days: number) =>
  getActiveUserCount(new Date(Date.now() - days * ONE_DAY_MS));

const getEpisodeLastUpdatedSamples = async () => {
  const lastUpdatedAt = await getEpisodeLastUpdatedAt();
  return lastUpdatedAt ? [{ value: lastUpdatedAt.getTime() / 1000 }] : [];
};

const METRICS: Metric[] = [
  {
    name: "show_count",
    description: "The total number of shows.",
    getSamples: single(getShowCount),
  },
  {
    name: "connected_show_count",
    description: "The total number of connected shows.",
    getSamples: single(getConnectedShowCount),
  },
  {
    name: "running_show_count",
    description: "The number of shows without an end date.",
    getSamples: single(getRunningShowCount),
  },
  {
    name: "episode_count",
    description: "The total number of episodes.",
    getSamples: single(getEpisodeCount),
  },
  {
    name: "connected_episode_count",
    description: "The total number of connected episodes.",
    getSamples: single(getConnectedEpisodeCount),
  },
  {
    name: "watched_episode_count",
    description:
      "The number of episodes marked as watched, summed over all users.",
    getSamples: single(getWatchedEpisodeCount),
  },
  {
    name: "ignored_episode_count",
    description:
      "The number of episodes marked as ignored, summed over all users.",
    getSamples: single(getIgnoredEpisodeCount),
  },
  {
    name: "upcoming_episode_count",
    description: "The number of episodes that have not aired yet.",
    getSamples: single(getUpcomingEpisodeCount),
  },
  {
    name: "episode_missing_info_count",
    description:
      "The number of episodes with a missing name, image or summary.",
    getSamples: single(getEpisodeMissingInfoCount),
  },
  {
    name: "user_count",
    description: "The total number of users.",
    getSamples: single(getUserCount),
  },
  {
    name: "user_with_passkey_count",
    description: "The number of users with at least one passkey.",
    getSamples: single(getUserWithPasskeyCount),
  },
  {
    name: "user_with_password_count",
    description: "The number of users with a password.",
    getSamples: single(getUserWithPasswordCount),
  },
  {
    name: "unused_invite_count",
    description: "The number of invites that have not been used.",
    getSamples: single(getUnusedInviteCount),
  },
  {
    name: "episode_last_updated_timestamp_seconds",
    description:
      "The Unix time at which an episode was last created or updated.",
    getSamples: getEpisodeLastUpdatedSamples,
  },
  {
    name: "tracked_show_count",
    description: "The number of shows tracked, summed over all users.",
    getSamples: labelled("archived", {
      true: () => getTrackedShowCount(true),
      false: () => getTrackedShowCount(false),
    }),
  },
  {
    name: "active_user_count",
    description:
      "The number of users who marked an episode as watched or ignored within the window.",
    getSamples: labelled("window", {
      "7d": () => getActiveUserCountForDays(7),
      "30d": () => getActiveUserCountForDays(30),
    }),
  },
  {
    name: "session_count",
    description: "The number of stored sessions.",
    getSamples: labelled("state", {
      active: getActiveSessionCount,
      expired: getExpiredSessionCount,
    }),
  },
];

const renderMetric = async ({ name, description, getSamples }: Metric) => {
  const samples = await getSamples();
  return [
    `# HELP ${name} ${description}`,
    `# TYPE ${name} gauge`,
    ...samples.map(({ labels = "", value }) => `${name}${labels} ${value}`),
  ];
};

const getMetricsText = async () => {
  const lines = await Promise.all(METRICS.map(renderMetric));
  return `${lines.flat().join("\n")}\n`;
};

export const loader = async () => {
  logInfo("Metrics endpoint accessed", {});

  return new Response(await getMetricsText(), {
    headers: { "Content-Type": "text/plain" },
  });
};
