import type { createClient } from "@/lib/supabase/server";
import { UUID_PATTERN } from "../songs/validate";
import type { SetlistDetail, SetlistItem, SetlistSummary } from "./types";

type Client = Awaited<ReturnType<typeof createClient>>;

type RawSetlistRow = {
  id: string;
  name: string;
  memo: string | null;
  planned_date: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  item_count?: number;
  sung_count?: number;
};

type RawSetlistItemRow = {
  item_id: string;
  position: number;
  sung: boolean;
  song_id: string;
  title: string;
  artist: string;
  song_key: number | null;
  memo: string | null;
  last_sung_at: string | null;
  sung_count: number;
  last_ease: number | null;
  tags: { id: string; name: string }[] | null;
};

function toSummary(r: RawSetlistRow): SetlistSummary {
  return {
    id: r.id,
    name: r.name,
    memo: r.memo,
    plannedDate: r.planned_date,
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    itemCount: r.item_count ?? 0,
    sungCount: r.sung_count ?? 0,
  };
}

function toItem(r: RawSetlistItemRow): SetlistItem {
  return {
    itemId: r.item_id,
    position: r.position,
    sung: r.sung,
    songId: r.song_id,
    title: r.title,
    artist: r.artist,
    songKey: r.song_key,
    memo: r.memo,
    lastSungAt: r.last_sung_at,
    sungCount: r.sung_count,
    lastEase: r.last_ease,
    tags: r.tags ?? [],
  };
}

/** セットリスト一覧を取得する（p_archived: false=アクティブ、true=アーカイブ済み、null=全件） */
export async function listSetlists(
  supabase: Client,
  archived: boolean | null = false,
): Promise<SetlistSummary[]> {
  const { data, error } = await supabase.rpc("list_setlists", { p_archived: archived });
  if (error) throw new Error("セットリストの読み込みに失敗しました");
  return ((data ?? []) as RawSetlistRow[]).map(toSummary);
}

/** セットリスト1件と、その中の曲一覧（曲順・直近の歌いやすさ付き）を取得する */
export async function getSetlist(supabase: Client, id: string): Promise<SetlistDetail | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const [meta, items] = await Promise.all([
    supabase
      .from("setlists")
      .select("id, name, memo, planned_date, archived_at, created_at, updated_at")
      .eq("id", id)
      .maybeSingle(),
    supabase.rpc("get_setlist_items", { p_setlist_id: id }),
  ]);
  if (!meta.data) return null;
  if (items.error) throw new Error("セットリストの曲の読み込みに失敗しました");
  const rows = ((items.data ?? []) as RawSetlistItemRow[]).map(toItem);
  const summary = toSummary(meta.data as RawSetlistRow);
  return {
    ...summary,
    itemCount: rows.length,
    sungCount: rows.filter((x) => x.sung).length,
    items: rows,
  };
}
