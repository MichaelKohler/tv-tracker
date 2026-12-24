import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { testEpisode, testShow } from "../test-utils";
import WatchedEpisodesList from "./watched-episodes-list";

vi.mock("react-router", async () => ({
  ...(await vi.importActual("react-router")),
  Link: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

const episode = {
  id: testEpisode.id,
  name: testEpisode.name,
  season: testEpisode.season,
  number: testEpisode.number,
  airDate: testEpisode.airDate,
  runtime: testEpisode.runtime,
  imageUrl: testEpisode.imageUrl,
  show: {
    id: testShow.id,
    name: testShow.name,
    imageUrl: testShow.imageUrl,
  },
};

describe("WatchedEpisodesList", () => {
  it("renders the stats and episodes of a month", async () => {
    await render(
      <WatchedEpisodesList
        episodes={{
          "January 2026": {
            episodes: [episode],
            totalRuntime: 125,
            episodeCount: 2,
            showCount: 1,
          },
        }}
      />
    );

    await expect
      .element(page.getByRole("heading", { name: "January 2026" }))
      .toBeInTheDocument();
    await expect
      .element(page.getByText("2 hours and 5 minutes"))
      .toBeInTheDocument();
    await expect
      .element(page.getByText("2 episodes from 1 show", { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(
        page.getByRole("listitem").getByRole("heading", { name: /S01E01/ })
      )
      .toBeInTheDocument();
  });

  it("uses the singular for one episode and the plural for several shows", async () => {
    await render(
      <WatchedEpisodesList
        episodes={{
          "January 2026": {
            episodes: [episode],
            totalRuntime: 60,
            episodeCount: 1,
            showCount: 2,
          },
        }}
      />
    );

    await expect
      .element(page.getByText("1 episode from 2 shows", { exact: true }))
      .toBeInTheDocument();
  });
});
