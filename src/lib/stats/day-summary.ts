import { formatDateJa } from "@/lib/format";
import type { createClient } from "@/lib/supabase/server";
import { KARAOKE_GROUP_NAME } from "@/lib/tags/karaoke";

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

/** 名前と、その曲数 */
export type DayCount = { name: string; songs: number };

export type DaySummary = {
  /** YYYY-MM-DD */
  date: string;
  /** 歌った回数（同じ曲を2回歌えば2） */
  logs: number;
  firstTimes: number;
  /** 歌いやすさ 1〜5 の回数。添字 0 が 1（余裕） */
  ease: number[];
  /** 曲数の多い順 */
  artists: DayCount[];
  /** ジャンル（登録時に取得したもの）ごとの曲数。ジャンルのない曲は含まない */
  genres: DayCount[];
  /** タグごとの曲数。「カラオケ機種」のタグはほぼ全曲に付くので含まない */
  tags: DayCount[];
  /** 歌った曲の長さの合計（2回歌えば2回分）。長さの分かる曲だけを足し、その曲数を songs に持つ */
  time: { minutes: number; songs: number };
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
  genre: string | null;
  duration_ms: number | null;
  tags: { tag: { name: string; group: { name: string } | null } | null }[];
  /** その日の記録 */
  day: { ease: number | null }[];
  /** その日より前の、最後の記録（0〜1件） */
  prev: { sung_at: string }[];
};

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** 名前ごとに数えて、多い順（同じ数なら名前順）に並べる */
function countNames(names: string[]): DayCount[] {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts]
    .map(([name, songs]) => ({ name, songs }))
    .sort((a, b) => b.songs - a.songs || a.name.localeCompare(b.name, "ja"));
}

export function summarizeDay(date: string, rows: DayRow[]): DaySummary {
  const ease = [0, 0, 0, 0, 0];
  let comeback: DaySummary["comeback"] = null;

  for (const r of rows) {
    for (const { ease: e } of r.day) if (e !== null) ease[e - 1]++;
    const last = r.prev[0]?.sung_at;
    const days = last ? daysBetween(last, date) : 0;
    if (days >= COMEBACK_DAYS && days > (comeback?.days ?? 0)) comeback = { title: r.title, days };
  }

  const artists = countNames(rows.map((r) => r.artist));
  const timed = rows.filter((r) => r.duration_ms);
  const totalMs = timed.reduce((ms, r) => ms + r.duration_ms! * r.day.length, 0);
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
    genres: countNames(rows.flatMap((r) => r.genre ?? [])),
    tags: countNames(
      rows.flatMap((r) =>
        r.tags.flatMap(({ tag }) =>
          tag && tag.group?.name !== KARAOKE_GROUP_NAME ? tag.name : [],
        ),
      ),
    ),
    time: { minutes: Math.round(totalMs / 60_000), songs: timed.length },
    comeback,
    songs,
  };
}

/** その日に歌った曲と、それぞれの「その日より前の最後の記録」を読んで集計する */
export async function getDaySummary(supabase: Client, date: string): Promise<DaySummary> {
  const { data, error } = await supabase
    .from("songs")
    .select(
      "id, title, artist, genre, duration_ms, tags:song_tags(tag:tags(name, group:tag_groups(name))), day:sing_logs!inner(ease), prev:sing_logs(sung_at)",
    )
    .eq("day.sung_at", date)
    .lt("prev.sung_at", date)
    .order("sung_at", { referencedTable: "prev", ascending: false })
    .limit(1, { referencedTable: "prev" });
  if (error) throw new Error("歌唱記録の読み込みに失敗しました");
  return summarizeDay(date, (data ?? []) as unknown as DayRow[]);
}

const LOGS_PAGE = 1000;

/** 歌唱記録のある日をすべて（新しい順）。日付の選択肢に使う。1回で読める行数に上限があるので、分けて読む */
export async function listSingDays(supabase: Client): Promise<string[]> {
  const days = new Set<string>();
  for (let from = 0; ; from += LOGS_PAGE) {
    const { data, error } = await supabase
      .from("sing_logs")
      .select("sung_at")
      .order("sung_at", { ascending: false })
      .order("id")
      .range(from, from + LOGS_PAGE - 1);
    if (error) throw new Error("歌唱記録の読み込みに失敗しました");
    for (const l of data ?? []) days.add(l.sung_at);
    if ((data?.length ?? 0) < LOGS_PAGE) return [...days];
  }
}

/** 「2027年1月2日（土）」 */
export function formatDayTitle(date: string): string {
  const w = "日月火水木金土"[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${formatDateJa(date)}（${w}）`;
}

export const dayShareHref = (date?: string) => (date ? `/stats/day?date=${date}` : "/stats/day");
