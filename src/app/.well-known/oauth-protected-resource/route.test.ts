import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/env", () => ({
  supabaseEnv: () => ({ url: "https://example.supabase.co", key: "sb_publishable_test" }),
}));

import { GET, OPTIONS } from "./route";

describe("/.well-known/oauth-protected-resource", () => {
  it("認可サーバーの URL と /api/mcp の resource を返す", async () => {
    const req = new Request(
      "https://setlistic.laplusdestiny.com/.well-known/oauth-protected-resource",
    );
    const res = GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const body = await res.json();
    expect(body).toEqual({
      resource: "https://setlistic.laplusdestiny.com/api/mcp",
      authorization_servers: ["https://example.supabase.co/auth/v1"],
    });
  });

  it("プロキシヘッダーがあればプレビュー等のホストに合わせる", async () => {
    const req = new Request("http://localhost:3000/.well-known/oauth-protected-resource", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "preview-123.vercel.app",
      },
    });
    const body = await GET(req).json();
    expect(body.resource).toBe("https://preview-123.vercel.app/api/mcp");
  });

  it("OPTIONS は CORS ヘッダーを返す", () => {
    const res = OPTIONS();
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});
