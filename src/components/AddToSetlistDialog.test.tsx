// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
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
  it("既存のセットリストを選んで追加でき、完了後にリンクを出す", async () => {
    const user = userEvent.setup();
    vi.mocked(listActiveSetlistsAction).mockResolvedValue({ status: "ok", setlists: [sl] });
    vi.mocked(addSetlistItemsAction).mockResolvedValue({ status: "ok", added: 1 });

    render(
      <AddToSetlistDialog
        open
        songs={[{ id: S1, lastSungAt: null }]}
        today="2026-12-18"
        onClose={vi.fn()}
      />,
    );

    const btn = await screen.findByRole("button", { name: /週末ヒトカラ/ });
    await user.click(btn);
    expect(addSetlistItemsAction).toHaveBeenCalledWith(SL_ID, [S1]);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "「週末ヒトカラ」に 1 曲を追加しました。",
    );
    expect(screen.getByRole("link", { name: "セットリストを開く" })).toHaveAttribute(
      "href",
      `/setlists/${SL_ID}`,
    );
  });

  it("利用中のセットリストが0件のときは新規作成タブで開き、ランダム抽出で作成できる", async () => {
    const user = userEvent.setup();
    vi.mocked(listActiveSetlistsAction).mockResolvedValue({ status: "ok", setlists: [] });
    vi.mocked(createSetlistAction).mockResolvedValue({ status: "ok", id: SL_ID });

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
    await user.click(screen.getByRole("button", { name: "ランダムに選ぶ" }));
    await user.type(screen.getByLabelText("セットリスト名（必須）"), "ランダム回");
    await user.click(screen.getByRole("button", { name: "作成して追加" }));

    // 今日歌った S1 は除かれ、S2 のみ選ばれる
    expect(createSetlistAction).toHaveBeenCalledWith({
      name: "ランダム回",
      plannedDate: null,
      songIds: [S2],
    });
  });

  it("読み込み失敗や今日未歌唱0件のときはエラーを表示する", async () => {
    const user = userEvent.setup();
    vi.mocked(listActiveSetlistsAction).mockResolvedValue({
      status: "error",
      message: "読み込み失敗",
    });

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
  });
});
