import EpisodeMonth from "./episode-month";
import type { EpisodeWithShow } from "./episode-card";
import { formatRuntime } from "../utils";

interface WatchedMonth {
  episodes: EpisodeWithShow[];
  totalRuntime: number;
  episodeCount: number;
  showCount: number;
}

interface Props {
  episodes: Record<string, WatchedMonth>;
}

export default function WatchedEpisodesList({ episodes }: Props) {
  return (
    <div className="my-3 flex flex-col py-5">
      {Object.entries(episodes).map(
        ([
          month,
          { episodes: monthEpisodes, totalRuntime, episodeCount, showCount },
        ]) => (
          <EpisodeMonth key={month} month={month} episodes={monthEpisodes}>
            <div className="text-sm text-gray-500">
              {formatRuntime(totalRuntime)}
            </div>
            <div className="text-sm text-gray-500">
              {episodeCount} {episodeCount === 1 ? "episode" : "episodes"} from{" "}
              {showCount} {showCount === 1 ? "show" : "shows"}
            </div>
          </EpisodeMonth>
        )
      )}
    </div>
  );
}
