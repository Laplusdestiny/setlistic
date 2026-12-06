import {
  getPublicOrigin,
  metadataCorsOptionsRequestHandler,
  protectedResourceHandler,
} from "mcp-handler";
import { supabaseEnv } from "@/lib/supabase/env";

/**
 * OAuth 2.0 Protected Resource Metadata（RFC 9728）。
 * MCP クライアントが認可サーバー（Supabase）と保護対象リソース（/api/mcp）を見つけるために呼ぶ。
 */
export function GET(req: Request) {
  const resourceUrl = `${getPublicOrigin(req)}/api/mcp`;
  return protectedResourceHandler({
    authServerUrls: [`${supabaseEnv().url}/auth/v1`],
    resourceUrl,
  })(req);
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
