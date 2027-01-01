import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { formatDuration, todayJst } from "@/lib/format";
import { describeConditions, normalizeConditions, pickRandom } from "@/lib/search/conditions";
import { analyzeEaseFlow, easeLabel } from "@/lib/setlists/ease-flow";
import { getSetlist, listSetlists } from "@/lib/setlists/queries";
import { sortSetlists } from "@/lib/setlists/sort";
import {
  SETLIST_ITEMS_MAX,
  SETLIST_MEMO_MAX,
  SETLIST_NAME_MAX,
  validateSetlistInput,
  validateUuidList,
} from "@/lib/setlists/validate";
import { toBulkTagPayload } from "@/lib/songs/bulk-tags";
import {
  getSingState,
  getSong,
  listCustomFields,
  listSavedSearches,
  listTagsWithCount,
  searchSongs,
  type SongRow,
  type TagWithCount,
} from "@/lib/songs/queries";
import { lookupSong, registerSong, type LookupError } from "@/lib/songs/register";
import { toSingLogPayload } from "@/lib/songs/sing-log";
import { DEFAULT_SORT, SORT_KEYS } from "@/lib/songs/sort";
import { UUID_PATTERN } from "@/lib/songs/validate";
import type { BearerAuth } from "@/lib/supabase/bearer";
import type { createClient } from "@/lib/supabase/server";
import { dedupeTagNames, normalizeTagName, tagNameFromInput } from "@/lib/tags/normalize";

type Client = Awaited<ReturnType<typeof createClient>>;

export type McpToolContext = {
  supabase: Client;
  userId: string;
  today?: string;
  rng?: () => number;
};

export type McpToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function okResult(summary: string, data: unknown): McpToolResult {
  return {
    content: [{ type: "text", text: `${summary}\n\n${JSON.stringify(data, null, 2)}` }],
  };
}

function errorResult(message: string, data?: unknown): McpToolResult {
  const text = data ? `${message}\n\n${JSON.stringify(data, null, 2)}` : message;
  return {
    isError: true,
    content: [{ type: "text", text }],
  };
}

/**
 * 曲の要約 JSON。ジャケット画像（artwork_url）は曲の詳細画面だけに出すルールのた
 * め含めない。
 */
function formatSongSummary(song: SongRow) {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    song_key: song.songKey,
    tags: song.tags.map((t) => t.name),
    last_sung_at: song.lastSungAt,
    sung_count: song.sungCount,
  };
}

/** タグ名（別名含む）→ 既存タグ ID の索引を作る */
function buildTagIndex(tags: TagWithCount[]): Map<string, TagWithCount> {
  const map = new Map<string, TagWithCount>();
  for (const tag of tags) {
    map.set(normalizeTagName(tag.name), tag);
    for (const alias of tag.aliases) {
      const key = normalizeTagName(alias);
      if (key && !map.has(key)) map.set(key, tag);
    }
  }
  return map;
}

function resolveTagNames(
  names: string[] | undefined,
  index: Map<string, TagWithCount>,
): { ids: string[]; missing: string[] } {
  const ids: string[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const raw of names ?? []) {
    const clean = tagNameFromInput(raw);
    const key = normalizeTagName(clean);
    if (!key) continue;
    const hit = index.get(key);
    if (hit) {
      if (!seen.has(hit.id)) {
        seen.add(hit.id);
        ids.push(hit.id);
      }
    } else {
      missing.push(clean);
    }
  }
  return { ids, missing };
}

const LOOKUP_ERROR_MESSAGES: Record<LookupError, string> = {
  empty: "URL を入力してください。",
  not_url:
    "URL が見つかりませんでした。Apple Music / Spotify / YouTube Music の共有 URL を渡してください。",
  album_only: "アルバム全体の URL は登録できません。曲単体の URL を渡してください。",
  not_song: "曲のページではないようです。曲単体の URL を渡してください。",
  unsupported_service:
    "このサービスには対応していません。Apple Music / Spotify / YouTube Music の URL に対応しています。",
  not_found: "指定された URL の曲情報が見つかりませんでした。",
  network: "曲情報の取得中に通信エラーが起きました。しばらくしてからもう一度お試しください。",
  source_failed:
    "外部サービスから曲情報を取得できませんでした。しばらくしてからもう一度お試しください。",
  source_meta_not_found: "ページから曲名やアーティスト名を読み取れませんでした。",
};

// ───────── 入力スキーマ ─────────

