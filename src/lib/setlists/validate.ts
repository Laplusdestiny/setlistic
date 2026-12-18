import { isValidDate } from "../format";
import { UUID_PATTERN } from "../songs/validate";

export const SETLIST_NAME_MAX = 80;
export const SETLIST_MEMO_MAX = 500;
export const SETLIST_ITEMS_MAX = 200;

export type SetlistInput = {
  name: string;
  memo: string | null;
  plannedDate: string | null;
};

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** セットリストの名前・メモ・予定日を検証する */
export function validateSetlistInput(raw: unknown): Result<SetlistInput> {
  if (typeof raw !== "object" || raw === null)
    return { ok: false, error: "リクエストが正しくありません" };
  const r = raw as Record<string, unknown>;

  const name = typeof r.name === "string" ? r.name.trim() : "";
  if (!name) return { ok: false, error: "セットリスト名を入力してください" };
  if (name.length > SETLIST_NAME_MAX)
    return { ok: false, error: `セットリスト名は${SETLIST_NAME_MAX}文字以内にしてください` };

  const rawMemo = typeof r.memo === "string" ? r.memo.trim() : "";
  if (rawMemo.length > SETLIST_MEMO_MAX)
    return { ok: false, error: `メモは${SETLIST_MEMO_MAX}文字以内にしてください` };

  let plannedDate: string | null = null;
  if (r.plannedDate !== undefined && r.plannedDate !== null && r.plannedDate !== "") {
    if (!isValidDate(r.plannedDate)) return { ok: false, error: "日付が正しくありません" };
    plannedDate = r.plannedDate;
  }

  return { ok: true, value: { name, memo: rawMemo || null, plannedDate } };
}

/** UUID 配列（曲ID や アイテムID）を検証し、順序を保って重複を除く */
export function validateUuidList(raw: unknown, max = SETLIST_ITEMS_MAX): Result<string[]> {
  if (!Array.isArray(raw)) return { ok: false, error: "曲の指定が正しくありません" };
  if (raw.length > max) return { ok: false, error: `一度に指定できるのは${max}曲までです` };
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || !UUID_PATTERN.test(id))
      return { ok: false, error: "IDの形式が正しくありません" };
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return { ok: true, value: out };
}
