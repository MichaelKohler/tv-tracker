import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { useMatches } from "react-router";

import Header from "./header";
import { VisualTestContainer } from "./visual-test-helper";
import { useIsLoggedIn } from "../utils";

const mockFeatures = {
  upcomingRoute: true,
  recentlyWatchedRoute: true,
  statsRoute: true,
  maintenanceMode: false,
  archive: true,
  recommendations: true,
};

vi.mock("../utils", async () => ({
  ...(await vi.importActual("../utils")),
  useIsLoggedIn: vi.fn<() => boolean>(),
}));

vi.mock("react-router", async () => ({
  ...(await vi.importActual("react-router")),
  useMatches: vi.fn<() => unknown>(),
  Form: ({ children }: { children: React.ReactNode }) => (
    <form>{children}</form>
  ),
  Link: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

describe("Header", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useMatches).mockReturnValue([
      {
        id: "foo",
        pathname: "/",
        params: {},
        handle: {},
        loaderData: {},
      },
    ]);
  });

  it("renders header for logged in user", async () => {
    vi.mocked(useIsLoggedIn).mockReturnValue(true);

    await render(
      <VisualTestContainer testid="header">
        <Header features={mockFeatures} />
      </VisualTestContainer>
    );

    await expect
      .element(page.getByText("TV", { exact: true }))
      .toBeInTheDocument();
    await expect.element(page.getByText("Account")).toBeInTheDocument();
    await expect.element(page.getByText("Upcoming")).toBeInTheDocument();
    await expect.element(page.getByText("Logout")).toBeInTheDocument();

    await document.fonts.ready;

    const element = page.getByTestId("header");
    await expect.element(element).toBeInTheDocument();
    await expect(element).toMatchScreenshot("header");
  });

  it("renders header without buttons for logged in user", async () => {
    vi.mocked(useIsLoggedIn).mockReturnValue(true);

    await render(<Header renderLoginButtons={false} features={mockFeatures} />);

    await expect
      .element(page.getByText("TV", { exact: true }))
      .toBeInTheDocument();
    await expect.element(page.getByText("Account")).toBeInTheDocument();
    await expect.element(page.getByText("Upcoming")).toBeInTheDocument();
    await expect.element(page.getByText("Archive")).toBeInTheDocument();
    await expect.element(page.getByText("Recommendations")).toBeInTheDocument();
    await expect.element(page.getByText("Logout")).not.toBeInTheDocument();
  });

  it("renders header for logged out user", async () => {
    vi.mocked(useIsLoggedIn).mockReturnValue(false);

    await render(<Header features={mockFeatures} />);

    await expect
      .element(page.getByText("TV", { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(page.getByText("Upcoming")).not.toBeInTheDocument();
    await expect.element(page.getByText("Account")).not.toBeInTheDocument();
    await expect.element(page.getByText("Archive")).not.toBeInTheDocument();
    await expect.element(page.getByText("Log In")).toBeInTheDocument();
    await expect.element(page.getByText("Sign up")).toBeInTheDocument();
  });

  it("renders header without buttons for logged out user", async () => {
    vi.mocked(useIsLoggedIn).mockReturnValue(false);

    await render(<Header renderLoginButtons={false} features={mockFeatures} />);

    await expect
      .element(page.getByText("TV", { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(page.getByText("Upcoming")).not.toBeInTheDocument();
    await expect.element(page.getByText("Account")).not.toBeInTheDocument();
    await expect.element(page.getByText("Archive")).not.toBeInTheDocument();
    await expect.element(page.getByText("Log In")).not.toBeInTheDocument();
    await expect.element(page.getByText("Sign Up")).not.toBeInTheDocument();
  });

  it("hides links when features are disabled", async () => {
    vi.mocked(useIsLoggedIn).mockReturnValue(true);

    await render(
      <Header
        features={{
          upcomingRoute: false,
          recentlyWatchedRoute: false,
          statsRoute: false,
          maintenanceMode: false,
          archive: false,
          recommendations: false,
        }}
      />
    );

    await expect
      .element(page.getByText("TV", { exact: true }))
      .toBeInTheDocument();
    await expect.element(page.getByText("Upcoming")).not.toBeInTheDocument();
    await expect
      .element(page.getByText("Recently watched"))
      .not.toBeInTheDocument();
    await expect.element(page.getByText("Archive")).not.toBeInTheDocument();
    await expect
      .element(page.getByText("Recommendations"))
      .not.toBeInTheDocument();
    await expect.element(page.getByText("Stats")).not.toBeInTheDocument();
  });
  it("keeps the menu closed when returning to the route it was opened on", async () => {
    vi.mocked(useIsLoggedIn).mockReturnValue(true);
    const matchFor = (id: string) => [
      { id, pathname: "/", params: {}, handle: {}, loaderData: {} },
    ];

    await page.viewport(375, 800);
    const { rerender } = await render(<Header features={mockFeatures} />);
    const toggle = page.getByRole("button", { name: "Toggle navigation" });

    await toggle.click();
    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");

    vi.mocked(useMatches).mockReturnValue(matchFor("bar"));
    await rerender(<Header features={mockFeatures} />);
    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");

    vi.mocked(useMatches).mockReturnValue(matchFor("foo"));
    await rerender(<Header features={mockFeatures} />);
    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
  });
});
