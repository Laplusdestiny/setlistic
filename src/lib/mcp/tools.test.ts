import { beforeEach, describe, expect, it, vi } from "vitest";
import { EASE_LABELS } from "@/lib/setlists/ease-flow";
import type { SongDraft } from "@/lib/songs/types";
import { fakeSupabase, type FakeSupabase } from "@/test/fake-supabase";

vi.mock("@/lib/songs/register", () => ({
  lookupSong: vi.fn(),
  registerSong: vi.fn(),
}));

import { lookupSong, registerSong } from "@/lib/songs/register";
import {
  recordSingInputSchema,
  registerSetlisticTools,
  runAddSongFromUrl,
  runAddSongsToSetlist,
  runCreateSetlist,
  runGetSetlist,
  runGetSong,
  runListSavedSearches,
  runListSetlists,
  runListTags,
  runRandomSongs,
  runRecordSing,
  runReorderSetlist,
  runSearchSongs,
  runUpdateSongTags,
  type McpToolContext,
  type McpToolResult,
} from "./tools";

const TAG_OHAKO = "11111111-1111-4111-8111-111111111111";
const TAG_RENSHU = "22222222-2222-4222-8222-222222222222";
const SONG_1 = "33333333-3333-4333-8333-333333333333";
const SONG_2 = "44444444-4444-4444-8444-444444444444";
const SONG_3 = "55555555-5555-4555-8555-555555555555";
const FIELD_1 = "66666666-6666-4666-8666-666666666666";
const FIELD_HIDDEN = "77777777-7777-4777-8777-777777777777";
const GROUP_1 = "88888888-8888-4888-8888-888888888888";

const TAG_ROWS = [
  {
    id: TAG_OHAKO,
    name: "十八番",
    group_id: GROUP_1,
    sort_order: 0,
    uses: [{ count: 12 }],
    aliases: [{ alias: "おはこ" }],
  },
  {
    id: TAG_RENSHU,
    name: "練習中",
    group_id: GROUP_1,
    sort_order: 1,
    uses: [{ count: 3 }],
    aliases: [],
  },
];

const SEARCH_ROW = (id: string, title: string, lastSungAt: string | null = "2026-11-01") => ({
  id,
  title,
  artist: "YOASOBI",
  song_key: 2,
  memo: "サビ高音",
  apple_url: "https://music.apple.com/jp/song/x/1",
  source_service: "apple_music",
  source_url: null,
  last_sung_at: lastSungAt,
  sung_count: 5,
  tags: [{ id: TAG_OHAKO, name: "十八番" }],
  fields: {},
  artwork_url: "https://is1-ssl.mzstatic.com/image/thumb/secret.jpg",
});

const DRAFT: SongDraft = {
  appleTrackId: 100,
  title: "夜に駆ける",
  artist: "YOASOBI",
  album: "THE BOOK",
  genre: "J-Pop",
  artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/cover.jpg",
  durationMs: 258000,
  releaseDate: "2019-12-15",
  appleUrl: "https://music.apple.com/jp/song/x/100",
  sourceService: "apple_music",
  sourceUrl: null,
};

function parseJson(res: McpToolResult) {
  const text = res.content[0].text;
  const idx = text.indexOf("\n\n");
  return JSON.parse(text.slice(idx + 2));
}

let sb: FakeSupabase;
function makeCtx(
  opts: Parameters<typeof fakeSupabase>[0] = {},
  extra: Partial<McpToolContext> = {},
): McpToolContext {
  sb = fakeSupabase(opts);
  return {
    supabase: sb.client as never,
    userId: "user-1",
    today: "2026-12-06",
    ...extra,
  };
}

beforeEach(() => {
  vi.mocked(lookupSong).mockReset();
  vi.mocked(registerSong).mockReset();
});

