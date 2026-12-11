"use client";

import { useEffect, useState } from "react";
import { loadArtworkUrlAction, loadSingStateAction } from "@/app/(app)/songs/actions";
import type { CustomField } from "@/lib/custom-fields";
import type { SingState, SongRow } from "@/lib/songs/queries";
import type { GroupOption, TagOption } from "@/lib/tags/types";
import { SongDetail } from "./SongDetail";
import styles from "./song-panel.module.css";

type Props = {
  song: SongRow;
  groups: GroupOption[];
  allTags: TagOption[];
  fields: CustomField[];
  today: string;
  onDeleted: () => void;
};

/** PC の右パネル。選んだ曲の歌唱記録だけをここで読み込み、画面遷移はしない */
export function SongPanel(props: Props) {
  // 曲が変わったら key で作り直す（読み込み状態もリセットされる）
  return <Loaded key={props.song.id} {...props} />;
}

function Loaded({ song, groups, allTags, fields, today, onDeleted }: Props) {
  const [sing, setSing] = useState<SingState | null>(null);
  const [artworkUrl, setArtworkUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    // ジャケット画像は飾りなので、読めなくても詳細は出す
    Promise.all([loadSingStateAction(song.id), loadArtworkUrlAction(song.id).catch(() => null)])
      .then(([s, art]) => {
        if (!alive) return;
        if (s) {
          setArtworkUrl(art);
          setSing(s);
        } else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [song.id]);

  if (failed)
    return (
      <p role="alert" className={styles.error}>
        曲の記録を読み込めませんでした。
      </p>
    );
  if (!sing) return <div aria-busy="true" className={styles.loading} />;

  return (
    <SongDetail
      song={song}
      artworkUrl={artworkUrl}
      groups={groups}
      allTags={allTags}
      fields={fields}
      initialSing={sing}
      today={today}
      onDeleted={onDeleted}
    />
  );
}
