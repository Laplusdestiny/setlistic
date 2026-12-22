"use server";

import { isValidDate, todayJst } from "@/lib/format";
import { listSetlists } from "@/lib/setlists/queries";
import { sortSetlists } from "@/lib/setlists/sort";
import type { SetlistSummary } from "@/lib/setlists/types";
import { SETLIST_NAME_MAX, validateSetlistInput, validateUuidList } from "@/lib/setlists/validate";
import { toSingLogPayload } from "@/lib/songs/sing-log";
import { UUID_PATTERN } from "@/lib/songs/validate";
import { requireUser } from "@/lib/supabase/user";

type Fail = { status: "error"; message: string };
const FAIL: Fail = { status: "error", message: "保存できませんでした。もう一度お試しください。" };
const NOT_FOUND: Fail = { status: "error", message: "セットリストが見つかりません。" };

const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_PATTERN.test(v);

/** 追加ダイアログ用：利用中のセットリスト一覧を、一覧画面と同じ予定日の近い順で取得する */
export async function listActiveSetlistsAction(): Promise<
  { status: "ok"; setlists: SetlistSummary[] } | Fail
> {
  const { supabase } = await requireUser();
  try {
    const setlists = await listSetlists(supabase, false);
    return { status: "ok", setlists: sortSetlists(setlists, "planned", todayJst()) };
  } catch {
    return { status: "error", message: "セットリストの読み込みに失敗しました。" };
  }
}

export async function createSetlistAction(
  raw: unknown,
): Promise<{ status: "ok"; id: string } | Fail> {
  const { supabase } = await requireUser();
  const parsed = validateSetlistInput(raw);
  if (!parsed.ok) return { status: "error", message: parsed.error };

  const rawSongIds = (raw as { songIds?: unknown }).songIds;
  let songIds: string[] = [];
  if (rawSongIds !== undefined) {
    const ids = validateUuidList(rawSongIds);
    if (!ids.ok) return { status: "error", message: ids.error };
    songIds = ids.value;
  }

  const { data, error } = await supabase.rpc("create_setlist", {
    p_name: parsed.value.name,
    p_memo: parsed.value.memo,
    p_planned_date: parsed.value.plannedDate,
    p_song_ids: songIds,
  });
  if (error || typeof data !== "string") return FAIL;
  return { status: "ok", id: data };
}

export async function updateSetlistAction(
  id: string,
  raw: unknown,
): Promise<{ status: "ok" } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(id)) return NOT_FOUND;
  const parsed = validateSetlistInput(raw);
  if (!parsed.ok) return { status: "error", message: parsed.error };

  const { error } = await supabase
    .from("setlists")
    .update({
      name: parsed.value.name,
      memo: parsed.value.memo,
      planned_date: parsed.value.plannedDate,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  return error ? FAIL : { status: "ok" };
}

export async function setSetlistArchivedAction(
  id: string,
  archived: boolean,
): Promise<{ status: "ok" } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(id)) return NOT_FOUND;
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("setlists")
    .update({ archived_at: archived ? now : null, updated_at: now })
    .eq("id", id);
  return error ? FAIL : { status: "ok" };
}

export async function deleteSetlistAction(id: string): Promise<{ status: "ok" } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(id)) return NOT_FOUND;
  const { error } = await supabase.from("setlists").delete().eq("id", id);
  return error
    ? { status: "error", message: "削除できませんでした。もう一度お試しください。" }
    : { status: "ok" };
}

export async function duplicateSetlistAction(
  id: string,
  opts?: { name?: string; plannedDate?: string | null },
): Promise<{ status: "ok"; id: string } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(id)) return NOT_FOUND;

  const name = typeof opts?.name === "string" ? opts.name.trim().slice(0, SETLIST_NAME_MAX) : "";
  let plannedDate: string | null = null;
  if (opts?.plannedDate !== undefined && opts.plannedDate !== null && opts.plannedDate !== "") {
    if (!isValidDate(opts.plannedDate))
      return { status: "error", message: "日付が正しくありません" };
    plannedDate = opts.plannedDate;
  }

  const { data, error } = await supabase.rpc("duplicate_setlist", {
    p_setlist_id: id,
    p_name: name || null,
    p_planned_date: plannedDate,
  });
  if (error) return error.code === "P0002" ? NOT_FOUND : FAIL;
  if (typeof data !== "string") return FAIL;
  return { status: "ok", id: data };
}

