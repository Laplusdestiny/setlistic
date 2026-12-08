// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

describe("ConfirmDialog", () => {
  it("open が false なら何も描かない", () => {
    const { container } = render(
      <ConfirmDialog
        open={false}
        title="削除しますか？"
        description="元に戻せません。"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("open が true のときダイアログを開き、確定・キャンセル・背景・close でコールバックを呼ぶ", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="削除しますか？"
        description="元に戻せません。"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "削除しますか？" });
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAccessibleDescription("元に戻せません。");

    // 中身のクリックでは閉じない
    await userEvent.click(screen.getByText("元に戻せません。"));
    expect(onCancel).not.toHaveBeenCalled();

    // 確定ボタン
    await userEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // キャンセルボタン
    await userEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    // 背景クリック
    fireEvent.click(dialog);
    expect(onCancel).toHaveBeenCalledTimes(2);

    // Esc（cancel は抑止せず、close で通知する）
    const cancelEvent = new Event("cancel", { cancelable: true });
    fireEvent(dialog, cancelEvent);
    expect(cancelEvent.defaultPrevented).toBe(false);
    fireEvent(dialog, new Event("close"));
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it("pending 中はボタンを無効化し、処理中ラベルを出し、閉じ操作を抑止する", () => {
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="統合しますか？"
        description="続けますか？"
        confirmLabel="統合する"
        cancelLabel="戻る"
        tone="primary"
        pending
        pendingLabel="統合中…"
        onConfirm={() => {}}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "統合しますか？" });
    expect(screen.getByRole("button", { name: "戻る" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "統合中…" })).toBeDisabled();

    fireEvent.click(dialog);
    const cancelEvent = new Event("cancel", { cancelable: true });
    fireEvent(dialog, cancelEvent);
    expect(cancelEvent.defaultPrevented).toBe(true);
    fireEvent(dialog, new Event("close"));
    expect(onCancel).not.toHaveBeenCalled();
  });
});
