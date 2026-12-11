import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string): never => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirectMock(url) }));
vi.mock("@/lib/supabase/user", () => ({ requireUser: vi.fn() }));

import { requireUser } from "@/lib/supabase/user";
import { approveConsentAction, denyConsentAction } from "./actions";

const approveAuthorization = vi.fn();
const denyAuthorization = vi.fn();

beforeEach(() => {
  redirectMock.mockClear();
  approveAuthorization.mockReset();
  denyAuthorization.mockReset();
  vi.mocked(requireUser).mockResolvedValue({
    supabase: {
      auth: { oauth: { approveAuthorization, denyAuthorization } },
    } as never,
    userId: "user-1",
  });
});

describe("approveConsentAction", () => {
  it("空・未指定の authorizationId はエラーを返す", async () => {
    expect(await approveConsentAction("   ")).toEqual({
      error: "リンクが正しくありません。もう一度、AI アプリから接続し直してください。",
    });
    expect(await approveConsentAction(undefined as never)).toEqual({
      error: "リンクが正しくありません。もう一度、AI アプリから接続し直してください。",
    });
    expect(requireUser).not.toHaveBeenCalled();
  });

  it("許可に成功したら redirect_url へ移動する", async () => {
    approveAuthorization.mockResolvedValue({
      data: { redirect_url: "https://claude.ai/callback?code=abc" },
      error: null,
    });
    await expect(approveConsentAction("auth-1")).rejects.toThrow(
      "NEXT_REDIRECT:https://claude.ai/callback?code=abc",
    );
    expect(approveAuthorization).toHaveBeenCalledWith("auth-1", { skipBrowserRedirect: true });
  });

  it("許可に失敗したらエラーメッセージを返す", async () => {
    approveAuthorization.mockResolvedValue({ data: null, error: { message: "expired" } });
    const res = await approveConsentAction("auth-1");
    expect(res.error).toContain("許可の処理ができませんでした");
  });
});

describe("denyConsentAction", () => {
  it("空・未指定の authorizationId はエラーを返す", async () => {
    expect(await denyConsentAction("")).toEqual({
      error: "リンクが正しくありません。もう一度、AI アプリから接続し直してください。",
    });
    expect(await denyConsentAction(undefined as never)).toEqual({
      error: "リンクが正しくありません。もう一度、AI アプリから接続し直してください。",
    });
  });

  it("拒否に成功したら redirect_url へ移動する", async () => {
    denyAuthorization.mockResolvedValue({
      data: { redirect_url: "https://claude.ai/callback?error=access_denied" },
      error: null,
    });
    await expect(denyConsentAction("auth-2")).rejects.toThrow(
      "NEXT_REDIRECT:https://claude.ai/callback?error=access_denied",
    );
    expect(denyAuthorization).toHaveBeenCalledWith("auth-2", { skipBrowserRedirect: true });
  });

  it("拒否に失敗したらエラーメッセージを返す", async () => {
    denyAuthorization.mockResolvedValue({ data: null, error: { message: "expired" } });
    const res = await denyConsentAction("auth-2");
    expect(res.error).toContain("拒否の処理ができませんでした");
  });
});
