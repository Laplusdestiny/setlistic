import type { OAuthGrant } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  extractHost,
  formatGrantedDate,
  listConnectedApps,
  toConnectedApps,
} from "./connected-apps";

const grant = (over: Partial<OAuthGrant> = {}): OAuthGrant => ({
  client: {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Claude",
    uri: "https://claude.ai/settings",
    logo_uri: "",
  },
  scopes: ["openid", "email"],
  granted_at: "2026-12-06T12:00:00Z",
  ...over,
});

describe("extractHost", () => {
  it("http / https の URL からホスト名を取り出す", () => {
    expect(extractHost("https://claude.ai/api/mcp")).toBe("claude.ai");
    expect(extractHost("http://localhost:3000/cb")).toBe("localhost:3000");
  });

  it("空・不正な URL・http(s) 以外は空文字", () => {
    expect(extractHost("")).toBe("");
    expect(extractHost(null)).toBe("");
    expect(extractHost("not-a-url")).toBe("");
    expect(extractHost("javascript:alert(1)")).toBe("");
  });
});

describe("formatGrantedDate", () => {
  it("ISO 日時を日本時間の日付にする", () => {
    expect(formatGrantedDate("2026-12-06T12:00:00Z")).toBe("2026年12月6日");
    // UTC 15:30 は日本時間では翌日 00:30
    expect(formatGrantedDate("2026-12-06T15:30:00Z")).toBe("2026年12月7日");
  });

  it("空や読めない値は空文字", () => {
    expect(formatGrantedDate("")).toBe("");
    expect(formatGrantedDate(null)).toBe("");
    expect(formatGrantedDate("invalid")).toBe("");
  });
});

describe("toConnectedApps", () => {
  it("新しい順に並べ、名前が空なら外部アプリ、不正な行は除く", () => {
    const apps = toConnectedApps([
      grant({
        client: { id: "c-old", name: "Old App", uri: "https://old.example", logo_uri: "" },
        granted_at: "2026-12-01T00:00:00Z",
      }),
      grant({
        client: { id: "c-new", name: "  ", uri: "", logo_uri: "" },
        granted_at: "2026-12-10T00:00:00Z",
      }),
      grant({
        client: { id: "c-bad-date", name: "NoDate", uri: "", logo_uri: "" },
        granted_at: null as never,
      }),
      grant({ client: { id: "", name: "EmptyId", uri: "", logo_uri: "" } }),
    ]);

    expect(apps).toEqual([
      { clientId: "c-new", name: "外部アプリ", host: "", grantedAt: "2026-12-10T00:00:00Z" },
      {
        clientId: "c-old",
        name: "Old App",
        host: "old.example",
        grantedAt: "2026-12-01T00:00:00Z",
      },
      { clientId: "c-bad-date", name: "NoDate", host: "", grantedAt: "" },
    ]);
  });

  it("配列でなければ空配列、どちらも不正な日時でも落ちない", () => {
    expect(toConnectedApps(null)).toEqual([]);
    expect(
      toConnectedApps([
        grant({ client: { id: "a", name: "A", uri: "", logo_uri: "" }, granted_at: "bad" }),
        grant({ client: { id: "b", name: "B", uri: "", logo_uri: "" }, granted_at: "bad" }),
      ]),
    ).toHaveLength(2);
  });
});

describe("listConnectedApps", () => {
  it("一覧を整形して返す", async () => {
    const listGrants = vi.fn().mockResolvedValue({ data: [grant()], error: null });
    const apps = await listConnectedApps({ auth: { oauth: { listGrants } } } as never);
    expect(apps).toEqual([
      {
        clientId: "11111111-1111-4111-8111-111111111111",
        name: "Claude",
        host: "claude.ai",
        grantedAt: "2026-12-06T12:00:00Z",
      },
    ]);
  });

  it("エラーや例外のときは null を返す", async () => {
    const errClient = {
      auth: {
        oauth: { listGrants: vi.fn().mockResolvedValue({ data: null, error: { message: "err" } }) },
      },
    };
    expect(await listConnectedApps(errClient as never)).toBeNull();

    const throwClient = {
      auth: { oauth: { listGrants: vi.fn().mockRejectedValue(new Error("offline")) } },
    };
    expect(await listConnectedApps(throwClient as never)).toBeNull();
  });
});