export const searchSongsInputSchema = z.object({
  query: z
    .string()
    .max(200)
    .optional()
    .describe("曲名・アーティスト・メモのキーワード（空白区切りで AND 検索）"),
  include_tags: z
    .array(z.string())
    .max(30)
    .optional()
    .describe('含めるタグ名の配列（例：["十八番", "盛り上がる"]）'),
  tag_mode: z.enum(["and", "or"]).optional().describe("include_tags の結合方法。既定は and"),
  exclude_tags: z
    .array(z.string())
    .max(30)
    .optional()
    .describe('除外するタグ名の配列（例：["練習中"]）'),
  sort: z
    .enum(SORT_KEYS)
    .optional()
    .describe("並び順。既定は created_desc（最近追加順）。last_sung_asc で最近歌っていない順"),
  limit: z.number().int().min(1).max(50).optional().describe("返す最大件数（1〜50、既定 20）"),
});

export const getSongInputSchema = z.object({
  song_id: z.string().describe("曲の ID（UUID）"),
});

export const emptyInputSchema = z.object({});

export const randomSongsInputSchema = z.object({
  query: z.string().max(200).optional().describe("キーワード絞り込み（任意）"),
  include_tags: z.array(z.string()).max(30).optional().describe("含めるタグ名の配列（任意）"),
  tag_mode: z.enum(["and", "or"]).optional().describe("include_tags の結合方法。既定は and"),
  exclude_tags: z.array(z.string()).max(30).optional().describe("除外するタグ名の配列（任意）"),
  count: z.number().int().min(1).max(10).optional().describe("選ぶ曲数（1〜10、既定 3）"),
});

export const addSongFromUrlInputSchema = z.object({
  url: z
    .string()
    .min(1)
    .max(2000)
    .describe("Apple Music / Spotify / YouTube Music の曲 URL（共有テキストごとでも可）"),
  tags: z
    .array(z.string())
    .max(30)
    .optional()
    .describe("登録時に付けるタグ名の配列（既存にない名前は新規作成）"),
  allow_similar: z
    .boolean()
    .optional()
    .describe(
      "同じ曲かもしれない曲（曲名とアーティストが同じ）が登録済みでも登録するか。既定は false。結果が status: similar だったあと、ユーザーがそれでも登録すると答えたときだけ true にする",
    ),
});

export const updateSongTagsInputSchema = z.object({
  song_id: z.string().describe("曲の ID（UUID）"),
  add: z
    .array(z.string())
    .max(30)
    .optional()
    .describe("付けるタグ名の配列（既存にない名前は新規作成）"),
  remove: z.array(z.string()).max(30).optional().describe("外すタグ名の配列"),
});

export const recordSingInputSchema = z.object({
  song_id: z.string().describe("曲の ID（UUID）"),
  sung_at: z.string().optional().describe("歌った日（YYYY-MM-DD）。省略すると日本時間の今日"),
  ease: z
    .number()
    .int()
    .min(1)
    .max(5)
    .optional()
    .describe(
      "歌いやすさ（1〜5、任意）。数字が小さいほど歌いやすい：1=余裕、2=歌いやすい、3=ふつう、4=やや辛い、5=辛かった",
    ),
  note: z.string().max(200).optional().describe("歌唱メモ（200文字まで、任意）"),
});

export const listSetlistsInputSchema = z.object({
  status: z
    .enum(["active", "archived", "all"])
    .optional()
    .describe(
      "取得対象。active（利用中のみ・既定）/ archived（アーカイブ済みのみ）/ all（すべて）",
    ),
});

export const getSetlistInputSchema = z.object({
  setlist_id: z.string().describe("セットリストの ID（UUID）"),
});

export const createSetlistInputSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(SETLIST_NAME_MAX)
    .describe("セットリスト名（例：「来週のヒトカラ」）"),
  memo: z.string().max(SETLIST_MEMO_MAX).optional().describe("メモ（任意）"),
  planned_date: z.string().optional().describe("予定日・実施日（YYYY-MM-DD、任意）"),
  song_ids: z
    .array(z.string())
    .max(SETLIST_ITEMS_MAX)
    .optional()
    .describe("最初に入れる曲 ID（UUID）の配列（指定した順に入る、任意）"),
});

export const addSongsToSetlistInputSchema = z.object({
  setlist_id: z.string().describe("セットリストの ID（UUID）"),
  song_ids: z
    .array(z.string())
    .min(1)
    .max(SETLIST_ITEMS_MAX)
    .describe("末尾に追加する曲 ID（UUID）の配列"),
});

