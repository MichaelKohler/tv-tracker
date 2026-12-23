import type {
  Location,
  UNSAFE_DataWithResponseInit,
  useNavigation,
} from "react-router";
import { expect, vi } from "vite-plus/test";

import type { Episode, Show } from "./generated/prisma/browser";

import type { SearchResultShow } from "./types/show";

type NavigationResult = ReturnType<typeof useNavigation>;

const testLocation: Location = {
  pathname: "/",
  search: "",
  hash: "",
  state: null,
  key: "default",
};

export const createFormData = (entries: Record<string, string>) => {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    formData.append(key, value);
  }
  return formData;
};

export const createSubmittingNavigation = (
  formData: FormData
): NavigationResult => ({
  state: "submitting",
  location: testLocation,
  formMethod: "POST",
  formAction: "/",
  formEncType: "application/x-www-form-urlencoded",
  formData,
  json: undefined,
  text: undefined,
});

export const createLoadingNavigation = (
  pathname: string
): NavigationResult => ({
  state: "loading",
  location: { ...testLocation, pathname },
  formMethod: undefined,
  formAction: undefined,
  formEncType: undefined,
  formData: undefined,
  json: undefined,
  text: undefined,
});

export function assertIsDataWithResponseInit<T>(
  response: T
): asserts response is Extract<T, UNSAFE_DataWithResponseInit<unknown>> {
  expect(response).toHaveProperty("type", "DataWithResponseInit");
}

export const testShow: Show = {
  id: "1",
  name: "Test Show",
  mazeId: "1",
  imageUrl: "/episode-fallback.png",
  premiered: new Date("2022-01-01"),
  ended: null,
  summary: "A test show.",
  rating: 8.5,
  createdAt: new Date(),
  updatedAt: new Date(),
};

export const testSearchShow: SearchResultShow = {
  mazeId: 1,
  name: "Test Show",
  imageUrl: "/episode-fallback.png",
  premiered: new Date("2022-01-01"),
  ended: null,
  summary: "A test show.",
  rating: 8.5,
};

export const testEpisode: Episode = {
  id: "1",
  name: "Test Episode 1",
  season: 1,
  number: 1,
  airDate: new Date("2022-01-01"),
  summary: "The first test episode.",
  imageUrl: "/episode-fallback.png",
  showId: "1",
  mazeId: "1",
  runtime: 30,
  createdAt: new Date(),
  updatedAt: new Date(),
};

export const testEpisode2: Episode = {
  id: "2",
  name: "Test Episode 2",
  season: 1,
  number: 2,
  airDate: new Date("2022-01-08"),
  summary: "The second test episode.",
  imageUrl: "/episode-fallback.png",
  showId: "1",
  mazeId: "2",
  runtime: 30,
  createdAt: new Date(),
  updatedAt: new Date(),
};

export const upcomingEpisode: Episode = {
  id: "3",
  name: "Upcoming Episode",
  season: 1,
  number: 3,
  airDate: new Date("2999-01-01"),
  summary: "The upcoming test episode.",
  imageUrl: "/episode-fallback.png",
  showId: "1",
  mazeId: "3",
  runtime: 30,
  createdAt: new Date(),
  updatedAt: new Date(),
};

export const captureLogOutput = async (run: () => Promise<unknown>) => {
  const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

  try {
    await run();
    return [...consoleLog.mock.calls, ...consoleError.mock.calls]
      .flat()
      .join("\n");
  } finally {
    consoleLog.mockRestore();
    consoleError.mockRestore();
  }
};
