import { describe, expect, it } from "vitest";
import { pickRandomSongIds } from "./random-pick";

const songs = [
  { id: "s1", lastSungAt: "2026-12-18" },
  { id: "s2", lastSungAt: "2026-12-01" },
  { id: "s3", lastSungAt: null },
  { id: "s4", lastSungAt: "2026-11-10" },
];

describe("pickRandomSongIds", () => {
  it("既定では今日歌った曲を除き、指定件数だけ重複なく返す", () => {
    const ids = pickRandomSongIds(songs, 2, "2026-12-18", { rng: () => 0 });
    expect(ids).toEqual(["s2", "s3"]);
  });

  it("excludeSungToday: false のときは今日歌った曲も候補に含める", () => {
    const ids = pickRandomSongIds(songs, 10, "2026-12-18", {
      excludeSungToday: false,
      rng: () => 0,
    });
    expect(ids).toEqual(["s1", "s2", "s3", "s4"]);
  });

  it("件数が 0 以下や候補 0 件なら空配列を返す", () => {
    expect(pickRandomSongIds(songs, 0, "2026-12-18")).toEqual([]);
    expect(pickRandomSongIds([{ id: "s1", lastSungAt: "2026-12-18" }], 3, "2026-12-18")).toEqual(
      [],
    );
  });
});