export const reorderSetlistInputSchema = z.object({
  setlist_id: z.string().describe("セットリストの ID（UUID）"),
  item_ids: z
    .array(z.string())
    .min(1)
    .max(SETLIST_ITEMS_MAX)
    .describe("新しい順番の item_id（get_setlist で取得できる UUID）配列"),
});

// ───────── 各ツールの本体 ─────────

export async function runSearchSongs(
  ctx: McpToolContext,
  input: z.infer<typeof searchSongsInputSchema>,
): Promise<McpToolResult> {
  const limit = input.limit ?? 20;
  const tagMode = input.tag_mode ?? "and";
  const allTags =
    input.include_tags?.length || input.exclude_tags?.length
      ? await listTagsWithCount(ctx.supabase)
      : [];
  const index = buildTagIndex(allTags);
  const inc = resolveTagNames(input.include_tags, index);
  const exc = resolveTagNames(input.exclude_tags, index);
  const missingTags = [...new Set([...inc.missing, ...exc.missing])];

  // 指定された必須タグが見つからない場合は、全曲返さずに 0 件として案内する
  const impossibleInclude =
    (input.include_tags?.length ?? 0) > 0 &&
    ((tagMode === "and" && inc.missing.length > 0) || inc.ids.length === 0);

  if (impossibleInclude) {
    return okResult(
      `指定されたタグ（${inc.missing.join("、")}）が見つからなかったため、一致する曲はありませんでした。`,
      { total: 0, returned: 0, missing_tags: missingTags, songs: [] },
    );
  }

  const conditions = normalizeConditions({
    q: input.query ?? "",
    include: inc.ids,
    exclude: exc.ids,
    tagMode,
    sort: input.sort ?? null,
  });
  const rows = await searchSongs(ctx.supabase, conditions, input.sort ?? DEFAULT_SORT);
  const sliced = rows.slice(0, limit);
  const summary =
    rows.length === 0
      ? "条件に合う曲は見つかりませんでした。"
      : `${rows.length}件中 ${sliced.length}件の曲を返します。`;
  return okResult(summary, {
    total: rows.length,
    returned: sliced.length,
    missing_tags: missingTags,
    songs: sliced.map(formatSongSummary),
  });
}

export async function runGetSong(
  ctx: McpToolContext,
  input: z.infer<typeof getSongInputSchema>,
): Promise<McpToolResult> {
  if (!UUID_PATTERN.test(input.song_id)) {
    return errorResult("曲 ID の形式が正しくありません。");
  }
  const [song, singState, customFieldDefs] = await Promise.all([
    getSong(ctx.supabase, input.song_id),
    getSingState(ctx.supabase, input.song_id),
    listCustomFields(ctx.supabase),
  ]);
  if (!song) {
    return errorResult("指定された曲が見つかりません。");
  }

  const customFields: Record<string, unknown> = {};
  for (const def of customFieldDefs) {
    if (def.hidden) continue;
    if (Object.prototype.hasOwnProperty.call(song.fields, def.id)) {
      customFields[def.name] = song.fields[def.id];
    }
  }

  return okResult(`「${song.title}」（${song.artist}）の詳細を取得しました。`, {
    id: song.id,
    title: song.title,
    artist: song.artist,
    song_key: song.songKey,
    memo: song.memo,
    tags: song.tags.map((t) => t.name),
    last_sung_at: singState.lastSungAt,
    sung_count: singState.sungCount,
    apple_url: song.appleUrl,
    source_service: song.sourceService,
    source_url: song.sourceUrl,
    custom_fields: customFields,
    recent_sing_logs: singState.logs.slice(0, 10).map((l) => ({
      sung_at: l.sungAt,
      ease: l.ease,
      note: l.note,
    })),
  });
}

export async function runListTags(ctx: McpToolContext): Promise<McpToolResult> {
  const [tags, groupsRes] = await Promise.all([
    listTagsWithCount(ctx.supabase),
    ctx.supabase.from("tag_groups").select("id, name").order("sort_order"),
  ]);
  const groupNameById = new Map<string, string>(
    ((groupsRes.data as { id: string; name: string }[] | null) ?? []).map((g) => [g.id, g.name]),
  );
  const items = tags.map((t) => ({
    id: t.id,
    name: t.name,
    group_name: t.groupId ? (groupNameById.get(t.groupId) ?? null) : null,
    count: t.count,
    aliases: t.aliases,
  }));
  return okResult(`${items.length}件のタグがあります。`, {
    total: items.length,
    tags: items,
  });
}

