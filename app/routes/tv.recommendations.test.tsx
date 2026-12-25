import "@testing-library/jest-dom";
import userEvent from "@testing-library/user-event";

import type {
  getRatedShowGenres as GetRatedShowGenres,
  getRecommendations as GetRecommendations,
  hasRatedShows as HasRatedShows,
} from "../models/rated-show.server";
import type { AddShowResult } from "../add-show.server";
import { createFormData } from "../test-utils";

vi.unmock("react-router");
vi.mock("../db.server");
vi.mock("../flags.server");
vi.mock("../models/user.server", () => ({
  getUserById: vi.fn<() => Promise<unknown>>(),
}));
vi.mock("../session.server", async () => ({
  ...(await vi.importActual("../session.server")),
  requireUserId: vi.fn<() => Promise<string>>(async () => "123"),
}));
vi.mock("../models/rated-show.server", () => ({
  getRatedShowGenres: vi.fn<typeof GetRatedShowGenres>(),
  getRecommendations: vi.fn<typeof GetRecommendations>(),
  hasRatedShows: vi.fn<typeof HasRatedShows>(),
}));
vi.mock("../add-show.server", () => ({
  addShowFromRequest: vi.fn<() => Promise<AddShowResult>>(),
}));

vi.resetModules();

const { RouterContextProvider, RouterProvider, createMemoryRouter } =
  await import("react-router");
const { cleanup, render, screen } = await import("@testing-library/react");
const { FLAGS, evaluateBoolean } = await import("../flags.server");
const { getRatedShowGenres, getRecommendations, hasRatedShows } =
  await import("../models/rated-show.server");
const { addShowFromRequest } = await import("../add-show.server");
const {
  default: TVRecommendations,
  action,
  loader,
} = await import("./tv.recommendations");

const PATH = "/tv/recommendations";

const createShow = (mazeId: number, name: string) => ({
  mazeId,
  name,
  premiered: null,
  ended: null,
  rating: null,
  imageUrl: null,
  summary: "",
  imdb: { id: `tt${mazeId}`, rating: 9.5, votes: 2000 },
});

const FOUND = {
  shows: [createShow(169, "Breaking Bad"), createShow(179, "The Wire")],
  total: 250,
  totalPages: 3,
  page: 2,
};

const createArgs = (request: Request) => ({
  request,
  context: new RouterContextProvider(),
  url: new URL(request.url),
  pattern: "",
  params: {},
});

const callLoader = (query = "", headers: HeadersInit = {}) =>
  loader(
    createArgs(new Request(`http://localhost${PATH}${query}`, { headers }))
  );

const callAction = () =>
  action(
    createArgs(
      new Request(`http://localhost${PATH}`, {
        method: "POST",
        body: createFormData({ showId: "169" }),
      })
    )
  );

const renderRoute = (query = "") => {
  const router = createMemoryRouter(
    [{ path: PATH, element: <TVRecommendations />, loader, action }],
    { initialEntries: [`${PATH}${query}`] }
  );
  render(<RouterProvider router={router} />);
  return router;
};

