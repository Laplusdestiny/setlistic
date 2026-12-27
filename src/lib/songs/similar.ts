import { coreTitle, norm } from "./match";

/**
 * 「同じ曲かもしれない」登録済みの曲を見つける純粋関数群（Issue #87）。
 * 曲IDは収録アルバムごとに違うので、曲名とアーティストで比べる。
 * 曲IDが同じ曲（登録できない＝duplicate）とは別に扱い、こちらは知らせるだけで登録は止めない
 */

type SongName = { title: string; artist: string };

/** 登録済みの曲のうち、同じ曲かもしれないもの（見分けるためのアルバムと長さを添える） */
export type SimilarSong = SongName & {
  id: string;
  album: string | null;
  durationMs: number | null;
};

/**
 * 曲名とアーティストの両方が同じか。全角半角・大文字小文字・記号・空白の違いと、feat. 以降は無視する。
 * Live・Remix などは曲名に書かれていれば別の曲になる
 */
export function sameSongName(a: SongName, b: SongName): boolean {
  const title = norm(coreTitle(a.title));
  const artist = norm(a.artist);
  return (
    title !== "" && artist !== "" && title === norm(coreTitle(b.title)) && artist === norm(b.artist)
  );
}

export function findSimilar(song: SongName, registered: SimilarSong[]): SimilarSong[] {
  return registered
    .filter((r) => sameSongName(song, r))
    .map(({ id, title, artist, album, durationMs }) => ({ id, title, artist, album, durationMs }));
}

/** 長さの差（別バージョンを見分ける手がかり）。どちらかの長さが分からなければ null */
export function durationDiffText(
  draftMs: number | null,
  registeredMs: number | null,
): string | null {
  if (draftMs == null || registeredMs == null) return null;
  const diff = Math.round((registeredMs - draftMs) / 1000);
  const sec = Math.abs(diff);
  if (sec <= 1) return "長さはほぼ同じ";
  const min = Math.floor(sec / 60);
  const text = `${min ? `${min}分` : ""}${sec % 60 ? `${sec % 60}秒` : ""}`;
  return `登録する曲より${text}${diff > 0 ? "長い" : "短い"}`;
}
