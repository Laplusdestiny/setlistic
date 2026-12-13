import type { OAuthGrant, SupabaseClient } from "@supabase/supabase-js";
import { formatDateJa, todayJst } from "@/lib/format";

export type ConnectedApp = {
  clientId: string;
  name: string;
  /** クライアントのサイト URL から取り出したホスト名（無ければ空文字） */
  host: string;
  /** 許可した日時（ISO 8601） */
  grantedAt: string;
};

/** URL からホスト名を取り出す。http(s) の URL でなければ空文字 */
export function extractHost(uri: string | null | undefined): string {
  if (!uri) return "";
  try {
    const u = new URL(uri);
    return u.protocol === "https:" || u.protocol === "http:" ? u.host : "";
  } catch {
    return "";
  }
}

/** ISO 8601 の日時を日本時間の日付（「2026年12月6日」）にする。読めなければ空文字 */
export function formatGrantedDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return formatDateJa(todayJst(d));
}

/** Supabase Auth の OAuthGrant 一覧を画面向けの形に整え、許可した日時の新しい順に並べる */
export function toConnectedApps(grants: readonly OAuthGrant[] | null | undefined): ConnectedApp[] {
  if (!Array.isArray(grants)) return [];
  return grants
    .filter((g) => typeof g?.client?.id === "string" && g.client.id.trim().length > 0)
    .map((g) => ({
      clientId: g.client.id,
      name: g.client.name?.trim() || "外部アプリ",
      host: extractHost(g.client.uri),
      grantedAt: typeof g.granted_at === "string" ? g.granted_at : "",
    }))
    .sort((a, b) => {
      const ta = Date.parse(a.grantedAt);
      const tb = Date.parse(b.grantedAt);
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
}

/**
 * ログイン中ユーザーが許可している OAuth アプリ一覧を取得する。
 * OAuth サーバー未有効や通信失敗などエラー時は null を返し、設定画面全体を落とさない。
 */
export async function listConnectedApps(
  supabase: Pick<SupabaseClient, "auth">,
): Promise<ConnectedApp[] | null> {
  try {
    const { data, error } = await supabase.auth.oauth.listGrants();
    if (error) return null;
    return toConnectedApps(data);
  } catch {
    return null;
  }
}
