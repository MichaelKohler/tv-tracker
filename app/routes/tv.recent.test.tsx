import {
  RouterContextProvider,
  RouterProvider,
  createMemoryRouter,
} from "react-router";
import { render, screen, waitFor } from "@testing-library/react";

import "@testing-library/jest-dom";
import type { Episode, Show } from "../generated/prisma/browser";

import TVRecent, { loader } from "./tv.recent";
import type { User } from "../models/user.server";
import { evaluateBoolean } from "../flags.server";
import { getRecentlyWatchedEpisodes } from "../models/episode.server";

vi.mock("../flags.server");

vi.mock("../db.server");
vi.mock("../models/user.server", () => ({
  getUserById: vi.fn<() => Promise<User | null>>(),
}));
vi.mock("../models/episode.server", () => ({
  getRecentlyWatchedEpisodes: vi.fn<() => Promise<unknown[]>>(),
}));

vi.mock("../session.server", async () => ({
  ...(await vi.importActual("../session.server")),
  requireUserId: vi.fn<() => Promise<string>>().mockResolvedValue("123"),
}));

vi.mock("../components/upcoming-episodes-list", async () => ({
  ...(await vi.importActual("../components/upcoming-episodes-list")),
  default: ({
    episodes,
  }: {
    episodes: Record<string, { episodes: (Episode & { show: Show })[] }>;
  }) => (
    <div>
      {Object.values(episodes).map((month) => (
        <div key={month.episodes[0].id}>{month.episodes[0].name}</div>
      ))}
    </div>
  ),
}));

const MOCK_DATE = new Date("2024-01-01");

const mockShow: Show = {
  id: "1",
  name: "Test Show",
  mazeId: "1",
  premiered: MOCK_DATE,
  ended: null,
  imageUrl: "",
  summary: "",
  rating: null,
  createdAt: MOCK_DATE,
  updatedAt: MOCK_DATE,
};

const mockEpisodes: (Episode & { show: Show; date: Date })[] = [
  {
    id: "1",
    name: "Test Episode 1",
    season: 1,
    number: 1,
    airDate: MOCK_DATE,
    runtime: 60,
    imageUrl: "",
    summary: "",
    showId: "1",
    mazeId: "1",
    createdAt: MOCK_DATE,
    updatedAt: MOCK_DATE,
    show: mockShow,
    date: MOCK_DATE,
  },
];

const renderComponent = (loaderFn: typeof loader) => {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: <TVRecent />,
        loader: loaderFn,
        ErrorBoundary: () => <div>Error</div>,
        HydrateFallback: () => <div>Loading...</div>,
      },
    ],
    { initialEntries: ["/"] }
  );

  return render(<RouterProvider router={router} />);
};

describe("TVRecent", () => {
  beforeEach(() => {
    vi.mocked(evaluateBoolean).mockResolvedValue(true);
    vi.mocked(getRecentlyWatchedEpisodes).mockResolvedValue(mockEpisodes);
  });

  it("renders recently watched page with episodes", async () => {
    renderComponent(loader);
    await waitFor(() => {
      expect(screen.getByText("Recently watched")).toBeInTheDocument();
      expect(screen.getByText("Test Episode 1")).toBeInTheDocument();
    });
  });

  it('renders "no recently watched episodes" message when there are no episodes', async () => {
    vi.mocked(getRecentlyWatchedEpisodes).mockResolvedValue([]);
    renderComponent(loader);
    await waitFor(() => {
      expect(
        screen.getByText("There are no recently watched episodes.")
      ).toBeInTheDocument();
    });
  });

  it("renders unavailable message when feature is disabled", async () => {
    vi.mocked(evaluateBoolean).mockResolvedValue(false);
    renderComponent(loader);
    await waitFor(() => {
      expect(
        screen.getByText(
          "The overview of recently watched episodes is currently unavailable. Please try again later."
        )
      ).toBeInTheDocument();
    });
  });

  describe("loader", () => {
    it("should return recently watched episodes when feature is enabled", async () => {
      const result = await loader({
        request: new Request("http://localhost:8080/tv/recent"),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect(result.features.recentlyWatchedRoute).toBe(true);
      expect(Object.keys(result.episodes)).toStrictEqual(["January 2024"]);
      expect(result.episodes["January 2024"].episodes[0].name).toBe(
        "Test Episode 1"
      );
      expect(getRecentlyWatchedEpisodes).toHaveBeenCalledWith("123");
    });

    it("should count every episode of a month and group by UTC month", async () => {
      const lateJanuary = new Date("2024-01-31T23:30:00Z");
      const manyEpisodes = Array.from({ length: 250 }, (_, index) => ({
        ...mockEpisodes[0],
        id: String(index),
        date: lateJanuary,
      }));
      vi.mocked(getRecentlyWatchedEpisodes).mockResolvedValue(manyEpisodes);

      const result = await loader({
        request: new Request("http://localhost:8080/tv/recent"),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect(Object.keys(result.episodes)).toStrictEqual(["January 2024"]);
      expect(result.episodes["January 2024"].episodeCount).toBe(250);
      expect(result.episodes["January 2024"].totalRuntime).toBe(250 * 60);
    });

    it("should return empty episodes when feature is disabled", async () => {
      vi.mocked(evaluateBoolean).mockResolvedValue(false);

      const result = await loader({
        request: new Request("http://localhost:8080/tv/recent"),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect(result.features.recentlyWatchedRoute).toBe(false);
      expect(Object.keys(result.episodes).length).toBe(0);
    });
  });
});
