import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import InlineSpinner from "./inline-spinner";

describe("InlineSpinner", () => {
  it("renders an accessible loading status", async () => {
    await render(<InlineSpinner />);

    await expect
      .element(page.getByRole("status", { name: "Loading" }))
      .toBeInTheDocument();
  });
});
