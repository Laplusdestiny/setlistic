"use client";

import { useEffect, useRef } from "react";
import { durationDiffText, type SimilarSong } from "@/lib/songs/similar";
import styles from "./SimilarSongs.module.css";

type Props = {
  songs: SimilarSong[];
  /** 登録しようとしている曲の長さ（登録済みの曲との差を出す）。分からなければ null */
  durationMs?: number | null;
  /** 出したときにフォーカスを移す（保存を押したあとに見つかり、画面の外に出ることがあるとき） */
  focusOnShow?: boolean;
  /** 「登録しない」 */
  onCancel: () => void;
  disabled?: boolean;
};

/**
 * 「同じ曲かもしれません」の知らせ。登録済みの曲を見せて、登録しないことを選べるようにする。
 * 登録するほうのボタン（「それでも登録する」）は、各画面の登録ボタンが兼ねる
 */
export function SimilarSongs({ songs, durationMs = null, focusOnShow, onCancel, disabled }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusOnShow) ref.current?.focus();
  }, [focusOnShow]);

  return (
    <div ref={ref} role="alert" tabIndex={-1} className={styles.box}>
      <p className={styles.heading}>同じ曲かもしれません</p>
      <p className={styles.lead}>曲名とアーティストが同じ曲が、すでにレパートリーにあります。</p>
      <ul className={styles.list}>
        {songs.map((s) => {
          const diff = durationDiffText(durationMs, s.durationMs);
          return (
            <li key={s.id}>
              <strong>{s.title}</strong>
              <span className={styles.sub}>
                {s.artist}
                {s.album && ` ／ ${s.album}`}
              </span>
              {diff && <span className={styles.sub}>{diff}</span>}
            </li>
          );
        })}
      </ul>
      <button type="button" className={styles.cancel} onClick={onCancel} disabled={disabled}>
        登録しない
      </button>
    </div>
  );
}
