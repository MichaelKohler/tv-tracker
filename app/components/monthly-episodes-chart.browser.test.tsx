import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import MonthlyEpisodesChart from "./monthly-episodes-chart";
import { VisualTestContainer } from "./visual-test-helper";

const mockData = [
  {
    monthKey: "2024-12",
    month: "December 2024",
    episodes: 8,
    runtime: 400,
    showCount: 3,
  },
  {
    monthKey: "2025-01",
    month: "January 2025",
    episodes: 15,
    runtime: 750,
    showCount: 5,
  },
  {
    monthKey: "2025-02",
    month: "February 2025",
    episodes: 12,
    runtime: 600,
    showCount: 4,
  },
];

describe("MonthlyEpisodesChart", () => {
  it("renders chart title", async () => {
    await render(
      <VisualTestContainer testid="monthly-episodes-chart">
        <MonthlyEpisodesChart data={mockData} />
      </VisualTestContainer>
    );
    await expect
      .element(page.getByText("Episodes Watched Per Month"))
      .toBeInTheDocument();

    await document.fonts.ready;

    const element = page.getByTestId("monthly-episodes-chart");
    await expect.element(element).toBeInTheDocument();
    await expect(element).toMatchScreenshot("monthly-episodes-chart");
  });

  it("does not render when data is empty", async () => {
    await render(<MonthlyEpisodesChart data={[]} />);
    await expect
      .element(page.getByText("Episodes Watched Per Month"))
      .not.toBeInTheDocument();
  });
});
