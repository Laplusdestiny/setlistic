import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import {
  dayShareHref,
  formatDayTitle,
  getDaySummary,
  listSingDays,
  summarizeDay,
  type DayRow,
} from "./day-summary";

const DATE = "2027-01-02";
const row = (title: string, artist: string, ease: (number | null)[], prev?: string): DayRow => ({
  id: title,
  title,
  artist,
  genre: null,
  duration_ms: null,
  tags: [],
  day: ease.map((e) => ({ ease: e })),
  prev: prev ? [{ sung_at: prev }] : [],
});

type Client = Parameters<typeof getDaySummary>[0];

describe("summarizeDay", () => {
  it("曲数・回数・初めての曲・歌いやすさの内訳を数える（未記録の歌いやすさは数えない）", () => {
    const d = summarizeDay(DATE, [
      row("群青", "YOASOBI", [1, 3], "2026-12-25"),
      row("少年", "Mr.Children", [null]),
      row("アイドル", "YOASOBI", [5]),
    ]);
    expect(d.logs).toBe(4);
    expect(d.firstTimes).toBe(2);
    expect(d.ease).toEqual([1, 0, 1, 0, 1]);
    expect(d.artists).toEqual([
      { name: "YOASOBI", songs: 2 },
      { name: "Mr.Children", songs: 1 },
    ]);
  });

  it("曲は、よく歌ったアーティスト → 歌った回数 → 曲名の順", () => {
    const d = summarizeDay(DATE, [
      row("か", "B", [1]),
      row("い", "A", [1]),
      row("あ", "A", [1]),
      row("う", "A", [1, 1]),
    ]);
    expect(d.songs.map((s) => s.title)).toEqual(["う", "あ", "い", "か"]);
  });

  it("ジャンルとタグを曲数の多い順に数える。カラオケ機種のタグと、ジャンルのない曲は数えない", () => {
    const tag = (name: string, group: string | null = null) => ({
      tag: { name, group: group ? { name: group } : null },
    });
    const d = summarizeDay(DATE, [
      {
        ...row("あ", "A", [1]),
        genre: "ロック",
        tags: [tag("DAM", "カラオケ機種"), tag("十八番")],
      },
      { ...row("い", "A", [1]), genre: "アニメ", tags: [tag("十八番", "歌える度"), tag("夏")] },
      { ...row("う", "A", [1]), genre: "ロック", tags: [{ tag: null }] },
      row("え", "A", [1]),
    ]);
    expect(d.genres).toEqual([
      { name: "ロック", songs: 2 },
      { name: "アニメ", songs: 1 },
    ]);
    expect(d.tags).toEqual([
      { name: "十八番", songs: 2 },
      { name: "夏", songs: 1 },
    ]);
  });

  it("合計時間は歌った回数分を足す。長さの分からない曲は足さず、1曲も分からなければ null", () => {
    const d = summarizeDay(DATE, [
      { ...row("あ", "A", [1, 2]), duration_ms: 240_000 },
      { ...row("い", "A", [1]), duration_ms: 200_000 },
      row("う", "A", [1]),
    ]);
    expect(d.minutes).toBe(11); // 680秒
    expect(summarizeDay(DATE, [row("う", "A", [1])]).minutes).toBeNull();
  });

  it("90日以上ぶりの曲のうち、いちばん久しぶりの1曲を選ぶ", () => {
    const at = (...prev: string[]) =>
      summarizeDay(
        DATE,
        prev.map((p, i) => row(`曲${i}`, "A", [1], p)),
      ).comeback;
    expect(at("2026-10-05")).toBeNull(); // 89日
    expect(at("2026-10-04")).toEqual({ title: "曲0", days: 90 });
    expect(at("2026-09-01", "2026-01-02", "2026-08-01")).toEqual({ title: "曲1", days: 365 });
  });

  it("記録がなければ空", () => {
    expect(summarizeDay(DATE, [])).toMatchObject({ logs: 0, songs: [], comeback: null });
  });
});

describe("getDaySummary", () => {
  it("その日の記録と、それより前の最後の1件だけを読む。メモとひとことは読まない", async () => {
    const f = fakeSupabase({ tables: { songs: { data: [row("群青", "YOASOBI", [1])] } } });
    const d = await getDaySummary(f.client as unknown as Client, DATE);
    expect(d.songs).toHaveLength(1);
    expect(f.argsOf("songs", "eq")).toEqual([["day.sung_at", DATE]]);
    expect(f.argsOf("songs", "lt")).toEqual([["prev.sung_at", DATE]]);
    expect(f.argsOf("songs", "limit")).toEqual([[1, { referencedTable: "prev" }]]);
    expect(f.argsOf("songs", "select")[0][0]).not.toMatch(/memo|note/);
  });

  it("データがなければ空、失敗したら例外", async () => {
    const empty = fakeSupabase();
    expect((await getDaySummary(empty.client as unknown as Client, DATE)).songs).toEqual([]);
    const bad = fakeSupabase({ tables: { songs: { error: { message: "x" } } } });
    await expect(getDaySummary(bad.client as unknown as Client, DATE)).rejects.toThrow("歌唱記録");
  });
});

describe("listSingDays", () => {
  it("歌った日をすべて、同じ日はまとめて新しい順に返す。1回で読みきれない分は続きを読む", async () => {
    const page = (...days: string[]) => ({ data: days.map((sung_at) => ({ sung_at })) });
    const f = fakeSupabase({
      tables: {
        sing_logs: [
          page(...Array<string>(999).fill("2027-01-02"), "2026-12-25"),
          page("2026-12-25", "2026-11-28"),
        ],
      },
    });
    expect(await listSingDays(f.client as unknown as Client)).toEqual([
      "2027-01-02",
      "2026-12-25",
      "2026-11-28",
    ]);
    expect(f.argsOf("sing_logs", "range")).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("データがなければ空、失敗したら例外", async () => {
    expect(await listSingDays(fakeSupabase().client as unknown as Client)).toEqual([]);
    const bad = fakeSupabase({ tables: { sing_logs: { error: { message: "x" } } } });
    await expect(listSingDays(bad.client as unknown as Client)).rejects.toThrow("歌唱記録");
  });
});

it("曜日付きの日付と、画面へのリンク", () => {
  expect(formatDayTitle(DATE)).toBe("2027年1月2日（土）");
  expect(dayShareHref(DATE)).toBe("/stats/day?date=2027-01-02");
  expect(dayShareHref()).toBe("/stats/day");
});
