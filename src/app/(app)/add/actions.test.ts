import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SongDraft } from "@/lib/songs/types";
import { fakeSupabase, type FakeSupabase } from "@/test/fake-supabase";

vi.mock("@/lib/supabase/user", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/songs/itunes", () => ({ lookupTrack: vi.fn(), searchTracks: vi.fn() }));
vi.mock("@/lib/songs/resolve", () => ({ resolveExternal: vi.fn() }));

import { lookupTrack, searchTracks } from "@/lib/songs/itunes";
import { requireUser } from "@/lib/supabase/user";
import { lookupFromUrl, saveBulkItemAction, saveSongAction, searchSongsAction } from "./actions";

const draft = (trackId: number, title = `曲${trackId}`): SongDraft => ({
  appleTrackId: trackId,
  title,
  artist: "YOASOBI",
  album: null,
  genre: "J-Pop",
  artworkUrl: null,
  durationMs: null,
  releaseDate: null,
  appleUrl: null,
  sourceService: "apple_music",
  sourceUrl: null,
});
const url = (id: number) => `https://music.apple.com/jp/song/x/${id}`;

let sb: FakeSupabase;
function setup(opts: Parameters<typeof fakeSupabase>[0] = {}) {
  sb = fakeSupabase(opts);
  vi.mocked(requireUser).mockResolvedValue({ supabase: sb.client as never, userId: "user-1" });
}

beforeEach(() => {
  vi.mocked(requireUser).mockReset();
  vi.mocked(lookupTrack).mockReset();
  vi.mocked(searchTracks).mockReset();
  setup();
});

describe("lookupFromUrl", () => {
  it("ログインを確かめてから曲を取得し、結果を返す", async () => {
    vi.mocked(lookupTrack).mockResolvedValue(draft(5));
    const r = await lookupFromUrl(url(5));
    expect(requireUser).toHaveBeenCalledOnce();
    expect(r).toEqual({ status: "ok", draft: draft(5), duplicate: null, similar: [] });
  });

  it("未指定の入力は空文字として扱う", async () => {
    expect(await lookupFromUrl(undefined as never)).toEqual({
      status: "error",
      reason: "empty",
      service: undefined,
    });
  });
});

describe("searchSongsAction", () => {
  it("2文字未満は API を呼ばない", async () => {
    expect(await searchSongsAction(" 夜 ")).toEqual({ status: "error", reason: "too_short" });
    expect(await searchSongsAction(undefined as never)).toEqual({
      status: "error",
      reason: "too_short",
    });
    expect(searchTracks).not.toHaveBeenCalled();
  });

  it("結果に登録済みの印を付ける", async () => {
    setup({ tables: { songs: { data: [{ id: "s1", title: "x", apple_track_id: 1 }] } } });
    vi.mocked(searchTracks).mockResolvedValue([
      draft(1),
      draft(2),
      { ...draft(3), appleTrackId: null },
    ]);
    const r = await searchSongsAction("  夜に駆ける ");
    expect(searchTracks).toHaveBeenCalledWith("夜に駆ける");
    expect(r.status === "ok" && r.results.map((x) => x.duplicate)).toEqual([true, false, false]);
    expect(sb.argsOf("songs", "in")).toEqual([["apple_track_id", [1, 2]]]);
  });

  it("曲名とアーティストが同じ登録済みの曲を similar に付ける（登録済みの印とは別）", async () => {
    const row = {
      id: "s1",
      title: "曲1",
      artist: "YOASOBI",
      album: "ベスト",
      duration_ms: null,
      apple_track_id: 1,
    };
    setup({ tables: { songs: { data: [row] } } });
    // 1件目は曲IDが同じ＝登録済み。2件目は曲IDだけが違う
    vi.mocked(searchTracks).mockResolvedValue([draft(1), draft(2, "曲1"), draft(3)]);
    const r = await searchSongsAction("曲1");
    if (r.status !== "ok") throw new Error("ok のはず");
    expect(r.results.map((x) => [x.duplicate, x.similar.map((s) => s.id)])).toEqual([
      [true, []],
      [false, ["s1"]],
      [false, []],
    ]);
  });

  it("結果が空なら重複確認のクエリを投げない", async () => {
    vi.mocked(searchTracks).mockResolvedValue([]);
    expect(await searchSongsAction("存在しない曲")).toEqual({ status: "ok", results: [] });
    expect(sb.calls).toEqual([]);
  });

  it("通信エラーは network", async () => {
    vi.mocked(searchTracks).mockRejectedValue(new Error("503"));
    expect(await searchSongsAction("夜に駆ける")).toEqual({ status: "error", reason: "network" });
  });
});

describe("saveSongAction", () => {
  const input = { draft: draft(9), songKey: 1, memo: "", tagIds: [], newTags: [] };

  it("ログインを確かめてから register_song を呼び、新しい曲IDを返す", async () => {
    setup({ rpc: { register_song: { data: "new-id" } } });
    expect(await saveSongAction(input)).toEqual({ status: "ok", id: "new-id" });
    expect(requireUser).toHaveBeenCalledOnce();
    expect(sb.rpcCalls[0]).toMatchObject({
      name: "register_song",
      args: { p_song: { apple_track_id: 9, song_key: 1 }, p_fields: {} },
    });
  });
});

describe("saveBulkItemAction", () => {
  const tag = "44444444-4444-4444-8444-444444444444";

  it("選んだタグを付けて1曲登録し、結果を返す", async () => {
    setup({ rpc: { register_song: { data: "id-1" } } });
    expect(await saveBulkItemAction(draft(1, "A"), [tag], [{ name: "新規" }])).toEqual({
      title: "A",
      status: "ok",
      id: "id-1",
    });
    expect(sb.rpcCalls[0].args).toMatchObject({
      p_song: { apple_track_id: 1, song_key: 0, memo: null },
      p_tag_ids: [tag],
      p_new_tags: [{ name: "新規" }],
    });
  });

  it.each([
    ["23505", "duplicate"],
    ["53400", "limit"],
    ["XX000", "error"],
  ])("エラーコード %s は %s", async (code, status) => {
    setup({ rpc: { register_song: { error: { code } } } });
    expect(await saveBulkItemAction(draft(2, "B"))).toEqual({ title: "B", status });
  });

  it("同じ曲かもしれない曲は一覧で知らせてあるので、選ばれたらそのまま登録する", async () => {
    setup({
      tables: { songs: { data: [{ id: "s1", title: "A", artist: "YOASOBI" }] } },
      rpc: { register_song: { data: "id-1" } },
    });
    expect(await saveBulkItemAction(draft(1, "A"))).toMatchObject({ status: "ok", id: "id-1" });
  });

  it("曲名が文字列でなければ空にし、検証エラーは DB を呼ばない", async () => {
    expect(await saveBulkItemAction({ title: 1 })).toEqual({ title: "", status: "error" });
    expect(await saveBulkItemAction(null)).toEqual({ title: "", status: "error" });
    expect(sb.rpcCalls).toEqual([]);
  });
});
