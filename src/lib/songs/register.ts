import { sanitizeFieldValues } from "@/lib/custom-fields";
import { parseMusicUrl, type ExternalParsed } from "@/lib/songs/apple-url";
import { lookupTrack } from "@/lib/songs/itunes";
import type { Confidence } from "@/lib/songs/match";
import { listCustomFields } from "@/lib/songs/queries";
import { resolveExternal } from "@/lib/songs/resolve";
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

export type Candidate = { draft: SongDraft; duplicate: DuplicateInfo };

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
  | { status: "ok"; draft: SongDraft; duplicate: DuplicateInfo; external?: ExternalInfo }
  | { status: "error"; reason: LookupError; service?: string | null };

export type SaveResult =
  | { status: "ok"; id: string }
  | { status: "duplicate" }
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
  const [dups, sourceDup] = await Promise.all([
    findDuplicates(
      supabase,
      drafts.flatMap((d) => (d.appleTrackId ? [d.appleTrackId] : [])),
    ),
    findSourceDuplicate(supabase, m.source.service, m.source.url),
  ]);
  const withDup = (draft: SongDraft): Candidate => ({
    draft,
    duplicate: draft.appleTrackId ? (dups.get(draft.appleTrackId) ?? null) : sourceDup,
  });

  const source = withDup(m.sourceDraft);
  const candidates = m.candidates.map(withDup);
  const first = m.best ? withDup(m.best) : (candidates[0] ?? source);
  return {
    status: "ok",
    draft: first.draft,
    duplicate: first.duplicate,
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

  const dups = await findDuplicates(supabase, [parsed.trackId]);
  return { status: "ok", draft, duplicate: dups.get(parsed.trackId) ?? null };
}

/** 曲を検証し、DB 関数 register_song で登録する */
export async function registerSong(supabase: Client, raw: unknown): Promise<SaveResult> {
  const payload = toRegisterPayload(raw);
  if (!payload.ok) return { status: "error", message: payload.error };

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
