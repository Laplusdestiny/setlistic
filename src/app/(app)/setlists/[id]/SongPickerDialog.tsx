"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SongRow, TagWithCount } from "@/lib/songs/queries";
import styles from "../setlists.module.css";

type Props = {
  open: boolean;
  songs: SongRow[];
  tags: TagWithCount[];
  existingSongIds: Set<string>;
  busy: boolean;
  onAdd: (songIds: string[]) => void;
  onClose: () => void;
};

/** 自分のレパートリーから検索・タグ絞り込みしてセットリストへ追加するモーダル */
export function SongPickerDialog({
  open,
  songs,
  tags,
  existingSongIds,
  busy,
  onAdd,
  onClose,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [tagId, setTagId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  const topTags = useMemo(
    () =>
      [...tags]
        .filter((t) => t.count > 0)
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ja"))
        .slice(0, 12),
    [tags],
  );

  const filtered = useMemo(() => {
    const words = query.normalize("NFKC").toLowerCase().trim().split(/\s+/).filter(Boolean);
    return songs.filter((s) => {
      if (tagId && !s.tags.some((t) => t.id === tagId)) return false;
      if (words.length === 0) return true;
      const hay = `${s.title} ${s.artist} ${s.tags.map((t) => t.name).join(" ")}`
        .normalize("NFKC")
        .toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [songs, query, tagId]);

  function toggle(songId: string) {
    setSelected((prev) =>
      prev.includes(songId) ? prev.filter((id) => id !== songId) : [...prev, songId],
    );
  }

  function handleClose() {
    setSelected([]);
    setQuery("");
    setTagId(null);
    onClose();
  }

  function submit() {
    if (selected.length === 0) return;
    const ids = [...selected];
    setSelected([]);
    setQuery("");
    setTagId(null);
    onAdd(ids);
  }

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="song-picker-h"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) handleClose();
      }}
    >
      <div className={styles.dialogInner}>
        <div className={styles.dialogHead}>
          <h2 id="song-picker-h">セットリストに曲を追加</h2>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={handleClose}
            aria-label="閉じる"
          >
            閉じる
          </button>
        </div>

        <div className={styles.dialogSearch}>
          <label htmlFor="picker-q" className="visually-hidden">
            曲を検索
          </label>
          <input
            id="picker-q"
            type="search"
            placeholder="曲名・アーティスト・タグで絞り込む"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {topTags.length > 0 && (
            <div className={styles.pickerChips} role="group" aria-label="タグで絞り込み">
              <button
                type="button"
                className={styles.pickerChip}
                aria-pressed={tagId === null}
                onClick={() => setTagId(null)}
              >
                すべて
              </button>
              {topTags.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={styles.pickerChip}
                  aria-pressed={tagId === t.id}
                  onClick={() => setTagId((cur) => (cur === t.id ? null : t.id))}
                >
                  #{t.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <ul className={styles.pickerList}>
          {filtered.length === 0 ? (
            <li className={styles.empty}>
              <p>該当する曲がありません。</p>
            </li>
          ) : (
            filtered.map((s) => {
              const exists = existingSongIds.has(s.id);
              const checked = selected.includes(s.id);
              return (
                <li key={s.id} className={styles.pickerRow} data-existing={exists ? "" : undefined}>
                  <label>
                    <input
                      type="checkbox"
                      disabled={exists || busy}
                      checked={exists || checked}
                      onChange={() => toggle(s.id)}
                    />
                    <span className={styles.pickerMeta}>
                      <span className={styles.pickerTitle}>{s.title}</span>
                      <span className={styles.pickerArtist}>{s.artist}</span>
                    </span>
                    {exists && <span className={styles.existingLabel}>追加済み</span>}
                  </label>
                </li>
              );
            })
          )}
        </ul>

        <div className={styles.dialogFoot}>
          <button type="button" className={styles.secondaryBtn} onClick={handleClose}>
            キャンセル
          </button>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={selected.length === 0 || busy}
            onClick={submit}
          >
            {selected.length > 0 ? `選択した ${selected.length} 曲を追加` : "曲を選択してください"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