export async function runListSavedSearches(ctx: McpToolContext): Promise<McpToolResult> {
  const [saved, tags] = await Promise.all([
    listSavedSearches(ctx.supabase),
    listTagsWithCount(ctx.supabase),
  ]);
  const tagNameById = new Map(tags.map((t) => [t.id, t.name]));
  const items = saved.map((s) => ({
    id: s.id,
    name: s.name,
    summary: describeConditions(s.conditions, (id) => tagNameById.get(id)),
    conditions: s.conditions,
  }));
  return okResult(`${items.length}件の保存した検索があります。`, {
    total: items.length,
    saved_searches: items,
  });
}

export async function runRandomSongs(
  ctx: McpToolContext,
  input: z.infer<typeof randomSongsInputSchema>,
): Promise<McpToolResult> {
  const count = input.count ?? 3;
  const tagMode = input.tag_mode ?? "and";
  const allTags =
    input.include_tags?.length || input.exclude_tags?.length
      ? await listTagsWithCount(ctx.supabase)
      : [];
  const index = buildTagIndex(allTags);
  const inc = resolveTagNames(input.include_tags, index);
  const exc = resolveTagNames(input.exclude_tags, index);
  const missingTags = [...new Set([...inc.missing, ...exc.missing])];

  const impossibleInclude =
    (input.include_tags?.length ?? 0) > 0 &&
    ((tagMode === "and" && inc.missing.length > 0) || inc.ids.length === 0);

  if (impossibleInclude) {
    return okResult(
      `指定されたタグ（${inc.missing.join("、")}）が見つからなかったため、選べる曲はありませんでした。`,
      {
        picked_count: 0,
        eligible_count: 0,
        excluded_sung_today: 0,
        missing_tags: missingTags,
        songs: [],
      },
    );
  }

  const conditions = normalizeConditions({
    q: input.query ?? "",
    include: inc.ids,
    exclude: exc.ids,
    tagMode,
  });
  const rows = await searchSongs(ctx.supabase, conditions, DEFAULT_SORT);
  if (rows.length === 0) {
    return okResult("条件に合う曲が見つかりませんでした。", {
      picked_count: 0,
      eligible_count: 0,
      excluded_sung_today: 0,
      missing_tags: missingTags,
      songs: [],
    });
  }

  const today = ctx.today ?? todayJst();
  const eligible = rows.filter((s) => s.lastSungAt !== today);
  const excludedSungToday = rows.length - eligible.length;

  if (eligible.length === 0) {
    return okResult(`条件に合う ${rows.length} 曲は、すべて今日（${today}）すでに歌っています。`, {
      picked_count: 0,
      eligible_count: 0,
      excluded_sung_today: excludedSungToday,
      missing_tags: missingTags,
      songs: [],
    });
  }

  const pool = [...eligible];
  const picked: SongRow[] = [];
  const target = Math.min(count, pool.length);
  while (picked.length < target) {
    const choice = pickRandom(pool, ctx.rng)!;
    picked.push(choice);
    pool.splice(pool.indexOf(choice), 1);
  }

  return okResult(
    `今日まだ歌っていない ${eligible.length} 曲の中から、${picked.length} 曲をランダムに選びました。`,
    {
      picked_count: picked.length,
      eligible_count: eligible.length,
      excluded_sung_today: excludedSungToday,
      missing_tags: missingTags,
      songs: picked.map(formatSongSummary),
    },
  );
}

