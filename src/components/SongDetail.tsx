"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { bulkEditTagsAction } from "@/app/(app)/bulk/actions";
import {
  deleteSingLogAction,
  deleteSongAction,
  recordSingAction,
  updateSongAction,
} from "@/app/(app)/songs/actions";
import { formatFieldValue, visibleFields, type CustomField } from "@/lib/custom-fields";
import { formatDateJa } from "@/lib/format";
import { artistHref } from "@/lib/search/conditions";
import { opensSameTrack, songArtwork } from "@/lib/songs/artwork";
import { formatKey } from "@/lib/songs/key";
import { songLink } from "@/lib/songs/link";
import { supportedServicesText } from "@/lib/songs/services";
import type { SingState, SongRow } from "@/lib/songs/queries";
import { planSingable, SINGABLE_TAG, type SingablePlan } from "@/lib/tags/singable";
import type { GroupOption, NewTag, TagOption } from "@/lib/tags/types";
import { AddToSetlistDialog } from "./AddToSetlistDialog";
import { ConfirmDialog } from "./ConfirmDialog";
import { FieldInputs } from "./FieldInputs";
import { KeyStepper } from "./KeyStepper";
import { TagPicker } from "./TagPicker";
import form from "./form.module.css";
import styles from "./song-detail.module.css";

type Props = {
  song: SongRow;
  /** ジャケット画像の URL（DB に保存した文字列）。出せるかどうかは songArtwork で決める */
  artworkUrl?: string | null;
  groups: GroupOption[];
  allTags: TagOption[];
  /** カスタム項目の定義（非表示のものも含めて渡す。表示側で絞る） */
  fields: CustomField[];
  initialSing: SingState;
  /** 今日の日付（日本時間, YYYY-MM-DD）。サーバーで決めて渡す */
  today: string;
  /** 削除後の遷移などを呼び出し側が決める */
  onDeleted: () => void;
  /** 編集フォームを開いた状態で始める（チュートリアルの「タグを付ける」から来たとき） */
  initialEditing?: boolean;
};

const EASE_LABELS = ["余裕", "歌いやすい", "ふつう", "やや辛い", "辛かった"];

