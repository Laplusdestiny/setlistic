import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SongDraft } from "@/lib/songs/types";
import { fakeSupabase, type FakeSupabase } from "@/test/fake-supabase";

vi.mock("@/lib/songs/itunes", () => ({ lookupTrack: vi.fn() }));
vi.mock("@/lib/songs/resolve", () => ({ resolveExternal: vi.fn() }));

import { lookupTrack } from "@/lib/songs/itunes";
import type { ExternalMatch } from "@/lib/songs/resolve";
import { resolveExternal } from "@/lib/songs/resolve";
import { SourceError } from "@/lib/songs/source-fetch";
import { findDuplicates, listSongNames, lookupSong, registerSong } from "./register";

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
}

beforeEach(() => {
  vi.mocked(lookupTrack).mockReset();
  vi.mocked(resolveExternal).mockReset();
  setup();
});

describe("findDuplicates", () => {
  it("空配列ならクエリを投げない", async () => {
    const map = await findDuplicates(sb.client as never, []);
    expect(map.size).toBe(0);
    expect(sb.calls).toEqual([]);
  });

  it("登録済みの曲を apple_track_id でマップにまとめる", async () => {
    setup({ tables: { songs: { data: [{ id: "s1", title: "既存", apple_track_id: 5 }] } } });
    const map = await findDuplicates(sb.client as never, [5, 6]);
    expect(map.get(5)).toEqual({ id: "s1", title: "既存" });
    expect(map.has(6)).toBe(false);
    expect(sb.argsOf("songs", "in")).toEqual([["apple_track_id", [5, 6]]]);
  });
});

/** songs の行（曲名の一覧を引くときの形） */
const row = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id,
  title,
  artist: "YOASOBI",
  album: "別アルバム",
  duration_ms: 200_000,
  apple_track_id: 999,
  ...over,
});
/** 曲名の一覧（range を使う）だけに行を返し、曲ID・登録元での重複確認は0件にする */
const onlyNames = (rows: unknown[]) => ({
  tables: {
    songs: (ops: unknown[][]) => ({ data: ops.some(([m]) => m === "range") ? rows : [] }),
  },
});
const SIMILAR = {
  id: "s1",
  title: "曲5",
  artist: "YOASOBI",
  album: "別アルバム",
  durationMs: 200_000,
};

describe("listSongNames", () => {
  it("1000件ずつ、足りなくなるまで続けて読む", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => row(`a${i}`, `A${i}`));
    setup({ tables: { songs: [{ data: full }, { data: [row("last", "Z")] }] } });
    const list = await listSongNames(sb.client as never);
    expect(list).toHaveLength(1001);
    expect(list.at(-1)).toEqual({
      id: "last",
      title: "Z",
      artist: "YOASOBI",
      album: "別アルバム",
      durationMs: 200_000,
      appleTrackId: 999,
    });
    expect(sb.argsOf("songs", "range")).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("読めなければ、読めた分だけを返す（登録は止めない）", async () => {
    setup({ tables: { songs: { error: { code: "XX000" } } } });
    expect(await listSongNames(sb.client as never)).toEqual([]);
  });
});

describe("lookupSong", () => {
  it("曲IDは違うが曲名とアーティストが同じ曲があれば、similar で返す（duplicate にはしない）", async () => {
    setup(onlyNames([row("s1", "曲5"), row("s2", "曲5", { artist: "別の人" })]));
    vi.mocked(lookupTrack).mockResolvedValue(draft(5));
    expect(await lookupSong(sb.client as never, url(5))).toEqual({
      status: "ok",
      draft: draft(5),
      duplicate: null,
      similar: [SIMILAR],
    });
  });

  it("曲を取得し、登録済みならその曲を重複として返す", async () => {
    setup({ tables: { songs: { data: [{ id: "s1", title: "既存", apple_track_id: 5 }] } } });
    vi.mocked(lookupTrack).mockResolvedValue(draft(5));
    const r = await lookupSong(sb.client as never, `共有しました ${url(5)}`);
    expect(r).toEqual({
      status: "ok",
      draft: draft(5),
      duplicate: { id: "s1", title: "既存" },
      similar: [],
    });
    expect(lookupTrack).toHaveBeenCalledWith(5, "jp", expect.stringContaining("/5"));
  });

  it("未登録なら duplicate は null", async () => {
    vi.mocked(lookupTrack).mockResolvedValue(draft(5));
    expect(await lookupSong(sb.client as never, url(5))).toMatchObject({
      status: "ok",
      duplicate: null,
    });
  });

  it("URL の解析エラーはそのまま返す（API は呼ばない）", async () => {
    expect(await lookupSong(sb.client as never, "")).toEqual({
      status: "error",
      reason: "empty",
      service: undefined,
    });
    expect(lookupTrack).not.toHaveBeenCalled();
  });

  it("未対応サービスはサービス名を添える", async () => {
    const r = await lookupSong(
      sb.client as never,
      "https://music.amazon.co.jp/albums/B0?trackAsin=B1",
    );
    expect(r).toEqual({ status: "error", reason: "unsupported_service", service: "amazon_music" });
  });

  it("通信エラーは network、見つからなければ not_found", async () => {
    vi.mocked(lookupTrack).mockRejectedValueOnce(new Error("timeout"));
    expect(await lookupSong(sb.client as never, url(5))).toEqual({
      status: "error",
      reason: "network",
    });
    vi.mocked(lookupTrack).mockResolvedValueOnce(null);
    expect(await lookupSong(sb.client as never, url(5))).toEqual({
      status: "error",
      reason: "not_found",
    });
  });
});

