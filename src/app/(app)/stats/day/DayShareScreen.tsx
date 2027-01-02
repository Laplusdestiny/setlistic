"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDateShort } from "@/lib/format";
import { IMAGE_HEIGHT, IMAGE_WIDTH, renderDayImage } from "@/lib/stats/day-image";
import { dayShareHref, formatDayTitle, type DaySummary } from "@/lib/stats/day-summary";
import styles from "./day.module.css";

type Props = {
  day: DaySummary;
  /** 記録のある最近の日（新しい順） */
  days: string[];
  today: string;
};

/** できあがった画像。どの内容（day・showEase）から作ったかも持ち、古い画像を共有しないようにする */
type Made = { day: DaySummary; showEase: boolean } & (
  { file: File; url: string } | { file: null; url: null }
);

/** この端末の共有メニューに画像を渡せるか */
const canShareFile = (file: File) => navigator.canShare?.({ files: [file] }) ?? false;

export function DayShareScreen({ day, days, today }: Props) {
  const [showEase, setShowEase] = useState(true);
  const [result, setResult] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 共有は押した直後に呼ばないと iPhone で拒まれるので、画像は先に作っておく
  useEffect(() => {
    if (day.songs.length === 0) return;
    let stale = false;
    let url: string | null = null;
    renderDayImage(day, showEase).then(
      (blob) => {
        if (stale) return;
        url = URL.createObjectURL(blob);
        const file = new File([blob], `setlistic-${day.date}.png`, { type: "image/png" });
        setResult({ day, showEase, file, url });
      },
      () => {
        if (!stale) setResult({ day, showEase, file: null, url: null });
      },
    );
    return () => {
      stale = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [day, showEase]);

  const made = result?.day === day && result.showEase === showEase ? result : null;
  const title = formatDayTitle(day.date);
  const hasEase = day.ease.some((n) => n > 0);

  async function share(file: File) {
    setError(null);
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // 共有メニューを閉じただけ（AbortError）は失敗にしない
      if ((e as DOMException).name === "AbortError") return;
      setError("共有できませんでした。「画像を保存」で保存してから投稿してください。");
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/stats" className={styles.back} aria-label="振り返りへ戻る">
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
        <h1>1日のまとめ</h1>
      </header>

      <div className={styles.layout}>
        <div className={styles.controls}>
          {days.length > 0 && (
            <nav className={styles.days} aria-label="最近歌った日">
              {days.map((d) => (
                <Link
                  key={d}
                  href={dayShareHref(d)}
                  aria-current={d === day.date ? "page" : undefined}
                >
                  {formatDateShort(d, today)}
                </Link>
              ))}
            </nav>
          )}

          <form action="/stats/day" method="get" className={styles.dateForm}>
            <label>
              <span>ほかの日を選ぶ</span>
              <input
                key={day.date}
                type="date"
                name="date"
                defaultValue={day.date}
                max={today}
                required
              />
            </label>
            <button type="submit">表示する</button>
          </form>

          {day.songs.length > 0 && (
            <>
              {hasEase && (
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={showEase}
                    onChange={(e) => setShowEase(e.target.checked)}
                  />
                  歌いやすさを画像に載せる
                </label>
              )}
              <div className={styles.actions}>
                {made?.file && canShareFile(made.file) && (
                  <button type="button" className={styles.share} onClick={() => share(made.file)}>
                    画像を共有
                  </button>
                )}
                {made?.file && (
                  <a className={styles.save} href={made.url} download={made.file.name}>
                    画像を保存
                  </a>
                )}
              </div>
              {error && (
                <p role="alert" className={styles.error}>
                  {error}
                </p>
              )}
              <p className={styles.note}>
                曲のメモと、歌唱記録のひとことは画像に載りません。画像はこの端末の中で作ります。
              </p>
            </>
          )}
        </div>

        {day.songs.length === 0 ? (
          <p className={styles.empty}>
            {title}
            の歌唱記録はありません。曲の画面の「今日歌った！」で記録すると、ここで画像にできます。
          </p>
        ) : made?.url ? (
          // 端末の中で作った画像（blob:）なので next/image は使わない
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={styles.preview}
            src={made.url}
            width={IMAGE_WIDTH}
            height={IMAGE_HEIGHT}
            alt={`${title}のカラオケのまとめ。${day.songs.length}曲、${day.artists.length}組、初めて歌った曲${day.firstTimes}曲。歌った曲：${day.songs.map((s) => s.title).join("、")}`}
          />
        ) : (
          <p className={`${styles.preview} ${styles.making}`} role={made ? "alert" : "status"}>
            {made
              ? "画像を作れませんでした。ページを開き直してみてください。"
              : "画像を作っています…"}
          </p>
        )}
      </div>
    </div>
  );
}
