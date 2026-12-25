import "@testing-library/jest-dom";
import * as React from "react";
import {
  RouterContextProvider,
  useActionData,
  useLoaderData,
} from "react-router";
import { render, screen } from "@testing-library/react";
import type { Navigation } from "react-router";

import type { TVMazeSearchResult, TVMazeShowResponse } from "../types/tvmaze";
import TVShow, { loader } from "./tv.$show";
import { testEpisode, testShow } from "../test-utils";
import type { User } from "../models/user.server";
import { evaluateBoolean } from "../flags.server";
import { getShowById } from "../models/show.server";

vi.mock("react-router", async () => ({
  ...(await vi.importActual("react-router")),
  useCatch: vi.fn<() => unknown>().mockReturnValue({ status: 404 }),
  useNavigation: vi.fn<() => Navigation>().mockReturnValue({} as Navigation),
  useActionData: vi.fn<() => unknown>(),
  useLoaderData: vi.fn<() => unknown>().mockReturnValue({}),
  useSearchParams: vi.fn<() => unknown>(),
  Form: ({ children }: { children: React.ReactNode }) => (
    <form>{children}</form>
  ),
}));

vi.mock("../components/episode-list", async () => ({
  ...(await vi.importActual("../components/episode-list")),
  default: () => <p>EpisodeList</p>,
}));

vi.mock("../models/maze.server", () => ({
  fetchSearchResults: vi.fn<() => Promise<TVMazeSearchResult[]>>(),
  fetchShowWithEmbededEpisodes: vi.fn<() => Promise<TVMazeShowResponse>>(),
}));

