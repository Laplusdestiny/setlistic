import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/supabase/user";
import { ConsentForm } from "./ConsentForm";
import styles from "./consent.module.css";

export const metadata: Metadata = { title: "アクセス許可の確認" };

type Search = Promise<{ authorization_id?: string | string[] }>;

function redirectHost(redirectUri: string): string {
  try {
    return new URL(redirectUri).host;
  } catch {
    return redirectUri;
  }
}

export default function OAuthConsentPage({ searchParams }: { searchParams: Search }) {
  return (
    <main className={styles.page}>
      <Suspense fallback={<div className={styles.card} aria-busy="true" />}>
        <ConsentLoader searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ConsentLoader({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const rawId = typeof sp.authorization_id === "string" ? sp.authorization_id.trim() : "";

  if (!rawId) {
    return (
      <section className={styles.card}>
        <p className={styles.brand}>SET LIST</p>
        <h1 className={styles.title}>リンクが正しくありません</h1>
        <p className={styles.note}>
          AI アプリとの接続に必要な情報が足りません。もう一度、AI アプリから接続し直してください。
        </p>
        <Link href="/" className={styles.backLink}>
          Setlistic のホームに戻る
        </Link>
      </section>
    );
  }

  const { supabase } = await requireUser();
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(rawId);

  if (error || !data) {
    return (
      <section className={styles.card}>
        <p className={styles.brand}>SET LIST</p>
        <h1 className={styles.title}>接続の有効期限が切れました</h1>
        <p className={styles.note}>もう一度、AI アプリから接続し直してください。</p>
        <Link href="/" className={styles.backLink}>
          Setlistic のホームに戻る
        </Link>
      </section>
    );
  }

  // authorization_id が無ければ同意済みなので、そのまま戻り先へ移る
  if (!("authorization_id" in data)) {
    redirect(data.redirect_url);
  }

  const appName = data.client.name || "外部アプリ";
  const host = redirectHost(data.redirect_uri);
  const email = data.user?.email || null;

  return (
    <section className={styles.card}>
      <p className={styles.brand}>SET LIST</p>
      <h1 className={styles.title}>{appName} に Setlistic へのアクセスを許可しますか？</h1>

      <div className={styles.hostBox}>
        <span className={styles.hostLabel}>許可後の戻り先</span>
        <span className={styles.hostValue}>{host}</span>
        <p className={styles.warning}>心当たりのないアプリなら許可しないでください。</p>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>このアプリができること</h2>
        <ul className={styles.list}>
          <li>レパートリーの曲・タグ・保存した検索を見る</li>
          <li>URL から曲を登録する</li>
          <li>曲にタグを付け外しする</li>
          <li>歌唱記録を残す</li>
          <li>セットリストを作る・見る・曲を足す・並べ替える</li>
        </ul>
        <p className={styles.note}>
          <strong>曲やタグの削除、アカウントの操作はできません。</strong>
        </p>
      </div>

      <ConsentForm authorizationId={data.authorization_id} />

      {email && <p className={styles.account}>ログイン中のアカウント：{email}</p>}
    </section>
  );
}