describe("lookupSong: Spotify / YouTube Music", () => {
  const SPOTIFY = "https://open.spotify.com/track/364JzOajs76bJymjHm3sVY";
  const source = {
    service: "spotify" as const,
    method: "ogp" as const,
    id: "364JzOajs76bJymjHm3sVY",
    url: SPOTIFY,
    title: "夜に駆ける",
    artist: "YOASOBI",
    credits: [],
    album: null,
    releaseDate: null,
    durationSec: 258,
  };
  const fromSource: SongDraft = {
    ...draft(0, "夜に駆ける"),
    appleTrackId: null,
    genre: null,
    sourceService: "spotify",
    sourceUrl: SPOTIFY,
  };
  const match = (over: Partial<ExternalMatch>): ExternalMatch => ({
    confidence: "not_found",
    source,
    sourceDraft: fromSource,
    best: null,
    candidates: [],
    itunesFailed: false,
    ...over,
  });

  it("一致した曲を Apple Music の表記で返し、曲IDで重複を判定する", async () => {
    setup({ tables: { songs: { data: [{ id: "s1", title: "既存", apple_track_id: 7 }] } } });
    vi.mocked(resolveExternal).mockResolvedValue(
      match({ confidence: "confident", best: draft(7) }),
    );
    const r = await lookupSong(sb.client as never, `${SPOTIFY}?si=abc`);
    expect(resolveExternal).toHaveBeenCalledWith(
      expect.objectContaining({ service: "spotify", canonicalUrl: SPOTIFY }),
    );
    expect(lookupTrack).not.toHaveBeenCalled();
    expect(r).toMatchObject({
      status: "ok",
      draft: draft(7),
      duplicate: { id: "s1", title: "既存" },
      external: { service: "spotify", confidence: "confident", itunesFailed: false },
    });
    expect(sb.argsOf("songs", "in")).toEqual([["apple_track_id", [7]]]);
  });

  it("候補と取得元の表記のそれぞれに、同じ曲かもしれない登録済みの曲を付ける", async () => {
    setup(onlyNames([row("s1", "曲5"), row("s2", "夜に駆ける")]));
    vi.mocked(resolveExternal).mockResolvedValue(
      match({ confidence: "needs_confirmation", candidates: [draft(5), draft(6)] }),
    );
    const r = await lookupSong(sb.client as never, SPOTIFY);
    if (r.status !== "ok") throw new Error("ok のはず");
    expect(r.similar).toEqual([SIMILAR]);
    expect(r.external?.candidates.map((c) => c.similar.map((s) => s.id))).toEqual([["s1"], []]);
    expect(r.external?.source.similar.map((s) => s.id)).toEqual(["s2"]);
  });

  it("要確認なら候補の先頭を下書きにし、候補ごとに重複を付ける", async () => {
    setup({
      tables: {
        songs: (ops) =>
          ops.some(([m]) => m === "in")
            ? { data: [{ id: "s2", title: "群青", apple_track_id: 2 }] }
            : { data: [] },
      },
    });
    vi.mocked(resolveExternal).mockResolvedValue(
      match({
        confidence: "needs_confirmation",
        candidates: [draft(1), draft(2), { ...draft(3), appleTrackId: null }],
      }),
    );
    const r = await lookupSong(sb.client as never, SPOTIFY);
    expect(r.status === "ok" && r.draft).toEqual(draft(1));
    expect(r.status === "ok" && r.external?.candidates).toEqual([
      { draft: draft(1), duplicate: null, similar: [] },
      { draft: draft(2), duplicate: { id: "s2", title: "群青" }, similar: [] },
      { draft: { ...draft(3), appleTrackId: null }, duplicate: null, similar: [] },
    ]);
  });

  it("見つからなければ取得元の下書きにし、登録元URLで重複を判定する", async () => {
    setup({ tables: { songs: { data: [{ id: "s3", title: "夜に駆ける" }] } } });
    vi.mocked(resolveExternal).mockResolvedValue(match({ itunesFailed: true }));
    const r = await lookupSong(sb.client as never, SPOTIFY);
    expect(r).toMatchObject({
      status: "ok",
      draft: fromSource,
      duplicate: { id: "s3", title: "夜に駆ける" },
      external: { confidence: "not_found", itunesFailed: true, candidates: [] },
    });
    const bySource = sb.find("songs", "limit")[0].ops.filter(([m]) => m === "eq");
    expect(bySource).toEqual([
      ["eq", "source_service", "spotify"],
      ["eq", "source_url", SPOTIFY],
    ]);
    // 曲IDのない下書きしかないので、曲IDでの重複確認はしない
    expect(sb.find("songs", "in")).toEqual([]);
  });

  it.each([
    ["unsupported_url", "not_song"],
    ["fetch_failed", "source_failed"],
    ["meta_not_found", "source_meta_not_found"],
  ] as const)("取得元のエラー %s を %s にする", async (code, reason) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(resolveExternal).mockRejectedValue(new SourceError(code, "x"));
    expect(await lookupSong(sb.client as never, SPOTIFY)).toEqual({
      status: "error",
      reason,
      service: "spotify",
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(code));
    warn.mockRestore();
  });

  it("想定外の例外は握りつぶさない", async () => {
    vi.mocked(resolveExternal).mockRejectedValue(new TypeError("bug"));
    await expect(lookupSong(sb.client as never, SPOTIFY)).rejects.toThrow("bug");
  });
});

