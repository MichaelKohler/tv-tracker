import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { testEpisode, testShow } from "../test-utils";
import { EPISODE_FALLBACK_IMG_PATH } from "../constants";
import EpisodeCard from "./episode-card";
import { VisualTestContainer } from "./visual-test-helper";

vi.mock("react-router", async () => ({
  ...(await vi.importActual("react-router")),
  Link: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

describe("EpisodeCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders episode card", async () => {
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

    await render(
      <VisualTestContainer testid="episode-card">
        <EpisodeCard episode={episode} />
      </VisualTestContainer>
    );

    await expect
      .element(page.getByText(testShow.name, { exact: false }))
      .toBeInTheDocument();
    await expect
      .element(page.getByText("S01E01", { exact: false }))
      .toBeInTheDocument();

    await document.fonts.ready;

    const element = page.getByTestId("episode-card");
    await expect.element(element).toBeInTheDocument();
    await expect(element).toMatchScreenshot("episode-card");
  });

  it("renders the fallback image when the show has no image", async () => {
    const { container } = await render(
      <ul>
        <EpisodeCard
          episode={{
            id: testEpisode.id,
            name: testEpisode.name,
            season: testEpisode.season,
            number: testEpisode.number,
            airDate: testEpisode.airDate,
            runtime: testEpisode.runtime,
            imageUrl: testEpisode.imageUrl,
            show: { id: testShow.id, name: testShow.name, imageUrl: null },
          }}
        />
      </ul>
    );

    await expect
      .element(page.getByText(testShow.name, { exact: false }))
      .toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      EPISODE_FALLBACK_IMG_PATH
    );
  });
});
