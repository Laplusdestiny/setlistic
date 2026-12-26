// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetlistDetail, SetlistItem } from "@/lib/setlists/types";
import type { SongRow, TagWithCount } from "@/lib/songs/queries";
import { songReturnHref } from "@/lib/songs/return-to";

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

const mkSetlist = (items: SetlistItem[], over: Partial<SetlistDetail> = {}): SetlistDetail => ({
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
  ...over,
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
  sessionStorage.clear();
  vi.mocked(addSetlistItemsAction).mockResolvedValue({ status: "ok", added: 1 });
  vi.mocked(deleteSetlistAction).mockResolvedValue({ status: "ok" });
  vi.mocked(duplicateSetlistAction).mockResolvedValue({
    status: "ok",
    id: "99999999-9999-4999-8999-999999999999",
  });
  vi.mocked(recordSetlistSingAction).mockResolvedValue({ status: "ok" });
  vi.mocked(removeSetlistItemAction).mockResolvedValue({ status: "ok" });
  vi.mocked(reorderSetlistItemsAction).mockResolvedValue({ status: "ok" });
  vi.mocked(resetSetlistSungAction).mockResolvedValue({ status: "ok" });
  vi.mocked(setSetlistArchivedAction).mockResolvedValue({ status: "ok" });
  vi.mocked(toggleSetlistItemSungAction).mockResolvedValue({ status: "ok" });
  vi.mocked(updateSetlistAction).mockResolvedValue({ status: "ok" });
  vi.mocked(bulkEditTagsAction).mockResolvedValue({ status: "ok", count: 1 });

  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  });
});

