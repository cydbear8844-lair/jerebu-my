// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Link from "next/link";
import { afterEach, expect, it } from "vitest";
import { MessageScreen } from "./message-screen";

afterEach(cleanup);

it("explains itself over the neutral sky in one main with one heading", () => {
  render(
    <MessageScreen
      title="We can't find that page"
      text="Check the address."
      action={<Link href="/">Go to Home</Link>}
    />,
  );
  const main = screen.getByRole("main");
  expect(main).toHaveAttribute("id", "main");
  expect(main).toContainElement(
    screen.getByRole("heading", { level: 1, name: "We can't find that page" }),
  );
  expect(main).toHaveTextContent("Check the address.");
  expect(main).toContainElement(screen.getByRole("link", { name: "Go to Home" }));
  const sky = screen.getByTestId("landscape");
  expect(sky).toHaveAttribute("data-level", "none");
  expect(sky).toHaveAttribute("aria-hidden", "true");
});

it("needs no action", () => {
  render(<MessageScreen title="Title" text="Text" />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
});