export async function addSetlistItemsAction(
  setlistId: string,
  songIds: unknown,
): Promise<{ status: "ok"; added: number } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(setlistId)) return NOT_FOUND;
  const parsed = validateUuidList(songIds);
  if (!parsed.ok) return { status: "error", message: parsed.error };
  if (parsed.value.length === 0) return { status: "ok", added: 0 };

  const { data, error } = await supabase.rpc("add_setlist_items", {
    p_setlist_id: setlistId,
    p_song_ids: parsed.value,
  });
  if (error) return error.code === "P0002" ? NOT_FOUND : FAIL;
  return { status: "ok", added: typeof data === "number" ? data : 0 };
}

export async function reorderSetlistItemsAction(
  setlistId: string,
  itemIds: unknown,
): Promise<{ status: "ok" } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(setlistId)) return NOT_FOUND;
  const parsed = validateUuidList(itemIds);
  if (!parsed.ok) return { status: "error", message: parsed.error };

  const { error } = await supabase.rpc("reorder_setlist_items", {
    p_setlist_id: setlistId,
    p_item_ids: parsed.value,
  });
  if (error) return error.code === "P0002" ? NOT_FOUND : FAIL;
  return { status: "ok" };
}

export async function removeSetlistItemAction(
  setlistId: string,
  itemId: string,
): Promise<{ status: "ok" } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(setlistId) || !isUuid(itemId)) return NOT_FOUND;
  const { error } = await supabase.rpc("remove_setlist_item", {
    p_setlist_id: setlistId,
    p_item_id: itemId,
  });
  if (error) return error.code === "P0002" ? NOT_FOUND : FAIL;
  return { status: "ok" };
}

export async function toggleSetlistItemSungAction(
  setlistId: string,
  itemId: string,
  sung: boolean,
): Promise<{ status: "ok" } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(setlistId) || !isUuid(itemId)) return NOT_FOUND;
  const { error } = await supabase.rpc("set_setlist_item_sung", {
    p_setlist_id: setlistId,
    p_item_id: itemId,
    p_sung: Boolean(sung),
  });
  if (error) return error.code === "P0002" ? NOT_FOUND : FAIL;
  return { status: "ok" };
}

export async function resetSetlistSungAction(setlistId: string): Promise<{ status: "ok" } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(setlistId)) return NOT_FOUND;
  const { error } = await supabase.rpc("reset_setlist_sung", { p_setlist_id: setlistId });
  if (error) return error.code === "P0002" ? NOT_FOUND : FAIL;
  return { status: "ok" };
}

export async function recordSetlistSingAction(raw: {
  setlistId: string;
  itemId: string;
  songId: string;
  sungAt?: string;
  ease?: number | null;
  note?: string | null;
}): Promise<{ status: "ok" } | Fail> {
  const { supabase } = await requireUser();
  if (!isUuid(raw?.setlistId) || !isUuid(raw?.itemId)) return NOT_FOUND;
  const payload = toSingLogPayload(
    { songId: raw.songId, sungAt: raw.sungAt, ease: raw.ease, note: raw.note },
    todayJst(),
  );
  if (!payload.ok) return { status: "error", message: payload.error };

  const { error } = await supabase.rpc("record_setlist_sing", {
    p_setlist_id: raw.setlistId,
    p_item_id: raw.itemId,
    p_sung_at: payload.value.sungAt,
    p_ease: payload.value.ease,
    p_note: payload.value.note,
  });
  if (error) return error.code === "P0002" ? NOT_FOUND : FAIL;
  return { status: "ok" };
}