describe("search_songs", () => {
  it("タグ名（別名含む）を解決して検索し、limit 件を返す（artwork_url を含めない）", async () => {
    const ctx = makeCtx({
      tables: { tags: { data: TAG_ROWS } },
      rpc: {
        search_songs: {
          data: [SEARCH_ROW(SONG_1, "アイドル"), SEARCH_ROW(SONG_2, "群青")],
        },
      },
    });
    const res = await runSearchSongs(ctx, {
      query: "YOASOBI",
      include_tags: ["#おはこ"],
      exclude_tags: ["練習中"],
      sort: "last_sung_asc",
      limit: 1,
    });
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).not.toContain("artwork");
    const json = parseJson(res);
    expect(json.total).toBe(2);
    expect(json.returned).toBe(1);
    expect(json.missing_tags).toEqual([]);
    expect(json.songs[0]).toEqual({
      id: SONG_1,
      title: "アイドル",
      artist: "YOASOBI",
      song_key: 2,
      tags: ["十八番"],
      last_sung_at: "2026-11-01",
      sung_count: 5,
    });
    expect(sb.rpcCalls[0]).toMatchObject({
      name: "search_songs",
      args: {
        p: {
          words: ["yoasobi"],
          tag_include: [TAG_OHAKO],
          tag_exclude: [TAG_RENSHU],
          sort: "last_sung_asc",
        },
      },
    });
  });

  it("AND 検索で存在しないタグが含まれていれば 0 件と missing_tags を返す", async () => {
    const ctx = makeCtx({ tables: { tags: { data: TAG_ROWS } } });
    const res = await runSearchSongs(ctx, { include_tags: ["十八番", "無いタグ"] });
    const json = parseJson(res);
    expect(json).toEqual({
      total: 0,
      returned: 0,
      missing_tags: ["無いタグ"],
      songs: [],
    });
    expect(sb.rpcCalls).toEqual([]);
  });

  it("OR 検索で片方のタグが見つかれば検索を実行し、見つからなかったタグも報告する", async () => {
    const ctx = makeCtx({
      tables: { tags: { data: TAG_ROWS } },
      rpc: { search_songs: { data: [] } },
    });
    const res = await runSearchSongs(ctx, {
      include_tags: ["十八番", "無いタグ"],
      tag_mode: "or",
    });
    const json = parseJson(res);
    expect(json.total).toBe(0);
    expect(json.missing_tags).toEqual(["無いタグ"]);
    expect(sb.rpcCalls).toHaveLength(1);
  });

  it("条件省略時はタグ一覧を引かず既定値で検索し、空タグ・重複別名・除外タグのみも扱える", async () => {
    const ctxNoTags = makeCtx({ rpc: { search_songs: { data: [] } } });
    const res1 = await runSearchSongs(ctxNoTags, {});
    expect(parseJson(res1).total).toBe(0);
    expect(sb.find("tags", "select")).toEqual([]);

    const ctxDup = makeCtx({
      tables: {
        tags: {
          data: [
            {
              ...TAG_ROWS[0],
              aliases: [{ alias: "おはこ" }, { alias: "十八番" }, { alias: "  " }],
            },
            TAG_ROWS[1],
          ],
        },
      },
      rpc: { search_songs: { data: [SEARCH_ROW(SONG_1, "曲1")] } },
    });
    const res2 = await runSearchSongs(ctxDup, {
      include_tags: ["十八番", "おはこ", "#"],
      exclude_tags: ["練習中"],
    });
    expect(parseJson(res2).total).toBe(1);
    expect(sb.rpcCalls[0].args).toMatchObject({
      p: { tag_include: [TAG_OHAKO], tag_exclude: [TAG_RENSHU] },
    });

    const ctxExcOnly = makeCtx({
      tables: { tags: { data: TAG_ROWS } },
      rpc: { search_songs: { data: [] } },
    });
    await runSearchSongs(ctxExcOnly, { exclude_tags: ["練習中"] });
    expect(sb.rpcCalls[0].args).toMatchObject({ p: { tag_exclude: [TAG_RENSHU] } });
  });
});

describe("get_song", () => {
  it("曲の詳細・歌唱記録・表示カスタム項目を返す（非表示項目と artwork_url は出さない）", async () => {
    const ctx = makeCtx({
      tables: {
        songs: {
          data: {
            id: SONG_1,
            title: "夜に駆ける",
            artist: "YOASOBI",
            song_key: -1,
            memo: "Aメロ低め",
            apple_url: "https://music.apple.com/jp/song/x/1",
            source_service: "apple_music",
            source_url: null,
            last_sung_at: "2026-12-01",
            sung_count: 3,
            tags: [{ tag: { id: TAG_OHAKO, name: "十八番" } }],
            field_values: [
              { field_id: FIELD_1, value: "DAM" },
              { field_id: FIELD_HIDDEN, value: "秘密" },
            ],
          },
        },
        sing_logs: {
          data: [{ id: "log-1", sung_at: "2026-12-01", ease: 4, note: "調子よかった" }],
        },
        custom_fields: {
          data: [
            {
              id: FIELD_1,
              name: "推し機種",
              field_type: "text",
              options: [],
              sort_order: 0,
              show_in_list: true,
              hidden: false,
            },
            {
              id: FIELD_HIDDEN,
              name: "非表示メモ",
              field_type: "text",
              options: [],
              sort_order: 1,
              show_in_list: false,
              hidden: true,
            },
            {
              id: "99999999-9999-4999-8999-999999999999",
              name: "未入力項目",
              field_type: "text",
              options: [],
              sort_order: 2,
              show_in_list: true,
              hidden: false,
            },
          ],
        },
      },
    });
    const res = await runGetSong(ctx, { song_id: SONG_1 });
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).not.toContain("artwork");
    const json = parseJson(res);
    expect(json.custom_fields).toEqual({ 推し機種: "DAM" });
    expect(json.recent_sing_logs).toEqual([
      { sung_at: "2026-12-01", ease: 4, note: "調子よかった" },
    ]);
  });

  it("UUID でなければエラー、見つからなければエラー", async () => {
    const ctx = makeCtx({ tables: { songs: { data: null } } });
    expect((await runGetSong(ctx, { song_id: "not-a-uuid" })).isError).toBe(true);
    expect((await runGetSong(ctx, { song_id: SONG_1 })).isError).toBe(true);
  });
});

