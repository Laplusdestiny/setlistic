// スマホでレパートリーから曲の画面を開いたとき、どの曲をどの一覧（検索・絞り込みの条件つきの URL）から
// 開いたかをタブごとに覚える。曲の画面の「戻る」と削除後の移動先に使う（Issue #51）。
// 曲 → アーティストの一覧 → 別の曲 と進んでから戻ってきても元の一覧へ戻れるよう、曲ごとに覚える（Issue #84）

const KEY = "setlistic:song-return";

/** 覚えておく曲の数。古いものから忘れる */
const MAX_ENTRIES = 20;

type Entry = { songId: string; href: string };

const SETLIST_PATH = /^\/setlists\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** レパートリーの URL（`/` か `/?…`）またはセットリスト詳細の URL だけを戻り先にする。ほかのパスや外部の URL は使わない */
export const isListHref = (href: string): boolean =>
  href === "/" || href.startsWith("/?") || SETLIST_PATH.test(href);

/** 新しい順の記録。壊れた値・使えない URL は捨てる */
function readEntries(): Entry[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v)
      ? v.filter(
          (e): e is Entry =>
            typeof e?.songId === "string" && typeof e.href === "string" && isListHref(e.href),
        )
      : [];
  } catch {
    return [];
  }
}

export function rememberSongReturn(songId: string, href: string): void {
  if (!isListHref(href)) return;
  const others = readEntries().filter((e) => e.songId !== songId);
  try {
    sessionStorage.setItem(
      KEY,
      JSON.stringify([{ songId, href }, ...others].slice(0, MAX_ENTRIES)),
    );
  } catch {
    // 使えない環境では覚えない（戻るはレパートリーに戻る）
  }
}

/** その曲をレパートリーから開いていれば、開いたときの一覧の URL。違えば null */
export function songReturnHref(songId: string): string | null {
  return readEntries().find((e) => e.songId === songId)?.href ?? null;
}
