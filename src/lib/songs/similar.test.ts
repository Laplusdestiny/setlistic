import { describe, expect, it } from "vitest";
import { durationDiffText, findSimilar, sameSongName, type SimilarSong } from "./similar";

const song = (over: Partial<SimilarSong> = {}): SimilarSong => ({
  id: "s1",
  title: "夜に駆ける",
  artist: "YOASOBI",
  album: "THE BOOK",
  durationMs: 261_000,
  ...over,
});

describe("sameSongName", () => {
  const base = { title: "夜に駆ける", artist: "YOASOBI" };

  it.each([
    [{ title: "夜に駆ける", artist: "YOASOBI" }],
    // 全角半角・大文字小文字・記号・空白の違いは無視する
    [{ title: "夜に 駆ける!", artist: "ｙｏａｓｏｂｉ" }],
    // feat. 以降は無視する
    [{ title: "夜に駆ける (feat. ikura)", artist: "YOASOBI" }],
  ])("同じ曲とみなす: %o", (other) => {
    expect(sameSongName(base, other)).toBe(true);
  });

  it.each([
    // 同名の別アーティスト（カバーなど）
    [{ title: "夜に駆ける", artist: "別の人" }],
    // 曲名に書かれた別バージョン
    [{ title: "夜に駆ける (Live)", artist: "YOASOBI" }],
    [{ title: "群青", artist: "YOASOBI" }],
  ])("別の曲とみなす: %o", (other) => {
    expect(sameSongName(base, other)).toBe(false);
  });

  it("曲名やアーティストが空・記号だけのものは、同じ曲とみなさない", () => {
    expect(sameSongName({ title: "A", artist: "" }, { title: "A", artist: " " })).toBe(false);
    expect(sameSongName({ title: "!!!", artist: "X" }, { title: "???", artist: "X" })).toBe(false);
  });
});

describe("findSimilar", () => {
  it("曲名とアーティストが同じ曲だけを、渡された順に返す", () => {
    const list = [
      song({ id: "a" }),
      song({ id: "b", artist: "別の人" }),
      song({ id: "c", album: "THE BOOK (Remastered)" }),
    ];
    expect(findSimilar(song(), list).map((s) => s.id)).toEqual(["a", "c"]);
  });
});

describe("durationDiffText", () => {
  it.each([
    [261_000, 261_900, "長さはほぼ同じ"],
    [261_000, 249_000, "登録する曲より12秒短い"],
    [261_000, 326_000, "登録する曲より1分5秒長い"],
    [261_000, 321_000, "登録する曲より1分長い"],
    [null, 261_000, null],
    [261_000, null, null],
  ])("登録する曲 %s ms・登録済み %s ms → %s", (draft, registered, text) => {
    expect(durationDiffText(draft, registered)).toBe(text);
  });
});