describe("list_tags", () => {
  it("グループ名・曲数・別名付きでタグ一覧を返す", async () => {
    const ctx = makeCtx({
      tables: {
        tags: { data: TAG_ROWS },
        tag_groups: { data: [{ id: GROUP_1, name: "歌える度" }] },
      },
    });
    const res = await runListTags(ctx);
    const json = parseJson(res);
    expect(json.total).toBe(2);
    expect(json.tags[0]).toEqual({
      id: TAG_OHAKO,
      name: "十八番",
      group_name: "歌える度",
      count: 12,
      aliases: ["おはこ"],
    });
  });

  it("グループ未所属・不明なグループID・tag_groups が null の場合も group_name: null で返す", async () => {
    const ctx = makeCtx({
      tables: {
        tags: {
          data: [
            { ...TAG_ROWS[0], group_id: null },
            { ...TAG_ROWS[1], group_id: "00000000-0000-4000-8000-000000000000" },
          ],
        },
        tag_groups: { data: null },
      },
    });
    const json = parseJson(await runListTags(ctx));
    expect(json.tags.map((t: { group_name: string | null }) => t.group_name)).toEqual([null, null]);
  });
});

describe("list_saved_searches", () => {
  it("保存した検索の名前と条件の要約を返す", async () => {
    const ctx = makeCtx({
      tables: {
        tags: { data: TAG_ROWS },
        saved_searches: {
          data: [
            {
              id: "sv-1",
              name: "いつもの十八番",
              conditions: { include: [TAG_OHAKO], tagMode: "and" },
            },
          ],
        },
      },
    });
    const res = await runListSavedSearches(ctx);
    const json = parseJson(res);
    expect(json.total).toBe(1);
    expect(json.saved_searches[0].name).toBe("いつもの十八番");
    expect(json.saved_searches[0].summary).toEqual(["#十八番"]);
  });
});

describe("random_songs", () => {
  it("今日歌った曲を除いて、重複なく count 曲を選ぶ", async () => {
    const ctx = makeCtx(
      {
        rpc: {
          search_songs: {
            data: [
              SEARCH_ROW(SONG_1, "今日歌った曲", "2026-12-06"),
              SEARCH_ROW(SONG_2, "候補A", "2026-12-01"),
              SEARCH_ROW(SONG_3, "候補B", null),
            ],
          },
        },
      },
      { today: "2026-12-06", rng: () => 0 },
    );
    const res = await runRandomSongs(ctx, { count: 2 });
    const json = parseJson(res);
    expect(json.excluded_sung_today).toBe(1);
    expect(json.eligible_count).toBe(2);
    expect(json.picked_count).toBe(2);
    expect(json.songs.map((s: { id: string }) => s.id)).toEqual([SONG_2, SONG_3]);
  });

  it("全部今日歌っていたらその旨を伝える", async () => {
    const ctx = makeCtx(
      {
        rpc: { search_songs: { data: [SEARCH_ROW(SONG_1, "今日歌った曲", "2026-12-06")] } },
      },
      { today: "2026-12-06" },
    );
    const res = await runRandomSongs(ctx, { count: 3 });
    expect(res.content[0].text).toContain("すべて今日");
    expect(parseJson(res).picked_count).toBe(0);
  });

  it("条件に合う曲が 0 件、または必須タグが無ければ 0 件を返す", async () => {
    const ctx = makeCtx({
      tables: { tags: { data: TAG_ROWS } },
      rpc: { search_songs: { data: [] } },
    });
    expect(parseJson(await runRandomSongs(ctx, {})).picked_count).toBe(0);
    expect(parseJson(await runRandomSongs(ctx, { include_tags: ["不明"] })).missing_tags).toEqual([
      "不明",
    ]);
  });

  it("exclude_tags・query・OR 検索・today 省略（既定の今日）でも動作する", async () => {
    const ctx = makeCtx(
      {
        tables: { tags: { data: TAG_ROWS } },
        rpc: { search_songs: { data: [SEARCH_ROW(SONG_2, "候補A", "2020-01-01")] } },
      },
      { today: undefined, rng: () => 0 },
    );
    const res = await runRandomSongs(ctx, {
      query: "候補",
      exclude_tags: ["練習中"],
      tag_mode: "or",
    });
    expect(parseJson(res).picked_count).toBe(1);

    const ctxOr = makeCtx({
      tables: { tags: { data: TAG_ROWS } },
      rpc: { search_songs: { data: [] } },
    });
    const resOr = await runRandomSongs(ctxOr, {
      include_tags: ["不明A", "不明B"],
      tag_mode: "or",
    });
    expect(parseJson(resOr).missing_tags).toEqual(["不明A", "不明B"]);
  });
});

