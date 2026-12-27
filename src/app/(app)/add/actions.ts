"use server";

import { searchTracks } from "@/lib/songs/itunes";
import { findDuplicates, listSongNames, lookupSong, registerSong } from "@/lib/songs/register";
import { findSimilar } from "@/lib/songs/similar";
import { requireUser } from "@/lib/supabase/user";
import type { BulkSaveItem, LookupResult, SaveResult, SearchResult } from "./types";

/** URL（共有テキスト可）から曲情報を取得する。登録時にだけ呼ぶ */
export async function lookupFromUrl(input: string): Promise<LookupResult> {
  const { supabase } = await requireUser();
  return lookupSong(supabase, String(input ?? "").slice(0, 2000));
}

/** キーワード検索（iTunes Search API）。呼び出し頻度の制御（デバウンス）はクライアント側 */
export async function searchSongsAction(term: string): Promise<SearchResult> {
  const { supabase } = await requireUser();
  const q = String(term ?? "")
    .trim()
    .slice(0, 100);
  if ([...q].length < 2) return { status: "error", reason: "too_short" };

  try {
    const results = await searchTracks(q);
    if (results.length === 0) return { status: "ok", results: [] };
    const [dups, names] = await Promise.all([
      findDuplicates(
        supabase,
        results.flatMap((r) => (r.appleTrackId ? [r.appleTrackId] : [])),
      ),
      listSongNames(supabase),
    ]);
    return {
      status: "ok",
      results: results.map((r) => {
        const duplicate = r.appleTrackId ? dups.has(r.appleTrackId) : false;
        return { ...r, duplicate, similar: duplicate ? [] : findSimilar(r, names) };
      }),
    };
  } catch {
    return { status: "error", reason: "network" };
  }
}

/** 1曲の登録。同じ曲かもしれない曲が登録済みなら similar が返る（raw.allowSimilar で登録する） */
export async function saveSongAction(raw: unknown): Promise<SaveResult> {
  const { supabase } = await requireUser();
  return registerSong(supabase, raw);
}

/**
 * まとめて登録の保存（1曲分）。画面から1曲ずつ呼び、進み具合を出す。
 * 全曲に、画面で選んだタグ（既存タグIDと新規タグ名）を付ける。検証は toRegisterPayload が行う
 * （UUIDでないID・長すぎるタグ名などは捨てる）。同じ曲かもしれないことは取得したときに一覧で
 * 知らせてあり、選んだ曲だけが来るので、ここでは確かめない。上限（limit）が返ったら、画面は残りを試さずに止める
 */
export async function saveBulkItemAction(
  draft: unknown,
  tagIds: unknown = [],
  newTags: unknown = [],
): Promise<BulkSaveItem> {
  const { supabase } = await requireUser();
  const title =
    typeof (draft as { title?: unknown } | null)?.title === "string"
      ? (draft as { title: string }).title
      : "";
  const res = await registerSong(supabase, {
    draft,
    songKey: 0,
    memo: "",
    tagIds,
    newTags,
    allowSimilar: true,
  });
  if (res.status === "ok") return { title, status: "ok", id: res.id };
  return {
    title,
    status: res.status === "duplicate" || res.status === "limit" ? res.status : "error",
  };
}