describe("TV Recommendations Route", () => {
  afterEach(() => {
    cleanup();
  });

  afterAll(() => {
    vi.resetModules();
  });

  beforeEach(() => {
    vi.mocked(evaluateBoolean).mockResolvedValue(true);
    vi.mocked(getRecommendations).mockResolvedValue(FOUND);
    vi.mocked(hasRatedShows).mockResolvedValue(true);
    vi.mocked(getRatedShowGenres).mockResolvedValue(["Crime", "Drama"]);
  });

  describe("loader", () => {
    it("does not search without criteria", async () => {
      const { data } = await callLoader();

      expect(getRecommendations).not.toHaveBeenCalled();
      expect(data.recommendations).toBeNull();
      expect(data.input).toEqual({
        minRating: "",
        minVotes: "1000",
        genre: "",
      });
    });

    it("searches with the submitted criteria and page", async () => {
      const { data } = await callLoader(
        "?minRating=8.5&minVotes=50&genre=Drama&page=2"
      );

      expect(getRecommendations).toHaveBeenCalledWith({
        userId: "123",
        minRating: 8.5,
        minVotes: 50,
        genre: "Drama",
        page: 2,
      });
      expect(data.recommendations).toEqual(FOUND);
    });

    it("shows all genres if the genre is unknown", async () => {
      const { data } = await callLoader(
        "?minRating=8.5&minVotes=50&genre=Unknown"
      );

      expect(getRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({ genre: "" })
      );
      expect(data.input.genre).toBe("");
    });

    it("repeats the last search without parameters", async () => {
      const { init } = await callLoader(
        "?minRating=8.5&minVotes=50&genre=Drama"
      );
      const setCookie = new Headers(init?.headers).get("Set-Cookie") ?? "";
      vi.mocked(getRecommendations).mockClear();

      const { data } = await callLoader("", {
        Cookie: setCookie.split(";")[0],
      });

      expect(getRecommendations).toHaveBeenCalledWith({
        userId: "123",
        minRating: 8.5,
        minVotes: 50,
        genre: "Drama",
        page: 1,
      });
      expect(data.input).toEqual({
        minRating: "8.5",
        minVotes: "50",
        genre: "Drama",
      });
    });

    it("returns errors for invalid criteria without remembering them", async () => {
      const { data, init } = await callLoader("?minRating=11&minVotes=50");

      expect(getRecommendations).not.toHaveBeenCalled();
      expect(data.errors.minRating).toBeDefined();
      expect(data.input).toEqual({
        minRating: "11",
        minVotes: "50",
        genre: "",
      });
      expect(init).toBeNull();
    });

    it("does not search with the feature disabled", async () => {
      vi.mocked(evaluateBoolean).mockImplementation(
        async (flag) => flag !== FLAGS.RECOMMENDATIONS
      );

      const { data } = await callLoader("?minRating=8.5&minVotes=50");

      expect(getRecommendations).not.toHaveBeenCalled();
      expect(data.features.recommendations).toBe(false);
    });
  });

  describe("action", () => {
    it("adds the show", async () => {
      vi.mocked(addShowFromRequest).mockResolvedValue({
        showId: "169",
        status: 200,
      });

      const { data } = await callAction();

      expect(addShowFromRequest).toHaveBeenCalledWith(
        expect.any(Request),
        "123"
      );
      expect(data).toEqual({ showId: "169", error: undefined });
    });

    it.each([[FLAGS.RECOMMENDATIONS], [FLAGS.ADD_SHOW]])(
      "does not add the show with %s disabled",
      async (disabledFlag) => {
        vi.mocked(evaluateBoolean).mockImplementation(
          async (flag) => flag !== disabledFlag
        );

        const { data, init } = await callAction();

        expect(addShowFromRequest).not.toHaveBeenCalled();
        expect(data.error).toBe("ADDING_SHOW_DISABLED");
        expect(init?.status).toBe(403);
      }
    );
  });

  describe("page", () => {
    it("asks for a rating before the first search", async () => {
      renderRoute();

      expect(
        await screen.findByText("Enter a rating to find shows.")
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Minimum number of votes")).toHaveValue(
        1000
      );
    });

    it("searches for the entered rating", async () => {
      const router = renderRoute();
      await userEvent.type(
        await screen.findByLabelText("Minimum IMDb rating"),
        "9"
      );
      await userEvent.click(screen.getByRole("button", { name: "Find shows" }));

      expect(await screen.findByText("Breaking Bad")).toBeInTheDocument();
      expect(router.state.location.search).toBe(
        "?minRating=9&minVotes=1000&genre="
      );
    });

    it("filters by the chosen genre", async () => {
      const router = renderRoute("?minRating=9&minVotes=50");
      const genreSelect = await screen.findByLabelText("Genre (optional)");
      expect(genreSelect).toHaveDisplayValue("All genres");

      await userEvent.selectOptions(genreSelect, "Drama");
      await userEvent.click(screen.getByRole("button", { name: "Find shows" }));

      expect(
        await screen.findByText("250 Drama shows rated 9 or higher")
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Genre (optional)")).toHaveValue("Drama");
      expect(router.state.location.search).toBe(
        "?minRating=9&minVotes=50&genre=Drama"
      );
    });

    it("keeps the criteria in the page links", async () => {
      renderRoute("?minRating=9&minVotes=50&genre=Drama&page=2");

      expect(
        await screen.findByText("250 Drama shows rated 9 or higher")
      ).toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: "Next" })[0]).toHaveAttribute(
        "href",
        `${PATH}?minRating=9&minVotes=50&genre=Drama&page=3`
      );
    });

    it("stays on the current page after adding a show", async () => {
      vi.mocked(addShowFromRequest).mockResolvedValue({
        showId: "169",
        status: 200,
      });
      const router = renderRoute("?minRating=9&minVotes=50&page=2");
      const [addButton] = await screen.findAllByRole("button", {
        name: "Add Show",
      });
      vi.mocked(getRecommendations).mockResolvedValue({
        ...FOUND,
        shows: [FOUND.shows[1]],
      });

      await userEvent.click(addButton);

      expect(
        await screen.findByText("Show added to your list.")
      ).toBeInTheDocument();
      expect(screen.queryByText("Breaking Bad")).not.toBeInTheDocument();
      expect(router.state.location.search).toContain("page=2");
    });

    it("shows an error next to the show that could not be added", async () => {
      vi.mocked(addShowFromRequest).mockResolvedValue({
        error: "ADDING_SHOW_FAILED",
        showId: "179",
        status: 500,
      });
      renderRoute("?minRating=9&minVotes=50");

      await userEvent.click(
        (await screen.findAllByRole("button", { name: "Add Show" }))[1]
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Adding show failed");
      expect(alert.parentElement).toHaveTextContent("The Wire");
      expect(alert.parentElement).not.toHaveTextContent("Breaking Bad");
    });

    it.each([
      [true, /No shows found/],
      [false, /ratings have not been loaded yet/],
    ])(
      "explains an empty result with ratings available: %s",
      async (ratingsAvailable, message) => {
        vi.mocked(hasRatedShows).mockResolvedValue(ratingsAvailable);
        vi.mocked(getRecommendations).mockResolvedValue({
          shows: [],
          total: 0,
          totalPages: 1,
          page: 1,
        });

        renderRoute("?minRating=9&minVotes=50");

        expect(await screen.findByText(message)).toBeInTheDocument();
      }
    );

    it("shows field errors", async () => {
      renderRoute("?minRating=11&minVotes=x");

      expect(await screen.findByLabelText("Minimum IMDb rating")).toBeInvalid();
      expect(
        screen.getByText("Enter a whole number of votes, 0 or more")
      ).toBeInTheDocument();
    });

    it("tells when the feature is disabled", async () => {
      vi.mocked(evaluateBoolean).mockResolvedValue(false);

      renderRoute();

      expect(
        await screen.findByText("This feature is currently disabled.")
      ).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });
});
