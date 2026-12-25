import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import {
  Form,
  data,
  useActionData,
  useLoaderData,
  useNavigation,
} from "react-router";

import {
  type CriteriaErrors,
  DEFAULT_MIN_VOTES,
  parseCriteria,
  parsePage,
  readCriteriaInput,
  readRememberedCriteria,
  rememberCriteria,
} from "../recommendation-criteria.server";
import { FLAGS, evaluateBoolean } from "../flags.server";
import {
  getRatedShowGenres,
  getRecommendations,
  hasRatedShows,
} from "../models/rated-show.server";
import ErrorAlert from "../components/error-alert";
import Pagination from "../components/pagination";
import ShowResult from "../components/show-result";
import Spinner from "../components/spinner";
import { addShowFromRequest } from "../add-show.server";
import { logInfo } from "../logger.server";
import { requireUserId } from "../session.server";

const ROUTE_PATH = "/tv/recommendations";

type Recommendations = Awaited<ReturnType<typeof getRecommendations>>;

type LoaderData = {
  features: { recommendations: boolean; addShow: boolean };
  input: { minRating: string; minVotes: string; genre: string };
  genres: string[];
  errors: CriteriaErrors;
  recommendations: Recommendations | null;
  ratingsAvailable: boolean;
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const userId = await requireUserId(request);
  const [recommendationsEnabled, addShowEnabled] = await Promise.all([
    evaluateBoolean(FLAGS.RECOMMENDATIONS, userId),
    evaluateBoolean(FLAGS.ADD_SHOW, userId),
  ]);

  const emptyData: LoaderData = {
    features: {
      recommendations: recommendationsEnabled,
      addShow: addShowEnabled,
    },
    input: { minRating: "", minVotes: `${DEFAULT_MIN_VOTES}`, genre: "" },
    genres: [],
    errors: {},
    recommendations: null,
    ratingsAvailable: true,
  };

  if (!recommendationsEnabled) {
    return data(emptyData);
  }

  const { searchParams } = new URL(request.url);
  const submittedInput = readCriteriaInput(searchParams);
  const genres = await getRatedShowGenres();
  const { criteria: parsedCriteria, errors } = submittedInput
    ? parseCriteria(submittedInput)
    : { criteria: await readRememberedCriteria(request), errors: {} };

  if (!parsedCriteria) {
    return data({
      ...emptyData,
      genres,
      input: submittedInput ?? emptyData.input,
      errors,
    });
  }

  const criteria = {
    ...parsedCriteria,
    genre: genres.includes(parsedCriteria.genre) ? parsedCriteria.genre : "",
  };

  const recommendations = await getRecommendations({
    userId,
    ...criteria,
    page: parsePage(searchParams),
  });

  logInfo("Recommendations loaded", {
    ...criteria,
    page: recommendations.page,
    total: recommendations.total,
  });

  return data(
    {
      ...emptyData,
      genres,
      input: {
        minRating: `${criteria.minRating}`,
        minVotes: `${criteria.minVotes}`,
        genre: criteria.genre,
      },
      recommendations,
      ratingsAvailable: recommendations.total > 0 || (await hasRatedShows()),
    },
    submittedInput
      ? { headers: { "Set-Cookie": await rememberCriteria(criteria) } }
      : undefined
  );
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const userId = await requireUserId(request);
  const [recommendationsEnabled, addShowEnabled] = await Promise.all([
    evaluateBoolean(FLAGS.RECOMMENDATIONS, userId),
    evaluateBoolean(FLAGS.ADD_SHOW, userId),
  ]);

  if (!recommendationsEnabled || !addShowEnabled) {
    return data(
      { error: "ADDING_SHOW_DISABLED", showId: undefined },
      { status: 403 }
    );
  }

  const { error, showId, status } = await addShowFromRequest(request, userId);

  return data({ error, showId }, { status });
};

function AddingShowError() {
  return (
    <div className="mt-6" role="alert">
      <ErrorAlert
        title="Adding show failed"
        message="There was an error while adding the show. Please try again. Sorry for the inconvenience!"
      />
    </div>
  );
}

