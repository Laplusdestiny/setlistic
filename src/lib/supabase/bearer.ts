import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

export type BearerAuth = {
  supabase: SupabaseClient;
  userId: string;
  clientId: string | null;
  expiresAt?: number;
};

/** Authorization: Bearer <JWT> から、そのトークンで動く（RLS が効く）クライアントを作る。不正なら null */
export async function clientFromBearer(
  token: string | null | undefined,
): Promise<BearerAuth | null> {
  if (!token) return null;
  const { url, key } = supabaseEnv();
  const supabase = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  // 署名と期限を検証する（非対称鍵なら JWKS でローカル検証）
  const { data, error } = await supabase.auth.getClaims(token);
  const claims = data?.claims as { sub?: unknown; client_id?: unknown; exp?: unknown } | undefined;
  const sub = claims?.sub;
  if (error || typeof sub !== "string" || !sub) return null;
  return {
    supabase,
    userId: sub,
    clientId: typeof claims?.client_id === "string" ? claims.client_id : null,
    expiresAt: typeof claims?.exp === "number" ? claims.exp : undefined,
  };
}
