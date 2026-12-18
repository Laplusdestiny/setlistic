"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import {
  addSetlistItemsAction,
  createSetlistAction,
  listActiveSetlistsAction,
} from "@/app/(app)/setlists/actions";
import { formatDateJa } from "@/lib/format";
import { pickRandomSongIds } from "@/lib/setlists/random-pick";
import type { SetlistSummary } from "@/lib/setlists/types";
import { SETLIST_ITEMS_MAX, SETLIST_NAME_MAX } from "@/lib/setlists/validate";
import styles from "./add-to-setlist.module.css";

export type CandidateSong = { id: string; lastSungAt: string | null };

type Props = {
  open: boolean;
  /** 追加する候補曲（1曲以上） */
  songs: readonly CandidateSong[];
  /** 今日の日付（YYYY-MM-DD）。ランダム抽出で今日歌った曲を除くのに使う */
  today?: string;
  /** 新規作成時の初期タイトル候補 */
  suggestedName?: string;
  /** 複数曲のとき「ランダムに N 曲選ぶ」モードも選べるようにする */
  allowRandomPick?: boolean;
  onClose: () => void;
};

/**
 * 曲詳細・レパートリー検索結果・ランダム選曲・一括編集から共通で使う
 * 「セットリストに追加／新規作成」ダイアログ。
 */
export function AddToSetlistDialog({
  open,
  songs,
  today = "",
  suggestedName = "",
  allowRandomPick = false,
  onClose,
}: Props) {
  if (!open) return null;
  return (
    <AddToSetlistDialogInner
      songs={songs}
      today={today}
      suggestedName={suggestedName}
      allowRandomPick={allowRandomPick}
      onClose={onClose}
    />
  );
}

