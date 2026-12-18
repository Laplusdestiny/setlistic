"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { bulkEditTagsAction } from "@/app/(app)/bulk/actions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatDateJa } from "@/lib/format";
import { easeLabel } from "@/lib/setlists/ease-flow";
import type { SetlistDetail, SetlistItem } from "@/lib/setlists/types";
import { SETLIST_MEMO_MAX, SETLIST_NAME_MAX } from "@/lib/setlists/validate";
import { formatKey } from "@/lib/songs/key";
import type { SongRow, TagWithCount } from "@/lib/songs/queries";
import { rememberSongReturn } from "@/lib/songs/return-to";
import { planSingable, SINGABLE_TAG, type SingablePlan } from "@/lib/tags/singable";
import {
  addSetlistItemsAction,
  deleteSetlistAction,
  duplicateSetlistAction,
  recordSetlistSingAction,
  removeSetlistItemAction,
  reorderSetlistItemsAction,
  resetSetlistSungAction,
  setSetlistArchivedAction,
  toggleSetlistItemSungAction,
  updateSetlistAction,
} from "../actions";
import styles from "../setlists.module.css";
import { EaseFlowCard } from "./EaseFlowCard";
import { SongPickerDialog } from "./SongPickerDialog";
import { useItemDrag } from "./useItemDrag";

type Props = {
  setlist: SetlistDetail;
  allSongs: SongRow[];
  allTags: TagWithCount[];
  today: string;
};

function easeBadgeClass(ease: number): string {
  if (ease <= 2) return `${styles.easeBadge} ${styles.easeEasy}`;
  if (ease === 3) return `${styles.easeBadge} ${styles.easeNormal}`;
  return `${styles.easeBadge} ${styles.easeHard}`;
}

function moveItem(items: SetlistItem[], from: number, to: number): SetlistItem[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next.map((x, idx) => ({ ...x, position: idx }));
}

