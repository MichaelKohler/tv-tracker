import type { ReactNode } from "react";

import EpisodeCard, { type EpisodeWithShow } from "./episode-card";

interface Props {
  month: string;
  episodes: EpisodeWithShow[];
  children?: ReactNode;
}

export default function EpisodeMonth({ month, episodes, children }: Props) {
  return (
    <div className="mt-8">
      <h2 className="font-title text-3xl">{month}</h2>
      {children}
      <ul className="mt-4 flex flex-wrap gap-4">
        {episodes.map((episode) => (
          <EpisodeCard key={episode.id} episode={episode} />
        ))}
      </ul>
    </div>
  );
}
