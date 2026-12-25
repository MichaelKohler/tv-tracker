import type { Show } from "../generated/prisma/client";

import type { TVMazeSearchResult, TVMazeShowResponse } from "../types/tvmaze";
import {
  TV_GET_API_PREFIX,
  TV_SEARCH_API_PREFIX,
  TV_SHOW_INDEX_API_PREFIX,
} from "../constants";

const FETCH_TIMEOUT_MS = 10000;

export class TVMazeAPIError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public cause?: unknown
  ) {
    super(message);
    this.name = "TVMazeAPIError";
  }
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new TVMazeAPIError(
        `Request timeout after ${timeoutMs}ms for URL: ${url}`,
        undefined,
        error
      );
    }
    throw new TVMazeAPIError(
      `Network error while fetching URL: ${url}`,
      undefined,
      error
    );
  }
}

async function parseJSONResponse<T>(
  response: Response,
  url: string
): Promise<T> {
  try {
    return await response.json();
  } catch (error) {
    throw new TVMazeAPIError(
      `Failed to parse JSON response from URL: ${url}`,
      response.status,
      error
    );
  }
}

const NOT_FOUND_STATUS = 404;
const RATE_LIMITED_STATUS = 429;
const DEFAULT_MAX_RATE_LIMIT_RETRIES = 3;
const DEFAULT_RATE_LIMIT_DELAY_MS = 5000;

interface RateLimitRetryOptions {
  maxRetries?: number;
  retryDelayMs?: number;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function fetchJSONWithRateLimitRetry<T>(
  url: string,
  {
    maxRetries = DEFAULT_MAX_RATE_LIMIT_RETRIES,
    retryDelayMs = DEFAULT_RATE_LIMIT_DELAY_MS,
  }: RateLimitRetryOptions = {}
): Promise<T> {
  for (let retry = 0; ; retry++) {
    const response = await fetchWithTimeout(url);

    if (response.status !== RATE_LIMITED_STATUS) {
      if (!response.ok) {
        throw new TVMazeAPIError(
          `Request failed with ${response.status} ${response.statusText} for URL: ${url}`,
          response.status
        );
      }

      return parseJSONResponse<T>(response, url);
    }

    if (retry >= maxRetries) {
      throw new TVMazeAPIError(
        `Still rate limited after ${maxRetries} retries for URL: ${url}`,
        response.status
      );
    }

    console.error(
      `Rate limited, waiting ${retryDelayMs}ms (retry ${retry + 1}/${maxRetries})`
    );
    await wait(retryDelayMs);
  }
}

async function fetchJSONIfExists<T>(
  url: string,
  options?: RateLimitRetryOptions
): Promise<T | null> {
  try {
    return await fetchJSONWithRateLimitRetry<T>(url, options);
  } catch (error) {
    if (
      error instanceof TVMazeAPIError &&
      error.statusCode === NOT_FOUND_STATUS
    ) {
      return null;
    }

    throw error;
  }
}

export async function fetchShowIfExists(
  showId: Show["mazeId"],
  options?: RateLimitRetryOptions
): Promise<TVMazeShowResponse | null> {
  return fetchJSONIfExists<TVMazeShowResponse>(
    `${TV_GET_API_PREFIX}${showId}`,
    options
  );
}

export async function fetchShowIndexPage(
  page: number,
  options?: RateLimitRetryOptions
): Promise<TVMazeShowResponse[] | null> {
  return fetchJSONIfExists<TVMazeShowResponse[]>(
    `${TV_SHOW_INDEX_API_PREFIX}${page}`,
    options
  );
}

export async function fetchShowWithEmbededEpisodes(
  showId: Show["mazeId"]
): Promise<TVMazeShowResponse> {
  const url = `${TV_GET_API_PREFIX}${showId}?&embed=episodes`;

  const response = await fetchWithTimeout(url);

  if (!response.ok) {
    throw new TVMazeAPIError(
      `Failed to fetch show with ID ${showId}: ${response.statusText}`,
      response.status
    );
  }

  const result = await parseJSONResponse<TVMazeShowResponse>(response, url);

  if (!result || typeof result !== "object") {
    throw new TVMazeAPIError(
      `Invalid response format for show with ID ${showId}`,
      response.status
    );
  }

  return result;
}

export async function fetchSearchResults(
  query: string
): Promise<TVMazeSearchResult[]> {
  const url = `${TV_SEARCH_API_PREFIX}${encodeURIComponent(query)}`;

  const response = await fetchWithTimeout(url);

  if (!response.ok) {
    throw new TVMazeAPIError(
      `Failed to search for shows with query "${query}": ${response.statusText}`,
      response.status
    );
  }

  const result = await parseJSONResponse<TVMazeSearchResult[]>(response, url);

  if (!Array.isArray(result)) {
    throw new TVMazeAPIError(
      `Invalid response format for search query "${query}": expected array`,
      response.status
    );
  }

  return result;
}