export function SetlistDetailScreen({ setlist, allSongs, allTags, today }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [items, setItems] = useState<SetlistItem[]>(setlist.items);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  // サーバー再取得後の同期
  const [syncedKey, setSyncedKey] = useState(
    `${setlist.updatedAt}:${setlist.items.map((x) => `${x.itemId}:${x.position}:${x.sung}:${x.lastEase}`).join(",")}`,
  );
  const nextKey = `${setlist.updatedAt}:${setlist.items.map((x) => `${x.itemId}:${x.position}:${x.sung}:${x.lastEase}`).join(",")}`;
  if (nextKey !== syncedKey) {
    setSyncedKey(nextKey);
    setItems(setlist.items);
  }

  // メタ情報編集
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(setlist.name);
  const [plannedDate, setPlannedDate] = useState(setlist.plannedDate ?? "");
  const [memo, setMemo] = useState(setlist.memo ?? "");
  const menuRef = useRef<HTMLDetailsElement>(null);

  // 曲追加・削除確認ダイアログ
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // 練習中・歌いたい → 歌える付け替え提案（Issue #65 と同じ仕組み）
  const [promote, setPromote] = useState<{
    title: string;
    songId: string;
    plan: SingablePlan;
  } | null>(null);
  const [promoteError, setPromoteError] = useState<string | null>(null);
  const [promoting, startPromote] = useTransition();
  const promoteDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = promoteDialog.current;
    if (promote && el && !el.open) el.showModal();
  }, [promote]);

  const existingSongIds = useMemo(() => new Set(items.map((i) => i.songId)), [items]);

  const { container, drag, rowProps } = useItemDrag(items.length > 1 && !pending, (drop) => {
    const from = items.findIndex((i) => i.itemId === drop.itemId);
    if (from < 0 || from === drop.index) return;
    const next = moveItem(items, from, drop.index);
    commitReorder(next);
  });

  // ドラッグ中は見た目だけ先に移してプレビューする
  const displayedItems = useMemo(() => {
    if (!drag) return items;
    const from = items.findIndex((i) => i.itemId === drag.itemId);
    if (from < 0 || from === drag.index) return items;
    return moveItem(items, from, drag.index);
  }, [items, drag]);

  const sungCount = items.filter((i) => i.sung).length;
  const progressPct = items.length > 0 ? Math.round((sungCount / items.length) * 100) : 0;

  function closeMenu() {
    if (menuRef.current) menuRef.current.open = false;
  }

  function commitReorder(next: SetlistItem[]) {
    const prev = items;
    setItems(next);
    setError(null);
    start(async () => {
      const res = await reorderSetlistItemsAction(
        setlist.id,
        next.map((x) => x.itemId),
      );
      if (res.status === "ok") {
        router.refresh();
      } else {
        setItems(prev);
        setError(res.message);
      }
    });
  }

  function moveByButton(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    commitReorder(moveItem(items, index, target));
  }

  function onSaveMeta(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await updateSetlistAction(setlist.id, {
        name,
        memo,
        plannedDate: plannedDate || null,
      });
      if (res.status === "ok") {
        setEditing(false);
        setStatus("セットリストを更新しました。");
        router.refresh();
      } else {
        setError(res.message);
      }
    });
  }

  function onToggleArchive() {
    closeMenu();
    setError(null);
    const nextArchived = !setlist.archivedAt;
    start(async () => {
      const res = await setSetlistArchivedAction(setlist.id, nextArchived);
      if (res.status === "ok") {
        setStatus(
          nextArchived ? "アーカイブに移動しました。" : "アーカイブから利用中に戻しました。",
        );
        router.refresh();
      } else {
        setError(res.message);
      }
    });
  }

  function onDuplicate() {
    closeMenu();
    setError(null);
    start(async () => {
      const res = await duplicateSetlistAction(setlist.id);
      if (res.status === "ok") {
        router.push(`/setlists/${res.id}`);
        router.refresh();
      } else {
        setError(res.message);
      }
    });
  }

  function onDelete() {
    setError(null);
    start(async () => {
      const res = await deleteSetlistAction(setlist.id);
      if (res.status === "ok") {
        setConfirmDelete(false);
        router.push("/setlists");
        router.refresh();
      } else {
        setConfirmDelete(false);
        setError(res.message);
      }
    });
  }

  function onAddSongs(songIds: string[]) {
    setPickerOpen(false);
    setError(null);
    start(async () => {
      const res = await addSetlistItemsAction(setlist.id, songIds);
      if (res.status === "ok") {
        setStatus(
          res.added > 0 ? `${res.added}曲を追加しました。` : "選択した曲はすでに入っています。",
        );
        router.refresh();
      } else {
        setError(res.message);
      }
    });
  }

  function onRemoveItem(itemId: string) {
    const prev = items;
    setItems(items.filter((x) => x.itemId !== itemId).map((x, idx) => ({ ...x, position: idx })));
    setError(null);
    start(async () => {
      const res = await removeSetlistItemAction(setlist.id, itemId);
      if (res.status === "ok") {
        router.refresh();
      } else {
        setItems(prev);
        setError(res.message);
      }
    });
  }

  function onToggleSung(item: SetlistItem) {
    const nextSung = !item.sung;
    const prev = items;
    setItems(items.map((x) => (x.itemId === item.itemId ? { ...x, sung: nextSung } : x)));
    setError(null);
    start(async () => {
      const res = await toggleSetlistItemSungAction(setlist.id, item.itemId, nextSung);
      if (res.status === "ok") {
        router.refresh();
      } else {
        setItems(prev);
        setError(res.message);
      }
    });
  }

  function onResetSung() {
    const prev = items;
    setItems(items.map((x) => ({ ...x, sung: false })));
    setError(null);
    start(async () => {
      const res = await resetSetlistSungAction(setlist.id);
      if (res.status === "ok") {
        setStatus("歌い済みチェックをすべて外しました。");
        router.refresh();
      } else {
        setItems(prev);
        setError(res.message);
      }
    });
  }

  function onRecordSing(item: SetlistItem) {
    const prev = items;
    setItems(
      items.map((x) =>
        x.itemId === item.itemId
          ? { ...x, sung: true, lastSungAt: today, sungCount: x.sungCount + 1 }
          : x,
      ),
    );
    setError(null);
    start(async () => {
      const res = await recordSetlistSingAction({
        setlistId: setlist.id,
        itemId: item.itemId,
        songId: item.songId,
        sungAt: today,
      });
      if (res.status === "ok") {
        setStatus(`「${item.title}」の歌唱記録を追加し、歌い済みにしました。`);
        router.refresh();
        const plan = planSingable(
          item.tags,
          allTags.map(({ id, name, groupId, aliases }) => ({ id, name, groupId, aliases })),
        );
        if (plan) {
          setPromoteError(null);
          setPromote({ title: item.title, songId: item.songId, plan });
        }
      } else {
        setItems(prev);
        setError(res.message);
      }
    });
  }

  function closePromote() {
    promoteDialog.current?.close();
    setPromote(null);
    setPromoteError(null);
  }

  function confirmPromote() {
    if (!promote) return;
    setPromoteError(null);
    startPromote(async () => {
      const res = await bulkEditTagsAction({
        songIds: [promote.songId],
        addTagIds: "tagId" in promote.plan.add ? [promote.plan.add.tagId] : [],
        newTags: "newTag" in promote.plan.add ? [promote.plan.add.newTag] : [],
        removeTagIds: promote.plan.remove.map((t) => t.id),
      });
      if (res.status === "ok") {
        closePromote();
        router.refresh();
      } else {
        setPromoteError(res.message);
      }
    });
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Link href="/setlists" className={styles.back} aria-label="セットリスト一覧へ戻る">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </Link>
          <h1>{setlist.name}</h1>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => setPickerOpen(true)}
            disabled={pending}
          >
            ＋ 曲を追加
          </button>
          <details className={styles.menuDetails} ref={menuRef}>
            <summary aria-label="セットリストのメニュー">操作</summary>
            <ul className={styles.menuList}>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    closeMenu();
                    setName(setlist.name);
                    setPlannedDate(setlist.plannedDate ?? "");
                    setMemo(setlist.memo ?? "");
                    setEditing(true);
                  }}
                >
                  タイトル・予定日を編集
                </button>
              </li>
              <li>
                <button type="button" onClick={onDuplicate} disabled={pending}>
                  このセットリストを複製
                </button>
              </li>
              <li>
                <button type="button" onClick={onToggleArchive} disabled={pending}>
                  {setlist.archivedAt ? "アーカイブから戻す" : "アーカイブする"}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={styles.menuDanger}
                  onClick={() => {
                    closeMenu();
                    setConfirmDelete(true);
                  }}
                >
                  セットリストを削除
                </button>
              </li>
            </ul>
          </details>
        </div>
      </header>

      <div className={styles.metaRow}>
        {setlist.plannedDate && (
          <span className={styles.dateBadge}>予定日：{formatDateJa(setlist.plannedDate)}</span>
        )}
        {setlist.archivedAt && <span className={styles.archivedBadge}>アーカイブ済み</span>}
        <span>
          {items.length}曲{items.length > 0 ? `（${sungCount}/${items.length} 歌い済み）` : ""}
        </span>
      </div>

      {setlist.memo && !editing && <p className={styles.memoPreview}>{setlist.memo}</p>}

      {editing && (
        <section className={styles.card} aria-label="セットリスト情報を編集">
          <form onSubmit={onSaveMeta} className={styles.formGrid}>
            <div className={styles.field}>
              <label htmlFor="edit-sl-name">セットリスト名（必須）</label>
              <input
                id="edit-sl-name"
                type="text"
                required
                maxLength={SETLIST_NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="edit-sl-date">予定日・実施日（任意）</label>
              <input
                id="edit-sl-date"
                type="date"
                value={plannedDate}
                onChange={(e) => setPlannedDate(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="edit-sl-memo">メモ（任意）</label>
              <textarea
                id="edit-sl-memo"
                maxLength={SETLIST_MEMO_MAX}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
            </div>
            <div className={styles.formButtons}>
              <button type="submit" className={styles.primaryBtn} disabled={pending}>
                {pending ? "保存中…" : "保存"}
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setEditing(false)}
              >
                キャンセル
              </button>
            </div>
          </form>
        </section>
      )}

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {status && (
        <p role="status" className={styles.status}>
          {status}
        </p>
      )}

      {items.length > 0 && (
        <div className={styles.toolbar}>
          <div className={styles.progressRow} style={{ flex: 1, minWidth: 180 }}>
            <span>進捗 {progressPct}%</span>
            <div className={styles.progressTrack} aria-hidden="true">
              <div className={styles.progressFill} style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          {sungCount > 0 && (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={onResetSung}
              disabled={pending}
            >
              チェックをすべて外す
            </button>
          )}
        </div>
      )}

      <EaseFlowCard items={displayedItems} />

      <section className={styles.sheet} aria-labelledby="sheet-h">
        <div className={styles.sheetHead}>
          <h2 id="sheet-h">SET LIST</h2>
          <span>
            {items.length > 1
              ? "ドラッグ（スマホは長押し）または ↑↓ で並べ替え"
              : `${items.length}曲`}
          </span>
        </div>

        {items.length === 0 ? (
          <div className={styles.empty}>
            <p>まだ曲が登録されていません。</p>
            <p>「＋ 曲を追加」から、歌う順番に並べる曲を選んでみましょう。</p>
            <button type="button" className={styles.primaryBtn} onClick={() => setPickerOpen(true)}>
              ＋ 曲を追加
            </button>
          </div>
        ) : (
          <ol className={styles.itemList} ref={container}>
            {displayedItems.map((item, index) => {
              const no = String(index + 1).padStart(2, "0");
              const easeText = easeLabel(item.lastEase);
              const sungToday = item.lastSungAt === today;
              return (
                <li
                  key={item.itemId}
                  className={styles.itemRow}
                  data-sung={item.sung ? "" : undefined}
                  {...rowProps(item.itemId)}
                >
                  <div className={styles.itemMain}>
                    <label className={styles.checkLabel} data-no-drag>
                      <input
                        type="checkbox"
                        checked={item.sung}
                        onChange={() => onToggleSung(item)}
                        aria-label={`${no} ${item.title} を歌い済みにする`}
                      />
                    </label>
                    <span className={styles.trackNo} aria-hidden="true">
                      {no}
                    </span>
                    <Link
                      href={`/songs/${item.songId}`}
                      className={styles.songLink}
                      onClick={() => rememberSongReturn(item.songId, `/setlists/${setlist.id}`)}
                    >
                      <span className={styles.songTitle}>{item.title}</span>
                      <span className={styles.songArtist}>{item.artist}</span>
                      <span className={styles.badges}>
                        {item.songKey !== null && (
                          <span className={styles.keyBadge}>キー {formatKey(item.songKey)}</span>
                        )}
                        {item.lastEase !== null && easeText && (
                          <span className={easeBadgeClass(item.lastEase)}>
                            {item.lastEase} {easeText}
                          </span>
                        )}
                        {item.tags.slice(0, 3).map((t) => (
                          <span key={t.id} className={styles.tag}>
                            #{t.name}
                          </span>
                        ))}
                      </span>
                    </Link>
                  </div>

                  <div className={styles.itemControls} data-no-drag>
                    <button
                      type="button"
                      className={`${styles.singBtn} ${sungToday ? styles.singBtnDone : ""}`}
                      disabled={pending}
                      onClick={() => onRecordSing(item)}
                    >
                      {sungToday ? "今日歌った ✓" : "今日歌った！"}
                    </button>
                    <div className={styles.orderGroup}>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label={`${item.title} を1つ上へ`}
                        disabled={index === 0 || pending}
                        onClick={() => moveByButton(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label={`${item.title} を1つ下へ`}
                        disabled={index === items.length - 1 || pending}
                        onClick={() => moveByButton(index, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconBtn} ${styles.removeBtn}`}
                        aria-label={`${item.title} をセットリストから外す`}
                        disabled={pending}
                        onClick={() => onRemoveItem(item.itemId)}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <SongPickerDialog
        open={pickerOpen}
        songs={allSongs}
        tags={allTags}
        existingSongIds={existingSongIds}
        busy={pending}
        onAdd={onAddSongs}
        onClose={() => setPickerOpen(false)}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="セットリストを削除しますか？"
        description={`「${setlist.name}」を削除します。レパートリーの曲や歌唱記録は消えません。`}
        confirmLabel="削除する"
        tone="danger"
        pending={pending}
        onConfirm={onDelete}
        onCancel={() => setConfirmDelete(false)}
      />

      <dialog
        ref={promoteDialog}
        className={styles.dialog}
        aria-labelledby="promote-sl-h"
        onCancel={(e) => {
          e.preventDefault();
          closePromote();
        }}
        onClick={(e) => {
          if (e.target === promoteDialog.current) closePromote();
        }}
      >
        {promote && (
          <div className={styles.promoteBody}>
            <h2 id="promote-sl-h" style={{ margin: 0, fontSize: 17 }}>
              「{SINGABLE_TAG}」に変えますか？
            </h2>
            <p>
              「{promote.title}」には「{promote.plan.remove.map((t) => t.name).join("」「")}
              」が付いています。歌えたので「{SINGABLE_TAG}」に付け替えますか？
            </p>
            {promoteError && (
              <p role="alert" className={styles.error}>
                {promoteError}
              </p>
            )}
            <div className={styles.formButtons}>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={promoting}
                onClick={confirmPromote}
              >
                {promoting ? "変更中…" : `「${SINGABLE_TAG}」に変える`}
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={promoting}
                onClick={closePromote}
              >
                そのままにする
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
