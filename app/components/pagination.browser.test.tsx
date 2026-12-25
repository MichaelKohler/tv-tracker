import { describe, expect, it } from "vite-plus/test";
import { MemoryRouter } from "react-router";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import Pagination from "./pagination";

const renderPagination = (currentPage: number, totalPages: number) =>
  render(
    <MemoryRouter>
      <Pagination
        page={currentPage}
        totalPages={totalPages}
        label="Pages"
        getPageUrl={(targetPage) => `/list?page=${targetPage}`}
      />
    </MemoryRouter>
  );

describe("Pagination", () => {
  it("links to the previous and next page", async () => {
    await renderPagination(2, 3);

    await expect.element(page.getByText("Page 2 of 3")).toBeInTheDocument();
    await expect
      .element(page.getByRole("link", { name: "Previous" }))
      .toHaveAttribute("href", "/list?page=1");
    await expect
      .element(page.getByRole("link", { name: "Next" }))
      .toHaveAttribute("href", "/list?page=3");
  });

  it("has no previous link on the first page", async () => {
    await renderPagination(1, 3);

    await expect.element(page.getByText("Previous")).not.toBeInTheDocument();
    await expect.element(page.getByText("Next")).toBeInTheDocument();
  });

  it("has no next link on the last page", async () => {
    await renderPagination(3, 3);

    await expect.element(page.getByText("Previous")).toBeInTheDocument();
    await expect.element(page.getByText("Next")).not.toBeInTheDocument();
  });

  it("renders nothing for a single page", async () => {
    await renderPagination(1, 1);

    await expect.element(page.getByRole("navigation")).not.toBeInTheDocument();
  });
});
