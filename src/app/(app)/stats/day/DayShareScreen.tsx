"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useState } from "react";
import { formatDateShort } from "@/lib/format";
import { COMMENT_MAX, IMAGE_HEIGHT, IMAGE_WIDTH, renderDayImage } from "@/lib/stats/day-image";
import { dayShareHref, formatDayTitle, type DaySummary } from "@/lib/stats/day-summary";
import styles from "./day.module.css";

type Props = {
  day: DaySummary;
  /** 記録のある最近の日（新しい順） */
  days: string[];
  today: string;
};

/** できあがった画像。どの内容（day・showEase・comment）から作ったかも持ち、古い画像を共有しないようにする */
type Made = { day: DaySummary; showEase: boolean; comment: string } & (
  { file: File; url: string } | { file: null; url: null }
);

/** 一言の入力が止まってから画像を作り直すまでの時間（ミリ秒） */
const TYPING_WAIT = 400;

/** この端末の共有メニューに画像を渡せるか */
const canShareFile = (file: File) => navigator.canShare?.({ files: [file] }) ?? false;

export function DayShareScreen({ day, days, today }: Props) {
  const [showEase, setShowEase] = useState(true);
  // 一言は画像に入れるだけで、保存しない
  const [comment, setComment] = useState("");
  const [result, setResult] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 共有は押した直後に呼ばないと iPhone で拒まれるので、画像は先に作っておく
  useEffect(() => {
    if (day.songs.length === 0) return;
    let stale = false;
    const made = { day, showEase, comment };
    const timer = setTimeout(
      () =>
        renderDayImage(day, { showEase, comment }).then(
          (blob) => {
            if (stale) return;
            const file = new File([blob], `setlistic-${day.date}.png`, { type: "image/png" });
            setResult({ ...made, file, url: URL.createObjectURL(blob) });
          },
          () => {
            if (!stale) setResult({ ...made, file: null, url: null });
          },
        ),
      comment ? TYPING_WAIT : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [day, showEase, comment]);

  // 作り直している間も前の画像を見せておくので、次の画像に替わってから捨てる
  const url = result?.url;
  useEffect(() => {
    if (!url) return;
    return () => URL.revokeObjectURL(url);
  }, [url]);

  // cacheComponents では、別の画面へ移っても Activity で隠されるだけで state が残る。隠れるときに上で
  // 画像を捨てているので、戻ったときに捨てた画像を保存させないよう、結果も消して作り直す
  useLayoutEffect(() => () => setResult(null), []);

  const shown = result?.day === day ? result : null;
  /** いまの入力どおりの画像。共有・保存はこれだけ */
  const made = shown?.showEase === showEase && shown.comment === comment ? shown : null;
  const title = formatDayTitle(day.date);
  const hasEase = day.ease.some((n) => n > 0);

  async function share(file: File) {
    setError(null);
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // 共有メニューを閉じただけ（AbortError）・開いている間にもう一度押した（InvalidStateError）は失敗にしない
      if (["AbortError", "InvalidStateError"].includes((e as DOMException).name)) return;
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
              <label className={styles.comment}>
                <span>画像に入れる一言（空なら枠ごと出ません）</span>
                <input
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={COMMENT_MAX}
                  autoComplete="off"
                />
              </label>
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
        ) : shown?.url ? (
          // 端末の中で作った画像（blob:）なので next/image は使わない
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={styles.preview}
            src={shown.url}
            width={IMAGE_WIDTH}
            height={IMAGE_HEIGHT}
            alt={`${title}のカラオケのまとめ。${day.songs.length}曲、${day.artists.length}組、初めて歌った曲${day.firstTimes}曲。歌った曲：${day.songs.map((s) => s.title).join("、")}`}
          />
        ) : (
          <p className={`${styles.preview} ${styles.making}`} role={shown ? "alert" : "status"}>
            {shown
              ? "画像を作れませんでした。ページを開き直してみてください。"
              : "画像を作っています…"}
          </p>
        )}
      </div>
    </div>
  );
}