export async function runAddSongFromUrl(
  ctx: McpToolContext,
  input: z.infer<typeof addSongFromUrlInputSchema>,
): Promise<McpToolResult> {
  const lookup = await lookupSong(ctx.supabase, input.url.slice(0, 2000));
  if (lookup.status === "error") {
    return errorResult(LOOKUP_ERROR_MESSAGES[lookup.reason], {
      reason: lookup.reason,
      service: lookup.service ?? null,
    });
  }

  if (lookup.duplicate) {
    return okResult(
      `「${lookup.duplicate.title}」はすでにレパートリーに登録されています（登録は行っていません）。`,
      {
        status: "duplicate",
        existing_song: lookup.duplicate,
      },
    );
  }

  // Spotify / YouTube Music で確信がない場合は、勝手に登録せず候補を返して確認を促す
  if (lookup.external && lookup.external.confidence !== "confident") {
    const candidates = lookup.external.candidates.map((c) => ({
      title: c.draft.title,
      artist: c.draft.artist,
      album: c.draft.album,
      apple_url: c.draft.appleUrl,
      already_registered: Boolean(c.duplicate),
    }));
    const sourceInfo = {
      title: lookup.external.source.draft.title,
      artist: lookup.external.source.draft.artist,
      source_service: lookup.external.service,
      source_url: lookup.external.source.draft.sourceUrl,
    };
    const msg =
      lookup.external.confidence === "needs_confirmation"
        ? "Apple Music の候補が複数あるか一致に確信がないため、自動登録しませんでした。候補を確認するか、Setlistic の画面から登録してください。"
        : "Apple Music で一致する曲が見つからなかったため、自動登録しませんでした。Setlistic の画面から確認して登録してください。";
    return okResult(msg, {
      status: lookup.external.confidence,
      source: sourceInfo,
      candidates,
    });
  }

  const wantedTags = dedupeTagNames(input.tags ?? []);
  const tagIds: string[] = [];
  const newTags: { name: string }[] = [];
  if (wantedTags.length > 0) {
    const existing = await listTagsWithCount(ctx.supabase);
    const index = buildTagIndex(existing);
    for (const name of wantedTags) {
      const hit = index.get(normalizeTagName(name));
      if (hit) tagIds.push(hit.id);
      else newTags.push({ name });
    }
  }

  const saved = await registerSong(ctx.supabase, {
    draft: lookup.draft,
    songKey: 0,
    memo: "",
    tagIds,
    newTags,
    allowSimilar: input.allow_similar === true,
  });

  if (saved.status === "similar") {
    return okResult(
      `「${lookup.draft.title}」（${lookup.draft.artist}）と同じ曲かもしれない曲が、すでにレパートリーにあります（登録は行っていません）。登録済みの曲を伝えて、それでも登録するかをユーザーに確かめてください。登録するときは allow_similar を true にして、もう一度呼んでください。`,
      {
        status: "similar",
        song: {
          title: lookup.draft.title,
          artist: lookup.draft.artist,
          album: lookup.draft.album,
          duration: formatDuration(lookup.draft.durationMs),
        },
        similar_songs: saved.songs.map(({ durationMs, ...s }) => ({
          ...s,
          duration: formatDuration(durationMs),
        })),
      },
    );
  }
  if (saved.status === "duplicate") {
    return okResult(`「${lookup.draft.title}」はすでにレパートリーに登録されています。`, {
      status: "duplicate",
    });
  }
  if (saved.status === "limit") {
    return errorResult("登録できる曲数の上限に達しているため、これ以上登録できません。", {
      status: "limit",
    });
  }
  if (saved.status === "error") {
    return errorResult(saved.message, { status: "error" });
  }

  return okResult(
    `「${lookup.draft.title}」（${lookup.draft.artist}）をレパートリーに登録しました。`,
    {
      status: "ok",
      song: {
        id: saved.id,
        title: lookup.draft.title,
        artist: lookup.draft.artist,
        song_key: 0,
        tags: wantedTags,
      },
    },
  );
}

export async function runUpdateSongTags(
  ctx: McpToolContext,
  input: z.infer<typeof updateSongTagsInputSchema>,
): Promise<McpToolResult> {
  if (!UUID_PATTERN.test(input.song_id)) {
    return errorResult("曲 ID の形式が正しくありません。");
  }
  const song = await getSong(ctx.supabase, input.song_id);
  if (!song) {
    return errorResult("指定された曲が見つかりません。");
  }

  const existing = await listTagsWithCount(ctx.supabase);
  const index = buildTagIndex(existing);

  const addTagIds: string[] = [];
  const newTags: { name: string }[] = [];
  for (const name of dedupeTagNames(input.add ?? [])) {
    const hit = index.get(normalizeTagName(name));
    if (hit) addTagIds.push(hit.id);
    else newTags.push({ name });
  }

  const rem = resolveTagNames(input.remove, index);
  const payload = toBulkTagPayload({
    songIds: [input.song_id],
    addTagIds,
    newTags,
    removeTagIds: rem.ids,
  });
  if (!payload.ok) {
    return errorResult(payload.error);
  }

  const { error } = await ctx.supabase.rpc("bulk_edit_song_tags", {
    p_song_ids: payload.value.songIds,
    p_add_tag_ids: payload.value.addTagIds,
    p_new_tags: payload.value.newTags,
    p_remove_tag_ids: payload.value.removeTagIds,
  });
  if (error) {
    return errorResult("タグを更新できませんでした。もう一度お試しください。");
  }

  const updated = await getSong(ctx.supabase, input.song_id);
  return okResult(`「${song.title}」のタグを更新しました。`, {
    song_id: input.song_id,
    title: song.title,
    tags: (updated ?? song).tags.map((t) => t.name),
    ignored_missing_remove_tags: rem.missing,
  });
}