vi.mock("../models/show.server", () => ({
  getShowById: vi.fn<() => Promise<unknown>>(),
  removeShowFromUser: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../db.server");
vi.mock("../flags.server");
vi.mock("../models/user.server", () => ({
  getUserById: vi.fn<() => Promise<User | null>>(),
}));

vi.mock("../session.server", async () => ({
  ...(await vi.importActual("../session.server")),
  requireUserId: vi.fn<() => Promise<string>>().mockResolvedValue("123"),
}));

describe("TVShow Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useLoaderData<typeof loader>).mockReturnValue({
      show: {
        ...testShow,
        episodes: [testEpisode],
        archived: false,
      },
      watchedEpisodes: [],
      ignoredEpisodes: [],
      now: new Date(),
      features: {
        markAllAsWatched: true,
        archive: true,
      },
    });

    vi.mocked(useActionData).mockReturnValue({
      error: "",
    });
  });

  it("renders detail page", () => {
    render(<TVShow />);

    expect(screen.getByText("Test Show")).toBeInTheDocument();
    expect(screen.getByText("Episodes")).toBeInTheDocument();
    expect(screen.getByText("EpisodeList")).toBeInTheDocument();
  });

  it("renders detail page with mark all as watched button", () => {
    render(<TVShow />);

    expect(
      screen.getByText("Mark all aired episodes as watched")
    ).toBeInTheDocument();
  });

  it("renders detail page without mark all as watched button", () => {
    vi.mocked(useLoaderData<typeof loader>).mockReturnValue({
      show: {
        ...testShow,
        episodes: [testEpisode],
        archived: false,
      },
      watchedEpisodes: [],
      ignoredEpisodes: [],
      now: new Date(),
      features: {
        markAllAsWatched: false,
        archive: true,
      },
    });

    render(<TVShow />);

    expect(
      screen.queryByText("Mark all aired episodes as watched")
    ).not.toBeInTheDocument();
  });

  it("renders detail page with Archive button", () => {
    render(<TVShow />);

    expect(screen.getByText("Archive")).toBeInTheDocument();
  });

  it("renders detail page without Archive button", () => {
    vi.mocked(useLoaderData<typeof loader>).mockReturnValue({
      show: {
        ...testShow,
        episodes: [testEpisode],
        archived: false,
      },
      watchedEpisodes: [],
      ignoredEpisodes: [],
      now: new Date(),
      features: {
        markAllAsWatched: true,
        archive: false,
      },
    });

    render(<TVShow />);

    expect(screen.queryByText("Archive")).not.toBeInTheDocument();
  });

  it("renders error if marking episode as watched failed", () => {
    vi.mocked(useActionData).mockReturnValue({
      error: "MARKING_EPISODE_FAILED",
    });

    render(<TVShow />);

    expect(
      screen.getByText("Marking episode as watched failed")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /There was an error while marking the episode as watched/
      )
    ).toBeInTheDocument();
  });

  it("renders error if marking episode as unwatched failed", () => {
    vi.mocked(useActionData).mockReturnValue({
      error: "MARKING_EPISODE_UNWATCHED_FAILED",
    });

    render(<TVShow />);

    expect(
      screen.getByText("Marking episode as unwatched failed")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /There was an error while marking the episode as unwatched/
      )
    ).toBeInTheDocument();
  });

  it("renders error if marking all episodes failed", () => {
    vi.mocked(useActionData).mockReturnValue({
      error: "MARKING_ALL_EPISODES_FAILED",
    });

    render(<TVShow />);

    expect(
      screen.getByText("Marking all as watched failed")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /There was an error while marking all episodes as watched/
      )
    ).toBeInTheDocument();
  });

  it("renders error if removing show failed", () => {
    vi.mocked(useActionData).mockReturnValue({
      error: "REMOVE_SHOW_FAILED",
    });

    render(<TVShow />);

    expect(screen.getByText("Removing show failed")).toBeInTheDocument();
    expect(
      screen.getByText(/There was an error while removing the show/)
    ).toBeInTheDocument();
  });

  it("renders error if archiving show failed", () => {
    vi.mocked(useActionData).mockReturnValue({
      error: "ARCHIVE_SHOW_FAILED",
    });

    render(<TVShow />);

    expect(screen.getByText("Archiving show failed")).toBeInTheDocument();
    expect(
      screen.getByText(/There was an error while archiving the show/)
    ).toBeInTheDocument();
  });

  it("renders error if unarchiving show failed", () => {
    vi.mocked(useActionData).mockReturnValue({
      error: "UNARCHIVE_SHOW_FAILED",
    });

    render(<TVShow />);

    expect(screen.getByText("Unarchiving show failed")).toBeInTheDocument();
    expect(
      screen.getByText(/There was an error while unarchiving the show/)
    ).toBeInTheDocument();
  });

  it("renders error if ignoring episode failed", () => {
    vi.mocked(useActionData).mockReturnValue({
      error: "MARKING_EPISODE_IGNORED_FAILED",
    });

    render(<TVShow />);

    expect(screen.getByText("Ignoring episode failed")).toBeInTheDocument();
    expect(
      screen.getByText(/There was an error while ignoring the episode/)
    ).toBeInTheDocument();
  });

  it("renders error if unignoring episode failed", () => {
    vi.mocked(useActionData).mockReturnValue({
      error: "MARKING_EPISODE_UNIGNORED_FAILED",
    });

    render(<TVShow />);

    expect(screen.getByText("Unignoring episode failed")).toBeInTheDocument();
    expect(
      screen.getByText(/There was an error while unignoring the episode/)
    ).toBeInTheDocument();
  });

  it("renders no error if the action succeeded", () => {
    render(<TVShow />);

    expect(screen.queryByText(/There was an error/)).not.toBeInTheDocument();
  });

  describe("loader", () => {
    const loadShow = () =>
      loader({
        request: new Request("http://localhost:8080/tv/1"),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: { show: "1" },
      });

    const showResult = {
      show: { ...testShow, episodes: [testEpisode], archived: false },
      watchedEpisodes: [],
      ignoredEpisodes: [],
    };

    it("evaluates flags while the show is loading", async () => {
      let resolveShow: (result: typeof showResult) => void = () => {};
      vi.mocked(getShowById).mockReturnValue(
        new Promise((resolve) => {
          resolveShow = resolve;
        })
      );
      vi.mocked(evaluateBoolean).mockImplementation((flag) =>
        Promise.resolve(flag === "mark-all-as-watched")
      );

      const resultPromise = loadShow();

      await vi.waitFor(() => {
        expect(getShowById).toHaveBeenCalledWith("1", "123");
        expect(evaluateBoolean).toHaveBeenCalledTimes(2);
      });

      resolveShow(showResult);

      expect(await resultPromise).toMatchObject({
        ...showResult,
        features: { markAllAsWatched: true, archive: false },
      });
    });

    it("throws a 404 if the show does not exist", async () => {
      vi.mocked(getShowById).mockResolvedValue({});
      vi.mocked(evaluateBoolean).mockResolvedValue(true);

      await expect(loadShow()).rejects.toMatchObject({ status: 404 });
    });
  });
});
