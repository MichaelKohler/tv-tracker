import { createCookie } from "react-router";

export const DEFAULT_MIN_VOTES = 1000;

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;
const WHOLE_NUMBER_PATTERN = /^\d+$/;
const MAX_RATING = 10;
const MAX_VOTES = 2_000_000_000;
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

export interface RecommendationCriteria {
  minRating: number;
  minVotes: number;
  genre: string;
}

export interface CriteriaErrors {
  minRating?: string;
  minVotes?: string;
}

interface CriteriaInput {
  minRating: string;
  minVotes: string;
  genre: string;
}

const criteriaCookie = createCookie("recommendation-criteria", {
  httpOnly: true,
  maxAge: ONE_YEAR_IN_SECONDS,
  path: "/tv",
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
});

export function parseCriteria(input: CriteriaInput): {
  criteria: RecommendationCriteria | null;
  errors: CriteriaErrors;
} {
  const rawRating = input.minRating.trim();
  const rawVotes = input.minVotes.trim();
  const minRating = Number(rawRating);
  const minVotes = Number(rawVotes);
  const genre = input.genre.trim();
  const errors: CriteriaErrors = {};

  if (!DECIMAL_PATTERN.test(rawRating) || minRating > MAX_RATING) {
    errors.minRating = `Enter a rating between 0 and ${MAX_RATING}`;
  }

  if (!WHOLE_NUMBER_PATTERN.test(rawVotes) || minVotes > MAX_VOTES) {
    errors.minVotes = "Enter a whole number of votes, 0 or more";
  }

  return {
    criteria:
      errors.minRating || errors.minVotes
        ? null
        : { minRating, minVotes, genre },
    errors,
  };
}

export function readCriteriaInput(
  searchParams: URLSearchParams
): CriteriaInput | null {
  const minRating = searchParams.get("minRating");
  const minVotes = searchParams.get("minVotes");

  if (minRating === null && minVotes === null) {
    return null;
  }

  return {
    minRating: minRating ?? "",
    minVotes: minVotes ?? `${DEFAULT_MIN_VOTES}`,
    genre: searchParams.get("genre") ?? "",
  };
}

export function parsePage(searchParams: URLSearchParams): number {
  const page = searchParams.get("page") ?? "";

  return WHOLE_NUMBER_PATTERN.test(page) ? Math.max(1, Number(page)) : 1;
}

export async function readRememberedCriteria(
  request: Request
): Promise<RecommendationCriteria | null> {
  const remembered: unknown = await criteriaCookie.parse(
    request.headers.get("Cookie")
  );

  if (typeof remembered !== "object" || remembered === null) {
    return null;
  }

  const { minRating, minVotes, genre } = remembered as Record<string, unknown>;

  return parseCriteria({
    minRating: String(minRating),
    minVotes: String(minVotes),
    genre: typeof genre === "string" ? genre : "",
  }).criteria;
}

export async function rememberCriteria(criteria: RecommendationCriteria) {
  return criteriaCookie.serialize(criteria);
}
