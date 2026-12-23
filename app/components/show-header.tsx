import { Form, useNavigation } from "react-router";

import type { Episode, Show } from "../generated/prisma/browser";

interface Props {
  show: Pick<
    Show,
    | "id"
    | "name"
    | "mazeId"
    | "premiered"
    | "ended"
    | "rating"
    | "imageUrl"
    | "summary"
  > & {
    archived: boolean;
    episodes: Pick<
      Episode,
      "id" | "name" | "season" | "number" | "airDate" | "runtime" | "imageUrl"
    >[];
  };
  watchedEpisodes: Episode["id"][];
  ignoredEpisodes: Episode["id"][];
  features: {
    markAllAsWatched: boolean;
    archive: boolean;
  };
  now: Date;
}

function InlineSpinner() {
  return (
    <output
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-t-current border-gray-300/50"
      aria-label="Loading"
      data-testid="spinner"
    />
  );
}

export default function ShowHeader({
  show,
  watchedEpisodes,
  ignoredEpisodes,
  features,
  now,
}: Props) {
  const navigation = useNavigation();
  const submissionIntent = navigation?.formData?.get("intent");
  const pastEpisodes = show.episodes?.filter(
    (episode) => new Date(episode.airDate) < now
  );
  const totalAiredEpisodes = pastEpisodes?.length || 0;
  const handledEpisodeIds = new Set([...watchedEpisodes, ...ignoredEpisodes]);
  const hasUnhandledAiredEpisodes =
    pastEpisodes?.some((episode) => !handledEpisodeIds.has(episode.id)) ??
    false;

  return (
    <div className="mt-8 flex flex-col md:flex-row">
      <div className="flex flex-col">
        {show.imageUrl && (
          <img
            className="mb-4 min-w-[250px] max-w-[250px] md:mb-0 md:flex-none"
            src={show.imageUrl}
            alt=""
          />
        )}
        <p className="mb-4 md:mt-4 md:text-center">
          Watched {watchedEpisodes.length} of {totalAiredEpisodes} aired
          episodes
        </p>
      </div>
      <div className="flex flex-col">
        <div className={`flex flex-col pl-0 pr-10 md:pl-4`}>
          <h2 className="font-title text-3xl">{show.name}</h2>
          <p>{show.summary}</p>
        </div>
        <div className={`flex flex-col py-5 pl-0 pr-10 md:pl-4`}>
          {show.premiered && (
            <p>
              <strong>Started:</strong>{" "}
              {new Date(show.premiered).toLocaleDateString()}
            </p>
          )}
          {show.ended && (
            <p>
              <strong>Ended:</strong>{" "}
              {new Date(show.ended).toLocaleDateString()}
            </p>
          )}
          {show.rating !== null && (
            <p>
              <strong>Rating:</strong> {show.rating}
            </p>
          )}
          {features.markAllAsWatched && hasUnhandledAiredEpisodes && (
            <Form method="post">
              <input type="hidden" name="intent" value="MARK_ALL_WATCHED" />
              <input type="hidden" name="showId" value={show.id} />
              <button
                type="submit"
                disabled={!!navigation.formData}
                className="mt-4 flex items-center gap-2 rounded bg-mk px-4 py-2 text-white hover:bg-mk-tertiary active:bg-mk-tertiary disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submissionIntent === "MARK_ALL_WATCHED" ? (
                  <InlineSpinner />
                ) : null}
                Mark all aired episodes as watched
              </button>
            </Form>
          )}
          {features.archive && !show.archived && (
            <Form method="post">
              <input type="hidden" name="intent" value="ARCHIVE" />
              <input type="hidden" name="showId" value={show.id} />
              <button
                type="submit"
                disabled={!!navigation.formData}
                className="mt-4 flex items-center gap-2 rounded bg-mk px-4 py-2 text-white hover:bg-mk-tertiary active:bg-mk-tertiary disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submissionIntent === "ARCHIVE" ? <InlineSpinner /> : null}
                Archive
              </button>
            </Form>
          )}
          {show.archived && (
            <Form method="post">
              <input type="hidden" name="intent" value="UNARCHIVE" />
              <input type="hidden" name="showId" value={show.id} />
              <button
                type="submit"
                disabled={!!navigation.formData}
                className="mt-4 flex items-center gap-2 rounded bg-mk px-4 py-2 text-white hover:bg-mk-tertiary active:bg-mk-tertiary disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submissionIntent === "UNARCHIVE" ? <InlineSpinner /> : null}
                Unarchive
              </button>
            </Form>
          )}
          <Form method="post">
            <input type="hidden" name="intent" value="DELETE_SHOW" />
            <input type="hidden" name="showId" value={show.id} />
            <button
              type="submit"
              disabled={!!navigation.formData}
              className="mt-4 flex items-center gap-2 rounded bg-mkerror px-4 py-2 text-black hover:bg-mkerror-muted active:bg-mkerror-muted disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submissionIntent === "DELETE_SHOW" ? <InlineSpinner /> : null}
              Remove show
            </button>
          </Form>
        </div>
      </div>
    </div>
  );
}
