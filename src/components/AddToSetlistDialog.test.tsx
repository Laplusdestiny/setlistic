// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetlistSummary } from "@/lib/setlists/types";

vi.mock("@/app/(app)/setlists/actions", () => ({
  addSetlistItemsAction: vi.fn(),
  createSetlistAction: vi.fn(),
  listActiveSetlistsAction: vi.fn(),
}));

import {
  addSetlistItemsAction,
  createSetlistAction,
  listActiveSetlistsAction,
} from "@/app/(app)/setlists/actions";
import { AddToSetlistDialog } from "./AddToSetlistDialog";

const SL_ID = "11111111-1111-4111-8111-111111111111";
const S1 = "22222222-2222-4222-8222-222222222222";
const S2 = "33333333-3333-4333-8333-333333333333";

const sl: SetlistSummary = {
  id: SL_ID,
  name: "週末ヒトカラ",
  memo: null,
  plannedDate: "2026-12-20",
  archivedAt: null,
  createdAt: "2026-12-18T00:00:00Z",
  updatedAt: "2026-12-18T00:00:00Z",
  itemCount: 3,
  sungCount: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  });
});

describe("AddToSetlistDialog", () => {
  it("open=false のときは何も描画しない", () => {
    const { container } = render(
      <AddToSetlistDialog open={false} songs={[{ id: S1, lastSungAt: null }]} onClose={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("既存のセットリストを選んで追加でき、完了後にリンクを出す（0件追加・エラー・背景クリック閉じも確認）", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    vi.mocked(listActiveSetlistsAction).mockResolvedValue({ status: "ok", setlists: [sl] });

    // 追加失敗
    vi.mocked(addSetlistItemsAction).mockResolvedValueOnce({
      status: "error",
      message: "追加失敗",
    });
    const { unmount } = render(
      <AddToSetlistDialog
        open
        songs={[{ id: S1, lastSungAt: null }]}
        today="2026-12-18"
        onClose={onClose}
      />,
    );
    await user.click(await screen.findByRole("button", { name: /週末ヒトカラ/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("追加失敗");

    // すでにすべて入っている（added: 0）
    vi.mocked(addSetlistItemsAction).mockResolvedValueOnce({ status: "ok", added: 0 });
    await user.click(screen.getByRole("button", { name: /週末ヒトカラ/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("すで");
    unmount();

    // 正常追加
    vi.mocked(addSetlistItemsAction).mockResolvedValueOnce({ status: "ok", added: 1 });
    render(
      <AddToSetlistDialog
        open
        songs={[{ id: S1, lastSungAt: null }]}
        today="2026-12-18"
        onClose={onClose}
      />,
    );
    await user.click(await screen.findByRole("button", { name: /週末ヒトカラ/ }));
    expect(addSetlistItemsAction).toHaveBeenCalledWith(SL_ID, [S1]);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "「週末ヒトカラ」に 1 曲を追加しました。",
    );
    expect(screen.getByRole("link", { name: "セットリストを開く" })).toHaveAttribute(
      "href",
      `/setlists/${SL_ID}`,
    );

    // 閉じる・背景クリック・closeイベント
    const dlg = screen.getByRole("dialog");
    fireEvent.click(dlg);
    fireEvent(dlg, new Event("close"));
    fireEvent(dlg, new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalled();
  });

  it("利用中のセットリストが0件のときは新規作成タブで開き、ランダム抽出・曲数変更・今日含める切替・作成失敗を確認", async () => {
    const user = userEvent.setup();
    vi.mocked(listActiveSetlistsAction).mockResolvedValue({ status: "ok", setlists: [] });
    vi.mocked(createSetlistAction)
      .mockResolvedValueOnce({ status: "error", message: "作成失敗" })
      .mockResolvedValueOnce({ status: "ok", id: SL_ID });

    render(
      <AddToSetlistDialog
        open
        allowRandomPick
        songs={[
          { id: S1, lastSungAt: "2026-12-18" },
          { id: S2, lastSungAt: null },
        ]}
        today="2026-12-18"
        onClose={vi.fn()}
      />,
    );

    await waitFor(() =>
      expect(screen.getByLabelText("セットリスト名（必須）")).toBeInTheDocument(),
    );
    // 既存タブへ切り替えると0件メッセージ
    await user.click(screen.getByRole("button", { name: "既存のセットリスト" }));
    expect(screen.getByText(/利用中のセットリストがありません/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "新しく作る" }));

    // ランダムに選ぶ → 曲数変更・すべてに戻す・再度ランダム
    await user.click(screen.getByRole("button", { name: "ランダムに選ぶ" }));
    const cnt = screen.getByLabelText("曲数");
    await user.clear(cnt);
    await user.type(cnt, "1");
    await user.click(screen.getByRole("button", { name: /すべて/ }));
    await user.click(screen.getByRole("button", { name: "ランダムに選ぶ" }));

    await user.type(screen.getByLabelText("セットリスト名（必須）"), "ランダム回");
    await user.type(screen.getByLabelText("予定日（任意）"), "2026-12-25");

    // 1回目：失敗
    await user.click(screen.getByRole("button", { name: "作成して追加" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("作成失敗");

    // 2回目：成功（今日歌った S1 は除かれ S2 のみ）
    await user.click(screen.getByRole("button", { name: "作成して追加" }));
    expect(createSetlistAction).toHaveBeenLastCalledWith({
      name: "ランダム回",
      plannedDate: "2026-12-25",
      songIds: [S2],
    });
  });

  it("読み込み失敗・今日未歌唱0件エラー・今日歌った曲も含める切替が動く", async () => {
    const user = userEvent.setup();
    vi.mocked(listActiveSetlistsAction).mockResolvedValue({
      status: "error",
      message: "読み込み失敗",
    });
    vi.mocked(createSetlistAction).mockResolvedValue({ status: "ok", id: SL_ID });

    render(
      <AddToSetlistDialog
        open
        allowRandomPick
        songs={[
          { id: S1, lastSungAt: "2026-12-18" },
          { id: S2, lastSungAt: "2026-12-18" },
        ]}
        today="2026-12-18"
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("読み込み失敗");
    await user.click(screen.getByRole("button", { name: "ランダムに選ぶ" }));
    await user.click(screen.getByRole("button", { name: "新しく作る" }));
    await user.type(screen.getByLabelText("セットリスト名（必須）"), "空");
    await user.click(screen.getByRole("button", { name: "作成して追加" }));
    expect(screen.getByRole("alert")).toHaveTextContent("今日まだ歌っていない曲がありません");

    // 「今日歌った曲も含める」を ON にすれば作成できる
    await user.click(screen.getByLabelText("今日歌った曲も含める"));
    await user.click(screen.getByRole("button", { name: "作成して追加" }));
    expect(createSetlistAction).toHaveBeenCalled();
  });
});
