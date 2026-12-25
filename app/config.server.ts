import { parseTracesSampleRate } from "./sentry-config";

export type RelyingPartyConfig = {
  name: string;
  id: string;
  origin: string;
};

const DEFAULT_RELYING_PARTY: RelyingPartyConfig = {
  name: "TV Tracker",
  id: "localhost",
  origin: "http://localhost:5173",
};

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

const parseOrigin = (origin: string): URL => {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error(`RP_ORIGIN must be a valid URL, got "${origin}"`);
  }

  if (url.origin !== origin) {
    throw new Error(
      `RP_ORIGIN must be a bare origin such as "${url.origin}", got "${origin}"`
    );
  }

  if (url.protocol !== "https:" && !LOCAL_HOSTNAMES.has(url.hostname)) {
    throw new Error(
      `RP_ORIGIN must use https unless it points to localhost, got "${origin}"`
    );
  }

  return url;
};

const assertIdMatchesOrigin = (id: string, originUrl: URL) => {
  const { hostname } = originUrl;
  if (hostname !== id && !hostname.endsWith(`.${id}`)) {
    throw new Error(
      `RP_ID "${id}" must equal the RP_ORIGIN hostname "${hostname}" or be a parent domain of it`
    );
  }
};

const readRequired = (
  env: NodeJS.ProcessEnv,
  key: "RP_ID" | "RP_ORIGIN",
  fallback: string
) => {
  const value = env[key];
  if (value) {
    return value;
  }
  if (env.NODE_ENV === "production") {
    throw new Error(`${key} must be set in production`);
  }
  return fallback;
};

export const getRelyingPartyConfig = (
  env: NodeJS.ProcessEnv = process.env
): RelyingPartyConfig => {
  const origin = readRequired(env, "RP_ORIGIN", DEFAULT_RELYING_PARTY.origin);
  const id = readRequired(env, "RP_ID", DEFAULT_RELYING_PARTY.id);
  const name = env.RP_NAME || DEFAULT_RELYING_PARTY.name;

  assertIdMatchesOrigin(id, parseOrigin(origin));

  return { name, id, origin };
};

export const getSentryEnvironment = (
  env: NodeJS.ProcessEnv = process.env
): string => env.SENTRY_ENVIRONMENT || env.NODE_ENV || "development";

export const getSentryTracesSampleRate = (
  env: NodeJS.ProcessEnv = process.env
): number => parseTracesSampleRate(env.SENTRY_TRACES_SAMPLE_RATE);
