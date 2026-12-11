"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/user";

export type ConsentActionResult = { error: string };

/** OAuth 認可リクエストを許可し、Supabase が返した戻り先へ移る */
export async function approveConsentAction(authorizationId: string): Promise<ConsentActionResult> {
  const id = String(authorizationId ?? "").trim();
  if (!id)
    return { error: "リンクが正しくありません。もう一度、AI アプリから接続し直してください。" };

  const { supabase } = await requireUser();
  const { data, error } = await supabase.auth.oauth.approveAuthorization(id, {
    skipBrowserRedirect: true,
  });
  if (error || !data?.redirect_url) {
    return {
      error:
        "許可の処理ができませんでした。有効期限が切れている場合は、もう一度 AI アプリから接続し直してください。",
    };
  }
  redirect(data.redirect_url);
}

/** OAuth 認可リクエストを拒否し、Supabase が返した戻り先へ移る */
export async function denyConsentAction(authorizationId: string): Promise<ConsentActionResult> {
  const id = String(authorizationId ?? "").trim();
  if (!id)
    return { error: "リンクが正しくありません。もう一度、AI アプリから接続し直してください。" };

  const { supabase } = await requireUser();
  const { data, error } = await supabase.auth.oauth.denyAuthorization(id, {
    skipBrowserRedirect: true,
  });
  if (error || !data?.redirect_url) {
    return {
      error: "拒否の処理ができませんでした。有効期限が切れている場合は、この画面を閉じてください。",
    };
  }
  redirect(data.redirect_url);
}