describe("registerSong", () => {
  const input = { draft: draft(9), songKey: 1, memo: "", tagIds: [], newTags: [] };

  it("register_song を呼んで新しい曲IDを返す", async () => {
    setup({ rpc: { register_song: { data: "new-id" } } });
    expect(await registerSong(sb.client as never, input)).toEqual({ status: "ok", id: "new-id" });
    expect(sb.rpcCalls[0]).toMatchObject({
      name: "register_song",
      args: { p_song: { apple_track_id: 9, song_key: 1 }, p_fields: {} },
    });
  });

  it("検証エラーは DB を呼ばない", async () => {
    expect(await registerSong(sb.client as never, { draft: {} })).toEqual({
      status: "error",
      message: "曲名を入力してください",
    });
    expect(sb.rpcCalls).toEqual([]);
  });

  it.each([
    ["23505", { status: "duplicate" }],
    ["53400", { status: "limit" }],
    ["XX000", { status: "error", message: "保存できませんでした。もう一度お試しください。" }],
  ])("エラーコード %s を結果に変換する", async (code, expected) => {
    setup({ rpc: { register_song: { error: { code } } } });
    expect(await registerSong(sb.client as never, input)).toEqual(expected);
  });

  it("同じ曲かもしれない曲があれば、登録せずに知らせる", async () => {
    setup({ ...onlyNames([row("s1", "曲9")]), rpc: { register_song: { data: "new-id" } } });
    expect(await registerSong(sb.client as never, input)).toEqual({
      status: "similar",
      songs: [{ ...SIMILAR, title: "曲9" }],
    });
    expect(sb.rpcCalls).toEqual([]);
  });

  it("allowSimilar を付けると、同じ曲かもしれなくても登録する", async () => {
    setup({ ...onlyNames([row("s1", "曲9")]), rpc: { register_song: { data: "new-id" } } });
    expect(await registerSong(sb.client as never, { ...input, allowSimilar: true })).toEqual({
      status: "ok",
      id: "new-id",
    });
    expect(sb.find("songs", "range")).toEqual([]);
  });

  it("曲IDが同じ曲なら、同じ曲かもではなく登録済みとして返す", async () => {
    setup(onlyNames([row("s1", "曲9", { apple_track_id: 9 })]));
    expect(await registerSong(sb.client as never, input)).toEqual({ status: "duplicate" });
    expect(sb.rpcCalls).toEqual([]);
  });
});
