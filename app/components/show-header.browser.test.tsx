import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { useNavigation } from "react-router";

import type { Episode, Show } from "../generated/prisma/browser";

import {
  createFormData,
  createSubmittingNavigation,
  testEpisode,
  testEpisode2,
  testShow,
} from "../test-utils";
import ShowHeader from "./show-header";
import { VisualTestContainer } from "./visual-test-helper";

const DEFAULT_EPISODES = [
  { ...testEpisode, airDate: new Date("2000-01-01") },
  { ...testEpisode2, airDate: new Date("2000-01-01") },
];

const show: Show & { archived: boolean; episodes: Episode[] } = {
  ...testShow,
  archived: false,
  episodes: DEFAULT_EPISODES,
};

const showWithoutEpisodes: Show & { archived: boolean; episodes: Episode[] } = {
  ...testShow,
  archived: false,
  episodes: [],
};

vi.mock("react-router", async () => ({
  ...(await vi.importActual("react-router")),
  useNavigation: vi.fn<() => unknown>(),
  Form: ({ children }: { children: React.ReactNode }) => (
    <form>{children}</form>
  ),
}));

describe("ShowHeader", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useNavigation).mockReturnValue(
      createSubmittingNavigation(new FormData())
    );
  });

  it("renders show header", async () => {
    await render(
      <VisualTestContainer testid="show-header">
        <ShowHeader
          now={new Date()}
          show={show}
          watchedEpisodes={[]}
          ignoredEpisodes={[]}
          features={{ markAllAsWatched: true, archive: true }}
        />
      </VisualTestContainer>
    );

    await expect
      .element(page.getByText(/Watched 0 of 2 aired episodes/))
      .toBeInTheDocument();
    await expect
      .element(page.getByRole("heading", { name: show.name }))
      .toBeInTheDocument();
    await expect.element(page.getByText(show.summary)).toBeInTheDocument();

    const premieredDate = new Date("2022-01-01").toLocaleDateString();
    await expect
      .element(page.getByText(new RegExp(`Started:.*${premieredDate}`)))
      .toBeInTheDocument();

    await document.fonts.ready;

    const element = page.getByTestId("show-header");
    await expect.element(element).toBeInTheDocument();
    await expect(element).toMatchScreenshot("show-header");
    await expect.element(page.getByText(/Rating:.*8\.5/)).toBeInTheDocument();
    await expect
      .element(page.getByText("Mark all aired episodes as watched"))
      .toBeInTheDocument();
    await expect.element(page.getByText("Remove show")).toBeInTheDocument();
  });

  it("does not render a start date for a show without a premiere", async () => {
    await render(
      <ShowHeader
        now={new Date()}
        show={{ ...show, premiered: null }}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{
          markAllAsWatched: true,
          archive: true,
        }}
      />
    );

    await expect
      .element(page.getByRole("heading", { name: show.name }))
      .toBeInTheDocument();
    await expect.element(page.getByText("Started:")).not.toBeInTheDocument();
    await expect
      .element(page.getByText("Invalid Date"))
      .not.toBeInTheDocument();
  });

  it("renders a rating of 0 instead of a bare 0", async () => {
    await render(
      <ShowHeader
        now={new Date()}
        show={{ ...show, rating: 0 }}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{
          markAllAsWatched: true,
          archive: true,
        }}
      />
    );

    await expect.element(page.getByText(/Rating:\s*0/)).toBeInTheDocument();
  });

  it("renders watch count correctly", async () => {
    await render(
      <ShowHeader
        now={new Date()}
        show={show}
        watchedEpisodes={["1"]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect
      .element(page.getByText(/Watched 1 of 2 aired episodes/))
      .toBeInTheDocument();
  });

  it("does not render mark all button if no episodes", async () => {
    await render(
      <ShowHeader
        now={new Date()}
        show={showWithoutEpisodes}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect
      .element(page.getByText("Mark all aired episodes as watched"))
      .not.toBeInTheDocument();
  });

  it("does not render mark all button if all watched", async () => {
    await render(
      <ShowHeader
        now={new Date()}
        show={show}
        watchedEpisodes={["1", "2"]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect
      .element(page.getByText("Mark all aired episodes as watched"))
      .not.toBeInTheDocument();
  });

  it("does not render mark all button if all aired episodes are watched and others are upcoming", async () => {
    await render(
      <ShowHeader
        now={new Date("2010-01-01")}
        show={{
          ...show,
          episodes: [
            { ...testEpisode, airDate: new Date("2000-01-01") },
            { ...testEpisode2, airDate: new Date("2020-01-01") },
          ],
        }}
        watchedEpisodes={[testEpisode.id]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect
      .element(page.getByText("Mark all aired episodes as watched"))
      .not.toBeInTheDocument();
  });

  it("does not render mark all button if remaining aired episodes are ignored", async () => {
    await render(
      <ShowHeader
        now={new Date()}
        show={show}
        watchedEpisodes={[testEpisode.id]}
        ignoredEpisodes={[testEpisode2.id]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect
      .element(page.getByText("Mark all aired episodes as watched"))
      .not.toBeInTheDocument();
  });

  it("renders mark all button if an aired episode is neither watched nor ignored", async () => {
    await render(
      <ShowHeader
        now={new Date("2010-01-01")}
        show={{
          ...show,
          episodes: [
            { ...testEpisode, airDate: new Date("2000-01-01") },
            { ...testEpisode2, airDate: new Date("2020-01-01") },
          ],
        }}
        watchedEpisodes={[]}
        ignoredEpisodes={[testEpisode2.id]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect
      .element(page.getByText("Mark all aired episodes as watched"))
      .toBeInTheDocument();
  });

  it("renders archive button if not archived", async () => {
    const notArchivedShow = {
      ...show,
      archived: false,
    };

    await render(
      <ShowHeader
        now={new Date()}
        show={notArchivedShow}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect.element(page.getByText("Archive")).toBeInTheDocument();
  });

  it("renders unarchive button if not archived", async () => {
    const archivedShow = {
      ...show,
      archived: true,
    };

    await render(
      <ShowHeader
        now={new Date()}
        show={archivedShow}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect.element(page.getByText("Unarchive")).toBeInTheDocument();
  });

  it("renders spinner on mark all watched", async () => {
    vi.mocked(useNavigation).mockReturnValue(
      createSubmittingNavigation(createFormData({ intent: "MARK_ALL_WATCHED" }))
    );

    await render(
      <ShowHeader
        now={new Date()}
        show={show}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect.element(page.getByTestId("spinner")).toBeInTheDocument();
    const markAllButton = page.getByRole("button", {
      name: /Mark all aired episodes as watched/,
    });
    await expect.element(markAllButton).toBeDisabled();
    await expect.element(page.getByText(/Remove show/)).toBeInTheDocument();
  });

  it("renders spinner on remove show", async () => {
    vi.mocked(useNavigation).mockReturnValue(
      createSubmittingNavigation(createFormData({ intent: "DELETE_SHOW" }))
    );

    await render(
      <ShowHeader
        now={new Date()}
        show={show}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect.element(page.getByTestId("spinner")).toBeInTheDocument();
    await expect
      .element(page.getByText(/Mark all aired episodes as watched/))
      .toBeInTheDocument();
    const deleteButton = page.getByRole("button", { name: /Remove show/ });
    await expect.element(deleteButton).toBeDisabled();
  });

  it("renders spinner on archiving", async () => {
    vi.mocked(useNavigation).mockReturnValue(
      createSubmittingNavigation(createFormData({ intent: "ARCHIVE" }))
    );

    await render(
      <ShowHeader
        now={new Date()}
        show={show}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect.element(page.getByTestId("spinner")).toBeInTheDocument();
    const archiveButton = page.getByRole("button", { name: /Archive/ });
    await expect.element(archiveButton).toBeDisabled();
  });

  it("renders spinner on unarchiving", async () => {
    vi.mocked(useNavigation).mockReturnValue(
      createSubmittingNavigation(createFormData({ intent: "UNARCHIVE" }))
    );

    const archivedShow = { ...show, archived: true };

    await render(
      <ShowHeader
        now={new Date()}
        show={archivedShow}
        watchedEpisodes={[]}
        ignoredEpisodes={[]}
        features={{ markAllAsWatched: true, archive: true }}
      />
    );

    await expect.element(page.getByTestId("spinner")).toBeInTheDocument();
    const unarchiveButton = page.getByRole("button", { name: /Unarchive/ });
    await expect.element(unarchiveButton).toBeDisabled();
  });
});
