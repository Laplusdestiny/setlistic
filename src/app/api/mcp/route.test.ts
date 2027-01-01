import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("@/lib/supabase/bearer", () => ({ clientFromBearer: vi.fn() }));

import { clientFromBearer } from "@/lib/supabase/bearer";
import { POST } from "./route";

function mcpRequest(body: unknown, token?: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request("https://setlistic.laplusdestiny.com/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function parseMcpResponse(res: Response) {
  const ct = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (ct.includes("text/event-stream")) {
    const dataLine = text
      .split("\n")
      .find((line) => line.startsWith("data:"))
      ?.slice("data:".length)
      .trim();
    return JSON.parse(dataLine ?? "{}");
  }
  return JSON.parse(text);
}

beforeEach(() => {
  vi.mocked(clientFromBearer).mockReset();
});

describe("POST /api/mcp", () => {
  it("トークンなしは 401 と WWW-Authenticate（resource_metadata 付き）を返す", async () => {
    vi.mocked(clientFromBearer).mockResolvedValue(null);
    const res = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        },
      }),
    );
    expect(res.status).toBe(401);
    const wwwAuth = res.headers.get("WWW-Authenticate") ?? "";
    expect(wwwAuth).toContain("Bearer");
    expect(wwwAuth).toContain(
      'resource_metadata="https://setlistic.laplusdestiny.com/.well-known/oauth-protected-resource"',
    );
  });

  it("不正なトークンも 401 を返す", async () => {
    vi.mocked(clientFromBearer).mockResolvedValue(null);
    const res = await POST(
      mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, "invalid-token"),
    );
    expect(res.status).toBe(401);
    expect(clientFromBearer).toHaveBeenCalledWith("invalid-token");
  });

  it("正しいトークンで initialize → tools/list → tools/call が動く（8 ツール、削除系なし）", async () => {
    const sb = fakeSupabase({
      tables: {
        tags: {
          data: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              name: "十八番",
              group_id: null,
              sort_order: 0,
              uses: [{ count: 5 }],
              aliases: [],
            },
          ],
        },
        tag_groups: { data: [] },
        saved_searches: { data: [] },
      },
    });
    vi.mocked(clientFromBearer).mockResolvedValue({
      supabase: sb.client as never,
      userId: "user-1",
      clientId: null,
    });

    // 1. initialize
    const initRes = await POST(
      mcpRequest(
        {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "test", version: "1.0.0" },
          },
        },
        "valid-token",
      ),
    );
    expect(initRes.status).toBe(200);
    const initJson = await parseMcpResponse(initRes);
    expect(initJson.result.serverInfo.name).toBe("setlistic");

    // 2. tools/list
    const listRes = await POST(
      mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, "valid-token"),
    );
    expect(listRes.status).toBe(200);
    const listJson = await parseMcpResponse(listRes);
    const names = (listJson.result.tools as { name: string }[]).map((t) => t.name).sort();
    expect(names).toEqual([
      "add_song_from_url",
      "add_songs_to_setlist",
      "create_setlist",
      "get_setlist",
      "get_song",
      "list_saved_searches",
      "list_setlists",
      "list_tags",
      "random_songs",
      "record_sing",
      "reorder_setlist",
      "search_songs",
      "update_song_tags",
    ]);

    // 3. tools/call (list_tags)
    const callRes = await POST(
      mcpRequest(
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "list_tags", arguments: {} },
        },
        "valid-token",
      ),
    );
    expect(callRes.status).toBe(200);
    const callJson = await parseMcpResponse(callRes);
    expect(callJson.result.isError).toBeFalsy();
    expect(callJson.result.content[0].text).toContain("十八番");

    // 4. tools/call (list_saved_searches)
    vi.mocked(clientFromBearer).mockResolvedValue({
      supabase: sb.client as never,
      userId: "user-1",
      clientId: "client-1",
    });
    const savedRes = await POST(
      mcpRequest(
        {
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "list_saved_searches", arguments: {} },
        },
        "valid-token",
      ),
    );
    expect(savedRes.status).toBe(200);
    const savedJson = await parseMcpResponse(savedRes);
    expect(savedJson.result.isError).toBeFalsy();
    expect(savedJson.result.content[0].text).toContain("保存した検索");
  });

  it("変更の通知を待つ接続（subscriptions/listen）は、開いたままにせずすぐ閉じる", async () => {
    vi.mocked(clientFromBearer).mockResolvedValue({
      supabase: fakeSupabase({}).client as never,
      userId: "user-1",
      clientId: null,
    });
    const res = await POST(
      new Request("https://setlistic.laplusdestiny.com/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: "Bearer valid-token",
          "MCP-Protocol-Version": "2026-07-28",
          "Mcp-Method": "subscriptions/listen",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "subscriptions/listen",
          params: {
            _meta: {
              "io.modelcontextprotocol/protocolVersion": "2026-07-28",
              "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
              "io.modelcontextprotocol/clientCapabilities": {},
            },
            notifications: { toolsListChanged: true },
          },
        }),
      }),
    );
    expect(res.status).toBe(200);
    // 接続が閉じないと text() が終わらず、テストが時間切れになる
    const messages = (await res.text())
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => JSON.parse(line.slice("data:".length)));
    expect(messages).toHaveLength(2);
    expect(messages[0].method).toBe("notifications/subscriptions/acknowledged");
    expect(messages[0].params.notifications).toEqual({});
    expect(messages[1].result.resultType).toBe("complete");
  });
});
