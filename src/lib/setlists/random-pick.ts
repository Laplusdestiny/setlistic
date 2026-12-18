/**
 * 候補曲リストからランダムに count 曲を選ぶ（今日すでに歌った曲を除く）。
 * Fisher-Yates で偏りなくシャッフルして先頭から返す。
 */
export function pickRandomSongIds(
  songs: readonly { id: string; lastSungAt: string | null }[],
  count: number,
  today: string,
  opts?: { excludeSungToday?: boolean; rng?: () => number },
): string[] {
  const exclude = opts?.excludeSungToday ?? true;
  const rng = opts?.rng ?? Math.random;
  const pool = (exclude ? songs.filter((s) => s.lastSungAt !== today) : [...songs]).map(
    (s) => s.id,
  );
  const limit = Math.max(0, Math.min(Math.floor(count), pool.length));
  for (let i = 0; i < limit; i++) {
    const j = i + Math.floor(rng() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, limit);
}