export async function runRecordSing(
  ctx: McpToolContext,
  input: z.infer<typeof recordSingInputSchema>,
): Promise<McpToolResult> {
  const payload = toSingLogPayload(
    {
      songId: input.song_id,
      sungAt: input.sung_at,
      ease: input.ease,
      note: input.note,
    },
    ctx.today ?? todayJst(),
  );
  if (!payload.ok) {
    return errorResult(payload.error);
  }

  const song = await getSong(ctx.supabase, payload.value.songId);
  if (!song) {
    return errorResult("指定された曲が見つかりません。");
  }

  const { error } = await ctx.supabase.from("sing_logs").insert({
    user_id: ctx.userId,
    song_id: payload.value.songId,
    sung_at: payload.value.sungAt,
    ease: payload.value.ease,
    note: payload.value.note,
  });
  if (error) {
    return errorResult("歌唱記録を保存できませんでした。もう一度お試しください。");
  }

  const state = await getSingState(ctx.supabase, payload.value.songId);
  return okResult(
    `「${song.title}」の歌唱記録（${payload.value.sungAt}）を保存しました。累計 ${state.sungCount} 回です。`,
    {
      song_id: payload.value.songId,
      title: song.title,
      sung_at: payload.value.sungAt,
      ease: payload.value.ease,
      note: payload.value.note,
      sung_count: state.sungCount,
      last_sung_at: state.lastSungAt,
    },
  );
}

export async function runListSetlists(
  ctx: McpToolContext,
  input: z.infer<typeof listSetlistsInputSchema>,
): Promise<McpToolResult> {
  const archived = input.status === "archived" ? true : input.status === "all" ? null : false;
  const rows = sortSetlists(
    await listSetlists(ctx.supabase, archived),
    "planned",
    ctx.today ?? todayJst(),
  );
  const label =
    input.status === "archived"
      ? "アーカイブ済みのセットリスト"
      : input.status === "all"
        ? "すべてのセットリスト"
        : "利用中のセットリスト";
  return okResult(`${label}は ${rows.length} 件あります。`, {
    count: rows.length,
    setlists: rows.map((sl) => ({
      id: sl.id,
      name: sl.name,
      memo: sl.memo,
      planned_date: sl.plannedDate,
      archived_at: sl.archivedAt,
      item_count: sl.itemCount,
      sung_count: sl.sungCount,
      updated_at: sl.updatedAt,
    })),
  });
}

export async function runGetSetlist(
  ctx: McpToolContext,
  input: z.infer<typeof getSetlistInputSchema>,
): Promise<McpToolResult> {
  if (!UUID_PATTERN.test(input.setlist_id)) {
    return errorResult("セットリスト ID の形式が正しくありません。UUID を指定してください。");
  }
  const detail = await getSetlist(ctx.supabase, input.setlist_id);
  if (!detail) {
    return errorResult("指定されたセットリストが見つかりませんでした。");
  }
  const flow = analyzeEaseFlow(detail.items);
  return okResult(
    `セットリスト「${detail.name}」（${detail.itemCount} 曲・歌い済み ${detail.sungCount} 曲）。${flow.message}`,
    {
      id: detail.id,
      name: detail.name,
      memo: detail.memo,
      planned_date: detail.plannedDate,
      archived_at: detail.archivedAt,
      item_count: detail.itemCount,
      sung_count: detail.sungCount,
      ease_flow: {
        trend: flow.trend,
        recorded_count: flow.recordedCount,
        total_count: flow.totalCount,
        message: flow.message,
        opener_hint: flow.openerHint,
      },
      items: detail.items.map((it, idx) => ({
        order: idx + 1,
        item_id: it.itemId,
        song_id: it.songId,
        title: it.title,
        artist: it.artist,
        song_key: it.songKey,
        last_ease: it.lastEase,
        last_ease_label: easeLabel(it.lastEase),
        sung: it.sung,
        tags: it.tags.map((t) => t.name),
      })),
    },
  );
}

