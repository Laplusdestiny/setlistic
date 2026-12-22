import { describe, expect, it } from "vitest";
import { sortSetlists } from "./sort";
import type { SetlistSummary } from "./types";

const TODAY = "2026-12-22";
const sl = (name: string, plannedDate: string | null, createdAt = "2026-12-01T00:00:00Z") =>
  ({ id: name, name, plannedDate, createdAt }) as SetlistSummary;
const names = (list: SetlistSummary[]) => list.map((x) => x.name);

describe("sortSetlists", () => {
  it("予定日順：今日以降を近い順、過ぎた予定を新しい順、予定日なしを最後に並べる", () => {
    const list = [
      sl("予定なし", null),
      sl("先月", "2026-11-20"),
      sl("年始", "2027-01-03"),
      sl("昨日", "2026-12-21"),
      sl("今日", TODAY),
      sl("忘年会", "2026-12-28"),
    ];
    expect(names(sortSetlists(list, "planned", TODAY))).toEqual([
      "今日",
      "忘年会",
      "年始",
      "昨日",
      "先月",
      "予定なし",
    ]);
  });

  it("予定日順：同じ日・予定日なしどうしは、最近作った順", () => {
    const list = [
      sl("昼の部", "2026-12-28", "2026-12-01T00:00:00Z"),
      sl("案1", null, "2026-12-02T00:00:00Z"),
      sl("夜の部", "2026-12-28", "2026-12-05T00:00:00Z"),
      sl("案2", null, "2026-12-06T00:00:00Z"),
    ];
    expect(names(sortSetlists(list, "planned", TODAY))).toEqual(["夜の部", "昼の部", "案2", "案1"]);
  });

  it("最近作った順・名前順（数字は大きさで比べる）", () => {
    const list = [
      sl("第10回", null, "2026-12-03T00:00:00Z"),
      sl("第2回", null, "2026-12-01T00:00:00Z"),
      sl("あさ", null, "2026-12-02T00:00:00Z"),
    ];
    expect(names(sortSetlists(list, "created", TODAY))).toEqual(["第10回", "あさ", "第2回"]);
    expect(names(sortSetlists(list, "name", TODAY))).toEqual(["あさ", "第2回", "第10回"]);
  });

  it("元の配列は書き換えない", () => {
    const list = [sl("予定なし", null), sl("今日", TODAY)];
    sortSetlists(list, "planned", TODAY);
    expect(names(list)).toEqual(["予定なし", "今日"]);
  });
});
