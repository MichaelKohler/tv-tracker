import { Form, useNavigation } from "react-router";

import { IMDB_TITLE_PREFIX } from "../constants";
import type { SearchResultShow } from "../types/show";

import Spinner from "./spinner";

interface Props {
  show: SearchResultShow;
  features?: {
    addShow: boolean;
  };
  preventScrollReset?: boolean;
}

export default function ShowResult({
  show,
  features,
  preventScrollReset = false,
}: Props) {
  const navigation = useNavigation();
  const isAddingShow = navigation?.formData?.get("intent") === "add-show";
  const addingShowId = navigation?.formData?.get("showId");

  return (
    <div className="my-3 rounded-lg border-2 border-mklight-300 bg-mklight-100 px-5 py-5">
      <div className="flex flex-row">
        <div className="flex w-24 flex-none flex-col sm:w-auto">
          {show.imageUrl && (
            <img
              src={show.imageUrl}
              alt=""
              loading={show.imdb ? "lazy" : undefined}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-col">
          <h2
            className={`${
              show.imageUrl ? "pl-4 sm:pl-10" : ""
            } font-title sm:pr-10 text-lg`}
          >
            {show.name}
          </h2>
          <div
            className={`flex flex-col ${
              show.imageUrl ? "pl-4 sm:pl-10" : ""
            } py-3 sm:pr-10`}
          >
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

            {show.imdb && (
              <p>
                <strong>IMDb rating:</strong>{" "}
                <a
                  href={`${IMDB_TITLE_PREFIX}${show.imdb.id}/`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {show.imdb.rating.toFixed(1)}
                </a>{" "}
                ({show.imdb.votes.toLocaleString("en")} votes)
              </p>
            )}

            {isAddingShow && addingShowId === show.mazeId.toString() && (
              <div className="mt-4">
                <Spinner />
              </div>
            )}
            {!isAddingShow && features?.addShow && (
              <Form method="post" preventScrollReset={preventScrollReset}>
                <input type="hidden" name="showId" value={show.mazeId} />
                <input type="hidden" name="intent" value="add-show" />
                <button
                  type="submit"
                  className="mt-4 rounded bg-mk px-4 py-2 text-white hover:bg-mk-tertiary active:bg-mk-tertiary"
                >
                  Add Show
                </button>
              </Form>
            )}
          </div>
        </div>
      </div>
      <div className="pt-4">
        <p>{show.summary}</p>
      </div>
    </div>
  );
}