export async function runCreateSetlist(
  ctx: McpToolContext,
  input: z.infer<typeof createSetlistInputSchema>,
): Promise<McpToolResult> {
  const parsed = validateSetlistInput({
    name: input.name,
    memo: input.memo,
    plannedDate: input.planned_date,
  });
  if (!parsed.ok) return errorResult(parsed.error);

  let songIds: string[] = [];
  if (input.song_ids !== undefined) {
    const ids = validateUuidList(input.song_ids);
    if (!ids.ok) return errorResult(ids.error);
    songIds = ids.value;
  }

  const { data, error } = await ctx.supabase.rpc("create_setlist", {
    p_name: parsed.value.name,
    p_memo: parsed.value.memo,
    p_planned_date: parsed.value.plannedDate,
    p_song_ids: songIds,
  });
  if (error || typeof data !== "string") {
    return errorResult("セットリストを作成できませんでした。指定した曲 ID を確認してください。");
  }
  return okResult(`セットリスト「${parsed.value.name}」を作成しました（${songIds.length} 曲）。`, {
    id: data,
    name: parsed.value.name,
    planned_date: parsed.value.plannedDate,
    memo: parsed.value.memo,
    item_count: songIds.length,
  });
}

export async function runAddSongsToSetlist(
  ctx: McpToolContext,
  input: z.infer<typeof addSongsToSetlistInputSchema>,
): Promise<McpToolResult> {
  if (!UUID_PATTERN.test(input.setlist_id)) {
    return errorResult("セットリスト ID の形式が正しくありません。UUID を指定してください。");
  }
  const ids = validateUuidList(input.song_ids);
  if (!ids.ok) return errorResult(ids.error);

  const { data, error } = await ctx.supabase.rpc("add_setlist_items", {
    p_setlist_id: input.setlist_id,
    p_song_ids: ids.value,
  });
  if (error) {
    return error.code === "P0002"
      ? errorResult("指定されたセットリストが見つかりませんでした。")
      : errorResult("曲を追加できませんでした。指定した曲 ID を確認してください。");
  }
  const added = typeof data === "number" ? data : 0;
  return okResult(
    added > 0
      ? `セットリストに ${added} 曲を追加しました。`
      : "指定された曲はすでにセットリストに入っていました。",
    { setlist_id: input.setlist_id, added },
  );
}

export async function runReorderSetlist(
  ctx: McpToolContext,
  input: z.infer<typeof reorderSetlistInputSchema>,
): Promise<McpToolResult> {
  if (!UUID_PATTERN.test(input.setlist_id)) {
    return errorResult("セットリスト ID の形式が正しくありません。UUID を指定してください。");
  }
  const ids = validateUuidList(input.item_ids);
  if (!ids.ok) return errorResult(ids.error);

  const { error } = await ctx.supabase.rpc("reorder_setlist_items", {
    p_setlist_id: input.setlist_id,
    p_item_ids: ids.value,
  });
  if (error) {
    return error.code === "P0002"
      ? errorResult("指定されたセットリストが見つかりませんでした。")
      : errorResult("曲順を並べ替えられませんでした。もう一度お試しください。");
  }
  return okResult("セットリストの曲順を更新しました。", {
    setlist_id: input.setlist_id,
    item_ids: ids.value,
  });
}

// ───────── MCP サーバーへの登録 ─────────

function authFromCtx(ctx: {
  http?: { authInfo?: { extra?: Record<string, unknown> } };
}): McpToolContext | null {
  const extra = ctx.http?.authInfo?.extra as Partial<BearerAuth> | undefined;
  if (!extra?.supabase || typeof extra.userId !== "string") return null;
  return { supabase: extra.supabase as unknown as Client, userId: extra.userId };
}

function withAuth<T>(fn: (ctx: McpToolContext, input: T) => Promise<McpToolResult>) {
  return async (
    input: T,
    ctx: { http?: { authInfo?: { extra?: Record<string, unknown> } } },
  ): Promise<McpToolResult> => {
    const auth = authFromCtx(ctx);
    if (!auth) {
      return errorResult("認証情報が確認できませんでした。再度接続してください。");
    }
    return fn(auth, input);
  };
}

