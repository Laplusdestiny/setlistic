// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isListHref, rememberSongReturn, songReturnHref } from "./return-to";

beforeEach(() => sessionStorage.clear());

describe("isListHref", () => {
  it.each([
    "/",
    "/?q=yoru",
    "/?tags=a&sort=title_asc",
    "/setlists/11111111-1111-4111-8111-111111111111",
  ])("一覧またはセットリストの URL（%s）は通す", (href) => {
    expect(isListHref(href)).toBe(true);
  });

  it.each([
    "/search",
    "/songs/1",
    "/setlists/not-a-uuid",
    "//evil.example/",
    "https://evil.example/",
    "",
    "?q=x",
  ])("それ以外（%s）は通さない", (href) => {
    expect(isListHref(href)).toBe(false);
  });
});

describe("rememberSongReturn / songReturnHref", () => {
  it("覚えた曲なら、開いたときの一覧の URL を返す", () => {
    rememberSongReturn("s1", "/?q=yoru");
    expect(songReturnHref("s1")).toBe("/?q=yoru");
  });

  it("別の曲なら null（登録直後などに古い記録を使わない）", () => {
    rememberSongReturn("s1", "/?q=yoru");
    expect(songReturnHref("s2")).toBeNull();
  });

  it("続けて別の曲を開いても、前の曲の戻り先は残る（曲 → アーティストの一覧 → 別の曲 → 戻る。#84）", () => {
    rememberSongReturn("s1", "/?q=yoru");
    rememberSongReturn("s2", "/?artist=YOASOBI");
    expect(songReturnHref("s1")).toBe("/?q=yoru");
    expect(songReturnHref("s2")).toBe("/?artist=YOASOBI");
    // 同じ曲を開き直したら新しいほう
    rememberSongReturn("s1", "/?artist=YOASOBI");
    expect(songReturnHref("s1")).toBe("/?artist=YOASOBI");
  });

  it("覚えるのは最近の20曲まで", () => {
    for (let i = 0; i < 21; i++) rememberSongReturn(`s${i}`, `/?q=${i}`);
    expect(songReturnHref("s0")).toBeNull();
    expect(songReturnHref("s1")).toBe("/?q=1");
    expect(songReturnHref("s20")).toBe("/?q=20");
  });

  it("レパートリー以外の URL は覚えない", () => {
    rememberSongReturn("s1", "/search?q=yoru");
    expect(songReturnHref("s1")).toBeNull();
  });

  it("何も覚えていない・壊れた値・読めないときは null", () => {
    expect(songReturnHref("s1")).toBeNull();
    sessionStorage.setItem("setlistic:song-return", "{bad json");
    expect(songReturnHref("s1")).toBeNull();
    sessionStorage.setItem(
      "setlistic:song-return",
      JSON.stringify([null, 1, { songId: "s1", href: "https://evil.example/" }]),
    );
    expect(songReturnHref("s1")).toBeNull();
    sessionStorage.setItem("setlistic:song-return", JSON.stringify({ songId: "s1", href: "/" }));
    expect(songReturnHref("s1")).toBeNull();
  });

  it("sessionStorage が使えなくても例外にしない", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => rememberSongReturn("s1", "/")).not.toThrow();
    spy.mockRestore();
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(songReturnHref("s1")).toBeNull();
    get.mockRestore();
  });
});