function AddToSetlistDialogInner({
  songs,
  today = "",
  suggestedName = "",
  allowRandomPick = false,
  onClose,
}: Omit<Props, "open">) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [setlists, setSetlists] = useState<SetlistSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"existing" | "new">("existing");

  // 複数曲のときの選び方（すべて or ランダムに N 曲）
  const canRandom = allowRandomPick && songs.length > 1;
  const [pickMode, setPickMode] = useState<"all" | "random">("all");
  const [randomCount, setRandomCount] = useState(() => Math.min(5, Math.max(1, songs.length)));
  const [excludeToday, setExcludeToday] = useState(true);

  const [newName, setNewName] = useState(suggestedName);
  const [plannedDate, setPlannedDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; name: string; count: number } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    listActiveSetlistsAction().then((res) => {
      if (!active) return;
      if (res.status === "ok") {
        setSetlists(res.setlists);
        if (res.setlists.length === 0) setMode("new");
      } else {
        setLoadError(res.message);
        setSetlists([]);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  function resolveSongIds(): string[] | null {
    if (canRandom && pickMode === "random") {
      const picked = pickRandomSongIds(songs, randomCount, today, {
        excludeSungToday: excludeToday,
      });
      if (picked.length === 0) {
        setError(
          excludeToday
            ? "今日まだ歌っていない曲がありません。「今日歌った曲も含める」にしてお試しください。"
            : "選べる曲がありません。",
        );
        return null;
      }
      return picked.slice(0, SETLIST_ITEMS_MAX);
    }
    return songs.slice(0, SETLIST_ITEMS_MAX).map((s) => s.id);
  }

  function addToExisting(sl: SetlistSummary) {
    setError(null);
    const ids = resolveSongIds();
    if (!ids) return;
    start(async () => {
      const res = await addSetlistItemsAction(sl.id, ids);
      if (res.status === "ok") {
        setDone({ id: sl.id, name: sl.name, count: res.added });
      } else {
        setError(res.message);
      }
    });
  }

  function createNew(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const ids = resolveSongIds();
    if (!ids) return;
    start(async () => {
      const res = await createSetlistAction({
        name: newName,
        plannedDate: plannedDate || null,
        songIds: ids,
      });
      if (res.status === "ok") {
        setDone({ id: res.id, name: newName.trim(), count: ids.length });
      } else {
        setError(res.message);
      }
    });
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={headingId}
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
      onClose={() => {
        if (!pending) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) onClose();
      }}
    >
      <div className={styles.inner}>
        <div className={styles.head}>
          <h2 id={headingId}>セットリストに追加</h2>
          <button type="button" className={styles.secondary} disabled={pending} onClick={onClose}>
            閉じる
          </button>
        </div>

        <div className={styles.body}>
          {done ? (
            <div className={styles.done} role="status">
              <p>
                {done.count > 0
                  ? `「${done.name}」に ${done.count} 曲を追加しました。`
                  : `選択した曲はすでに「${done.name}」に入っています。`}
              </p>
              <div className={styles.doneActions}>
                <Link href={`/setlists/${done.id}`} className={styles.primary} onClick={onClose}>
                  セットリストを開く
                </Link>
                <button type="button" className={styles.secondary} onClick={onClose}>
                  このまま閉じる
                </button>
              </div>
            </div>
          ) : (
            <>
              {canRandom ? (
                <div className={styles.scopeBox}>
                  <p className={styles.scopeTitle}>入れる曲（候補 {songs.length} 曲）</p>
                  <div className={styles.scopeButtons} role="group" aria-label="曲の選び方">
                    <button
                      type="button"
                      className={styles.chip}
                      aria-pressed={pickMode === "all"}
                      onClick={() => setPickMode("all")}
                    >
                      すべて（{Math.min(songs.length, SETLIST_ITEMS_MAX)}曲）
                    </button>
                    <button
                      type="button"
                      className={styles.chip}
                      aria-pressed={pickMode === "random"}
                      onClick={() => setPickMode("random")}
                    >
                      ランダムに選ぶ
                    </button>
                  </div>
                  {pickMode === "random" && (
                    <div className={styles.randomRow}>
                      <label htmlFor={`${headingId}-cnt`}>曲数</label>
                      <input
                        id={`${headingId}-cnt`}
                        type="number"
                        min={1}
                        max={Math.min(50, songs.length)}
                        value={randomCount}
                        onChange={(e) => setRandomCount(Math.max(1, Number(e.target.value) || 1))}
                      />
                      <span>曲</span>
                      {today && (
                        <label className={styles.checkRow}>
                          <input
                            type="checkbox"
                            checked={!excludeToday}
                            onChange={(e) => setExcludeToday(!e.target.checked)}
                          />
                          今日歌った曲も含める
                        </label>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className={styles.hint}>対象：{songs.length} 曲</p>
              )}

              <div className={styles.tabs} role="group" aria-label="追加先の切り替え">
                <button
                  type="button"
                  className={styles.chip}
                  aria-pressed={mode === "existing"}
                  onClick={() => setMode("existing")}
                >
                  既存のセットリスト
                </button>
                <button
                  type="button"
                  className={styles.chip}
                  aria-pressed={mode === "new"}
                  onClick={() => setMode("new")}
                >
                  新しく作る
                </button>
              </div>

              {(error || loadError) && (
                <p role="alert" className={styles.error}>
                  {error ?? loadError}
                </p>
              )}

              {mode === "existing" ? (
                setlists === null ? (
                  <p className={styles.hint}>読み込み中…</p>
                ) : setlists.length === 0 ? (
                  <p className={styles.hint}>
                    利用中のセットリストがありません。「新しく作る」から作成できます。
                  </p>
                ) : (
                  <ul className={styles.list}>
                    {setlists.map((sl) => (
                      <li key={sl.id}>
                        <button
                          type="button"
                          className={styles.listBtn}
                          disabled={pending}
                          onClick={() => addToExisting(sl)}
                        >
                          <span className={styles.listName}>{sl.name}</span>
                          <span className={styles.listMeta}>
                            {sl.plannedDate ? `${formatDateJa(sl.plannedDate)} ・ ` : ""}
                            {sl.itemCount}曲
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <form
                  onSubmit={createNew}
                  style={{ display: "flex", flexDirection: "column", gap: 12 }}
                >
                  <div className={styles.field}>
                    <label htmlFor={`${headingId}-name`}>セットリスト名（必須）</label>
                    <input
                      id={`${headingId}-name`}
                      type="text"
                      required
                      maxLength={SETLIST_NAME_MAX}
                      placeholder="例：来週のヒトカラ"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor={`${headingId}-date`}>予定日（任意）</label>
                    <input
                      id={`${headingId}-date`}
                      type="date"
                      value={plannedDate}
                      onChange={(e) => setPlannedDate(e.target.value)}
                    />
                  </div>
                  <button type="submit" className={styles.primary} disabled={pending}>
                    {pending ? "作成中…" : "作成して追加"}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