export function SongDetail({
  song,
  artworkUrl = null,
  groups,
  allTags,
  fields,
  initialSing,
  today,
  onDeleted,
  initialEditing = false,
}: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(initialEditing);
  const [singOpen, setSingOpen] = useState(false);
  const [sing, setSing] = useState(initialSing);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [setlistOpen, setSetlistOpen] = useState(false);

  // 記録したあと、練習中・歌いたいの曲なら「歌える」に付け替えるかを聞く（Issue #65）
  const [promote, setPromote] = useState<SingablePlan | null>(null);
  const [promoteError, setPromoteError] = useState<string | null>(null);
  // 記録の処理（pending）が終わりきる前にダイアログが出るので、付け替えの処理中は別に持つ
  const [promoting, startPromote] = useTransition();
  const promoteDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = promoteDialog.current;
    if (promote && el && !el.open) el.showModal();
  }, [promote]);

  // 編集フォーム
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [songKey, setSongKey] = useState(song.songKey ?? 0);
  const [memo, setMemo] = useState(song.memo ?? "");
  const shownFields = visibleFields(fields);
  const link = songLink(song);
  const [linkUrl, setLinkUrl] = useState(link?.href ?? "");
  // ジャケット画像。読み込めなかったら（URL 切れなど）画像とバッジを引っ込め、文字のリンクに戻す
  const [artworkFailed, setArtworkFailed] = useState(false);
  const found = songArtwork({ artworkUrl, appleUrl: song.appleUrl });
  const artwork = artworkFailed ? null : found;
  // バッジと同じ曲を開くリンクは、バッジと重ねて出さない
  const textLink = link && artwork && opensSameTrack(link.href, artwork) ? null : link;
  const currentFieldValues = () =>
    Object.fromEntries(shownFields.map((f) => [f.id, song.fields[f.id] ?? null]));
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>(() =>
    initialEditing ? currentFieldValues() : {},
  );
  const [selected, setSelected] = useState(() => new Set(song.tags.map((t) => t.id)));
  const [newTags, setNewTags] = useState<NewTag[]>([]);

  // 歌唱記録フォーム
  const [sungAt, setSungAt] = useState(today);
  const [ease, setEase] = useState<number | null>(null);
  const [note, setNote] = useState("");

  function startEdit() {
    setTitle(song.title);
    setArtist(song.artist);
    setSongKey(song.songKey ?? 0);
    setMemo(song.memo ?? "");
    setLinkUrl(link?.href ?? "");
    setFieldValues(currentFieldValues());
    setSelected(new Set(song.tags.map((t) => t.id)));
    setNewTags([]);
    setError(null);
    setEditing(true);
  }

  function saveEdit() {
    setError(null);
    start(async () => {
      const res = await updateSongAction({
        id: song.id,
        title,
        artist,
        songKey,
        memo,
        fields: fieldValues,
        tagIds: [...selected],
        newTags,
        // 変えたときだけ送る（取り込んだ曲の読めない URL などを、編集のたびに消さないため）
        ...(linkUrl.trim() !== (link?.href ?? "") ? { link: linkUrl } : {}),
      });
      if (res.status === "ok") {
        setEditing(false);
        router.refresh();
      } else setError(res.message);
    });
  }

  function recordSing() {
    setError(null);
    start(async () => {
      const res = await recordSingAction({ songId: song.id, sungAt, ease, note });
      if (res.status === "ok") {
        setSing(res.state);
        setSingOpen(false);
        setEase(null);
        setNote("");
        setSungAt(today);
        router.refresh();
        const plan = planSingable(song.tags, allTags);
        if (plan) {
          setPromoteError(null);
          setPromote(plan);
        }
      } else setError(res.message);
    });
  }

  function promoteToSingable() {
    if (!promote) return;
    const { remove, add } = promote;
    setPromoteError(null);
    startPromote(async () => {
      const res = await bulkEditTagsAction({
        songIds: [song.id],
        addTagIds: "tagId" in add ? [add.tagId] : [],
        newTags: "newTag" in add ? [add.newTag] : [],
        removeTagIds: remove.map((t) => t.id),
      });
      if (res.status === "ok") {
        promoteDialog.current?.close();
        router.refresh();
      } else setPromoteError(res.message);
    });
  }

  function removeLog(logId: string) {
    setError(null);
    start(async () => {
      const res = await deleteSingLogAction(song.id, logId);
      if (res.status === "ok") {
        setSing(res.state);
        router.refresh();
      } else setError(res.message);
    });
  }

  function confirmDelete() {
    start(async () => {
      const res = await deleteSongAction(song.id);
      setConfirmOpen(false);
      if (res.status === "ok") {
        router.refresh();
        onDeleted();
      } else {
        setError(res.message);
      }
    });
  }

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  if (editing) {
    return (
      <form
        className={styles.root}
        onSubmit={(e) => {
          e.preventDefault();
          saveEdit();
        }}
      >
        <h2 className={form.sectionTitle}>曲を編集</h2>
        <label className={form.label} htmlFor={`t-${song.id}`}>
          曲名
        </label>
        <input
          id={`t-${song.id}`}
          className={form.input}
          value={title}
          maxLength={200}
          required
          onChange={(e) => setTitle(e.target.value)}
        />
        <label className={form.label} htmlFor={`a-${song.id}`}>
          アーティスト
        </label>
        <input
          id={`a-${song.id}`}
          className={form.input}
          value={artist}
          maxLength={200}
          required
          onChange={(e) => setArtist(e.target.value)}
        />

        <div className={styles.keyRow}>
          <span className={form.label}>キー</span>
          <KeyStepper value={songKey} onChange={setSongKey} />
        </div>

        <TagPicker
          groups={groups}
          tags={allTags}
          selectedIds={selected}
          newTags={newTags}
          onToggle={toggle}
          onSelect={(id) => setSelected((prev) => new Set(prev).add(id))}
          onAddNew={(t) => setNewTags((prev) => [...prev, t])}
          onRemoveNew={(name) => setNewTags((prev) => prev.filter((t) => t.name !== name))}
        />

        <label className={form.label} htmlFor={`m-${song.id}`}>
          メモ
        </label>
        <textarea
          id={`m-${song.id}`}
          className={form.textarea}
          rows={4}
          maxLength={2000}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="サビ前で息継ぎ、など"
        />

        <FieldInputs
          fields={shownFields}
          values={fieldValues}
          onChange={(id, v) => setFieldValues((prev) => ({ ...prev, [id]: v }))}
        />

        <details className={styles.linkEdit}>
          <summary>曲のリンク</summary>
          <div className={styles.linkEditBody}>
            <label className={form.label} htmlFor={`u-${song.id}`}>
              曲のリンク（URL）
            </label>
            <input
              id={`u-${song.id}`}
              className={form.input}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://open.spotify.com/track/…"
            />
            <p className={form.hint}>
              {supportedServicesText()} の曲のURL。空にすると Apple Music のリンクに戻ります
            </p>
          </div>
        </details>

        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.buttons}>
          <button
            type="submit"
            className={styles.primary}
            disabled={pending || !title.trim() || !artist.trim()}
          >
            {pending ? "保存中…" : "保存"}
          </button>
          <button
            type="button"
            className={styles.secondary}
            disabled={pending}
            onClick={() => setEditing(false)}
          >
            キャンセル
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <span className={styles.pill}>SET LIST</span>
        {artwork && (
          <div className={styles.artwork}>
            {/* 画像を自分のサーバーに複製しないよう、next/image の最適化を通さず Apple の URL を直接読む。
                切り抜きや重ね書きはしない */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className={styles.jacket}
              src={artwork.src}
              alt="ジャケット画像"
              width={144}
              height={144}
              referrerPolicy="no-referrer"
              onError={() => setArtworkFailed(true)}
            />
            {/* Apple 配布のバッジをそのまま使う（色・形を変えない）。画像のすぐ下に置き、画像より小さくする */}
            <a
              className={styles.badge}
              href={artwork.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/badges/listen-on-apple-music-ja.svg"
                alt="Apple Musicで聴く"
                width={119}
                height={34}
              />
            </a>
          </div>
        )}
        <h1 className={styles.title}>{song.title}</h1>
        <Link
          href={artistHref(song.artist)}
          className={styles.artist}
          aria-label={`${song.artist}の曲を一覧で見る`}
        >
          {song.artist}
        </Link>
        {song.tags.length > 0 && (
          <ul className={styles.tags} aria-label="タグ">
            {song.tags.map((t) => (
              <li key={t.id}>#{t.name}</li>
            ))}
          </ul>
        )}
      </div>

      <dl className={styles.stats}>
        <div>
          <dt>キー</dt>
          <dd>{song.songKey === null ? "—" : formatKey(song.songKey)}</dd>
        </div>
        <div>
          <dt>歌った回数</dt>
          <dd>{sing.sungCount}回</dd>
        </div>
        <div>
          <dt>最後に歌った日</dt>
          <dd className={styles.date}>{sing.lastSungAt ? formatDateJa(sing.lastSungAt) : "—"}</dd>
        </div>
      </dl>

      {shownFields.some((f) => formatFieldValue(f, song.fields[f.id]) !== "") && (
        <dl className={styles.fieldList} aria-label="項目">
          {shownFields.map((f) => {
            const text = formatFieldValue(f, song.fields[f.id]);
            return text ? (
              <div key={f.id}>
                <dt>{f.name}</dt>
                <dd>{text}</dd>
              </div>
            ) : null;
          })}
        </dl>
      )}

      {song.memo && (
        <section className={styles.memo}>
          <h2>メモ</h2>
          <p>{song.memo}</p>
        </section>
      )}

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <div className={styles.actions}>
        {!singOpen ? (
          <button type="button" className={styles.primary} onClick={() => setSingOpen(true)}>
            今日歌った！を記録
          </button>
        ) : (
          <form
            className={styles.singForm}
            onSubmit={(e) => {
              e.preventDefault();
              recordSing();
            }}
          >
            <h2 className={form.sectionTitle}>歌唱記録</h2>
            <label className={form.label} htmlFor={`d-${song.id}`}>
              歌った日
            </label>
            <input
              id={`d-${song.id}`}
              type="date"
              className={form.input}
              value={sungAt}
              max={today}
              required
              onChange={(e) => setSungAt(e.target.value)}
            />

            <fieldset className={styles.ease}>
              <legend className={form.label}>歌いやすさ（任意）</legend>
              <div className={styles.easeButtons}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={form.chip}
                    aria-pressed={ease === n}
                    aria-label={`${n}（${EASE_LABELS[n - 1]}）`}
                    onClick={() => setEase(ease === n ? null : n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <span className={form.hint}>1 余裕 ← → 5 辛かった</span>
            </fieldset>

            <label className={form.label} htmlFor={`n-${song.id}`}>
              ひとことメモ（任意）
            </label>
            <input
              id={`n-${song.id}`}
              className={form.input}
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
              placeholder="高音が出づらかった、など"
            />

            <div className={styles.buttons}>
              <button type="submit" className={styles.primary} disabled={pending}>
                {pending ? "記録中…" : "記録する"}
              </button>
              <button
                type="button"
                className={styles.secondary}
                disabled={pending}
                onClick={() => setSingOpen(false)}
              >
                キャンセル
              </button>
            </div>
          </form>
        )}

        <button type="button" className={styles.secondary} onClick={startEdit}>
          編集
        </button>
        <button type="button" className={styles.secondary} onClick={() => setSetlistOpen(true)}>
          セットリストに追加
        </button>
        {textLink && (
          <a
            className={styles.secondary}
            href={textLink.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {textLink.label}
          </a>
        )}
      </div>

      <section className={styles.history} aria-labelledby={`h-${song.id}`}>
        <h2 id={`h-${song.id}`}>歌唱記録</h2>
        {sing.logs.length === 0 ? (
          <p className={form.hint}>まだ記録がありません。</p>
        ) : (
          <ul>
            {sing.logs.map((l) => (
              <li key={l.id}>
                <div>
                  <strong>{formatDateJa(l.sungAt)}</strong>
                  {l.ease && <span className={styles.easeBadge}>歌いやすさ {l.ease}</span>}
                  {l.note && <p>{l.note}</p>}
                </div>
                <button
                  type="button"
                  className={styles.link}
                  disabled={pending}
                  onClick={() => removeLog(l.id)}
                  aria-label={`${formatDateJa(l.sungAt)}の記録を削除`}
                >
                  削除
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button type="button" className={styles.danger} onClick={() => setConfirmOpen(true)}>
        この曲を削除
      </button>

      <AddToSetlistDialog
        open={setlistOpen}
        songs={[{ id: song.id, lastSungAt: sing.lastSungAt }]}
        today={today}
        onClose={() => setSetlistOpen(false)}
      />

      <ConfirmDialog
        open={confirmOpen}
        title="この曲を削除しますか？"
        description={`「${song.title}」と、その歌唱記録・タグの紐づけがすべて消えます。元に戻せません。`}
        confirmLabel="削除する"
        pending={pending}
        pendingLabel="削除中…"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />

      {promote && (
        <dialog
          ref={promoteDialog}
          className={`${styles.dialog} ${styles.promote}`}
          aria-labelledby={`pt-${song.id}`}
          onClose={() => setPromote(null)}
          onClick={(e) => {
            // 背景のタップで閉じる（中身は .promoteBody に入れて、余白のタップでは閉じない）
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
        >
          <div className={styles.promoteBody}>
            <h2 id={`pt-${song.id}`}>歌えるようになりましたか？</h2>
            <p>
              {promote.remove.map((t) => `#${t.name}`).join("・")} を外して、#{SINGABLE_TAG}{" "}
              を付けます
            </p>
            {promoteError && (
              <p role="alert" className={styles.error}>
                {promoteError}
              </p>
            )}
            <div className={styles.buttons}>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => promoteDialog.current?.close()}
              >
                まだ練習中のまま
              </button>
              <button
                type="button"
                className={styles.primary}
                disabled={promoting}
                onClick={promoteToSingable}
              >
                {promoting ? "変更中…" : `${SINGABLE_TAG}に変える`}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
