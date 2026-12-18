// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetlistDetail, SetlistItem } from "@/lib/setlists/types";
import type { SongRow, TagWithCount } from "@/lib/songs/queries";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/(app)/bulk/actions", () => ({
  bulkEditTagsAction: vi.fn(async () => ({ status: "ok" })),
}));
vi.mock("../actions", () => ({
  addSetlistItemsAction: vi.fn(async () => ({ status: "ok", added: 1 })),
  deleteSetlistAction: vi.fn(async () => ({ status: "ok" })),
  duplicateSetlistAction: vi.fn(async () => ({
    status: "ok",
    id: "99999999-9999-4999-8999-999999999999",
  })),
  recordSetlistSingAction: vi.fn(async () => ({ status: "ok" })),
  removeSetlistItemAction: vi.fn(async () => ({ status: "ok" })),
  reorderSetlistItemsAction: vi.fn(async () => ({ status: "ok" })),
  resetSetlistSungAction: vi.fn(async () => ({ status: "ok" })),
  setSetlistArchivedAction: vi.fn(async () => ({ status: "ok" })),
  toggleSetlistItemSungAction: vi.fn(async () => ({ status: "ok" })),
  updateSetlistAction: vi.fn(async () => ({ status: "ok" })),
}));

import { bulkEditTagsAction } from "@/app/(app)/bulk/actions";
import {
  addSetlistItemsAction,
  deleteSetlistAction,
  duplicateSetlistAction,
  recordSetlistSingAction,
  removeSetlistItemAction,
  reorderSetlistItemsAction,
  resetSetlistSungAction,
  setSetlistArchivedAction,
  toggleSetlistItemSungAction,
  updateSetlistAction,
} from "../actions";
import { SetlistDetailScreen } from "./SetlistDetailScreen";

const SL_ID = "11111111-1111-4111-8111-111111111111";

const mkItem = (over: Partial<SetlistItem> = {}): SetlistItem => ({
  itemId: "i1",
  position: 0,
  sung: false,
  songId: "s1",
  title: "夜に駆ける",
  artist: "YOASOBI",
  songKey: -2,
  memo: null,
  lastSungAt: null,
  sungCount: 2,
  lastEase: 1,
  tags: [{ id: "t-prac", name: "練習中" }],
  ...over,
});

const mkSetlist = (items: SetlistItem[]): SetlistDetail => ({
  id: SL_ID,
  name: "週末ヒトカラ",
  memo: "声出しから",
  plannedDate: "2026-12-20",
  archivedAt: null,
  createdAt: "2026-12-18T00:00:00Z",
  updatedAt: "2026-12-18T00:00:00Z",
  itemCount: items.length,
  sungCount: items.filter((x) => x.sung).length,
  items,
});

const allSongs: SongRow[] = [
  {
    id: "s1",
    title: "夜に駆ける",
    artist: "YOASOBI",
    songKey: -2,
    memo: null,
    appleUrl: null,
    sourceService: null,
    sourceUrl: null,
    lastSungAt: null,
    sungCount: 2,
    tags: [{ id: "t-prac", name: "練習中" }],
    fields: {},
  },
  {
    id: "s2",
    title: "群青",
    artist: "YOASOBI",
    songKey: 0,
    memo: null,
    appleUrl: null,
    sourceService: null,
    sourceUrl: null,
    lastSungAt: null,
    sungCount: 1,
    tags: [{ id: "t-sing", name: "歌える" }],
    fields: {},
  },
  {
    id: "s3",
    title: "アイドル",
    artist: "YOASOBI",
    songKey: 2,
    memo: null,
    appleUrl: null,
    sourceService: null,
    sourceUrl: null,
    lastSungAt: null,
    sungCount: 0,
    tags: [],
    fields: {},
  },
];

const allTags: TagWithCount[] = [
  { id: "t-prac", name: "練習中", groupId: "g1", count: 1, aliases: [] },
  { id: "t-sing", name: "歌える", groupId: "g1", count: 1, aliases: [] },
];

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom の HTMLDialogElement 用ポリフィル
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  });
});

