import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));
vi.mock("./env", () => ({
  supabaseEnv: () => ({ url: "https://example.supabase.co", key: "sb_publishable_test" }),
}));

import { createClient } from "@supabase/supabase-js";
import { clientFromBearer } from "./bearer";

const getClaims = vi.fn();

beforeEach(() => {
  getClaims.mockReset();
  vi.mocked(createClient).mockReset();
  vi.mocked(createClient).mockReturnValue({ auth: { getClaims } } as never);
});

describe("clientFromBearer", () => {
  it("空・未指定のトークンは null を返す（クライアントを作らない）", async () => {
    expect(await clientFromBearer(null)).toBeNull();
    expect(await clientFromBearer(undefined)).toBeNull();
    expect(await clientFromBearer("")).toBeNull();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("正しいトークンなら Bearer 付きクライアントとユーザーID・クライアントIDを返す", async () => {
    getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1", client_id: "client-abc", exp: 1900000000 } },
      error: null,
    });

    const auth = await clientFromBearer("valid.jwt.token");
    expect(createClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "sb_publishable_test",
      {
        global: { headers: { Authorization: "Bearer valid.jwt.token" } },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      },
    );
    expect(getClaims).toHaveBeenCalledWith("valid.jwt.token");
    expect(auth).toMatchObject({
      userId: "user-1",
      clientId: "client-abc",
      expiresAt: 1900000000,
    });
  });

  it("client_id や exp が無いクレームでも動作する", async () => {
    getClaims.mockResolvedValue({
      data: { claims: { sub: "user-2" } },
      error: null,
    });
    const auth = await clientFromBearer("token-2");
    expect(auth).toMatchObject({ userId: "user-2", clientId: null, expiresAt: undefined });
  });

  it("getClaims がエラーを返したら（署名違い・期限切れ）null", async () => {
    getClaims.mockResolvedValue({ data: null, error: { message: "invalid jwt" } });
    expect(await clientFromBearer("bad.jwt")).toBeNull();
  });

  it("sub が無ければ null", async () => {
    getClaims.mockResolvedValue({ data: { claims: {} }, error: null });
    expect(await clientFromBearer("no.sub.jwt")).toBeNull();
  });
});
