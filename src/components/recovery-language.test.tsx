// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ErrorPage from "@/app/error";
import NotFound from "@/app/not-found";
import type { Snapshot } from "@/lib/types";
import { AppShell } from "./shell/app-shell";

const { route } = vi.hoisted(() => ({ route: { path: "/unknown" } }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.path,
  useRouter: () => ({ refresh: vi.fn() }),
}));
const pending = new Promise<Snapshot>(() => {});
async function open(children: ReactNode) {
  await act(async () => {
    render(
      <AppShell promise={pending} guess={null} mode="live">
        {children}
      </AppShell>,
    );
  });
}
beforeEach(() => {
  localStorage.clear();
  route.path = "/unknown";
});
afterEach(cleanup);

describe("JMY-007 recovery language", () => {
  it("hydrates persisted BM for unknown routes and follows a switch back to English", async () => {
    localStorage.setItem("jerebu-language", "bm");
    await open(<NotFound />);
    expect(document.documentElement).toHaveAttribute("lang", "ms");
    expect(
      screen.getByRole("heading", { level: 1, name: "Halaman itu tidak ditemui" }),
    ).toBeVisible();
    expect(
      screen.getByText("Alamatnya mungkin salah, atau halaman itu telah dipindahkan."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Pergi ke halaman Utama" })).toHaveAttribute(
      "href",
      "/",
    );
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(document.documentElement).toHaveAttribute("lang", "en");
    expect(screen.getByRole("heading", { name: "We can't find that page" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/");
  });

  it("translates the error explanation and preserves retry and return actions", async () => {
    localStorage.setItem("jerebu-language", "bm");
    const reset = vi.fn();
    const retry = vi.fn();
    await open(<ErrorPage {...{ reset, retry }} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Halaman ini tidak dapat dimuatkan" }),
    ).toBeVisible();
    expect(screen.getByText("Semak sambungan anda, kemudian cuba lagi.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cuba lagi" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Pergi ke halaman Utama" })).toHaveAttribute(
      "href",
      "/",
    );
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(2);
    expect(reset).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "This page didn't load" })).toBeVisible();
  });

  it("translates the loading status and restores English on preference changes", async () => {
    route.path = "/";
    localStorage.setItem("jerebu-language", "bm");
    await open(null);
    const heading = screen.getByRole("heading", { level: 1, name: "Mendapatkan bacaan terkini" });
    expect(heading).toBeVisible();
    expect(screen.getByRole("main")).toContainElement(heading);
    expect(heading.closest('[role="status"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(screen.getByRole("heading", { name: "Getting the latest readings" })).toBeVisible();
  });
});
