import { formatDateJa } from "@/lib/format";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

// カラオケ1日分のまとめ（共有画像）の集計。画像を人に見せる前提なので、
// 歌唱記録のひとこと（note）と曲のメモ（memo）は読まない

export type DaySong = {
  id: string;
  title: string;
  artist: string;
  /** その日に歌った回数 */
  count: number;
  /** その日より前の記録がない（初めて歌った） */
  first: boolean;
};

export type DaySummary = {
  /** YYYY-MM-DD */
  date: string;
  /** 歌った回数（同じ曲を2回歌えば2） */
  logs: number;
  firstTimes: number;
  /** 歌いやすさ 1〜5 の回数。添字 0 が 1（余裕） */
  ease: number[];
  /** 曲数の多い順 */
  artists: { name: string; songs: number }[];
  /** いちばん久しぶりに歌った曲。COMEBACK_DAYS 日以上あいた曲がなければ null */
  comeback: { title: string; days: number } | null;
  /** よく歌ったアーティストの順（記録に時刻がなく、歌った順は分からないため） */
  songs: DaySong[];
};

/** 「久しぶり」とみなす日数。振り返りの「ご無沙汰の曲」と同じ */
export const COMEBACK_DAYS = 90;

export type DayRow = {
  id: string;
  title: string;
  artist: string;
  /** その日の記録 */
  day: { ease: number | null }[];
  /** その日より前の、最後の記録（0〜1件） */
  prev: { sung_at: string }[];
};

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function summarizeDay(date: string, rows: DayRow[]): DaySummary {
  const ease = [0, 0, 0, 0, 0];
  const byArtist = new Map<string, number>();
  let comeback: DaySummary["comeback"] = null;

  for (const r of rows) {
    for (const { ease: e } of r.day) if (e !== null) ease[e - 1]++;
    byArtist.set(r.artist, (byArtist.get(r.artist) ?? 0) + 1);
    const last = r.prev[0]?.sung_at;
    const days = last ? daysBetween(last, date) : 0;
    if (days >= COMEBACK_DAYS && days > (comeback?.days ?? 0)) comeback = { title: r.title, days };
  }

  const artists = [...byArtist]
    .map(([name, songs]) => ({ name, songs }))
    .sort((a, b) => b.songs - a.songs || a.name.localeCompare(b.name, "ja"));
  const rank = new Map(artists.map((a, i) => [a.name, i]));
  const songs = rows
    .map((r) => ({
      id: r.id,
      title: r.title,
      artist: r.artist,
      count: r.day.length,
      first: r.prev.length === 0,
    }))
    .sort(
      (a, b) =>
        rank.get(a.artist)! - rank.get(b.artist)! ||
        b.count - a.count ||
        a.title.localeCompare(b.title, "ja"),
    );

  return {
    date,
    logs: songs.reduce((n, s) => n + s.count, 0),
    firstTimes: songs.filter((s) => s.first).length,
    ease,
    artists,
    comeback,
    songs,
  };
}

/** その日に歌った曲と、それぞれの「その日より前の最後の記録」を読んで集計する */
export async function getDaySummary(supabase: Client, date: string): Promise<DaySummary> {
  const { data, error } = await supabase
    .from("songs")
    .select("id, title, artist, day:sing_logs!inner(ease), prev:sing_logs(sung_at)")
    .eq("day.sung_at", date)
    .lt("prev.sung_at", date)
    .order("sung_at", { referencedTable: "prev", ascending: false })
    .limit(1, { referencedTable: "prev" });
  if (error) throw new Error("歌唱記録の読み込みに失敗しました");
  return summarizeDay(date, (data ?? []) as DayRow[]);
}

/** 記録のある最近の日（新しい順）。日付の候補に使う */
export async function listSingDays(supabase: Client, max = 8): Promise<string[]> {
  const { data, error } = await supabase
    .from("sing_logs")
    .select("sung_at")
    .order("sung_at", { ascending: false })
    .limit(500);
  if (error) throw new Error("歌唱記録の読み込みに失敗しました");
  return [...new Set((data ?? []).map((l) => l.sung_at as string))].slice(0, max);
}

/** 「2027年1月2日（土）」 */
export function formatDayTitle(date: string): string {
  const w = "日月火水木金土"[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${formatDateJa(date)}（${w}）`;
}

export const dayShareHref = (date?: string) => (date ? `/stats/day?date=${date}` : "/stats/day");
