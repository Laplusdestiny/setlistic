// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeTabBar } from "./HomeTabBar";

/** ページのスクロール位置を変えて、scroll イベントを送る */
function scrollTo(y: number) {
  act(() => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    window.dispatchEvent(new Event("scroll"));
  });
}

const tabbar = () => screen.getByRole("navigation", { name: "メインメニュー" });

beforeEach(() => {
  window.scrollTo = vi.fn() as typeof window.scrollTo;
});
afterEach(() => {
  scrollTo(0);
  vi.restoreAllMocks();
});

describe("HomeTabBar: レパートリー／上へ／セットリスト", () => {
  it("いちばん上にいるときは「レパートリー」と「セットリスト」のリンク", () => {
    render(<HomeTabBar />);
    expect(within(tabbar()).getByRole("link", { name: "レパートリー" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(within(tabbar()).getByRole("link", { name: "セットリスト" })).toHaveAttribute(
      "href",
      "/setlists",
    );
    expect(within(tabbar()).queryByRole("button", { name: "いちばん上へ戻る" })).toBeNull();
  });

  it("下へスクロールしているあいだは「上へ」に替わり、上に戻ると「レパートリー」に戻る", () => {
    render(<HomeTabBar />);
    scrollTo(10);
    // 少しの揺れ（iPhone の引っ張り）では替えない
    expect(within(tabbar()).getByRole("link", { name: "レパートリー" })).toBeInTheDocument();
    scrollTo(400);
    const up = within(tabbar()).getByRole("button", { name: "いちばん上へ戻る" });
    expect(up).toHaveTextContent("上へ");
    expect(within(tabbar()).queryByRole("link", { name: "レパートリー" })).toBeNull();
    scrollTo(0);
    expect(within(tabbar()).getByRole("link", { name: "レパートリー" })).toBeInTheDocument();
  });

  it("セットリスト画面で active='setlists' のときはスクロールしても「上へ」にならずセットリストが現在地", () => {
    render(<HomeTabBar active="setlists" />);
    scrollTo(400);
    expect(within(tabbar()).getByRole("link", { name: "レパートリー" })).toBeInTheDocument();
    expect(within(tabbar()).getByRole("link", { name: "セットリスト" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("「上へ」を押すと、いちばん上まで滑らかに戻る（条件の付いた URL は変えない）", () => {
    render(<HomeTabBar />);
    scrollTo(400);
    fireEvent.click(screen.getByRole("button", { name: "いちばん上へ戻る" }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("「上へ」で戻ったら、消えたボタンの代わりに「レパートリー」へフォーカスを移す。手でスクロールして戻ったときは移さない", () => {
    render(<HomeTabBar />);
    scrollTo(400);
    scrollTo(0);
    expect(document.activeElement).toBe(document.body);

    scrollTo(400);
    const up = screen.getByRole("button", { name: "いちばん上へ戻る" });
    up.focus();
    fireEvent.click(up);
    scrollTo(0);
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "レパートリー" }));
  });

  it("動きを減らす設定なら、すぐに移る", () => {
    const mm = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((q) =>
      q.includes("reduced-motion") ? ({ matches: true } as MediaQueryList) : mm(q),
    );
    render(<HomeTabBar />);
    scrollTo(400);
    fireEvent.click(screen.getByRole("button", { name: "いちばん上へ戻る" }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
  });
});