describe("SetlistDetailScreen: 基本操作・流れ表示", () => {
  it("曲順・キー・歌いやすさの流れ（全レベル・未記録）を表示し、↑↓並び替え・外す・チェック・曲リンク遷移ができる", async () => {
    const items = [
      mkItem({ itemId: "i1", position: 0, songId: "s1", title: "夜に駆ける", lastEase: 1 }),
      mkItem({
        itemId: "i2",
        position: 1,
        songId: "s2",
        title: "群青",
        songKey: 2,
        lastEase: 3,
        lastSungAt: "2026-12-18",
        tags: [],
      }),
      mkItem({
        itemId: "i3",
        position: 2,
        songId: "s3",
        title: "アイドル",
        songKey: null,
        lastEase: 5,
        tags: [],
      }),
      mkItem({
        itemId: "i4",
        position: 3,
        songId: "s4",
        title: "祝福",
        songKey: 0,
        lastEase: null,
        tags: [],
      }),
    ];
    const { rerender } = render(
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
    expect(screen.getByText("3 ふつう")).toBeInTheDocument();
    expect(screen.getByText("5 辛かった")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "今日歌った ✓" })).toBeInTheDocument();

    // 曲リンククリックで戻り先を記憶
    const link = screen.getByRole("link", { name: /夜に駆ける/ });
    link.addEventListener("click", (e) => e.preventDefault(), { once: true });
    fireEvent.click(link);
    expect(songReturnHref("s1")).toBe(`/setlists/${SL_ID}`);

    // 上へ・下へ移動
    fireEvent.click(screen.getByRole("button", { name: "群青 を1つ上へ" }));
    await vi.waitFor(() =>
      expect(reorderSetlistItemsAction).toHaveBeenCalledWith(SL_ID, ["i2", "i1", "i3", "i4"]),
    );
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "群青 を1つ下へ" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "群青 を1つ下へ" }));
    await vi.waitFor(() =>
      expect(reorderSetlistItemsAction).toHaveBeenCalledWith(SL_ID, ["i1", "i2", "i3", "i4"]),
    );

    // 歌い済みチェック切り替えと一括リセット
    fireEvent.click(screen.getByRole("checkbox", { name: /群青 を歌い済みにする/ }));
    await vi.waitFor(() =>
      expect(toggleSetlistItemSungAction).toHaveBeenCalledWith(SL_ID, "i2", true),
    );
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "チェックをすべて外す" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "チェックをすべて外す" }));
    await vi.waitFor(() => expect(resetSetlistSungAction).toHaveBeenCalledWith(SL_ID));

    // 外す
    await vi.waitFor(() =>
      expect(
        screen.getByRole("button", { name: "夜に駆ける をセットリストから外す" }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "夜に駆ける をセットリストから外す" }));
    await vi.waitFor(() => expect(removeSetlistItemAction).toHaveBeenCalledWith(SL_ID, "i1"));

    // サーバー再取得後の同期（updatedAt 変化）
    rerender(
      <SetlistDetailScreen
        setlist={mkSetlist([items[2]], { updatedAt: "2026-12-19T00:00:00Z" })}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );
    expect(screen.getByText(/1曲目がやや難しめ/)).toBeInTheDocument();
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

    // 付け替え失敗時はダイアログ内にエラー表示
    vi.mocked(bulkEditTagsAction).mockResolvedValueOnce({
      status: "error",
      message: "タグ更新失敗",
    });
    await user.click(await screen.findByRole("button", { name: "「歌える」に変える" }));
    expect(await screen.findByText("タグ更新失敗")).toBeInTheDocument();

    // 成功で閉じる
    await user.click(await screen.findByRole("button", { name: "「歌える」に変える" }));
    await vi.waitFor(() =>
      expect(bulkEditTagsAction).toHaveBeenLastCalledWith({
        songIds: ["s1"],
        addTagIds: ["t-sing"],
        newTags: [],
        removeTagIds: ["t-prac"],
      }),
    );
  });

  it("「歌える」タグが無いときは新規作成として提案し、そのままにする・Esc・背景クリックで閉じられる", async () => {
    const user = userEvent.setup();
    render(
      <SetlistDetailScreen
        setlist={mkSetlist([mkItem()])}
        allSongs={allSongs}
        allTags={[{ id: "t-prac", name: "練習中", groupId: "g1", count: 1, aliases: [] }]}
        today="2026-12-18"
      />,
    );

    await user.click(screen.getByRole("button", { name: "今日歌った！" }));
    const dlg = screen.getByRole("dialog", { name: "「歌える」に変えますか？" });
    await user.click(within(dlg).getByRole("button", { name: "そのままにする" }));

    await user.click(screen.getByRole("button", { name: "今日歌った ✓" }));
    const dlg2 = screen.getByRole("dialog", { name: "「歌える」に変えますか？" });
    fireEvent(dlg2, new Event("cancel", { cancelable: true }));

    await user.click(screen.getByRole("button", { name: "今日歌った ✓" }));
    const dlg3 = screen.getByRole("dialog", { name: "「歌える」に変えますか？" });
    fireEvent.click(dlg3);

    await user.click(screen.getByRole("button", { name: "今日歌った ✓" }));
    await user.click(screen.getByRole("button", { name: "「歌える」に変える" }));
    expect(bulkEditTagsAction).toHaveBeenCalledWith({
      songIds: ["s1"],
      addTagIds: [],
      newTags: [{ name: "歌える", group: "歌える度" }],
      removeTagIds: ["t-prac"],
    });
  });

  it("曲追加モーダルで検索・タグ絞り込み・選択解除・0件・閉じ操作ができる", async () => {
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

    // タグ絞り込みと解除
    await user.click(within(dialog).getByRole("button", { name: "#歌える" }));
    expect(within(dialog).getByText("群青")).toBeInTheDocument();
    expect(within(dialog).queryByText("アイドル")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "#歌える" }));
    await user.click(within(dialog).getByRole("button", { name: "すべて" }));

    // 該当 0 件
    const search = within(dialog).getByLabelText("曲を検索");
    await user.type(search, "存在しない曲");
    expect(within(dialog).getByText("該当する曲がありません。")).toBeInTheDocument();

    // 選択して解除して再選択
    await user.clear(search);
    await user.type(search, "アイドル");
    const chk = within(dialog).getByLabelText(/アイドル/);
    await user.click(chk);
    await user.click(chk);
    await user.click(chk);

    // キャンセル・Esc・背景クリックで閉じる
    await user.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await user.click(screen.getByRole("button", { name: "＋ 曲を追加" }));
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    await user.click(screen.getByRole("button", { name: "＋ 曲を追加" }));
    fireEvent.click(dialog);

    // 実際に追加（added: 0 のケースも確認）
    vi.mocked(addSetlistItemsAction).mockResolvedValueOnce({ status: "ok", added: 0 });
    await user.click(screen.getByRole("button", { name: "＋ 曲を追加" }));
    await user.click(within(dialog).getByLabelText(/アイドル/));
    await user.click(within(dialog).getByRole("button", { name: "選択した 1 曲を追加" }));
    expect(addSetlistItemsAction).toHaveBeenCalledWith(SL_ID, ["s3"]);
    expect(await screen.findByRole("status")).toHaveTextContent("すでに入っています");
  });

  it("編集（予定日・メモ・キャンセル）・複製・アーカイブ/戻す・削除・空状態の追加ボタンが動く", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SetlistDetailScreen
        setlist={mkSetlist([])}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );

    // 空状態の「＋ 曲を追加」ボタン
    const addBtns = screen.getAllByRole("button", { name: "＋ 曲を追加" });
    await user.click(addBtns[1]);
    await user.click(screen.getByRole("button", { name: "閉じる" }));

    // 編集してキャンセル → 再度編集して保存
    await user.click(screen.getByText("操作"));
    await user.click(screen.getByRole("button", { name: "タイトル・予定日を編集" }));
    await user.click(screen.getByRole("button", { name: "キャンセル" }));

    await user.click(screen.getByRole("button", { name: "タイトル・予定日を編集" }));
    const nameInput = screen.getByLabelText("セットリスト名（必須）");
    await user.clear(nameInput);
    await user.type(nameInput, "新しい名前");
    await user.clear(screen.getByLabelText("予定日・実施日（任意）"));
    await user.type(screen.getByLabelText("予定日・実施日（任意）"), "2026-12-25");
    await user.clear(screen.getByLabelText("メモ（任意）"));
    await user.type(screen.getByLabelText("メモ（任意）"), "更新メモ");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(updateSetlistAction).toHaveBeenCalledWith(SL_ID, {
      name: "新しい名前",
      memo: "更新メモ",
      plannedDate: "2026-12-25",
    });

    // 複製
    await user.click(screen.getByRole("button", { name: "このセットリストを複製" }));
    expect(duplicateSetlistAction).toHaveBeenCalledWith(SL_ID);
    expect(router.push).toHaveBeenCalledWith("/setlists/99999999-9999-4999-8999-999999999999");

    // アーカイブ → アーカイブ済み表示＆戻す
    await user.click(screen.getByRole("button", { name: "アーカイブする" }));
    expect(setSetlistArchivedAction).toHaveBeenCalledWith(SL_ID, true);

    rerender(
      <SetlistDetailScreen
        setlist={mkSetlist([], { archivedAt: "2026-12-19T00:00:00Z" })}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );
    expect(screen.getByText("アーカイブ済み")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "アーカイブから戻す" }));
    expect(setSetlistArchivedAction).toHaveBeenCalledWith(SL_ID, false);

    // 削除確認キャンセル → 削除確定
    await user.click(screen.getByRole("button", { name: "セットリストを削除" }));
    const delDialog = screen.getByRole("dialog", { name: "セットリストを削除しますか？" });
    await user.click(within(delDialog).getByRole("button", { name: "キャンセル" }));
    await user.click(screen.getByRole("button", { name: "セットリストを削除" }));
    const delDialog2 = screen.getByRole("dialog", { name: "セットリストを削除しますか？" });
    await user.click(within(delDialog2).getByRole("button", { name: "削除する" }));
    expect(deleteSetlistAction).toHaveBeenCalledWith(SL_ID);
  });

  it("各アクション失敗時にエラーを表示し、楽観更新を元に戻す", async () => {
    const user = userEvent.setup();
    const err = { status: "error" as const, message: "失敗しました" };
    vi.mocked(reorderSetlistItemsAction).mockResolvedValue(err);
    vi.mocked(removeSetlistItemAction).mockResolvedValue(err);
    vi.mocked(toggleSetlistItemSungAction).mockResolvedValue(err);
    vi.mocked(resetSetlistSungAction).mockResolvedValue(err);
    vi.mocked(recordSetlistSingAction).mockResolvedValue(err);
    vi.mocked(addSetlistItemsAction).mockResolvedValue(err);
    vi.mocked(updateSetlistAction).mockResolvedValue(err);
    vi.mocked(duplicateSetlistAction).mockResolvedValue(err);
    vi.mocked(setSetlistArchivedAction).mockResolvedValue(err);
    vi.mocked(deleteSetlistAction).mockResolvedValue(err);

    const items = [
      mkItem({ itemId: "i1", position: 0, songId: "s1", title: "夜に駆ける", sung: true }),
      mkItem({ itemId: "i2", position: 1, songId: "s2", title: "群青", sung: false }),
    ];
    render(
      <SetlistDetailScreen
        setlist={mkSetlist(items)}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );

    await user.click(screen.getByRole("button", { name: "群青 を1つ上へ" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("失敗しました");

    await user.click(screen.getByRole("checkbox", { name: /群青 を歌い済みにする/ }));
    await user.click(screen.getByRole("button", { name: "チェックをすべて外す" }));
    await vi.waitFor(() =>
      expect(
        screen.getByRole("button", { name: "夜に駆ける をセットリストから外す" }),
      ).toBeEnabled(),
    );
    await user.click(screen.getByRole("button", { name: "夜に駆ける をセットリストから外す" }));
    await vi.waitFor(() =>
      expect(screen.getByRole("link", { name: /夜に駆ける/ })).toBeInTheDocument(),
    );

    await user.click(screen.getAllByRole("button", { name: "今日歌った！" })[0]);

    // 曲追加失敗
    await user.click(screen.getByRole("button", { name: "＋ 曲を追加" }));
    const dialog = screen.getByRole("dialog", { name: "セットリストに曲を追加" });
    await user.click(within(dialog).getByLabelText(/アイドル/));
    await user.click(within(dialog).getByRole("button", { name: "選択した 1 曲を追加" }));

    // 編集・複製・アーカイブ・削除失敗
    await user.click(screen.getByText("操作"));
    await user.click(screen.getByRole("button", { name: "タイトル・予定日を編集" }));
    await user.click(screen.getByRole("button", { name: "保存" }));
    await user.click(screen.getByRole("button", { name: "このセットリストを複製" }));
    await user.click(screen.getByRole("button", { name: "アーカイブする" }));
    await user.click(screen.getByRole("button", { name: "セットリストを削除" }));
    const delDialog = screen.getByRole("dialog", { name: "セットリストを削除しますか？" });
    await user.click(within(delDialog).getByRole("button", { name: "削除する" }));
    expect(screen.getByRole("alert")).toHaveTextContent("失敗しました");
  });

  // 上のテストは続けて操作するので、前の処理が終わる前のクリックは効かないことがある。
  // 元に戻す処理とエラー表示は、操作を1つに絞って確かめる
  it("「今日歌った！」に失敗したら、歌い済みにした表示を元に戻す", async () => {
    vi.mocked(recordSetlistSingAction).mockResolvedValue({
      status: "error",
      message: "記録できませんでした",
    });
    render(
      <SetlistDetailScreen
        setlist={mkSetlist([mkItem({ itemId: "i1", songId: "s1", title: "群青", sung: false })])}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "今日歌った！" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("記録できませんでした");
    expect(screen.getByRole("checkbox", { name: /群青 を歌い済みにする/ })).not.toBeChecked();
  });

  it("アーカイブに失敗したらエラーを出す", async () => {
    vi.mocked(setSetlistArchivedAction).mockResolvedValue({
      status: "error",
      message: "アーカイブできませんでした",
    });
    render(
      <SetlistDetailScreen
        setlist={mkSetlist([])}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );
    await userEvent.click(screen.getByText("操作"));
    await userEvent.click(screen.getByRole("button", { name: "アーカイブする" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("アーカイブできませんでした");
  });
});

describe("SetlistDetailScreen: ドラッグで並べ替え", () => {
  const rect = (top: number, height = 60) =>
    ({ top, bottom: top + height, height, left: 0, right: 300, width: 300 }) as DOMRect;
  let layout: ReturnType<typeof vi.spyOn>;
  let scrollBy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    layout = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const ol = document.querySelector("ol");
      if (ol) {
        const rows = [...ol.children];
        const i = rows.indexOf(this);
        if (i >= 0) {
          const shift = parseFloat((this as HTMLElement).style.getPropertyValue("--drag-y")) || 0;
          return rect(i * 60 + shift, 60);
        }
      }
      return rect(0, 60);
    });
    scrollBy = vi.fn();
    window.scrollBy = scrollBy as never;
  });

  afterEach(() => layout.mockRestore());

  const items = [
    mkItem({ itemId: "i1", position: 0, songId: "s1", title: "1曲目" }),
    mkItem({ itemId: "i2", position: 1, songId: "s2", title: "2曲目" }),
    mkItem({ itemId: "i3", position: 2, songId: "s3", title: "3曲目" }),
  ];

  const mouse = { pointerId: 1, pointerType: "mouse", button: 0 };
  const touch = { pointerId: 2, pointerType: "touch", button: 0 };
  const rowEl = (id: string) => document.querySelector(`[data-item-id="${id}"]`) as HTMLElement;

  it("PC はドラッグで並べ替えでき、直後のクリックは抑止される（同じ位置なら保存しない）", () => {
    render(
      <SetlistDetailScreen
        setlist={mkSetlist(items)}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );

    const first = rowEl("i1");
    fireEvent.pointerDown(first, { ...mouse, clientX: 10, clientY: 30 });
    fireEvent.pointerMove(window, { ...mouse, clientX: 10, clientY: 32 }); // 4px未満
    expect(first).not.toHaveAttribute("data-dragging");

    // 別ポインターは無視
    fireEvent.pointerMove(window, {
      pointerId: 99,
      pointerType: "mouse",
      clientX: 10,
      clientY: 160,
    });
    expect(first).not.toHaveAttribute("data-dragging");

    fireEvent.pointerMove(window, { ...mouse, clientX: 10, clientY: 160 });
    expect(first).toHaveAttribute("data-dragging");

    fireEvent.pointerUp(window, mouse);
    expect(first).not.toHaveAttribute("data-dragging");
    expect(reorderSetlistItemsAction).toHaveBeenCalledWith(SL_ID, ["i2", "i3", "i1"]);

    // 直後のクリックはキャプチャで抑止
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    first.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);

    // 同じ位置に戻して離した場合は保存しない
    const top = rowEl("i2");
    fireEvent.pointerDown(top, { ...mouse, clientX: 10, clientY: 30 });
    fireEvent.pointerMove(window, { ...mouse, clientX: 10, clientY: 40 });
    fireEvent.pointerUp(window, mouse);
    expect(reorderSetlistItemsAction).toHaveBeenCalledTimes(1);
  });

  it("Esc・pointercancel でキャンセルし、右クリックやボタン上からは開始しない", () => {
    render(
      <SetlistDetailScreen
        setlist={mkSetlist(items)}
        allSongs={allSongs}
        allTags={allTags}
        today="2026-12-18"
      />,
    );

    const first = rowEl("i1");
    fireEvent.pointerDown(first, { ...mouse, clientX: 10, clientY: 30 });
    fireEvent.pointerMove(window, { ...mouse, clientX: 10, clientY: 160 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(first).not.toHaveAttribute("data-dragging");

    fireEvent.pointerDown(first, { ...mouse, clientX: 10, clientY: 30 });
    fireEvent.pointerMove(window, { ...mouse, clientX: 10, clientY: 160 });
    fireEvent.pointerCancel(window, mouse);
    expect(first).not.toHaveAttribute("data-dragging");

    // 右クリック・ボタン上からは開始しない
    fireEvent.pointerDown(first, { ...mouse, button: 2, clientX: 10, clientY: 30 });
    fireEvent.pointerMove(window, { ...mouse, clientX: 10, clientY: 160 });
    fireEvent.pointerDown(screen.getByRole("button", { name: "1曲目 を1つ下へ" }), {
      ...mouse,
      clientX: 10,
      clientY: 30,
    });
    fireEvent.pointerMove(window, { ...mouse, clientX: 10, clientY: 160 });
    expect(reorderSetlistItemsAction).not.toHaveBeenCalled();
  });

  it("スマホは長押しでドラッグ開始・画面端で自動スクロール・すぐ動かすとキャンセル", () => {
    vi.useFakeTimers();
    const rAF = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      return setTimeout(() => cb(0), 16) as unknown as number;
    });
    const cAF = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
      clearTimeout(id);
    });
    try {
      const vibrate = vi.fn();
      Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
      render(
        <SetlistDetailScreen
          setlist={mkSetlist(items)}
          allSongs={allSongs}
          allTags={allTags}
          today="2026-12-18"
        />,
      );

      const first = rowEl("i1");
      // すぐ動かすとキャンセル
      fireEvent.pointerDown(first, { ...touch, clientX: 10, clientY: 30 });
      fireEvent.pointerMove(window, { ...touch, clientX: 10, clientY: 50 });
      act(() => vi.advanceTimersByTime(500));
      expect(first).not.toHaveAttribute("data-dragging");

      // 長押しで開始、contextmenu・touchmove 抑止、上端・下端オートスクロール
      fireEvent.pointerDown(first, { ...touch, clientX: 10, clientY: 20 });
      expect(fireEvent.contextMenu(first)).toBe(false);
      act(() => vi.advanceTimersByTime(400));
      expect(first).toHaveAttribute("data-dragging");
      expect(vibrate).toHaveBeenCalled();

      const tmWin = new Event("touchmove", { cancelable: true });
      window.dispatchEvent(tmWin);
      expect(tmWin.defaultPrevented).toBe(true);
      const tmEl = new Event("touchmove", { cancelable: true });
      first.dispatchEvent(tmEl);
      expect(tmEl.defaultPrevented).toBe(true);

      // 上端で自動スクロール
      act(() => vi.advanceTimersByTime(20));
      expect(scrollBy).toHaveBeenCalledWith(0, -8);

      // 下端へ動かして自動スクロール
      fireEvent.pointerMove(window, { ...touch, clientX: 10, clientY: window.innerHeight - 10 });
      act(() => vi.advanceTimersByTime(20));
      expect(scrollBy).toHaveBeenCalledWith(0, 8);

      fireEvent.pointerUp(window, touch);
      expect(reorderSetlistItemsAction).toHaveBeenCalled();
    } finally {
      rAF.mockRestore();
      cAF.mockRestore();
      vi.useRealTimers();
    }
  });
});
