// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetlistSummary } from "@/lib/setlists/types";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("./actions", () => ({
  createSetlistAction: vi.fn(),
}));

import { createSetlistAction } from "./actions";
import { SetlistsScreen } from "./SetlistsScreen";

const sl = (over: Partial<SetlistSummary> = {}): SetlistSummary => ({
  id: "11111111-1111-4111-8111-111111111111",
  name: "週末のヒトカラ",
  memo: "声出しから",
  plannedDate: "2026-12-20",
  archivedAt: null,
  createdAt: "2026-12-18T00:00:00Z",
  updatedAt: "2026-12-18T00:00:00Z",
  itemCount: 4,
  sungCount: 1,
  ...over,
});

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
  vi.mocked(createSetlistAction).mockReset();
});

describe("SetlistsScreen", () => {
  it("利用中とアーカイブのタブを切り替えられる", async () => {
    const user = userEvent.setup();
    render(
      <SetlistsScreen
        active={[sl()]}
        archived={[
          sl({
            id: "22222222-2222-4222-8222-222222222222",
            name: "先月のカラオケ",
            archivedAt: "2026-11-30T00:00:00Z",
          }),
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: /週末のヒトカラ/ })).toHaveAttribute(
      "href",
      "/setlists/11111111-1111-4111-8111-111111111111",
    );
    expect(screen.getByText("4曲（1/4 歌い済み）")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "アーカイブ（1）" }));
    expect(screen.getByText("先月のカラオケ")).toBeInTheDocument();
  });

  it("0件のときは空状態メッセージを出し、「最初のセットリストを作る」やキャンセルが動く", async () => {
    const user = userEvent.setup();
    render(<SetlistsScreen active={[]} archived={[]} />);
    expect(screen.getByText("まだセットリストがありません。")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "＋ 最初のセットリストを作る" }));
    expect(screen.getByLabelText("セットリスト名（必須）")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByLabelText("セットリスト名（必須）")).toBeNull();
    await user.click(screen.getByRole("button", { name: "アーカイブ（0）" }));
    expect(screen.getByText("アーカイブしたセットリストはありません。")).toBeInTheDocument();
  });

  it("曲0件・予定日なしのカードも表示でき、予定日付きで新規作成できる", async () => {
    const user = userEvent.setup();
    vi.mocked(createSetlistAction).mockResolvedValue({
      status: "ok",
      id: "33333333-3333-4333-8333-333333333333",
    });
    render(
      <SetlistsScreen
        active={[sl({ itemCount: 0, sungCount: 0, plannedDate: null, memo: null })]}
        archived={[]}
      />,
    );
    expect(screen.getByText("0曲")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "＋ 新規作成" }));
    await user.type(screen.getByLabelText("セットリスト名（必須）"), "忘年会");
    await user.type(screen.getByLabelText("予定日・実施日（任意）"), "2026-12-30");
    await user.type(screen.getByLabelText("メモ（任意）"), "盛り上がる曲");
    await user.click(screen.getByRole("button", { name: "作成して曲を選ぶ" }));

    expect(createSetlistAction).toHaveBeenCalledWith({
      name: "忘年会",
      memo: "盛り上がる曲",
      plannedDate: "2026-12-30",
    });
    expect(router.push).toHaveBeenCalledWith("/setlists/33333333-3333-4333-8333-333333333333");
  });

  it("作成エラー時はアラートを表示する", async () => {
    const user = userEvent.setup();
    vi.mocked(createSetlistAction).mockResolvedValue({
      status: "error",
      message: "保存できませんでした",
    });
    render(<SetlistsScreen active={[]} archived={[]} />);
    await user.click(screen.getByRole("button", { name: "＋ 新規作成" }));
    await user.type(screen.getByLabelText("セットリスト名（必須）"), "失敗テスト");
    await user.click(screen.getByRole("button", { name: "作成して曲を選ぶ" }));
    expect(screen.getByRole("alert")).toHaveTextContent("保存できませんでした");
  });
});
