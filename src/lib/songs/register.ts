import { sanitizeFieldValues } from "@/lib/custom-fields";
import { parseMusicUrl, type ExternalParsed } from "@/lib/songs/apple-url";
import { lookupTrack } from "@/lib/songs/itunes";
import type { Confidence } from "@/lib/songs/match";
import { listCustomFields } from "@/lib/songs/queries";
import { resolveExternal } from "@/lib/songs/resolve";
import { findSimilar, type SimilarSong } from "@/lib/songs/similar";
import { SourceError } from "@/lib/songs/source-fetch";
import type { SongDraft } from "@/lib/songs/types";
import { toRegisterPayload } from "@/lib/songs/validate";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export type DuplicateInfo = { id: string; title: string } | null;

export type LookupError =
  | "empty"
  | "not_url"
  | "album_only"
  | "not_song"
  | "unsupported_service"
  | "not_found"
  | "network"
  /** Spotify / YouTube への通信に失敗（HTTPエラー・タイムアウト） */
  | "source_failed"
  /** 取得できたが曲情報が見つからない */
  | "source_meta_not_found";

/**
 * 登録する曲の候補。
 * - duplicate：登録済みの同じ曲（曲ID、または登録元の URL が同じ）。登録できない
 * - similar：曲名とアーティストが同じ登録済みの曲。知らせるだけで、登録はできる（duplicate があるときは空）
 */
export type Candidate = {
  draft: SongDraft;
  duplicate: DuplicateInfo;
  similar: SimilarSong[];
};

/** Spotify / YouTube Music の URL から取得したときの、iTunes との突き合わせ結果 */
export type ExternalInfo = {
  service: "spotify" | "youtube_music";
  confidence: Confidence;
  /** 取得元の表記のままの下書き */
  source: Candidate;
  /** 要確認のときの候補（最大3件） */
  candidates: Candidate[];
  /** iTunes Search に失敗したため、取得元の値だけで返している */
  itunesFailed: boolean;
};

export type LookupResult =
  | ({ status: "ok"; external?: ExternalInfo } & Candidate)
  | { status: "error"; reason: LookupError; service?: string | null };

export type SaveResult =
  | { status: "ok"; id: string }
  | { status: "duplicate" }
  /** 同じ曲かもしれない曲が登録済み。登録していないので、確かめてから allowSimilar を付けて呼び直す */
  | { status: "similar"; songs: SimilarSong[] }
  | { status: "limit" }
  | { status: "error"; message: string };

const UNIQUE_VIOLATION = "23505";
/** 曲数の上限（DB の enforce_song_limit トリガー）：SQLSTATE 53400 */
const LIMIT_EXCEEDED = "53400";

export async function findDuplicates(
  supabase: Client,
  trackIds: number[],
): Promise<Map<number, DuplicateInfo>> {
  const map = new Map<number, DuplicateInfo>();
  if (trackIds.length === 0) return map;
  // RLS により自分の曲だけが対象になる
  const { data } = await supabase
    .from("songs")
    .select("id, title, apple_track_id")
    .in("apple_track_id", trackIds);
  for (const row of data ?? []) map.set(row.apple_track_id, { id: row.id, title: row.title });
  return map;
}

/** 1回に読む行数（Supabase が1回に返す行数の上限に合わせる） */
const NAMES_PAGE = 1000;

/**
 * 登録済みの全曲の、曲名・アーティスト・アルバム・長さ（同じ曲かもしれない曲を探すため）。
 * 表記の違いを吸収して比べるので、DB では絞り込まずアプリ側で比べる。読めなくても登録は止めない
 */
export async function listSongNames(
  supabase: Client,
): Promise<(SimilarSong & { appleTrackId: number | null })[]> {
  const out: (SimilarSong & { appleTrackId: number | null })[] = [];
  for (let from = 0; ; from += NAMES_PAGE) {
    const { data } = await supabase
      .from("songs")
      .select("id, title, artist, album, duration_ms, apple_track_id")
      .order("created_at")
      .order("id")
      .range(from, from + NAMES_PAGE - 1);
    for (const row of data ?? []) {
      out.push({
        id: row.id,
        title: row.title,
        artist: row.artist,
        album: row.album,
        durationMs: row.duration_ms,
        appleTrackId: row.apple_track_id,
      });
    }
    if ((data?.length ?? 0) < NAMES_PAGE) return out;
  }
}

/** Apple Music に無い曲の重複判定：登録元（サービス＋正規化したURL）が同じ曲 */
async function findSourceDuplicate(
  supabase: Client,
  service: string,
  url: string,
): Promise<DuplicateInfo> {
  const { data } = await supabase
    .from("songs")
    .select("id, title")
    .eq("source_service", service)
    .eq("source_url", url)
    .limit(1);
  return data?.[0] ? { id: data[0].id, title: data[0].title } : null;
}

