// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/test/media";
import { HelpSection } from "./HelpSection";
import { HelpToc } from "./HelpToc";

const scrollIntoView = vi.fn();
beforeEach(() => {
  scrollIntoView.mockReset();
  Element.prototype.scrollIntoView = function (this: Element) {
    scrollIntoView(this.id);
  };
  window.history.replaceState(null, "", "/help");
});

const panel = (id: string) => document.getElementById(`p-${id}`)!;
const setHash = (hash: string) =>
  act(() => {
    window.history.replaceState(null, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

describe("HelpSection: スマホで開け閉めする節", () => {
  const setup = () =>
    render(
      <>
        <a href="/help#random">ランダムへ</a>
        <a href="/other#random">別のページへ</a>
        <HelpSection id="search" title="曲を探す" hint="検索・今日の1曲">
          <h3 id="random">ランダム</h3>
        </HelpSection>
        <HelpSection id="data" title="データ">
          <p>書き出し</p>
        </HelpSection>
      </>,
    );
  const button = (name = "曲を探す") => screen.getByRole("button", { name });

  it("はじめは閉じていて、ページ内検索で見つかる隠し方にする。押すと開き、もう一度押すと閉じる", async () => {
    setup();
    expect(button()).toHaveAttribute("aria-expanded", "false");
    expect(panel("search")).toHaveAttribute("hidden", "until-found");
    expect(screen.getByText("検索・今日の1曲")).toBeInTheDocument();

    await userEvent.click(button());
    expect(button()).toHaveAttribute("aria-expanded", "true");
    expect(panel("search")).not.toHaveAttribute("hidden");
    expect(screen.queryByText("検索・今日の1曲")).toBeNull();
    expect(panel("data")).toHaveAttribute("hidden", "until-found");
    expect(scrollIntoView).not.toHaveBeenCalled();

    await userEvent.click(button());
    expect(panel("search")).toHaveAttribute("hidden", "until-found");
  });

  it("ページ内検索で見つかったら開く", () => {
    setup();
    act(() => void panel("search").dispatchEvent(new Event("beforematch")));
    expect(button()).toHaveAttribute("aria-expanded", "true");
  });

  it("節の中の見出しへのリンクで開いたら、その見出しまで移動する", () => {
    window.history.replaceState(null, "", "/help#random");
    setup();
    expect(button()).toHaveAttribute("aria-expanded", "true");
    expect(button("データ")).toHaveAttribute("aria-expanded", "false");
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith("random");
  });

  it("開いているあいだに # が変わったら、その節も開く。ほかの節や無い id では動かない", () => {
    setup();
    setHash("#data");
    expect(button("データ")).toHaveAttribute("aria-expanded", "true");
    expect(button()).toHaveAttribute("aria-expanded", "false");
    setHash("#nothing");
    setHash("#%E0%A4%A");
    expect(button()).toHaveAttribute("aria-expanded", "false");
  });

  it("同じリンクをもう一度押しても、閉じた節を開く。別のページへのリンクでは開かない", async () => {
    window.history.replaceState(null, "", "/help#random");
    setup();
    await userEvent.click(button());
    expect(button()).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("link", { name: "別のページへ" }));
    expect(button()).toHaveAttribute("aria-expanded", "false");
    // jsdom の # への移動はあとから起きて次のテストに混ざるので、移動だけ止める
    const link = screen.getByRole("link", { name: "ランダムへ" });
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(button()).toHaveAttribute("aria-expanded", "true");
  });

  it("すでに開いている節へのリンクは、移動をブラウザに任せる", async () => {
    setup();
    await userEvent.click(button());
    setHash("#random");
    await userEvent.click(button());
    await userEvent.click(button());
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("HelpToc: PC の目次", () => {
  const tops: Record<string, number> = {};
  const rect = (top: number, bottom = top) => ({ top, bottom }) as DOMRect;
  let spy: ReturnType<typeof vi.spyOn>;
  let link = rect(0);

  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      fn(0);
      return 0;
    });
    link = rect(100, 144);
    Object.assign(tops, { trouble: 300, register: 900, ai: 2000 });
    spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this.tagName === "NAV") return rect(16, 600);
      if (this.tagName === "A") return link;
      return rect(tops[this.id]);
    });
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(9000);
  });
  afterEach(() => {
    spy.mockRestore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    act(() => setViewportWidth(375));
  });
  const setup = () =>
    render(
      <>
        <HelpToc />
        <section id="trouble" />
        <section id="register" />
        <section id="ai" />
      </>,
    );
  const current = () => document.querySelector("nav [aria-current='location']")?.textContent;

  it("読んでいる節を示し、スクロールすると変わる", () => {
    act(() => setViewportWidth(1440));
    setup();
    expect(current()).toBe("よくある困りごと");
    tops.register = 50;
    act(() => void window.dispatchEvent(new Event("scroll")));
    expect(current()).toBe("曲を登録する");
  });

  it("目次に収まらないときは、いまの節が見えるように目次の中だけを動かす", () => {
    act(() => setViewportWidth(1440));
    setup();
    const nav = screen.getByRole("navigation", { name: "ヘルプの目次" });
    link = rect(620, 664);
    tops.register = 50;
    act(() => void window.dispatchEvent(new Event("scroll")));
    expect(nav.scrollTop).toBe(64);
    link = rect(-14, 30);
    tops.ai = 50;
    act(() => void window.dispatchEvent(new Event("scroll")));
    expect(nav.scrollTop).toBe(34);
  });

  it("スマホの幅では調べない", () => {
    setup();
    act(() => void window.dispatchEvent(new Event("scroll")));
    expect(current()).toBeUndefined();
  });
});
