import { describe, expect, it } from "vitest";
import {
  SETLIST_ITEMS_MAX,
  SETLIST_MEMO_MAX,
  SETLIST_NAME_MAX,
  validateSetlistInput,
  validateUuidList,
} from "./validate";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

describe("validateSetlistInput", () => {
  it("正常な入力をトリムして返す", () => {
    expect(
      validateSetlistInput({
        name: " 週末のヒトカラ ",
        memo: " 声出しから ",
        plannedDate: "2026-12-20",
      }),
    ).toEqual({
      ok: true,
      value: { name: "週末のヒトカラ", memo: "声出しから", plannedDate: "2026-12-20" },
    });
  });

  it("メモと予定日は省略・空文字なら null になる", () => {
    expect(validateSetlistInput({ name: "練習用", memo: "  ", plannedDate: "" })).toEqual({
      ok: true,
      value: { name: "練習用", memo: null, plannedDate: null },
    });
  });

  it("オブジェクトでない・名前空・文字数超過・不正日付を拒否する", () => {
    expect(validateSetlistInput(null).ok).toBe(false);
    expect(validateSetlistInput({ name: 123 }).ok).toBe(false);
    expect(validateSetlistInput({ name: "   " }).ok).toBe(false);
    expect(validateSetlistInput({ name: "あ".repeat(SETLIST_NAME_MAX + 1) }).ok).toBe(false);
    expect(validateSetlistInput({ name: "ok", memo: "あ".repeat(SETLIST_MEMO_MAX + 1) }).ok).toBe(
      false,
    );
    expect(validateSetlistInput({ name: "ok", plannedDate: "2026-02-30" }).ok).toBe(false);
  });
});

describe("validateUuidList", () => {
  it("順序を保って重複を除く", () => {
    expect(validateUuidList([U1, U2, U1])).toEqual({ ok: true, value: [U1, U2] });
  });

  it("配列でない・不正UUID・上限超過を拒否する", () => {
    expect(validateUuidList("x").ok).toBe(false);
    expect(validateUuidList(["not-uuid"]).ok).toBe(false);
    expect(validateUuidList(Array.from({ length: SETLIST_ITEMS_MAX + 1 }, () => U1)).ok).toBe(
      false,
    );
  });
});