describe("add_song_from_url", () => {
  it("Apple Music URL の未登録曲を既存タグ・新規タグ付きで登録する（artwork_url を返さない）", async () => {
    const ctx = makeCtx({ tables: { tags: { data: TAG_ROWS } } });
    vi.mocked(lookupSong).mockResolvedValue({
      status: "ok",
      draft: DRAFT,
      duplicate: null,
      similar: [],
    });
    vi.mocked(registerSong).mockResolvedValue({ status: "ok", id: SONG_1 });

    const res = await runAddSongFromUrl(ctx, {
      url: "https://music.apple.com/jp/song/x/100",
      tags: ["十八番", "新タグ"],
    });
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).not.toContain("artwork");
    expect(registerSong).toHaveBeenCalledWith(ctx.supabase, {
      draft: DRAFT,
      songKey: 0,
      memo: "",
      tagIds: [TAG_OHAKO],
      newTags: [{ name: "新タグ" }],
      allowSimilar: false,
    });
    expect(parseJson(res)).toMatchObject({
      status: "ok",
      song: { id: SONG_1, title: "夜に駆ける" },
    });
  });

  it("同じ曲かもしれない曲があれば登録せずに知らせ、allow_similar を付けたら登録する", async () => {
    const ctx = makeCtx();
    const input = { url: "https://music.apple.com/jp/song/x/100" };
    vi.mocked(lookupSong).mockResolvedValue({
      status: "ok",
      draft: DRAFT,
      duplicate: null,
      similar: [],
    });
    vi.mocked(registerSong).mockResolvedValueOnce({
      status: "similar",
      songs: [
        {
          id: SONG_1,
          title: "夜に駆ける",
          artist: "YOASOBI",
          album: "THE BOOK",
          durationMs: 261_000,
        },
      ],
    });
    const res = await runAddSongFromUrl(ctx, input);
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).toContain("登録は行っていません");
    expect(parseJson(res)).toMatchObject({
      status: "similar",
      song: { title: DRAFT.title, artist: DRAFT.artist, album: DRAFT.album },
      similar_songs: [
        { id: SONG_1, title: "夜に駆ける", artist: "YOASOBI", album: "THE BOOK", duration: "4:21" },
      ],
    });

    vi.mocked(registerSong).mockResolvedValueOnce({ status: "ok", id: SONG_2 });
    const forced = await runAddSongFromUrl(ctx, { ...input, allow_similar: true });
    expect(vi.mocked(registerSong).mock.lastCall![1]).toMatchObject({ allowSimilar: true });
    expect(parseJson(forced)).toMatchObject({ status: "ok", song: { id: SONG_2 } });
  });

  it("重複・要確認・見つからない・取得エラー・上限エラーをそれぞれ文で返す", async () => {
    const ctx = makeCtx();

    // 取得エラー（サービス名あり／なし）
    vi.mocked(lookupSong).mockResolvedValueOnce({ status: "error", reason: "not_url" });
    expect((await runAddSongFromUrl(ctx, { url: "hello" })).isError).toBe(true);
    vi.mocked(lookupSong).mockResolvedValueOnce({
      status: "error",
      reason: "unsupported_service",
      service: "amazon_music",
    });
    const unsupRes = await runAddSongFromUrl(ctx, { url: "https://music.amazon.co.jp/x" });
    expect(unsupRes.isError).toBe(true);
    expect(parseJson(unsupRes).service).toBe("amazon_music");

    // 登録済み
    vi.mocked(lookupSong).mockResolvedValueOnce({
      status: "ok",
      draft: DRAFT,
      duplicate: { id: SONG_1, title: "夜に駆ける" },
      similar: [],
    });
    const dupRes = await runAddSongFromUrl(ctx, { url: "https://music.apple.com/jp/song/x/100" });
    expect(parseJson(dupRes).status).toBe("duplicate");
    expect(registerSong).not.toHaveBeenCalled();

    // Spotify 要確認（自動登録せず候補を返す・artwork_url を含めない）
    vi.mocked(lookupSong).mockResolvedValueOnce({
      status: "ok",
      draft: DRAFT,
      duplicate: null,
      similar: [],
      external: {
        service: "spotify",
        confidence: "needs_confirmation",
        source: { draft: DRAFT, duplicate: null, similar: [] },
        candidates: [{ draft: DRAFT, duplicate: null, similar: [] }],
        itunesFailed: false,
      },
    });
    const confRes = await runAddSongFromUrl(ctx, { url: "https://open.spotify.com/track/abc" });
    expect(confRes.content[0].text).not.toContain("artwork");
    expect(parseJson(confRes).status).toBe("needs_confirmation");
    expect(registerSong).not.toHaveBeenCalled();

    // Spotify 一致なし（自動登録しない）
    vi.mocked(lookupSong).mockResolvedValueOnce({
      status: "ok",
      draft: DRAFT,
      duplicate: null,
      similar: [],
      external: {
        service: "spotify",
        confidence: "not_found",
        source: { draft: DRAFT, duplicate: null, similar: [] },
        candidates: [],
        itunesFailed: false,
      },
    });
    const notFoundRes = await runAddSongFromUrl(ctx, { url: "https://open.spotify.com/track/xyz" });
    expect(parseJson(notFoundRes).status).toBe("not_found");
    expect(registerSong).not.toHaveBeenCalled();

    // Spotify 確信あり＋タグ省略で自動登録
    vi.mocked(lookupSong).mockResolvedValueOnce({
      status: "ok",
      draft: DRAFT,
      duplicate: null,
      similar: [],
      external: {
        service: "spotify",
        confidence: "confident",
        source: { draft: DRAFT, duplicate: null, similar: [] },
        candidates: [],
        itunesFailed: false,
      },
    });
    vi.mocked(registerSong).mockResolvedValueOnce({ status: "ok", id: SONG_2 });
    const confidentRes = await runAddSongFromUrl(ctx, { url: "https://open.spotify.com/track/ok" });
    expect(parseJson(confidentRes)).toMatchObject({ status: "ok", song: { id: SONG_2, tags: [] } });

    // 登録時に上限エラー
    vi.mocked(lookupSong).mockResolvedValueOnce({
      status: "ok",
      draft: DRAFT,
      duplicate: null,
      similar: [],
    });
    vi.mocked(registerSong).mockResolvedValueOnce({ status: "limit" });
    const limitRes = await runAddSongFromUrl(ctx, { url: "https://music.apple.com/jp/song/x/100" });
    expect(limitRes.isError).toBe(true);
    expect(limitRes.content[0].text).toContain("上限");

    // 登録時に重複・汎用エラー
    vi.mocked(lookupSong).mockResolvedValueOnce({
      status: "ok",
      draft: DRAFT,
      duplicate: null,
      similar: [],
    });
    vi.mocked(registerSong).mockResolvedValueOnce({ status: "duplicate" });
    expect(
      parseJson(await runAddSongFromUrl(ctx, { url: "https://music.apple.com/jp/song/x/100" }))
        .status,
    ).toBe("duplicate");

    vi.mocked(lookupSong).mockResolvedValueOnce({
      status: "ok",
      draft: DRAFT,
      duplicate: null,
      similar: [],
    });
    vi.mocked(registerSong).mockResolvedValueOnce({ status: "error", message: "保存失敗" });
    expect(
      (await runAddSongFromUrl(ctx, { url: "https://music.apple.com/jp/song/x/100" })).isError,
    ).toBe(true);
  });
});

