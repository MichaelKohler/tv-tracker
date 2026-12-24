import EpisodeMonth from "./episode-month";
import type { EpisodeWithShow } from "./episode-card";

interface Props {
  episodes: Record<string, EpisodeWithShow[]>;
}

export default function UpcomingEpisodesList({ episodes }: Props) {
  return (
    <div className="my-3 flex flex-col py-5">
      {Object.entries(episodes).map(([month, monthEpisodes]) => (
        <EpisodeMonth key={month} month={month} episodes={monthEpisodes} />
      ))}
    </div>
  );
}
