import { describe, expect, it } from "vitest";
import { analyzeEaseFlow, easeLabel } from "./ease-flow";

const item = (itemId: string, lastEase: number | null) => ({
  itemId,
  title: `曲${itemId}`,
  lastEase,
});

describe("easeLabel", () => {
  it("1〜5 を対応するラベルにし、範囲外や null は null", () => {
    expect(easeLabel(1)).toBe("余裕");
    expect(easeLabel(3)).toBe("ふつう");
    expect(easeLabel(5)).toBe("辛かった");
    expect(easeLabel(null)).toBeNull();
    expect(easeLabel(0)).toBeNull();
    expect(easeLabel(6)).toBeNull();
  });
});

describe("analyzeEaseFlow", () => {
  it("0曲・記録1曲以下は insufficient を返す", () => {
    expect(analyzeEaseFlow([])).toMatchObject({
      totalCount: 0,
      recordedCount: 0,
      trend: "insufficient",
      openerHint: null,
    });
    expect(analyzeEaseFlow([item("1", 2), item("2", null)])).toMatchObject({
      totalCount: 2,
      recordedCount: 1,
      trend: "insufficient",
    });
  });

  it("前半が余裕で後半が難しめなら rising", () => {
    const flow = analyzeEaseFlow([
      item("1", 1),
      item("2", 2),
      item("3", null),
      item("4", 4),
      item("5", 5),
    ]);
    expect(flow.trend).toBe("rising");
    expect(flow.recordedCount).toBe(4);
    expect(flow.openerHint).toBeNull();
  });

  it("前半が難しめで後半が軽めなら falling、1曲目が4以上ならヒントも出る", () => {
    const flow = analyzeEaseFlow([item("1", 5), item("2", 4), item("3", 2), item("4", 1)]);
    expect(flow.trend).toBe("falling");
    expect(flow.openerHint).toContain("1曲目");
  });

  it("前後半の差が小さければ steady、範囲外の値は null 扱い", () => {
    const flow = analyzeEaseFlow([item("1", 3), item("2", 99), item("3", 3)]);
    expect(flow.trend).toBe("steady");
    expect(flow.points[1].ease).toBeNull();
  });
});