describe("update_song_tags", () => {
  it("既存タグ・新規タグの追加と既存タグの削除を bulk_edit_song_tags で行う", async () => {
    const ctx = makeCtx({
      tables: {
        songs: {
          data: {
            id: SONG_1,
            title: "夜に駆ける",
            artist: "YOASOBI",
            song_key: 0,
            memo: null,
            apple_url: null,
            source_service: null,
            source_url: null,
            last_sung_at: null,
            sung_count: 0,
            tags: [{ tag: { id: TAG_OHAKO, name: "十八番" } }],
            field_values: [],
          },
        },
        tags: { data: TAG_ROWS },
      },
      rpc: { bulk_edit_song_tags: { data: 1 } },
    });

    const res = await runUpdateSongTags(ctx, {
      song_id: SONG_1,
      add: ["十八番", "盛り上がる"],
      remove: ["練習中", "存在しないタグ"],
    });
    expect(res.isError).toBeUndefined();
    expect(sb.rpcCalls[0]).toEqual({
      name: "bulk_edit_song_tags",
      args: {
        p_song_ids: [SONG_1],
        p_add_tag_ids: [TAG_OHAKO],
        p_new_tags: [{ name: "盛り上がる", normalized: "盛り上がる" }],
        p_remove_tag_ids: [TAG_RENSHU],
      },
    });
    expect(parseJson(res).ignored_missing_remove_tags).toEqual(["存在しないタグ"]);
  });

  it("UUID 不正・曲なし・付け外し空・RPC エラーをエラーとして返す", async () => {
    const ctx = makeCtx({ tables: { songs: { data: null } } });
    expect((await runUpdateSongTags(ctx, { song_id: "bad", add: ["a"] })).isError).toBe(true);
    expect((await runUpdateSongTags(ctx, { song_id: SONG_1, add: ["a"] })).isError).toBe(true);

    const ctx2 = makeCtx({
      tables: {
        songs: {
          data: {
            id: SONG_1,
            title: "曲",
            artist: "A",
            song_key: 0,
            memo: null,
            apple_url: null,
            source_service: null,
            source_url: null,
            last_sung_at: null,
            sung_count: 0,
            tags: [],
            field_values: [],
          },
        },
        tags: { data: TAG_ROWS },
      },
      rpc: { bulk_edit_song_tags: { error: { code: "XX000" } } },
    });
    expect((await runUpdateSongTags(ctx2, { song_id: SONG_1 })).isError).toBe(true);
    expect((await runUpdateSongTags(ctx2, { song_id: SONG_1, add: ["十八番"] })).isError).toBe(
      true,
    );
  });

  it("remove のみ指定でき、更新後の再取得が null でも元の曲名で応答する", async () => {
    let calls = 0;
    const ctx = makeCtx({
      tables: {
        songs: () =>
          calls++ === 0
            ? {
                data: {
                  id: SONG_1,
                  title: "夜に駆ける",
                  artist: "YOASOBI",
                  song_key: 0,
                  memo: null,
                  apple_url: null,
                  source_service: null,
                  source_url: null,
                  last_sung_at: null,
                  sung_count: 0,
                  tags: [{ tag: { id: TAG_RENSHU, name: "練習中" } }],
                  field_values: [],
                },
              }
            : { data: null },
        tags: { data: TAG_ROWS },
      },
      rpc: { bulk_edit_song_tags: { data: 1 } },
    });
    const res = await runUpdateSongTags(ctx, { song_id: SONG_1, remove: ["練習中"] });
    expect(res.isError).toBeUndefined();
    expect(parseJson(res).tags).toEqual(["練習中"]);
  });
});

