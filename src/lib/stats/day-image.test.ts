// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawDayImage, fitText, IMAGE_HEIGHT, IMAGE_WIDTH, renderDayImage } from "./day-image";
import { summarizeDay, type DayRow } from "./day-summary";

/** 描いた文字と位置を記録する Canvas の偽物。文字幅は「文字数 × フォントサイズ」とみなす */
function fakeCtx() {
  const texts: { text: string; x: number; y: number; right: number }[] = [];
  const size = () => Number(/(\d+)px/.exec(ctx.font)?.[1] ?? 10);
  const noop = vi.fn();
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "",
    measureText: (t: string) => ({ width: Array.from(t).length * size() }),
    fillText: (text: string, x: number, y: number) =>
      texts.push({
        text,
        x,
        y,
        right: ctx.textAlign === "left" ? x + Array.from(text).length * size() : x,
      }),
    drawImage: vi.fn(),
    fillRect: noop,
    beginPath: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    setLineDash: noop,
    moveTo: noop,
    lineTo: noop,
    save: noop,
    restore: noop,
    clip: noop,
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, drawImage: ctx.drawImage };
}

const rows = (n: number, over: Partial<DayRow> = {}): DayRow[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${i}`,
    title: `曲${i}`,
    artist: `歌手${i}`,
    day: [{ ease: 2 }],
    prev: [{ sung_at: "2027-01-01" }],
    ...over,
  }));
const fonts = { body: "sans-serif", hand: "cursive" };

function draw(r: DayRow[], showEase = true, icon: CanvasImageSource | null = null) {
  const f = fakeCtx();
  drawDayImage(f.ctx, summarizeDay("2027-01-02", r), { showEase, fonts, icon });
  return { ...f, all: f.texts.map((t) => t.text) };
}

describe("fitText", () => {
  const ctx = { measureText: (t: string) => ({ width: Array.from(t).length }) as TextMetrics };
  it("収まればそのまま、はみ出す分は「…」。絵文字の途中では切らない", () => {
    expect(fitText(ctx, "夜に駆ける", 5)).toBe("夜に駆ける");
    expect(fitText(ctx, "夜に駆ける", 4)).toBe("夜に駆…");
    expect(fitText(ctx, "🎤🎤🎤", 2)).toBe("🎤…");
  });
});

describe("drawDayImage", () => {
  it("日付・数字・歌いやすさ・曲を描き、初めての曲と2回以上の曲に印を付ける", () => {
    const { all } = draw([
      ...rows(1),
      ...rows(1, { title: "新曲", day: [{ ease: 1 }, { ease: 5 }], prev: [] }),
    ]);
    expect(all).toEqual(expect.arrayContaining(["2027年1月2日（土）", "SET LIST", "Setlistic"]));
    expect(all).toEqual(expect.arrayContaining(["曲0", "新曲", "初", "×2", "余裕", "辛かった"]));
  });

  it("歌いやすさを載せない・記録がないときは、内訳を描かない", () => {
    expect(draw(rows(2), false).all).not.toContain("歌いやすさ");
    expect(draw(rows(2, { day: [{ ease: null }] })).all).not.toContain("歌いやすさ");
  });

  it("2曲以上のアーティストがいれば曲数付きの順位、いなければ名前だけ", () => {
    const ranked = draw(rows(3, { artist: "YOASOBI" })).all;
    expect(ranked).toEqual(expect.arrayContaining(["よく歌ったアーティスト", "3曲"]));
    expect(draw(rows(3)).all).toContain("歌ったアーティスト");
  });

  it("久しぶりの曲は、長い曲名を切っても日数が残る", () => {
    const { texts } = draw(rows(1, { title: "長".repeat(80), prev: [{ sung_at: "2026-01-02" }] }));
    const tail = texts.find((t) => t.text === "」は365日ぶり！")!;
    expect(tail.right).toBeLessThanOrEqual(IMAGE_WIDTH - 92);
  });

  it.each([1, 8, 9, 21, 22, 23, 60])("%i曲でも、文字が画像の枠からはみ出さない", (n) => {
    const { texts, all } = draw(
      rows(n, {
        title: "とても長い曲名".repeat(9),
        artist: "とても長い名前".repeat(9),
        day: [{ ease: 1 }, { ease: 2 }],
        prev: [],
      }),
    );
    for (const t of texts) {
      expect(t.right, t.text).toBeLessThanOrEqual(IMAGE_WIDTH - 40);
      expect(t.y, t.text).toBeLessThanOrEqual(IMAGE_HEIGHT - 40);
    }
    // 描いた曲（「×2」の数）と「ほか n曲」を足すと、全曲になる
    const more = all.find((t) => t.startsWith("ほか"));
    const rest = more ? Number(/\d+/.exec(more)![0]) : 0;
    expect(all.filter((t) => t === "×2").length + rest).toBe(n);
  });

  it("アイコンがあれば描く", () => {
    expect(draw(rows(1), true, {} as CanvasImageSource).drawImage).toHaveBeenCalledOnce();
    expect(draw(rows(1)).drawImage).not.toHaveBeenCalled();
  });
});

describe("renderDayImage", () => {
  const day = summarizeDay("2027-01-02", rows(1));
  const load = vi.fn();
  let iconOk = true;
  let blob: Blob | null;

  beforeEach(() => {
    iconOk = true;
    blob = new Blob(["png"], { type: "image/png" });
    load.mockReset().mockResolvedValue([]);
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { load, ready: Promise.resolve() },
    });
    vi.stubGlobal(
      "Image",
      class {
        onload?: () => void;
        onerror?: () => void;
        set src(_: string) {
          queueMicrotask(() => (iconOk ? this.onload?.() : this.onerror?.()));
        }
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => fakeCtx().ctx) as never,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) => cb(blob));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("style");
  });

  it("画像で使う文字のフォントを読んでから PNG にする", async () => {
    document.documentElement.style.setProperty("--font-zen-kaku", "Zen");
    await expect(renderDayImage(day, true)).resolves.toBe(blob);
    expect(load).toHaveBeenCalledWith(
      "700 24px Zen, sans-serif",
      expect.stringContaining("曲0歌手0"),
    );
  });

  it("フォントやアイコンが読めなくても作る", async () => {
    iconOk = false;
    load.mockRejectedValue(new Error("network"));
    await expect(renderDayImage(day, true)).resolves.toBe(blob);
  });

  it("Canvas が使えない・PNG にできないときは失敗にする", async () => {
    blob = null;
    await expect(renderDayImage(day, true)).rejects.toThrow("画像を作れませんでした");
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await expect(renderDayImage(day, true)).rejects.toThrow("Canvas");
  });
});
