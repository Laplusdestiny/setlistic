// ログイン不要のパス
// /api/health は Vercel Cron 用（CRON_SECRET で保護）。ログイン不要だが秘密がなければ何もしない
// /api/mcp は Bearer トークンで自ら検証し、未認証なら 401 を返す（proxy で /login に転送しない）
// /.well-known は OAuth 2.0 保護リソースメタデータ（RFC 9728）の公開用
// /help は、ログインできないときの案内も載せるのでログイン前から読める
const PUBLIC_PATHS = [
  "/api/health",
  "/api/mcp",
  "/.well-known",
  "/login",
  "/auth/callback",
  "/terms",
  "/privacy",
  "/help",
];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// ログイン後に戻る先として安全な相対パスだけを返す（オープンリダイレクト対策）
export function safeNextPath(next: string | null | undefined): string {
  if (!next) return "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.includes("\\") || /[\u0000-\u001f]/.test(next)) return "/";
  return next;
}

// 未ログインで開いたパスを ?next= に載せるためのクエリ文字列
export function loginRedirectPath(pathname: string, search: string): string {
  const target = safeNextPath(pathname + search);
  return target === "/" ? "" : `?next=${encodeURIComponent(target)}`;
}
