import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerSetlisticTools } from "@/lib/mcp/tools";
import { currentVersion } from "@/lib/release-notes";
import { clientFromBearer } from "@/lib/supabase/bearer";

const handler = createMcpHandler(
  (server) => {
    registerSetlisticTools(server);
  },
  {
    serverInfo: {
      name: "setlistic",
      version: currentVersion(),
    },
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
