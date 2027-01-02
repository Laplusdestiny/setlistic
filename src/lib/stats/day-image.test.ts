// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMMENT_MAX,
  drawDayImage,
  fitText,
  IMAGE_HEIGHT,
  IMAGE_WIDTH,
  planDayImage,
  renderDayImage,
  wrapText,
} from "./day-image";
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
    genre: null,
    duration_ms: null,
    tags: [],
    day: [{ ease: 2 }],
    prev: [{ sung_at: "2027-01-01" }],
    ...over,
  }));
const fonts = { body: "sans-serif", hand: "cursive" };

function draw(
  r: DayRow[],
  showEase = true,
  icon: CanvasImageSource | null = null,
  comment = "",
  showFirst = true,
) {
  const f = fakeCtx();
  const day = summarizeDay("2027-01-02", r);
  const opts = { showEase, showFirst, comment, fonts, icon };
  const plan = planDayImage(f.ctx, day, opts);
  drawDayImage(f.ctx, day, opts, plan);
  return { ...f, height: plan.height, all: f.texts.map((t) => t.text) };
}

describe("fitText", () => {
  const ctx = { measureText: (t: string) => ({ width: Array.from(t).length }) as TextMetrics };
  it("収まればそのまま、はみ出す分は「…」。絵文字の途中では切らない", () => {
    expect(fitText(ctx, "夜に駆ける", 5)).toBe("夜に駆ける");
    expect(fitText(ctx, "夜に駆ける", 4)).toBe("夜に駆…");
    expect(fitText(ctx, "🎤🎤🎤", 2)).toBe("🎤…");
    expect(fitText(ctx, "👨‍👩‍👧👨‍👩‍👧", 8)).toBe("👨‍👩‍👧…"); // 1つが5文字分の、組み合わせの絵文字
  });
});

describe("wrapText", () => {
  const ctx = { measureText: (t: string) => ({ width: Array.from(t).length }) as TextMetrics };
  it("幅で折り返し、行数を超える分は「…」で切る", () => {
    expect(wrapText(ctx, "", 4, 2)).toEqual([]);
    expect(wrapText(ctx, "楽しい", 4, 2)).toEqual(["楽しい"]);
    expect(wrapText(ctx, "とても楽しい", 4, 2)).toEqual(["とても楽", "しい"]);
    expect(wrapText(ctx, "とても楽しい一日だった", 4, 2)).toEqual(["とても楽", "しい一…"]);
    expect(wrapText(ctx, "楽👨‍👩‍👧", 5, 2)).toEqual(["楽", "👨‍👩‍👧"]);
  });
});

