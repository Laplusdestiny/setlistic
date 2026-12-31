// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string): never => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirectMock(url) }));
vi.mock("@/lib/supabase/user", () => ({ requireUser: vi.fn() }));
vi.mock("./actions", () => ({
  approveConsentAction: vi.fn(),
  denyConsentAction: vi.fn(),
}));

import { requireUser } from "@/lib/supabase/user";
import { approveConsentAction, denyConsentAction } from "./actions";
import { ConsentForm } from "./ConsentForm";
import OAuthConsentPage from "./page";

const getAuthorizationDetails = vi.fn();

beforeEach(() => {
  redirectMock.mockClear();
  getAuthorizationDetails.mockReset();
  vi.mocked(approveConsentAction).mockReset();
  vi.mocked(denyConsentAction).mockReset();
  vi.mocked(requireUser).mockResolvedValue({
    supabase: { auth: { oauth: { getAuthorizationDetails } } } as never,
    userId: "user-1",
  });
});

afterEach(() => {
  cleanup();
});

async function renderPage(searchParams: { authorization_id?: string | string[] }) {
  const tree = OAuthConsentPage({ searchParams: Promise.resolve(searchParams) });
  // Suspense の子要素（ConsentLoader）を直接解決して描画する
  const suspense = (
    tree as {
      props: {
        children: {
          props: { children: { type: (p: unknown) => Promise<unknown>; props: unknown } };
        };
      };
    }
  ).props.children;
  const loader = suspense.props.children;
  const el = await loader.type(loader.props);
  render(el as React.ReactElement);
}

describe("OAuthConsentPage", () => {
  it("authorization_id が無ければ案内を出す", async () => {
    await renderPage({});
    expect(screen.getByText("リンクが正しくありません")).toBeInTheDocument();
    expect(requireUser).not.toHaveBeenCalled();
  });

  it("getAuthorizationDetails がエラーなら有効期限切れの案内を出す", async () => {
    getAuthorizationDetails.mockResolvedValue({ data: null, error: { message: "not found" } });
    await renderPage({ authorization_id: "expired-id" });
    expect(screen.getByText("接続の有効期限が切れました")).toBeInTheDocument();
  });

  it("同意済み（authorization_id が無い応答）なら redirect_url へ移動する", async () => {
    getAuthorizationDetails.mockResolvedValue({
      data: { redirect_url: "https://claude.ai/callback?code=xyz" },
      error: null,
    });
    await expect(renderPage({ authorization_id: "done-id" })).rejects.toThrow(
      "NEXT_REDIRECT:https://claude.ai/callback?code=xyz",
    );
  });

  it("アプリ名・戻り先ホスト・できること・ログイン中アカウントを表示する", async () => {
    getAuthorizationDetails.mockResolvedValue({
      data: {
        authorization_id: "auth-123",
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        client: { id: "c1", name: "Claude", uri: "https://claude.ai", logo_uri: "" },
        user: { id: "user-1", email: "singer@example.com" },
        scope: "openid email",
      },
      error: null,
    });
    await renderPage({ authorization_id: "auth-123" });
    expect(
      screen.getByRole("heading", { name: "Claude に Setlistic へのアクセスを許可しますか？" }),
    ).toBeInTheDocument();
    expect(screen.getByText("claude.ai")).toBeInTheDocument();
    expect(screen.getByText("セットリストを作る・見る・曲を足す・並べ替える")).toBeInTheDocument();
    expect(screen.getByText(/曲やタグの削除、アカウントの操作はできません/)).toBeInTheDocument();
    expect(screen.getByText(/singer@example\.com/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "許可する" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "許可しない" })).toBeInTheDocument();
  });

  it("redirect_uri が URL として不正でもそのまま表示し、クライアント名が空なら外部アプリとする", async () => {
    getAuthorizationDetails.mockResolvedValue({
      data: {
        authorization_id: "auth-456",
        redirect_uri: "not-a-valid-url",
        client: { id: "c2", name: "", uri: "", logo_uri: "" },
        user: { id: "user-1", email: "" },
        scope: "openid",
      },
      error: null,
    });
    await renderPage({ authorization_id: "auth-456" });
    expect(
      screen.getByRole("heading", { name: "外部アプリ に Setlistic へのアクセスを許可しますか？" }),
    ).toBeInTheDocument();
    expect(screen.getByText("not-a-valid-url")).toBeInTheDocument();
  });
});

describe("ConsentForm", () => {
  it("許可する・許可しないボタンで Server Action を呼び、失敗時はエラーを表示する", async () => {
    const user = userEvent.setup();
    vi.mocked(approveConsentAction).mockResolvedValue({ error: "許可できませんでした" });
    vi.mocked(denyConsentAction).mockResolvedValue({ error: "拒否できませんでした" });

    render(<ConsentForm authorizationId="auth-1" />);
    await user.click(screen.getByRole("button", { name: "許可する" }));
    expect(approveConsentAction).toHaveBeenCalledWith("auth-1");
    expect(await screen.findByRole("alert")).toHaveTextContent("許可できませんでした");

    await user.click(screen.getByRole("button", { name: "許可しない" }));
    expect(denyConsentAction).toHaveBeenCalledWith("auth-1");
    expect(await screen.findByRole("alert")).toHaveTextContent("拒否できませんでした");
  });

  it("エラーが返らなければアラートを表示しない", async () => {
    const user = userEvent.setup();
    vi.mocked(approveConsentAction).mockResolvedValue(undefined as never);

    render(<ConsentForm authorizationId="auth-2" />);
    await user.click(screen.getByRole("button", { name: "許可する" }));
    expect(approveConsentAction).toHaveBeenCalledWith("auth-2");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