describe("SetlistDetailScreen", () => {
  it("曲順・キー・歌いやすさの流れを表示し、↑↓並び替え・外す・チェック操作ができる", async () => {
    const user = userEvent.setup();
    const items = [
      mkItem({ itemId: "i1", position: 0, songId: "s1", title: "夜に駆ける", lastEase: 1 }),
      mkItem({
        itemId: "i2",
        position: 1,
        songId: "s2",
        title: "群青",
        songKey: 2,
        lastEase: 4,
        tags: [],
      }),
    ];
    render(
      <SetlistDetailScreen
        setlist={mkSetlist(items)}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );

    expect(screen.getByText("前半は余裕・後半に向けて難しめの流れです。")).toBeInTheDocument();
    expect(screen.getByText("キー -2")).toBeInTheDocument();
    expect(screen.getByText("1 余裕")).toBeInTheDocument();
    expect(screen.getByText("4 やや辛い")).toBeInTheDocument();

    // 2曲目を上へ移動
    await user.click(screen.getByRole("button", { name: "群青 を1つ上へ" }));
    expect(reorderSetlistItemsAction).toHaveBeenCalledWith(SL_ID, ["i2", "i1"]);

    // 歌い済みチェック切り替えと一括リセット
    await user.click(screen.getByRole("checkbox", { name: /群青 を歌い済みにする/ }));
    expect(toggleSetlistItemSungAction).toHaveBeenCalledWith(SL_ID, "i2", true);
    await user.click(screen.getByRole("button", { name: "チェックをすべて外す" }));
    expect(resetSetlistSungAction).toHaveBeenCalledWith(SL_ID);

    // 外す
    await user.click(screen.getByRole("button", { name: "夜に駆ける をセットリストから外す" }));
    expect(removeSetlistItemAction).toHaveBeenCalledWith(SL_ID, "i1");
  });

  it("「今日歌った！」で歌唱記録と歌い済みチェックを連動し、練習中の曲は歌える付け替えを提案する", async () => {
    const user = userEvent.setup();
    render(
      <SetlistDetailScreen
        setlist={mkSetlist([mkItem()])}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );

    await user.click(screen.getByRole("button", { name: "今日歌った！" }));
    expect(recordSetlistSingAction).toHaveBeenCalledWith({
      setlistId: SL_ID,
      itemId: "i1",
      songId: "s1",
      sungAt: "2026-12-18",
    });

    // 練習中 → 歌える提案ダイアログ
    expect(screen.getByText("「歌える」に変えますか？")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "「歌える」に変える" }));
    expect(bulkEditTagsAction).toHaveBeenCalledWith({
      songIds: ["s1"],
      addTagIds: ["t-sing"],
      newTags: [],
      removeTagIds: ["t-prac"],
    });
  });

  it("モーダルから曲を検索して追加できる", async () => {
    const user = userEvent.setup();
    render(
      <SetlistDetailScreen
        setlist={mkSetlist([mkItem()])}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );

    await user.click(screen.getByRole("button", { name: "＋ 曲を追加" }));
    const dialog = screen.getByRole("dialog", { name: "セットリストに曲を追加" });
    await user.type(within(dialog).getByLabelText("曲を検索"), "アイドル");
    await user.click(within(dialog).getByLabelText(/アイドル/));
    await user.click(within(dialog).getByRole("button", { name: "選択した 1 曲を追加" }));
    expect(addSetlistItemsAction).toHaveBeenCalledWith(SL_ID, ["s3"]);
  });

  it("編集・複製・アーカイブ・削除ができる", async () => {
    const user = userEvent.setup();
    render(
      <SetlistDetailScreen
        setlist={mkSetlist([])}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );

    // 編集
    await user.click(screen.getByText("操作"));
    await user.click(screen.getByRole("button", { name: "タイトル・予定日を編集" }));
    const nameInput = screen.getByLabelText("セットリスト名（必須）");
    await user.clear(nameInput);
    await user.type(nameInput, "新しい名前");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(updateSetlistAction).toHaveBeenCalledWith(SL_ID, {
      name: "新しい名前",
      memo: "声出しから",
      plannedDate: "2026-12-20",
    });

    // 複製
    await user.click(screen.getByRole("button", { name: "このセットリストを複製" }));
    expect(duplicateSetlistAction).toHaveBeenCalledWith(SL_ID);
    expect(router.push).toHaveBeenCalledWith("/setlists/99999999-9999-4999-8999-999999999999");

    // アーカイブ
    await user.click(screen.getByRole("button", { name: "アーカイブする" }));
    expect(setSetlistArchivedAction).toHaveBeenCalledWith(SL_ID, true);

    // 削除
    await user.click(screen.getByRole("button", { name: "セットリストを削除" }));
    const delDialog = screen.getByRole("dialog", { name: "セットリストを削除しますか？" });
    await user.click(within(delDialog).getByRole("button", { name: "削除する" }));
    expect(deleteSetlistAction).toHaveBeenCalledWith(SL_ID);
  });
});