/** Setlistic の 13 個のツールを MCP サーバーに登録する（削除・アカウント操作は提供しない） */
export function registerSetlisticTools(server: McpServer) {
  server.registerTool(
    "search_songs",
    {
      title: "レパートリーの曲を検索する",
      description:
        "自分のレパートリーから曲を検索します。キーワード・含めるタグ・除外するタグ・並び順で絞り込めます。削除や編集はできません。",
      inputSchema: searchSongsInputSchema,
    },
    withAuth(runSearchSongs),
  );

  server.registerTool(
    "get_song",
    {
      title: "曲の詳細を見る",
      description:
        "曲 ID（UUID）を指定して、曲の詳細・キー・メモ・タグ・カスタム項目・最近の歌唱記録を取得します。編集や削除はできません。",
      inputSchema: getSongInputSchema,
    },
    withAuth(runGetSong),
  );

  server.registerTool(
    "list_tags",
    {
      title: "タグ一覧を見る",
      description:
        "自分のレパートリーにあるタグの一覧（グループ名・曲数・別名）を取得します。タグの削除やグループ編集はできません。",
      inputSchema: emptyInputSchema,
    },
    withAuth(runListTags),
  );

  server.registerTool(
    "list_saved_searches",
    {
      title: "保存した検索を見る",
      description:
        "保存してある検索条件の一覧（名前と条件の要約）を取得します。保存や削除はできません。",
      inputSchema: emptyInputSchema,
    },
    withAuth(runListSavedSearches),
  );

  server.registerTool(
    "random_songs",
    {
      title: "ランダムに曲を選ぶ",
      description:
        "条件に合う曲から、今日すでに歌った曲を除いてランダムに選びます（既定 3 曲、最大 10 曲）。",
      inputSchema: randomSongsInputSchema,
    },
    withAuth(runRandomSongs),
  );

  server.registerTool(
    "add_song_from_url",
    {
      title: "URL から曲を登録する",
      description:
        "Apple Music / Spotify / YouTube Music の曲 URL（共有テキスト可）から曲情報を取得してレパートリーに登録し、指定したタグを付けます。要確認の候補がある場合は自動登録せず候補を返します。同じ曲かもしれない曲（別アルバムの同じ曲など）が登録済みの場合も、登録せずに知らせます。",
      inputSchema: addSongFromUrlInputSchema,
    },
    withAuth(runAddSongFromUrl),
  );

  server.registerTool(
    "update_song_tags",
    {
      title: "曲のタグを付け外しする",
      description:
        "指定した曲にタグを付けたり外したりします。存在しないタグ名を add に指定すると新しく作成します。曲自体の削除はできません。",
      inputSchema: updateSongTagsInputSchema,
    },
    withAuth(runUpdateSongTags),
  );

  server.registerTool(
    "record_sing",
    {
      title: "歌唱記録を残す",
      description:
        "指定した曲を歌った記録（日付・歌いやすさ 1=余裕〜5=辛かった・メモ）を追加します。過去の記録の削除はできません。",
      inputSchema: recordSingInputSchema,
    },
    withAuth(runRecordSing),
  );

  server.registerTool(
    "list_setlists",
    {
      title: "セットリスト一覧を見る",
      description:
        "自分のセットリスト一覧（名前・予定日・曲数・歌い済み数）を取得します。削除はできません。",
      inputSchema: listSetlistsInputSchema,
    },
    withAuth(runListSetlists),
  );

  server.registerTool(
    "get_setlist",
    {
      title: "セットリストの詳細を見る",
      description:
        "セットリスト ID（UUID）を指定して、曲順・キー・直近の歌いやすさ・歌い済み状態・歌いやすさの流れ（推移）を取得します。",
      inputSchema: getSetlistInputSchema,
    },
    withAuth(runGetSetlist),
  );

  server.registerTool(
    "create_setlist",
    {
      title: "セットリストを作成する",
      description:
        "新しいセットリストを作成します。song_ids を渡すと、指定した順番で曲を登録した状態で作成します。",
      inputSchema: createSetlistInputSchema,
    },
    withAuth(runCreateSetlist),
  );

  server.registerTool(
    "add_songs_to_setlist",
    {
      title: "セットリストに曲を追加する",
      description:
        "既存のセットリストの末尾に、指定した曲 ID（UUID）の配列を追加します。すでに入っている曲は無視されます。",
      inputSchema: addSongsToSetlistInputSchema,
    },
    withAuth(runAddSongsToSetlist),
  );

  server.registerTool(
    "reorder_setlist",
    {
      title: "セットリストの曲順を並べ替える",
      description:
        "get_setlist で取得できる item_id の配列を指定して、セットリスト内の曲順を並べ替えます。",
      inputSchema: reorderSetlistInputSchema,
    },
    withAuth(runReorderSetlist),
  );
}
