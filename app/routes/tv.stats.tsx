import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";

import { FLAGS, evaluateBoolean } from "../flags.server";
import {
  getArchivedShowsCountForUser,
  getShowsTrackedByUser,
} from "../models/show.server";
import {
  getLast12MonthsStats,
  getTotalWatchTimeForUser,
  getUnwatchedEpisodesCountForUser,
  getWatchedEpisodesCountForUser,
} from "../models/episode.server";
import { logError, logInfo } from "../logger.server";
import MonthlyEpisodesChart from "../components/monthly-episodes-chart";
import StatCard from "../components/stat-card";
import { formatRuntime } from "../utils";
import { requireUserId } from "../session.server";

const loadStatistics = async (userId: string) => {
  logInfo("Loading statistics data", {});

  try {
    const [
      totalWatchTime,
      watchedEpisodesCount,
      unwatchedEpisodesCount,
      showsTracked,
      archivedShowsCount,
      last12MonthsStats,
    ] = await Promise.all([
      getTotalWatchTimeForUser(userId),
      getWatchedEpisodesCountForUser(userId),
      getUnwatchedEpisodesCountForUser(userId),
      getShowsTrackedByUser(userId),
      getArchivedShowsCountForUser(userId),
      getLast12MonthsStats(userId),
    ]);

    logInfo("Statistics data loaded successfully", {
      totalWatchTime,
      watchedEpisodesCount,
      unwatchedEpisodesCount,
      showsTracked,
      archivedShowsCount,
      monthsWithData: last12MonthsStats.length,
    });

    return {
      totalWatchTime,
      watchedEpisodesCount,
      unwatchedEpisodesCount,
      showsTracked,
      archivedShowsCount,
      last12MonthsStats,
    };
  } catch (error) {
    logError("Failed to load statistics data", {}, error);

    return {
      totalWatchTime: 0,
      watchedEpisodesCount: 0,
      unwatchedEpisodesCount: 0,
      showsTracked: 0,
      archivedShowsCount: 0,
      last12MonthsStats: [],
      error: true,
    };
  }
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const userId = await requireUserId(request);
  const statisticsPromise = loadStatistics(userId);
  const statsRoute = await evaluateBoolean(FLAGS.STATS_ROUTE, userId);

  const statistics: Partial<Awaited<typeof statisticsPromise>> = statsRoute
    ? await statisticsPromise
    : {};

  return {
    ...statistics,
    features: {
      statsRoute,
    },
  };
};

function formatWatchTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  const remainingMinutes = minutes % 60;

  if (days > 0) {
    return `${days}d ${remainingHours}h ${remainingMinutes}m`;
  } else if (hours > 0) {
    return `${hours}h ${remainingMinutes}m`;
  } else {
    return `${minutes}m`;
  }
}

export default function TVStats() {
  const data = useLoaderData<typeof loader>();

  if (!data.features.statsRoute) {
    return (
      <>
        <h1 className="font-title text-5xl">Statistics</h1>
        <p className="mt-9">
          The statistics are currently unavailable. Please try again later.
        </p>
      </>
    );
  }

  const {
    totalWatchTime = 0,
    watchedEpisodesCount = 0,
    unwatchedEpisodesCount = 0,
    showsTracked = 0,
    archivedShowsCount = 0,
    last12MonthsStats = [],
  } = data;

  const archivedPercentage =
    showsTracked > 0
      ? Math.round((archivedShowsCount / showsTracked) * 100)
      : 0;

  return (
    <>
      <h1 className="font-title text-5xl">Statistics</h1>

      {/* General Stats */}
      <div className="mt-8">
        <h2 className="mb-4 font-title text-3xl">General Statistics</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <StatCard
            title="Total Watch Time"
            value={formatWatchTime(totalWatchTime)}
            description="Time spent watching tracked episodes"
          />
          <StatCard
            title="Shows Tracked"
            value={showsTracked}
            description="Total number of shows you're following"
          />
          <StatCard
            title="Episodes Watched"
            value={watchedEpisodesCount}
            description="Total episodes marked as watched"
          />
          <StatCard
            title="Episodes Not Watched"
            value={unwatchedEpisodesCount}
            description="Aired episodes from tracked shows (incl. archived)"
          />
          <StatCard
            title="Shows Archived"
            value={`${archivedShowsCount} (${archivedPercentage}%)`}
            description="Shows hidden from overview"
          />
        </div>
      </div>

      {/* Last 12 Months */}
      <div className="mt-12">
        <h2 className="mb-4 font-title text-3xl">Last 12 Months</h2>

        {/* Chart */}
        {last12MonthsStats.length > 0 && (
          <div className="mb-8">
            <MonthlyEpisodesChart data={last12MonthsStats} />
          </div>
        )}

        {/* Monthly Stats */}
        {last12MonthsStats.length > 0 && (
          <div>
            <h3 className="mb-4 text-xl font-semibold">Monthly Breakdown</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {last12MonthsStats.toReversed().map((month) => (
                <div
                  key={month.monthKey}
                  className="rounded-lg border border-mklight-100 bg-white p-4 shadow-sm"
                >
                  <h4 className="font-semibold text-mk">{month.month}</h4>
                  <div className="mt-2 space-y-1 text-sm">
                    <p>
                      <span className="font-medium">{month.episodes}</span>{" "}
                      {month.episodes === 1 ? "episode" : "episodes"}
                    </p>
                    <p>
                      <span className="font-medium">{month.showCount}</span>{" "}
                      {month.showCount === 1 ? "show" : "shows"}
                    </p>
                    <p className="text-gray-600">
                      {formatRuntime(month.runtime)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {last12MonthsStats.length === 0 && (
          <p className="text-gray-600">
            No viewing activity in the last 12 months.
          </p>
        )}
      </div>
    </>
  );
}
