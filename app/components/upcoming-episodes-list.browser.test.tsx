import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { testEpisode, testShow } from "../test-utils";
import UpcomingEpisodesList from "./upcoming-episodes-list";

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

describe("UpcomingEpisodesList", () => {
  it("renders the episodes of a month as list items inside a list", async () => {
    await render(
      <UpcomingEpisodesList episodes={{ "January 2026": [episode] }} />
    );

    const listItem = page.getByRole("list").getByRole("listitem");
    await expect.element(listItem).toBeInTheDocument();
    await expect
      .element(listItem.getByRole("heading", { name: /S01E01/ }))
      .toBeInTheDocument();
  });
});