describe("drawDayImage", () => {
  it("一言は、あるときだけ枠を出し、その下を枠の分だけずらす", () => {
    const at = (c: string) => {
      const d = draw(rows(1), true, null, c);
      return { ...d, songs: d.texts.find((t) => t.text === "歌った曲")!.y };
    };
    const without = at("  ");
    const withComment = at("最高だった");
    expect(without.all).not.toContain("  ");
    expect(withComment.all).toContain("最高だった");
    expect(withComment.songs - without.songs).toBe(90);
    expect(at("あ".repeat(COMMENT_MAX)).songs - without.songs).toBe(132); // 2行
  });

  it("ジャンルとタグの内訳は、入りきらない分を「ほか n」にまとめる。なければ出さない", () => {
    const tags = Array.from({ length: 12 }, (_, i) => ({
      tag: { name: `タグの名前${i}`, group: null },
    }));
    const { all } = draw(rows(2, { genre: "ロック", tags }));
    expect(all).toEqual(expect.arrayContaining(["ジャンル", "ロック 2", "タグ", "タグの名前0 2"]));
    const shown = all.filter((t) => t.startsWith("タグの名前")).length;
    expect(all).toContain(`ほか ${12 - shown}`);
    const none = draw(rows(2)).all;
    expect(none).not.toContain("ジャンル");
    expect(none).not.toContain("タグ");
  });

  it("合計時間は「時間・分」で出す。長さの分からない曲があっても曲数は書かず、1曲も分からなければ出さない", () => {
    const min = (n: number) => ({ duration_ms: n * 60_000 });
    const long = draw(rows(3, min(29))).all;
    expect(long.slice(long.indexOf("合計時間"), long.indexOf("合計時間") + 5)).toEqual([
      "合計時間",
      "1",
      "時間",
      "27",
      "分",
    ]);
    const some = draw([...rows(2, min(5)), ...rows(1)]).all;
    expect(some).toContain("合計時間");
    expect(some.some((t) => t.includes("曲の合計時間"))).toBe(false);
    expect(some).not.toContain("時間");
    expect(draw(rows(2)).all.some((t) => t.includes("合計時間"))).toBe(false);
  });

  it("日付・数字・歌いやすさ・曲を描き、初めての曲と2回以上の曲に印を付ける", () => {
    const { all } = draw([
      ...rows(1),
      ...rows(1, { title: "新曲", day: [{ ease: 1 }, { ease: 5 }], prev: [] }),
    ]);
    expect(all).toEqual(expect.arrayContaining(["2027年1月2日（土）", "SET LIST", "Setlistic"]));
    expect(all).toEqual(expect.arrayContaining(["曲0", "新曲", "初", "×2", "余裕", "辛かった"]));
  });

  it("「初」を載せないときは、印も「初めて歌った曲」の数も描かない。「×2」は残す", () => {
    const r = rows(1, { day: [{ ease: 1 }, { ease: 5 }], prev: [] });
    expect(draw(r).all).toEqual(expect.arrayContaining(["初", "初めて歌った曲", "×2"]));
    const { all } = draw(r, true, null, "", false);
    expect(all).not.toContain("初");
    expect(all).not.toContain("初めて歌った曲");
    expect(all).toContain("×2");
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

  it.each([1, 8, 9, 21, 26, 27, 60])("%i曲でも、文字が画像の枠からはみ出さない", (n) => {
    const { texts, all, height } = draw(
      rows(n, {
        genre: "とても長いジャンル".repeat(9),
        tags: ["長いタグ".repeat(15), "次のタグ"].map((name) => ({ tag: { name, group: null } })),
        title: "とても長い曲名".repeat(9),
        artist: "とても長い名前".repeat(9),
        day: [{ ease: 1 }, { ease: 2 }],
        prev: [],
      }),
    );
    for (const t of texts) {
      expect(t.right, t.text).toBeLessThanOrEqual(IMAGE_WIDTH - 40);
      expect(t.y, t.text).toBeLessThanOrEqual(height - 40);
    }
    expect(height).toBeGreaterThanOrEqual(IMAGE_HEIGHT);
    expect(height).toBeLessThan(1600);
    // 描いた曲（「×2」の数）と「ほか n曲」を足すと、全曲になる
    const more = all.find((t) => /^ほか \d+曲$/.test(t));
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
    await expect(
      renderDayImage(day, { showEase: true, showFirst: true, comment: "" }),
    ).resolves.toBe(blob);
    expect(load).toHaveBeenCalledWith(
      "700 24px Zen, sans-serif",
      expect.stringContaining("曲0歌手0"),
    );
  });

  it("フォントやアイコンが読めなくても作る", async () => {
    iconOk = false;
    load.mockRejectedValue(new Error("network"));
    await expect(
      renderDayImage(day, { showEase: true, showFirst: true, comment: "" }),
    ).resolves.toBe(blob);
  });

  it("Canvas が使えない・PNG にできないときは失敗にする", async () => {
    blob = null;
    await expect(
      renderDayImage(day, { showEase: true, showFirst: true, comment: "" }),
    ).rejects.toThrow("画像を作れませんでした");
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await expect(
      renderDayImage(day, { showEase: true, showFirst: true, comment: "" }),
    ).rejects.toThrow("Canvas");
  });
});
