import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type FakeSupabase } from "@/test/fake-supabase";

vi.mock("@/lib/supabase/user", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/format", async (orig) => ({
  ...(await orig<typeof import("@/lib/format")>()),
  todayJst: () => "2026-12-18",
}));

import { requireUser } from "@/lib/supabase/user";
import {
  addSetlistItemsAction,
  createSetlistAction,
  deleteSetlistAction,
  duplicateSetlistAction,
  listActiveSetlistsAction,
  recordSetlistSingAction,
  removeSetlistItemAction,
  reorderSetlistItemsAction,
  resetSetlistSungAction,
  setSetlistArchivedAction,
  toggleSetlistItemSungAction,
  updateSetlistAction,
} from "./actions";

const SL = "11111111-1111-4111-8111-111111111111";
const ITEM = "22222222-2222-4222-8222-222222222222";
const SONG = "33333333-3333-4333-8333-333333333333";

let sb: FakeSupabase;
function setup(opts: Parameters<typeof fakeSupabase>[0] = {}) {
  sb = fakeSupabase(opts);
  vi.mocked(requireUser).mockResolvedValue({ supabase: sb.client as never, userId: "user-1" });
}

beforeEach(() => setup());

describe("listActiveSetlistsAction", () => {
  it("利用中のセットリスト一覧を返し、失敗時はエラーを返す", async () => {
    setup({ rpc: { list_setlists: { data: [] } } });
    expect(await listActiveSetlistsAction()).toEqual({ status: "ok", setlists: [] });
    const row = (id: string, planned_date: string | null) => ({ id, name: id, planned_date });
    setup({
      rpc: {
        list_setlists: {
          data: [
            row("遠い予定", "2999-12-31"),
            row("近い予定", "2999-01-01"),
            row("予定なし", null),
          ],
        },
      },
    });
    const res = await listActiveSetlistsAction();
    expect(res.status === "ok" && res.setlists.map((x) => x.name)).toEqual([
      "近い予定",
      "遠い予定",
      "予定なし",
    ]);
    setup({ rpc: { list_setlists: { error: { message: "err" } } } });
    expect(await listActiveSetlistsAction()).toMatchObject({ status: "error" });
  });
});

describe("createSetlistAction", () => {
  it("検証した値と初期曲IDで create_setlist を呼ぶ", async () => {
    setup({ rpc: { create_setlist: { data: SL } } });
    expect(
      await createSetlistAction({
        name: " 週末ヒトカラ ",
        memo: " 声出し ",
        plannedDate: "2026-12-20",
        songIds: [SONG],
      }),
    ).toEqual({ status: "ok", id: SL });
    expect(sb.rpcCalls[0]).toEqual({
      name: "create_setlist",
      args: {
        p_name: "週末ヒトカラ",
        p_memo: "声出し",
        p_planned_date: "2026-12-20",
        p_song_ids: [SONG],
      },
    });
  });

  it("入力不正や RPC 失敗時はエラーを返す", async () => {
    expect(await createSetlistAction({ name: "" })).toMatchObject({ status: "error" });
    expect(await createSetlistAction({ name: "ok", songIds: ["bad"] })).toMatchObject({
      status: "error",
    });
    setup({ rpc: { create_setlist: { error: { message: "err" } } } });
    expect(await createSetlistAction({ name: "ok" })).toMatchObject({ status: "error" });
  });
});

describe("updateSetlistAction / setSetlistArchivedAction / deleteSetlistAction", () => {
  it("更新・アーカイブ切替・削除が動く", async () => {
    expect(await updateSetlistAction(SL, { name: "変更後", memo: "", plannedDate: "" })).toEqual({
      status: "ok",
    });
    expect(await setSetlistArchivedAction(SL, true)).toEqual({ status: "ok" });
    expect(await setSetlistArchivedAction(SL, false)).toEqual({ status: "ok" });
    expect(await deleteSetlistAction(SL)).toEqual({ status: "ok" });
  });

  it("不正 ID や DB エラー時はエラーを返す", async () => {
    expect(await updateSetlistAction("bad", { name: "x" })).toMatchObject({ status: "error" });
    expect(await updateSetlistAction(SL, { name: "" })).toMatchObject({ status: "error" });
    expect(await setSetlistArchivedAction("bad", true)).toMatchObject({ status: "error" });
    expect(await deleteSetlistAction("bad")).toMatchObject({ status: "error" });

    setup({ tables: { setlists: { error: { message: "err" } } } });
    expect(await updateSetlistAction(SL, { name: "x" })).toMatchObject({ status: "error" });
    expect(await setSetlistArchivedAction(SL, true)).toMatchObject({ status: "error" });
    expect(await deleteSetlistAction(SL)).toMatchObject({ status: "error" });
  });
});

describe("duplicateSetlistAction", () => {
  it("複製 RPC を呼ぶ", async () => {
    setup({ rpc: { duplicate_setlist: { data: SL } } });
    expect(await duplicateSetlistAction(SL, { name: "次回", plannedDate: "2026-12-28" })).toEqual({
      status: "ok",
      id: SL,
    });
    expect(sb.rpcCalls[0]).toEqual({
      name: "duplicate_setlist",
      args: { p_setlist_id: SL, p_name: "次回", p_planned_date: "2026-12-28" },
    });
  });

  it("不正値・P0002・一般エラーを扱う", async () => {
    expect(await duplicateSetlistAction("bad")).toMatchObject({ status: "error" });
    expect(await duplicateSetlistAction(SL, { plannedDate: "2026-02-30" })).toMatchObject({
      status: "error",
    });
    setup({ rpc: { duplicate_setlist: { error: { code: "P0002" } } } });
    expect(await duplicateSetlistAction(SL)).toEqual({
      status: "error",
      message: "セットリストが見つかりません。",
    });
    setup({ rpc: { duplicate_setlist: { error: { code: "XX000" } } } });
    expect(await duplicateSetlistAction(SL)).toMatchObject({ status: "error" });
    setup({ rpc: { duplicate_setlist: { data: null } } });
    expect(await duplicateSetlistAction(SL)).toMatchObject({ status: "error" });
  });
});

