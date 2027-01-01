import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerSetlisticTools } from "@/lib/mcp/tools";
import { currentVersion } from "@/lib/release-notes";
import { clientFromBearer } from "@/lib/supabase/bearer";

// 1回の接続の上限（秒）。既定の 300 秒だと、開いたままの接続が Vercel の無料枠のメモリを使い続ける
export const maxDuration = 60;

const handler = createMcpHandler(
  (server) => {
    registerSetlisticTools(server);
  },
  {
    serverInfo: {
      name: "setlistic",
      version: currentVersion(),
    },
    // ツールの一覧が変わったことを知らせる通知は送らないので、受け付けない。
    // 既定の true だと、クライアントが通知を待つ接続（subscriptions/listen）を開いたままにする
    capabilities: { tools: { listChanged: false } },
  },
);

const verifyToken = async (_req: Request, bearer?: string) => {
  const auth = await clientFromBearer(bearer);
  if (!auth) return undefined;
  return {
    token: bearer!,
    clientId: auth.clientId ?? "",
    scopes: [],
    expiresAt: auth.expiresAt,
    extra: { userId: auth.userId, supabase: auth.supabase },
  };
};

const authed = withMcpAuth(handler, verifyToken, {
  required: true,
  resourceMetadataPath: "/.well-known/oauth-protected-resource",
});

export { authed as GET, authed as POST, authed as DELETE };
