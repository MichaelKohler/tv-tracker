import { faker } from "@faker-js/faker";

import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("allows TV flows", async ({ page }) => {
  const username = faker.internet.username();

  // Signup
  await page.getByRole("main").getByRole("link", { name: "Sign up" }).click();
  await page.getByLabel("Email address").fill(`${username}@example.com`);
  await page.getByLabel("Email address").press("Tab");
  await page.getByLabel("Password").fill("somePasswordIsVeryStrong123");

  await page.getByLabel("Password").press("Enter");
  await expect(page).toHaveURL("/tv");

  await expect(page.getByText("Your shows")).toBeVisible();

  // Navigate to TV search and wait for the page to load
  await page.getByRole("link", { name: "TV", exact: true }).click();
  await page.waitForURL("/tv");

  // Search for a show and wait for results
  await page.getByPlaceholder("Search...").fill("House of the dragon");

  await Promise.all([
    page.getByPlaceholder("Search...").press("Enter"),
    page.waitForResponse(
      (resp) => resp.url().includes("/tv/search") && resp.status() === 200
    ),
  ]);

  await expect(
    page.getByRole("heading", { name: "House of the Dragon", exact: true })
  ).toBeVisible();

  // Add show and wait for navigation back to TV page
  await page.getByRole("button", { name: "Add Show" }).nth(0).click();
  await expect(page).toHaveURL("/tv");

  await expect(page.getByText("Your shows")).toBeVisible();

  await page.getByText("House of the Dragon").click();
  await expect(page.getByText("Remove show")).toBeVisible();

  await page.getByText("Ignore", { exact: true }).nth(0).click();
  await expect(page.getByText("Unignore").nth(0)).toBeVisible();
  await page.getByText("Unignore").nth(0).click();
  await expect(page.getByText("Ignore", { exact: true }).nth(0)).toBeVisible();

  await page.getByText("Mark as watched").nth(0).click();
  await page.getByText("Mark as not watched").nth(0).click();
  // Wait for MARK_UNWATCHED loader: ep0 is now unwatched, so no "Mark as not watched"
  // buttons remain. This confirms the component has re-rendered with settled data
  // before we click "Mark all", avoiding a stale-element click.
  await expect(page.getByText("Mark as not watched")).not.toBeVisible();

  await page.getByText("Mark all aired episodes as watched").click();
  // Wait for MARK_ALL_WATCHED loader: all episodes are watched, so "Mark as not
  // watched" buttons appear. This confirms the action + loader completed successfully.
  await expect(page.getByText("Mark as not watched").first()).toBeVisible();

  // Identify the first "Mark as not watched" episode by its name so we can
  // verify the same episode transitions back to "Mark as watched" after the click.
  const firstWatchedEpisodeItem = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "Mark as not watched" }) })
    .first();
  await expect(firstWatchedEpisodeItem).toBeVisible();
  const episodeName = await firstWatchedEpisodeItem
    .locator("strong")
    .first()
    .textContent();
  expect(episodeName).toBeTruthy();
  await firstWatchedEpisodeItem
    .getByRole("button", { name: "Mark as not watched" })
    .click();

  // Wait for MARK_UNWATCHED loader: the same episode transitions back to "Mark as watched".
  await expect(
    page
      .getByRole("listitem")
      .filter({ has: page.locator("strong", { hasText: episodeName ?? "" }) })
      .getByRole("button", { name: "Mark as watched" })
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove show" }).click();
  await expect(page).toHaveURL("/tv");
  await expect(
    page.getByText("You have not added any shows yet")
  ).toBeVisible();
});

test("recommends shows by IMDb rating", async ({ page }) => {
  await page.getByRole("main").getByRole("link", { name: "Sign up" }).click();
  await page
    .getByLabel("Email address")
    .fill(`${faker.internet.username()}@example.com`);
  await page.getByLabel("Password").fill("somePasswordIsVeryStrong123");
  await page.getByLabel("Password").press("Enter");
  await expect(page).toHaveURL("/tv");

  await page.getByRole("link", { name: "Recommendations" }).click();
  await expect(page.getByText("Enter a rating to find shows.")).toBeVisible();

  const showNames = page.getByRole("main").getByRole("heading", { level: 2 });

  await page.getByLabel("Minimum IMDb rating").fill("9.4");
  await page.getByRole("button", { name: "Find shows" }).click();
  await expect(showNames).toHaveText([
    "Results",
    "Breaking Bad",
    "Band of Brothers",
  ]);

  await page.getByRole("link", { name: "TV", exact: true }).click();
  await expect(page.getByText("Your shows")).toBeVisible();
  await page.getByRole("link", { name: "Recommendations" }).click();
  await expect(showNames).toHaveText([
    "Results",
    "Breaking Bad",
    "Band of Brothers",
  ]);
  await expect(page.getByLabel("Minimum IMDb rating")).toHaveValue("9.4");

  await page.getByLabel("Genre").selectOption("War");
  await page.getByRole("button", { name: "Find shows" }).click();
  await expect(showNames).toHaveText(["Results", "Band of Brothers"]);
  await page.getByLabel("Genre").selectOption("All genres");

  await page.getByLabel("Minimum IMDb rating").fill("9.3");
  await page.getByLabel("Minimum number of votes").fill("1000000");
  await page.getByRole("button", { name: "Find shows" }).click();
  await expect(showNames).toHaveText(["Results", "Breaking Bad", "Chernobyl"]);

  await page.getByRole("button", { name: "Add Show" }).nth(1).click();
  await expect(page.getByText("Show added to your list.")).toBeVisible();
  await expect(showNames).toHaveText(["Results", "Breaking Bad"]);
});
