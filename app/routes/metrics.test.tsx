import { getActiveUserCount } from "../models/user.server";
import { getEpisodeLastUpdatedAt } from "../models/episode.server";
import { loader } from "./metrics";

vi.mock("../db.server");

vi.mock("../models/show.server", () => ({
  getShowCount: vi.fn<() => Promise<number>>().mockResolvedValue(55),
  getConnectedShowCount: vi.fn<() => Promise<number>>().mockResolvedValue(53),
  getRunningShowCount: vi.fn<() => Promise<number>>().mockResolvedValue(31),
  getTrackedShowCount: vi.fn<(archived: boolean) => Promise<number>>(
    async (archived) => (archived ? 8 : 60)
  ),
}));

vi.mock("../models/episode.server", () => ({
  getEpisodeCount: vi.fn<() => Promise<number>>().mockResolvedValue(2000),
  getConnectedEpisodeCount: vi
    .fn<() => Promise<number>>()
    .mockResolvedValue(1500),
  getWatchedEpisodeCount: vi
    .fn<() => Promise<number>>()
    .mockResolvedValue(1400),
  getIgnoredEpisodeCount: vi.fn<() => Promise<number>>().mockResolvedValue(120),
  getUpcomingEpisodeCount: vi.fn<() => Promise<number>>().mockResolvedValue(42),
  getEpisodeMissingInfoCount: vi
    .fn<() => Promise<number>>()
    .mockResolvedValue(17),
  getEpisodeLastUpdatedAt: vi
    .fn<() => Promise<Date | null>>()
    .mockResolvedValue(new Date("2026-01-01T00:00:00Z")),
}));

vi.mock("../models/user.server", () => ({
  getUserCount: vi.fn<() => Promise<number>>().mockResolvedValue(5),
  getUserWithPasskeyCount: vi.fn<() => Promise<number>>().mockResolvedValue(3),
  getUserWithPasswordCount: vi.fn<() => Promise<number>>().mockResolvedValue(4),
  getUnusedInviteCount: vi.fn<() => Promise<number>>().mockResolvedValue(2),
  getActiveUserCount: vi.fn<(since: Date) => Promise<number>>(),
}));

vi.mock("../models/session.server", () => ({
  getActiveSessionCount: vi.fn<() => Promise<number>>().mockResolvedValue(6),
  getExpiredSessionCount: vi.fn<() => Promise<number>>().mockResolvedValue(9),
}));

const EXPECTED_METRICS = `# HELP show_count The total number of shows.
# TYPE show_count gauge
show_count 55
# HELP connected_show_count The total number of connected shows.
# TYPE connected_show_count gauge
connected_show_count 53
# HELP running_show_count The number of shows without an end date.
# TYPE running_show_count gauge
running_show_count 31
# HELP episode_count The total number of episodes.
# TYPE episode_count gauge
episode_count 2000
# HELP connected_episode_count The total number of connected episodes.
# TYPE connected_episode_count gauge
connected_episode_count 1500
# HELP watched_episode_count The number of episodes marked as watched, summed over all users.
# TYPE watched_episode_count gauge
watched_episode_count 1400
# HELP ignored_episode_count The number of episodes marked as ignored, summed over all users.
# TYPE ignored_episode_count gauge
ignored_episode_count 120
# HELP upcoming_episode_count The number of episodes that have not aired yet.
# TYPE upcoming_episode_count gauge
upcoming_episode_count 42
# HELP episode_missing_info_count The number of episodes with a missing name, image or summary.
# TYPE episode_missing_info_count gauge
episode_missing_info_count 17
# HELP user_count The total number of users.
# TYPE user_count gauge
user_count 5
# HELP user_with_passkey_count The number of users with at least one passkey.
# TYPE user_with_passkey_count gauge
user_with_passkey_count 3
# HELP user_with_password_count The number of users with a password.
# TYPE user_with_password_count gauge
user_with_password_count 4
# HELP unused_invite_count The number of invites that have not been used.
# TYPE unused_invite_count gauge
unused_invite_count 2
# HELP episode_last_updated_timestamp_seconds The Unix time at which an episode was last created or updated.
# TYPE episode_last_updated_timestamp_seconds gauge
episode_last_updated_timestamp_seconds 1767225600
# HELP tracked_show_count The number of shows tracked, summed over all users.
# TYPE tracked_show_count gauge
tracked_show_count{archived="true"} 8
tracked_show_count{archived="false"} 60
# HELP active_user_count The number of users who marked an episode as watched or ignored within the window.
# TYPE active_user_count gauge
active_user_count{window="7d"} 2
active_user_count{window="30d"} 4
# HELP session_count The number of stored sessions.
# TYPE session_count gauge
session_count{state="active"} 6
session_count{state="expired"} 9
`;

describe("Metrics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));
    vi.mocked(getActiveUserCount)
      .mockReset()
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(4);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("loader", () => {
    it("should return all metrics, ending with a newline", async () => {
      const result = await loader();

      expect(result.headers.get("Content-Type")).toBe("text/plain");
      expect(await result.text()).toBe(EXPECTED_METRICS);
    });

    it("should count active users over 7 and 30 days", async () => {
      await loader();

      expect(vi.mocked(getActiveUserCount).mock.calls).toStrictEqual([
        [new Date("2026-01-25T00:00:00Z")],
        [new Date("2026-01-02T00:00:00Z")],
      ]);
    });

    it("should leave out the last update time without episodes", async () => {
      vi.mocked(getEpisodeLastUpdatedAt).mockResolvedValueOnce(null);
      const text = await (await loader()).text();

      expect(text).not.toMatch(/^episode_last_updated_timestamp_seconds/m);
    });
  });
});