describe("曲の追加・並び替え・削除・チェック・歌唱連動", () => {
  it("addSetlistItemsAction", async () => {
    expect(await addSetlistItemsAction(SL, [])).toEqual({ status: "ok", added: 0 });
    setup({ rpc: { add_setlist_items: { data: 1 } } });
    expect(await addSetlistItemsAction(SL, [SONG])).toEqual({ status: "ok", added: 1 });
    setup({ rpc: { add_setlist_items: { data: null } } });
    expect(await addSetlistItemsAction(SL, [SONG])).toEqual({ status: "ok", added: 0 });
    expect(await addSetlistItemsAction("bad", [SONG])).toMatchObject({ status: "error" });
    expect(await addSetlistItemsAction(SL, ["bad"])).toMatchObject({ status: "error" });
    setup({ rpc: { add_setlist_items: { error: { code: "P0002" } } } });
    expect(await addSetlistItemsAction(SL, [SONG])).toMatchObject({ status: "error" });
    setup({ rpc: { add_setlist_items: { error: { code: "XX000" } } } });
    expect(await addSetlistItemsAction(SL, [SONG])).toMatchObject({ status: "error" });
  });

  it("reorderSetlistItemsAction / removeSetlistItemAction / toggle / reset", async () => {
    expect(await reorderSetlistItemsAction(SL, [ITEM])).toEqual({ status: "ok" });
    expect(await reorderSetlistItemsAction("bad", [ITEM])).toMatchObject({ status: "error" });
    expect(await reorderSetlistItemsAction(SL, ["bad"])).toMatchObject({ status: "error" });
    setup({ rpc: { reorder_setlist_items: { error: { code: "P0002" } } } });
    expect(await reorderSetlistItemsAction(SL, [ITEM])).toMatchObject({ status: "error" });
    setup({ rpc: { reorder_setlist_items: { error: { code: "XX000" } } } });
    expect(await reorderSetlistItemsAction(SL, [ITEM])).toMatchObject({ status: "error" });

    setup();
    expect(await removeSetlistItemAction(SL, ITEM)).toEqual({ status: "ok" });
    expect(await removeSetlistItemAction("bad", ITEM)).toMatchObject({ status: "error" });
    setup({ rpc: { remove_setlist_item: { error: { code: "P0002" } } } });
    expect(await removeSetlistItemAction(SL, ITEM)).toMatchObject({ status: "error" });
    setup({ rpc: { remove_setlist_item: { error: { code: "XX000" } } } });
    expect(await removeSetlistItemAction(SL, ITEM)).toMatchObject({ status: "error" });

    setup();
    expect(await toggleSetlistItemSungAction(SL, ITEM, true)).toEqual({ status: "ok" });
    expect(await toggleSetlistItemSungAction("bad", ITEM, true)).toMatchObject({ status: "error" });
    setup({ rpc: { set_setlist_item_sung: { error: { code: "P0002" } } } });
    expect(await toggleSetlistItemSungAction(SL, ITEM, true)).toMatchObject({ status: "error" });
    setup({ rpc: { set_setlist_item_sung: { error: { code: "XX000" } } } });
    expect(await toggleSetlistItemSungAction(SL, ITEM, true)).toMatchObject({ status: "error" });

    setup();
    expect(await resetSetlistSungAction(SL)).toEqual({ status: "ok" });
    expect(await resetSetlistSungAction("bad")).toMatchObject({ status: "error" });
    setup({ rpc: { reset_setlist_sung: { error: { code: "P0002" } } } });
    expect(await resetSetlistSungAction(SL)).toMatchObject({ status: "error" });
    setup({ rpc: { reset_setlist_sung: { error: { code: "XX000" } } } });
    expect(await resetSetlistSungAction(SL)).toMatchObject({ status: "error" });
  });

  it("recordSetlistSingAction", async () => {
    expect(
      await recordSetlistSingAction({
        setlistId: SL,
        itemId: ITEM,
        songId: SONG,
        ease: 2,
        note: "調子よかった",
      }),
    ).toEqual({ status: "ok" });
    expect(sb.rpcCalls[0]).toEqual({
      name: "record_setlist_sing",
      args: {
        p_setlist_id: SL,
        p_item_id: ITEM,
        p_sung_at: "2026-12-18",
        p_ease: 2,
        p_note: "調子よかった",
      },
    });
    expect(
      await recordSetlistSingAction({ setlistId: "bad", itemId: ITEM, songId: SONG }),
    ).toMatchObject({ status: "error" });
    expect(
      await recordSetlistSingAction({
        setlistId: SL,
        itemId: ITEM,
        songId: SONG,
        sungAt: "2099-01-01",
      }),
    ).toMatchObject({ status: "error" });
    setup({ rpc: { record_setlist_sing: { error: { code: "P0002" } } } });
    expect(
      await recordSetlistSingAction({ setlistId: SL, itemId: ITEM, songId: SONG }),
    ).toMatchObject({ status: "error" });
    setup({ rpc: { record_setlist_sing: { error: { code: "XX000" } } } });
    expect(
      await recordSetlistSingAction({ setlistId: SL, itemId: ITEM, songId: SONG }),
    ).toMatchObject({ status: "error" });
  });
});
