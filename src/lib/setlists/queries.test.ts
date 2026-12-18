import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { getSetlist, listSetlists } from "./queries";

const SL_ID = "11111111-1111-4111-8111-111111111111";

const client = (opts: Parameters<typeof fakeSupabase>[0]) => {
  const sb = fakeSupabase(opts);
  return { sb, c: sb.client as never };
};

describe("listSetlists", () => {
  it("list_setlists RPC の行を SetlistSummary に変換する", async () => {
    const { sb, c } = client({
      rpc: {
        list_setlists: {
          data: [
            {
              id: SL_ID,
              name: "ヒトカラ",
              memo: "メモ",
              planned_date: "2026-12-20",
              archived_at: null,
              created_at: "2026-12-18T00:00:00Z",
              updated_at: "2026-12-18T01:00:00Z",
              item_count: 5,
              sung_count: 2,
            },
          ],
        },
      },
    });
    const rows = await listSetlists(c, false);
    expect(sb.rpcCalls[0]).toEqual({ name: "list_setlists", args: { p_archived: false } });
    expect(rows).toEqual([
      {
        id: SL_ID,
        name: "ヒトカラ",
        memo: "メモ",
        plannedDate: "2026-12-20",
        archivedAt: null,
        createdAt: "2026-12-18T00:00:00Z",
        updatedAt: "2026-12-18T01:00:00Z",
        itemCount: 5,
        sungCount: 2,
      },
    ]);
  });

  it("data が null のときは空配列を返し、RPC エラー時は例外を投げる", async () => {
    const { c: cNull } = client({ rpc: { list_setlists: { data: null } } });
    expect(await listSetlists(cNull)).toEqual([]);
    const { c } = client({ rpc: { list_setlists: { error: { message: "err" } } } });
    await expect(listSetlists(c)).rejects.toThrow("セットリストの読み込みに失敗しました");
  });
});

describe("getSetlist", () => {
  it("不正 UUID や存在しない ID は null を返す", async () => {
    const { c } = client({ tables: { setlists: { data: null } } });
    expect(await getSetlist(c, "invalid")).toBeNull();
    expect(await getSetlist(c, SL_ID)).toBeNull();
  });

  it("メタ情報と曲リストを組み合わせて返す", async () => {
    const { c } = client({
      tables: {
        setlists: {
          data: {
            id: SL_ID,
            name: "週末カラオケ",
            memo: null,
            planned_date: null,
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
              item_id: "i1",
              position: 0,
              sung: true,
              song_id: "s1",
              title: "夜に駆ける",
              artist: "YOASOBI",
              song_key: -2,
              memo: null,
              last_sung_at: "2026-12-18",
              sung_count: 3,
              last_ease: 2,
              tags: [{ id: "t1", name: "十八番" }],
            },
            {
              item_id: "i2",
              position: 1,
              sung: false,
              song_id: "s2",
              title: "群青",
              artist: "YOASOBI",
              song_key: 0,
              memo: "高め",
              last_sung_at: null,
              sung_count: 0,
              last_ease: null,
              tags: null,
            },
          ],
        },
      },
    });
    const detail = await getSetlist(c, SL_ID);
    expect(detail).toMatchObject({
      id: SL_ID,
      name: "週末カラオケ",
      itemCount: 2,
      sungCount: 1,
    });
    expect(detail?.items[0]).toMatchObject({ title: "夜に駆ける", lastEase: 2, sung: true });
    expect(detail?.items[1].tags).toEqual([]);
  });

  it("items が null なら空配列、エラー時は例外を投げる", async () => {
    const meta = {
      id: SL_ID,
      name: "x",
      memo: null,
      planned_date: null,
      archived_at: null,
      created_at: "2026-12-18T00:00:00Z",
      updated_at: "2026-12-18T00:00:00Z",
    };
    const { c: cNull } = client({
      tables: { setlists: { data: meta } },
      rpc: { get_setlist_items: { data: null } },
    });
    expect((await getSetlist(cNull, SL_ID))?.items).toEqual([]);
    const { c } = client({
      tables: { setlists: { data: meta } },
      rpc: { get_setlist_items: { error: { message: "boom" } } },
    });
    await expect(getSetlist(c, SL_ID)).rejects.toThrow("セットリストの曲の読み込みに失敗しました");
  });
});
