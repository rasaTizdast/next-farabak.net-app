import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const userState = vi.hoisted(() => ({ isAdmin: false, isLoggedIn: false }));

vi.mock("@/context/UserContext", () => ({
  useUser: () => userState,
}));

import HamburgerMenu from "../HamburgerMenu";

describe("HamburgerMenu", () => {
  beforeEach(() => {
    userState.isAdmin = false;
    userState.isLoggedIn = false;
  });

  it("is a labelled native control and returns focus after Escape", () => {
    render(<HamburgerMenu categories={[]} />);

    const trigger = screen.getByRole("button", { name: "باز کردن منو" });
    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(document, { key: "Escape" });

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("keeps the guest link stable through server render before showing the signed-in role", async () => {
    userState.isAdmin = true;
    userState.isLoggedIn = true;

    const serverMarkup = renderToStaticMarkup(<HamburgerMenu categories={[]} />);
    expect(serverMarkup).toContain('href="/auth/signup"');
    expect(serverMarkup).not.toContain('href="/admin"');

    render(<HamburgerMenu categories={[]} />);
    expect(await screen.findByRole("link", { name: "ورود به پنل ادمین" })).toHaveAttribute(
      "href",
      "/admin"
    );
  });
});
