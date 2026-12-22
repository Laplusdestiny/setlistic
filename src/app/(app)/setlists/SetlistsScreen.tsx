"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatDateJa } from "@/lib/format";
import {
  SETLIST_SORT_KEYS,
  SETLIST_SORT_LABELS,
  sortSetlists,
  type SetlistSortKey,
} from "@/lib/setlists/sort";
import type { SetlistSummary } from "@/lib/setlists/types";
import { SETLIST_MEMO_MAX, SETLIST_NAME_MAX } from "@/lib/setlists/validate";
import { HomeTabBar } from "../HomeTabBar";
import { createSetlistAction } from "./actions";
import styles from "./setlists.module.css";

type Props = {
  active: SetlistSummary[];
  archived: SetlistSummary[];
  /** 日本時間の今日（YYYY-MM-DD）。予定日順で、これからの予定を上に出すのに使う */
  today: string;
};

export function SetlistsScreen({ active, archived, today }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [sort, setSort] = useState<SetlistSortKey>("planned");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [plannedDate, setPlannedDate] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const list = sortSetlists(tab === "active" ? active : archived, sort, today);

  function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await createSetlistAction({ name, memo, plannedDate: plannedDate || null });
      if (res.status === "ok") {
        setName("");
        setPlannedDate("");
        setMemo("");
        setCreating(false);
        router.push(`/setlists/${res.id}`);
        router.refresh();
      } else {
        setError(res.message);
      }
    });
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={`${styles.headerLeft} ${styles.keepTitle}`}>
          <h1>セットリスト</h1>
        </div>
        <div className={styles.headerActions}>
          <Link href="/setlists/add" className={styles.secondaryBtn}>
            曲をまとめて追加
          </Link>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => {
              setError(null);
              setCreating((v) => !v);
            }}
          >
            {creating ? "閉じる" : "＋ 新規作成"}
          </button>
        </div>
      </header>

      {creating && (
        <section className={styles.card} aria-label="新しいセットリストを作成">
          <form onSubmit={onCreate} className={styles.formGrid}>
            <div className={styles.field}>
              <label htmlFor="sl-name">セットリスト名（必須）</label>
              <input
                id="sl-name"
                type="text"
                required
                maxLength={SETLIST_NAME_MAX}
                placeholder="例：来週のヒトカラ、忘年会カラオケ"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="sl-date">予定日・実施日（任意）</label>
              <input
                id="sl-date"
                type="date"
                value={plannedDate}
                onChange={(e) => setPlannedDate(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="sl-memo">メモ（任意）</label>
              <textarea
                id="sl-memo"
                maxLength={SETLIST_MEMO_MAX}
                placeholder="例：序盤は声出し、後半は盛り上がる曲で"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
            </div>
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <div className={styles.formButtons}>
              <button type="submit" className={styles.primaryBtn} disabled={pending}>
                {pending ? "作成中…" : "作成して曲を選ぶ"}
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setCreating(false)}
              >
                キャンセル
              </button>
            </div>
          </form>
        </section>
      )}

      <div className={styles.listBar}>
        <div className={styles.tabs} role="group" aria-label="表示切り替え">
          <button
            type="button"
            className={styles.tab}
            aria-pressed={tab === "active"}
            onClick={() => setTab("active")}
          >
            利用中（{active.length}）
          </button>
          <button
            type="button"
            className={styles.tab}
            aria-pressed={tab === "archived"}
            onClick={() => setTab("archived")}
          >
            アーカイブ（{archived.length}）
          </button>
        </div>
        {list.length > 1 && (
          <select
            className={styles.sort}
            aria-label="並び替え"
            value={sort}
            onChange={(e) => setSort(e.target.value as SetlistSortKey)}
          >
            {SETLIST_SORT_KEYS.map((k) => (
              <option key={k} value={k}>
                {SETLIST_SORT_LABELS[k]}
              </option>
            ))}
          </select>
        )}
      </div>

      {list.length === 0 ? (
        <div className={styles.empty}>
          {tab === "active" ? (
            <>
              <p>まだセットリストがありません。</p>
              <p>次のカラオケで歌う曲順をまとめてみましょう。</p>
              <button type="button" className={styles.primaryBtn} onClick={() => setCreating(true)}>
                ＋ 最初のセットリストを作る
              </button>
            </>
          ) : (
            <p>アーカイブしたセットリストはありません。</p>
          )}
        </div>
      ) : (
        <ul className={styles.grid}>
          {list.map((sl) => {
            const pct = sl.itemCount > 0 ? Math.round((sl.sungCount / sl.itemCount) * 100) : 0;
            return (
              <li key={sl.id}>
                <Link href={`/setlists/${sl.id}`} className={styles.setlistCard}>
                  <div className={styles.setlistCardHead}>
                    <h2 className={styles.setlistCardTitle}>{sl.name}</h2>
                    {sl.plannedDate && (
                      <span className={styles.dateBadge}>{formatDateJa(sl.plannedDate)}</span>
                    )}
                    {sl.archivedAt && <span className={styles.archivedBadge}>アーカイブ</span>}
                  </div>
                  {sl.memo && <p className={styles.memoPreview}>{sl.memo}</p>}
                  <div className={styles.progressRow}>
                    <span>
                      {sl.itemCount}曲
                      {sl.itemCount > 0 ? `（${sl.sungCount}/${sl.itemCount} 歌い済み）` : ""}
                    </span>
                    {sl.itemCount > 0 && (
                      <div className={styles.progressTrack} aria-hidden="true">
                        <div className={styles.progressFill} style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <HomeTabBar active="setlists" />
    </div>
  );
}
