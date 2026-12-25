import type { AuthenticationStrategy, FliptClient } from "@flipt-io/flipt";

import { logError } from "./logger.server";

class BasicAuthenticationStrategy implements AuthenticationStrategy {
  private clientToken: string;

  public constructor(clientToken: string) {
    this.clientToken = clientToken;
  }

  public authenticate(): Map<string, string> {
    return new Map([["Authorization", `Basic ${this.clientToken}`]]);
  }
}

let _fliptClient: FliptClient | null = null;

async function getFliptClient(): Promise<FliptClient> {
  if (!_fliptClient) {
    const { FliptClient } = await import("@flipt-io/flipt");
    _fliptClient = new FliptClient({
      url: process.env.FLIPT_URL || "",
      authenticationStrategy: new BasicAuthenticationStrategy(
        process.env.FLIPT_TOKEN || ""
      ),
      headers: {
        "X-Flipt-Environment": process.env.FLIPT_ENVIRONMENT || "",
      },
    });
  }
  return _fliptClient;
}

export const FLAGS = {
  MAINTENANCE_MODE_DISABLED: "maintenance-mode-disabled",
  SIGNUP_DISABLED: "signup-disabled",
  FETCH_FROM_SOURCE: "fetch-from-source",
  SEARCH: "search",
  ADD_SHOW: "add-show",
  PASSWORD_CHANGE: "password-change",
  DELETE_ACCOUNT: "delete-account",
  PLEX: "plex",
  PASSKEY_REGISTRATION: "passkey-registration",
  UPCOMING_ROUTE: "upcoming-route",
  RECENTLY_WATCHED_ROUTE: "recently-watched",
  STATS_ROUTE: "stats",
  MARK_ALL_AS_WATCHED: "mark-all-as-watched",
  ARCHIVE: "ignore-unwatched-on-overview",
  RECOMMENDATIONS: "recommendations",
} as const;

export type Flag = (typeof FLAGS)[keyof typeof FLAGS];

export const DEFAULT_FLAG_VALUES: Record<Flag, boolean> = {
  [FLAGS.MAINTENANCE_MODE_DISABLED]: true,
  [FLAGS.SIGNUP_DISABLED]: true,
  [FLAGS.FETCH_FROM_SOURCE]: false,
  [FLAGS.SEARCH]: false,
  [FLAGS.ADD_SHOW]: false,
  [FLAGS.PASSWORD_CHANGE]: false,
  [FLAGS.DELETE_ACCOUNT]: false,
  [FLAGS.PLEX]: false,
  [FLAGS.PASSKEY_REGISTRATION]: false,
  [FLAGS.UPCOMING_ROUTE]: false,
  [FLAGS.RECENTLY_WATCHED_ROUTE]: false,
  [FLAGS.STATS_ROUTE]: false,
  [FLAGS.MARK_ALL_AS_WATCHED]: false,
  [FLAGS.ARCHIVE]: false,
  [FLAGS.RECOMMENDATIONS]: false,
};

function isFliptDisabled(): boolean {
  return process.env.FLIPT_ENVIRONMENT === "";
}

function getValueWithoutFlipt(flag: Flag): boolean {
  return flag !== FLAGS.SIGNUP_DISABLED;
}

export async function evaluateVariant(
  flag: string,
  userId: string | undefined
): Promise<string | null> {
  if (isFliptDisabled()) {
    return null;
  }

  try {
    const variantEvaluationResponse = await (
      await getFliptClient()
    ).evaluation.variant({
      namespaceKey: "default",
      flagKey: flag,
      entityId: userId ?? "",
      context: {},
    });

    return variantEvaluationResponse?.match
      ? variantEvaluationResponse.variantKey
      : null;
  } catch (error) {
    logError("Failed to evaluate variant flag", { flag }, error);
    return null;
  }
}

export async function evaluateBoolean(
  flag: Flag,
  userId: string | undefined
): Promise<boolean> {
  if (isFliptDisabled()) {
    return getValueWithoutFlipt(flag);
  }

  try {
    const booleanEvaluationResponse = await (
      await getFliptClient()
    ).evaluation.boolean({
      namespaceKey: "default",
      flagKey: flag,
      entityId: userId ?? "",
      context: {},
    });

    if (booleanEvaluationResponse) {
      return booleanEvaluationResponse.enabled;
    }

    logError("Flipt returned no result for boolean flag, using default", {
      flag,
    });
    return DEFAULT_FLAG_VALUES[flag];
  } catch (error) {
    logError("Failed to evaluate boolean flag, using default", { flag }, error);
    return DEFAULT_FLAG_VALUES[flag];
  }
}

export async function evaluateBooleanFromScripts(flag: Flag): Promise<boolean> {
  if (isFliptDisabled()) {
    return getValueWithoutFlipt(flag);
  }

  let booleanEvaluationResponse;

  try {
    booleanEvaluationResponse = await (
      await getFliptClient()
    ).evaluation.boolean({
      namespaceKey: "default",
      flagKey: flag,
      entityId: "scripts",
      context: {},
    });
  } catch (error) {
    logError("Failed to evaluate boolean flag from scripts", { flag }, error);
    throw new Error(`Failed to evaluate boolean flag ${flag} from scripts`, {
      cause: error,
    });
  }

  if (!booleanEvaluationResponse) {
    throw new Error(`Flipt returned no result for flag ${flag} in scripts`);
  }

  return booleanEvaluationResponse.enabled;
}