function Results({
  recommendations,
  input,
  addShowEnabled,
}: {
  recommendations: Recommendations;
  input: LoaderData["input"];
  addShowEnabled: boolean;
}) {
  const actionData = useActionData<typeof action>();
  const { shows, total, page, totalPages } = recommendations;
  const failedShowId = actionData?.error ? actionData.showId : undefined;
  const isFailedShowListed = shows.some(
    ({ mazeId }) => `${mazeId}` === failedShowId
  );
  const getPageUrl = (targetPage: number) =>
    `${ROUTE_PATH}?${new URLSearchParams({ ...input, page: `${targetPage}` })}`;

  return (
    <>
      <p className="mt-3">
        {total.toLocaleString("en")} {input.genre && `${input.genre} `}
        {total === 1 ? "show" : "shows"} rated {input.minRating} or higher
      </p>
      <output className="block">
        {actionData?.showId && !actionData.error && "Show added to your list."}
      </output>
      {actionData?.error && !isFailedShowListed && <AddingShowError />}
      <Pagination
        page={page}
        totalPages={totalPages}
        label="Recommendation pages, top"
        getPageUrl={getPageUrl}
      />
      {shows.map((show) => (
        <div key={show.mazeId}>
          {`${show.mazeId}` === failedShowId && <AddingShowError />}
          <ShowResult
            show={show}
            features={{ addShow: addShowEnabled }}
            preventScrollReset
          />
        </div>
      ))}
      <Pagination
        page={page}
        totalPages={totalPages}
        label="Recommendation pages, bottom"
        getPageUrl={getPageUrl}
      />
    </>
  );
}

export default function TVRecommendations() {
  const { features, input, genres, errors, recommendations, ratingsAvailable } =
    useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const isSearching =
    navigation.state !== "idle" &&
    navigation.formMethod !== "POST" &&
    navigation.location.pathname === ROUTE_PATH;

  if (!features.recommendations) {
    return (
      <>
        <h1 className="font-title text-4xl sm:text-5xl">Recommendations</h1>
        <p className="mt-4">This feature is currently disabled.</p>
      </>
    );
  }

  return (
    <>
      <h1 className="font-title text-4xl sm:text-5xl">Recommendations</h1>
      <p className="mt-4">
        Find well-rated TV shows you have not added yet. Enter the lowest IMDb
        rating you are interested in, and we list all shows with that rating or
        higher, best rated first. The minimum number of votes hides shows that
        only a few people have rated. You can also pick a genre. Ratings are
        updated once a day.
      </p>

      <Form
        key={`${input.minRating}-${input.minVotes}-${input.genre}`}
        className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-start"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="minRating">Minimum IMDb rating</label>
          <input
            id="minRating"
            name="minRating"
            type="number"
            min="0"
            max="10"
            step="0.1"
            required
            placeholder="8.5"
            defaultValue={input.minRating}
            aria-invalid={errors.minRating ? true : undefined}
            aria-describedby={errors.minRating ? "minRating-error" : undefined}
            className="rounded-md border-2 border-mk px-3 text-lg leading-loose"
          />
          {errors.minRating && (
            <p id="minRating-error" className="text-mkerror">
              {errors.minRating}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="minVotes">Minimum number of votes</label>
          <input
            id="minVotes"
            name="minVotes"
            type="number"
            min="0"
            step="1"
            required
            defaultValue={input.minVotes}
            aria-invalid={errors.minVotes ? true : undefined}
            aria-describedby={errors.minVotes ? "minVotes-error" : undefined}
            className="rounded-md border-2 border-mk px-3 text-lg leading-loose"
          />
          {errors.minVotes && (
            <p id="minVotes-error" className="text-mkerror">
              {errors.minVotes}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="genre">Genre (optional)</label>
          <select
            id="genre"
            name="genre"
            defaultValue={input.genre}
            className="h-10 rounded-md border-2 border-mk bg-white px-3 text-lg"
          >
            <option value="">All genres</option>
            {genres.map((genre) => (
              <option key={genre} value={genre}>
                {genre}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={isSearching}
          className="rounded bg-mk px-4 py-2 text-white hover:bg-mk-tertiary active:bg-mk-tertiary sm:mt-7"
        >
          {isSearching ? "Searching..." : "Find shows"}
        </button>
      </Form>

      <h2 className="mt-9 font-title text-3xl">Results</h2>
      <p className="text-sm text-mk-text">
        Information courtesy of{" "}
        <a href="https://www.imdb.com" target="_blank" rel="noreferrer">
          IMDb
        </a>
        . Show details are provided by{" "}
        <a href="https://www.tvmaze.com/" target="_blank" rel="noreferrer">
          tvmaze
        </a>
        .
      </p>

      {isSearching && (
        <div className="mt-4">
          <Spinner />
        </div>
      )}
      {!isSearching && !recommendations && (
        <p className="mt-3">Enter a rating to find shows.</p>
      )}
      {!isSearching && recommendations && !ratingsAvailable && (
        <p className="mt-3">
          The IMDb ratings have not been loaded yet. Please try again later.
        </p>
      )}
      {!isSearching && recommendations?.total === 0 && ratingsAvailable && (
        <p className="mt-3">
          No shows found. Try a lower rating
          {input.genre ? ", fewer votes or another genre" : " or fewer votes"}.
        </p>
      )}
      {!isSearching && recommendations && recommendations.total > 0 && (
        <Results
          recommendations={recommendations}
          input={input}
          addShowEnabled={features.addShow}
        />
      )}
    </>
  );
}
