"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatGrantedDate, type ConnectedApp } from "@/lib/auth/connected-apps";
import { helpHref } from "@/lib/help";
import { revokeConnectedAppAction } from "./actions";
import styles from "./settings.module.css";

function appMeta(app: ConnectedApp): string {
  const parts: string[] = [];
  if (app.host) parts.push(app.host);
  const date = formatGrantedDate(app.grantedAt);
  if (date) parts.push(`許可日：${date}`);
  return parts.join(" ／ ");
}

export function ConnectedAppsSection({ apps }: { apps: ConnectedApp[] | null }) {
  const router = useRouter();
  const [revoking, setRevoking] = useState<ConnectedApp | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  function confirmRevoke(app: ConnectedApp) {
    setNotice(null);
    start(async () => {
      try {
        const res = await revokeConnectedAppAction(app.clientId);
        if (res.status === "ok") {
          setNotice({ kind: "ok", text: `「${app.name}」の接続を解除しました。` });
          router.refresh();
        } else {
          setNotice({ kind: "error", text: res.message });
        }
      } finally {
        setRevoking(null);
      }
    });
  }

  return (
    <section id="apps" className={styles.card} aria-labelledby="apps-h">
      <h2 id="apps-h">接続しているアプリ</h2>
      <p className={styles.hint}>
        Setlistic へのアクセスを許可した AI
        アプリです。使わなくなったアプリは、ここから接続を解除できます（接続の方法は
        <Link href={helpHref("ai")}>ヘルプの「AIから使う」</Link>
        を見てください）。
      </p>

      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={notice.kind === "error" ? styles.error : styles.ok}
        >
          {notice.text}
        </p>
      )}

      {apps === null ? (
        <p role="alert" className={styles.error}>
          接続しているアプリを読み込めませんでした。時間をおいてページを開き直してください。
        </p>
      ) : apps.length === 0 ? (
        <p className={styles.hint}>接続しているアプリはありません。</p>
      ) : (
        <ul className={styles.fieldList}>
          {apps.map((app) => {
            const meta = appMeta(app);
            return (
              <li key={app.clientId}>
                <div className={styles.fieldMain}>
                  <strong>{app.name}</strong>
                  {meta && <span>{meta}</span>}
                </div>
                <div className={styles.fieldTools}>
                  <button
                    type="button"
                    className={styles.linkDanger}
                    disabled={pending}
                    onClick={() => setRevoking(app)}
                  >
                    接続を解除
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {revoking && (
        <ConfirmDialog
          open
          title={`「${revoking.name}」の接続を解除しますか？`}
          description="このアプリから Setlistic へアクセスできなくなります。もう一度使うときは、AI アプリ側から接続し直してください。"
          confirmLabel="接続を解除"
          pending={pending}
          pendingLabel="解除中…"
          onConfirm={() => confirmRevoke(revoking)}
          onCancel={() => setRevoking(null)}
        />
      )}
    </section>
  );
}
