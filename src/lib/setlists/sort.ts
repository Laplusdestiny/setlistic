import type { SetlistSummary } from "./types";

export const SETLIST_SORT_KEYS = ["planned", "created", "name"] as const;

export type SetlistSortKey = (typeof SETLIST_SORT_KEYS)[number];

export const SETLIST_SORT_LABELS: Record<SetlistSortKey, string> = {
  planned: "予定日順",
  created: "最近作った順",
  name: "名前順",
};

const byCreated = (a: SetlistSummary, b: SetlistSummary) => b.createdAt.localeCompare(a.createdAt);

/** 次に歌うものを上に：今日以降を近い順 → 過ぎた予定を新しい順 → 予定日なし */
function byPlanned(a: SetlistSummary, b: SetlistSummary, today: string): number {
  const rank = (s: SetlistSummary) => (!s.plannedDate ? 2 : s.plannedDate >= today ? 0 : 1);
  const group = rank(a);
  if (group !== rank(b)) return group - rank(b);
  const diff = (a.plannedDate ?? "").localeCompare(b.plannedDate ?? "");
  return group === 1 ? -diff : diff;
}

/** セットリストの一覧を並べる。順番が決まらないものは最近作った順。today は日本時間の今日 */
export function sortSetlists(
  list: readonly SetlistSummary[],
  key: SetlistSortKey,
  today: string,
): SetlistSummary[] {
  return [...list].sort((a, b) => {
    const diff =
      key === "planned"
        ? byPlanned(a, b, today)
        : key === "name"
          ? a.name.localeCompare(b.name, "ja", { numeric: true })
          : 0;
    return diff || byCreated(a, b);
  });
}