describe("record_sing", () => {
  it("歌いやすさの数字の向きが、画面の表記と同じ意味で説明に書いてある", () => {
    const description = recordSingInputSchema.shape.ease.description;
    EASE_LABELS.forEach((label, i) => expect(description).toContain(`${i + 1}=${label}`));
  });

  it("歌唱記録を保存し、更新後の回数を返す", async () => {
    const ctx = makeCtx(
      {
        tables: {
          songs: {
            data: {
              id: SONG_1,
              title: "夜に駆ける",
              artist: "YOASOBI",
              song_key: 0,
              memo: null,
              apple_url: null,
              source_service: null,
              source_url: null,
              last_sung_at: "2026-12-06",
              sung_count: 4,
              tags: [],
              field_values: [],
            },
          },
          sing_logs: { data: [] },
        },
      },
      { today: "2026-12-06" },
    );

    const res = await runRecordSing(ctx, { song_id: SONG_1, ease: 2, note: "少し高め" });
    expect(res.isError).toBeUndefined();
    expect(sb.find("sing_logs", "insert")[0].ops[0][1]).toEqual({
      user_id: "user-1",
      song_id: SONG_1,
      sung_at: "2026-12-06",
      ease: 2,
      note: "少し高め",
    });
    expect(parseJson(res)).toMatchObject({
      song_id: SONG_1,
      sung_at: "2026-12-06",
      ease: 2,
      sung_count: 4,
    });
  });

  it("未来の日付・曲なし・DB エラーをエラーとして返す", async () => {
    const ctx = makeCtx({ tables: { songs: { data: null } } }, { today: "2026-12-06" });
    expect((await runRecordSing(ctx, { song_id: SONG_1, sung_at: "2026-12-07" })).isError).toBe(
      true,
    );
    expect((await runRecordSing(ctx, { song_id: SONG_1 })).isError).toBe(true);

    const ctxErr = makeCtx(
      {
        tables: {
          songs: {
            data: {
              id: SONG_1,
              title: "曲",
              artist: "A",
              song_key: 0,
              memo: null,
              apple_url: null,
              source_service: null,
              source_url: null,
              last_sung_at: null,
              sung_count: 0,
              tags: [],
              field_values: [],
            },
          },
          sing_logs: { error: { code: "XX000" } },
        },
      },
      { today: "2026-12-06" },
    );
    expect((await runRecordSing(ctxErr, { song_id: SONG_1 })).isError).toBe(true);
  });

  it("today 省略時は日本時間の今日を使う", async () => {
    const ctx = makeCtx(
      {
        tables: {
          songs: {
            data: {
              id: SONG_1,
              title: "曲",
              artist: "A",
              song_key: 0,
              memo: null,
              apple_url: null,
              source_service: null,
              source_url: null,
              last_sung_at: "2026-12-06",
              sung_count: 1,
              tags: [],
              field_values: [],
            },
          },
          sing_logs: { data: [] },
        },
      },
      { today: undefined },
    );
    const res = await runRecordSing(ctx, { song_id: SONG_1 });
    expect(res.isError).toBeUndefined();
  });
});