const SOURCE_ERRORS = {
  unsupported_url: "not_song",
  fetch_failed: "source_failed",
  meta_not_found: "source_meta_not_found",
} as const;

/** Spotify / YouTube Music：取得元の曲情報を iTunes Search で Apple Music の表記にそろえる */
async function lookupExternal(supabase: Client, parsed: ExternalParsed): Promise<LookupResult> {
  let m;
  try {
    m = await resolveExternal(parsed);
  } catch (e) {
    if (!(e instanceof SourceError)) throw e;
    console.warn(`[lookup] ${parsed.service} ${parsed.canonicalUrl}: ${e.code} ${e.message}`);
    return { status: "error", reason: SOURCE_ERRORS[e.code], service: parsed.service };
  }

  // 重複判定は iTunes の曲IDを優先し、無ければ登録元のURLで見る
  const drafts = [m.best, ...m.candidates].filter((d): d is SongDraft => d !== null);
  const [dups, sourceDup, names] = await Promise.all([
    findDuplicates(
      supabase,
      drafts.flatMap((d) => (d.appleTrackId ? [d.appleTrackId] : [])),
    ),
    findSourceDuplicate(supabase, m.source.service, m.source.url),
    listSongNames(supabase),
  ]);
  const withDup = (draft: SongDraft): Candidate => {
    const duplicate = draft.appleTrackId ? (dups.get(draft.appleTrackId) ?? null) : sourceDup;
    return { draft, duplicate, similar: duplicate ? [] : findSimilar(draft, names) };
  };

  const source = withDup(m.sourceDraft);
  const candidates = m.candidates.map(withDup);
  const first = m.best ? withDup(m.best) : (candidates[0] ?? source);
  return {
    status: "ok",
    ...first,
    external: {
      service: m.source.service,
      confidence: m.confidence,
      source,
      candidates,
      itunesFailed: m.itunesFailed,
    },
  };
}

/** URL（共有テキスト可）から曲情報を取得し、登録済みかどうかも調べる */
export async function lookupSong(supabase: Client, input: string): Promise<LookupResult> {
  const parsed = parseMusicUrl(input);
  if (parsed.ok && parsed.service !== "apple_music") return lookupExternal(supabase, parsed);
  if (!parsed.ok) {
    return {
      status: "error",
      reason: parsed.reason,
      service: parsed.reason === "unsupported_service" ? parsed.service : undefined,
    };
  }

  let draft;
  try {
    draft = await lookupTrack(parsed.trackId, parsed.country, parsed.canonicalUrl);
  } catch {
    return { status: "error", reason: "network" };
  }
  if (!draft) return { status: "error", reason: "not_found" };

  const [dups, names] = await Promise.all([
    findDuplicates(supabase, [parsed.trackId]),
    listSongNames(supabase),
  ]);
  const duplicate = dups.get(parsed.trackId) ?? null;
  return { status: "ok", draft, duplicate, similar: duplicate ? [] : findSimilar(draft, names) };
}

/**
 * 曲を検証し、DB 関数 register_song で登録する。
 * 同じ曲かもしれない曲が登録済みなら、登録せずに similar を返す（raw.allowSimilar が true なら確かめない）
 */
export async function registerSong(supabase: Client, raw: unknown): Promise<SaveResult> {
  const payload = toRegisterPayload(raw);
  if (!payload.ok) return { status: "error", message: payload.error };

  if ((raw as { allowSimilar?: unknown }).allowSimilar !== true) {
    const { song } = payload.value;
    const names = await listSongNames(supabase);
    if (song.apple_track_id && names.some((n) => n.appleTrackId === song.apple_track_id)) {
      return { status: "duplicate" };
    }
    const songs = findSimilar({ title: String(song.title), artist: String(song.artist) }, names);
    if (songs.length > 0) return { status: "similar", songs };
  }

  // カスタム項目の値は、サーバーで項目の定義に照らして整える（型・選択肢に合わないものは捨てる）
  const defs = await listCustomFields(supabase);
  const fields = sanitizeFieldValues(defs, (raw as { fields?: unknown }).fields);

  const { data, error } = await supabase.rpc("register_song", {
    p_song: payload.value.song,
    p_tag_ids: payload.value.tagIds,
    p_new_tags: payload.value.newTags,
    p_fields: fields,
  });

  if (error) {
    if (error.code === UNIQUE_VIOLATION) return { status: "duplicate" };
    if (error.code === LIMIT_EXCEEDED) return { status: "limit" };
    return { status: "error", message: "保存できませんでした。もう一度お試しください。" };
  }
  return { status: "ok", id: data as string };
}