describe("セットリスト関連 MCP ツール", () => {
  const SL = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const I1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const I2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const S1 = "11111111-1111-4111-8111-111111111111";

  it("runListSetlists: 利用中・アーカイブ・すべてを取得できる", async () => {
    const sb = fakeSupabase({
      rpc: {
        list_setlists: {
          data: [
            {
              id: SL,
              name: "週末ヒトカラ",
              memo: null,
              planned_date: "2026-12-20",
              archived_at: null,
              created_at: "2026-12-18T00:00:00Z",
              updated_at: "2026-12-18T00:00:00Z",
              item_count: 2,
              sung_count: 1,
            },
          ],
        },
      },
    });
    const res = await runListSetlists({ supabase: sb.client as never, userId: "u1" }, {});
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).toContain("週末ヒトカラ");
    expect(sb.rpcCalls[0]).toEqual({ name: "list_setlists", args: { p_archived: false } });

    await runListSetlists({ supabase: sb.client as never, userId: "u1" }, { status: "archived" });
    await runListSetlists({ supabase: sb.client as never, userId: "u1" }, { status: "all" });
    expect(sb.rpcCalls[1].args).toEqual({ p_archived: true });
    expect(sb.rpcCalls[2].args).toEqual({ p_archived: null });
  });

  it("runGetSetlist: 詳細と歌いやすさの流れを返し、不正IDや未存在はエラー", async () => {
    const sb = fakeSupabase({
      tables: {
        setlists: {
          data: {
            id: SL,
            name: "週末ヒトカラ",
            memo: "声出しから",
            planned_date: "2026-12-20",
            archived_at: null,
            created_at: "2026-12-18T00:00:00Z",
            updated_at: "2026-12-18T00:00:00Z",
          },
        },
      },
      rpc: {
        get_setlist_items: {
          data: [
            {
              item_id: I1,
              position: 0,
              sung: false,
              song_id: S1,
              title: "1曲目",
              artist: "歌手A",
              song_key: 0,
              memo: null,
              last_sung_at: null,
              sung_count: 1,
              last_ease: 1,
              tags: [{ id: "t1", name: "十八番" }],
            },
            {
              item_id: I2,
              position: 1,
              sung: false,
              song_id: S1,
              title: "2曲目",
              artist: "歌手B",
              song_key: 2,
              memo: null,
              last_sung_at: null,
              sung_count: 1,
              last_ease: 5,
              tags: [],
            },
          ],
        },
      },
    });
    const bad = await runGetSetlist(
      { supabase: sb.client as never, userId: "u1" },
      { setlist_id: "x" },
    );
    expect(bad.isError).toBe(true);

    const res = await runGetSetlist(
      { supabase: sb.client as never, userId: "u1" },
      { setlist_id: SL },
    );
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).toContain("前半は余裕・後半に向けて難しめ");
    expect(res.content[0].text).not.toContain("artwork_url");

    const sbNone = fakeSupabase({ tables: { setlists: { data: null } } });
    const missing = await runGetSetlist(
      { supabase: sbNone.client as never, userId: "u1" },
      { setlist_id: SL },
    );
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain("見つかりませんでした");
  });

  it("runCreateSetlist / runAddSongsToSetlist / runReorderSetlist の正常系・異常系", async () => {
    const sb = fakeSupabase({
      rpc: {
        create_setlist: { data: SL },
        add_setlist_items: { data: 1 },
        reorder_setlist_items: { data: null },
      },
    });
    const ctx = { supabase: sb.client as never, userId: "u1" };

    const created = await runCreateSetlist(ctx, {
      name: "AIセトリ",
      planned_date: "2026-12-25",
      song_ids: [S1],
    });
    expect(created.isError).toBeUndefined();
    expect(created.content[0].text).toContain("AIセトリ");

    const createdEmpty = await runCreateSetlist(ctx, { name: "曲なしセトリ" });
    expect(createdEmpty.isError).toBeUndefined();

    const added = await runAddSongsToSetlist(ctx, { setlist_id: SL, song_ids: [S1] });
    expect(added.isError).toBeUndefined();
    expect(added.content[0].text).toContain("1 曲を追加");

    const reordered = await runReorderSetlist(ctx, { setlist_id: SL, item_ids: [I2, I1] });
    expect(reordered.isError).toBeUndefined();

    expect((await runCreateSetlist(ctx, { name: "   " })).isError).toBe(true);
    expect((await runCreateSetlist(ctx, { name: "ok", song_ids: ["bad"] })).isError).toBe(true);
    expect((await runAddSongsToSetlist(ctx, { setlist_id: "bad", song_ids: [S1] })).isError).toBe(
      true,
    );
    expect((await runAddSongsToSetlist(ctx, { setlist_id: SL, song_ids: ["bad"] })).isError).toBe(
      true,
    );
    expect((await runReorderSetlist(ctx, { setlist_id: "bad", item_ids: [I1] })).isError).toBe(
      true,
    );
    expect((await runReorderSetlist(ctx, { setlist_id: SL, item_ids: ["bad"] })).isError).toBe(
      true,
    );

    const sbZero = fakeSupabase({ rpc: { add_setlist_items: { data: null } } });
    const zero = await runAddSongsToSetlist(
      { supabase: sbZero.client as never, userId: "u1" },
      { setlist_id: SL, song_ids: [S1] },
    );
    expect(zero.isError).toBeUndefined();
    expect(zero.content[0].text).toContain("すでにセットリストに入っていました");

    const sbNotFound = fakeSupabase({
      rpc: {
        create_setlist: { error: { message: "err" } },
        add_setlist_items: { error: { code: "P0002" } },
        reorder_setlist_items: { error: { code: "P0002" } },
      },
    });
    const ctxNF = { supabase: sbNotFound.client as never, userId: "u1" };
    expect((await runCreateSetlist(ctxNF, { name: "ok" })).isError).toBe(true);
    expect((await runAddSongsToSetlist(ctxNF, { setlist_id: SL, song_ids: [S1] })).isError).toBe(
      true,
    );
    expect((await runReorderSetlist(ctxNF, { setlist_id: SL, item_ids: [I1] })).isError).toBe(true);

    const sbErr = fakeSupabase({
      rpc: {
        add_setlist_items: { error: { code: "XX000" } },
        reorder_setlist_items: { error: { code: "XX000" } },
      },
    });
    const ctxErr = { supabase: sbErr.client as never, userId: "u1" };
    expect((await runAddSongsToSetlist(ctxErr, { setlist_id: SL, song_ids: [S1] })).isError).toBe(
      true,
    );
    expect((await runReorderSetlist(ctxErr, { setlist_id: SL, item_ids: [I1] })).isError).toBe(
      true,
    );
  });
});

describe("registerSetlisticTools", () => {
  it("認証情報が欠けているコンテキストでツールを呼ぶとエラーを返す", async () => {
    const handlers = new Map<string, (input: unknown, ctx: unknown) => Promise<McpToolResult>>();
    const fakeServer = {
      registerTool: vi.fn(
        (name: string, _meta: unknown, cb: (i: unknown, c: unknown) => Promise<McpToolResult>) => {
          handlers.set(name, cb);
        },
      ),
    };
    registerSetlisticTools(fakeServer as never);
    expect(handlers.size).toBe(13);
    const res = await handlers.get("list_tags")!({}, {});
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("認証情報");
  });
});
