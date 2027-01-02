import { EASE_LABELS } from "@/lib/setlists/ease-flow";
import { formatDayTitle, type DaySummary } from "./day-summary";

// カラオケ1日のまとめ画像。端末の Canvas で描く（サーバーで作らないので費用がかからず、
// 歌唱記録の画像がサーバーに残らない）。ジャケット画像は規約上の理由で載せない（docs/open-questions.md）

/** 4:5。X でも Instagram でも切られずに収まる縦長 */
export const IMAGE_WIDTH = 1080;
export const IMAGE_HEIGHT = 1350;

// globals.css のトークンと同じ色（Canvas では CSS 変数を使えない）
const BG = "#f5f2ea";
const PAPER = "#fffdf8";
const INK = "#1e1c18";
const MUTED = "#5e5a52";
const BORDER = "#d9d2c3";
const DASHED = "#cfc7b6";
const PRIMARY = "#2747a0";
const TAG_BG = "#e6eaf5";
const TAG_FG = "#23397a";

const LEFT = 92;
const RIGHT = IMAGE_WIDTH - LEFT;
const LIST_BOTTOM = 1284;
const MIN_ROW = 50;
const MAX_ROW = 92;
/** これを超えたら2列にする */
const ONE_COLUMN_MAX = 8;

export type DayImageOptions = {
  /** 歌いやすさの内訳を載せるか */
  showEase: boolean;
  fonts: { body: string; hand: string };
  icon?: CanvasImageSource | null;
};

type Ctx = CanvasRenderingContext2D;

/** 幅に収まらない文字列を「…」で切る。絵文字などの途中では切らない */
export function fitText(ctx: Pick<Ctx, "measureText">, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  const chars = Array.from(text);
  while (chars.length > 0 && ctx.measureText(`${chars.join("")}…`).width > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

export function drawDayImage(ctx: Ctx, day: DaySummary, opts: DayImageOptions): void {
  const { body, hand } = opts.fonts;

  /** 文字を書いて、書いた幅を返す */
  function text(
    s: string,
    x: number,
    y: number,
    o: {
      size: number;
      weight?: number;
      color?: string;
      family?: string;
      align?: CanvasTextAlign;
      max?: number;
    },
  ): number {
    ctx.font = `${o.weight ?? 500} ${o.size}px ${o.family ?? body}`;
    ctx.fillStyle = o.color ?? INK;
    ctx.textAlign = o.align ?? "left";
    const t = o.max === undefined ? s : fitText(ctx, s, o.max);
    ctx.fillText(t, x, y);
    return ctx.measureText(t).width;
  }

  function box(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number | number[],
    fill: string,
    line?: string,
  ) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function divider(y: number) {
    ctx.beginPath();
    ctx.setLineDash([8, 8]);
    ctx.moveTo(LEFT, y);
    ctx.lineTo(RIGHT, y);
    ctx.strokeStyle = DASHED;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
  box(40, 40, IMAGE_WIDTH - 80, IMAGE_HEIGHT - 80, 32, PAPER, BORDER);

  // 見出し
  text("SET LIST", LEFT, 122, { size: 34, weight: 600, family: hand, color: PRIMARY });
  text(formatDayTitle(day.date), LEFT, 190, { size: 54, weight: 700 });
  const brand = text("Setlistic", RIGHT, 122, { size: 30, weight: 700, align: "right" });
  if (opts.icon) {
    // 原本のアイコンは角丸なしなので、切り抜いて角を丸める
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(RIGHT - brand - 58, 88, 46, 46, 10);
    ctx.clip();
    ctx.drawImage(opts.icon, RIGHT - brand - 58, 88, 46, 46);
    ctx.restore();
  }

  // 数字
  const stats: [string, number, string][] = [
    ["歌った曲", day.songs.length, "曲"],
    ["アーティスト", day.artists.length, "組"],
    ["初めて歌った曲", day.firstTimes, "曲"],
  ];
  const gap = 20;
  const tile = (RIGHT - LEFT - gap * 2) / 3;
  stats.forEach(([name, value, unit], i) => {
    const x = LEFT + i * (tile + gap);
    box(x, 224, tile, 128, 20, BG);
    text(name, x + 24, 264, { size: 22, color: MUTED });
    const w = text(String(value), x + 24, 330, { size: 58, weight: 700 });
    text(unit, x + 24 + w + 6, 330, { size: 24, color: MUTED });
  });

  // 歌いやすさの内訳（左）と、よく歌ったアーティスト（右）
  const showEase = opts.showEase && day.ease.some((n) => n > 0);
  const artistX = showEase ? 620 : LEFT;
  if (showEase) {
    text("歌いやすさ", LEFT, 404, { size: 24, weight: 700 });
    const max = Math.max(...day.ease);
    const slot = (560 - LEFT) / day.ease.length;
    const base = 568;
    day.ease.forEach((n, i) => {
      const x = LEFT + slot * i;
      const mid = x + slot / 2;
      const h = (n / max) * 104;
      if (n > 0) {
        box(x + 14, base - h, slot - 28, h, [8, 8, 0, 0], PRIMARY);
        text(String(n), mid, base - h - 10, { size: 22, weight: 700, align: "center" });
      }
      text(EASE_LABELS[i], mid, base + 30, { size: 17, color: MUTED, align: "center" });
    });
    ctx.fillStyle = BORDER;
    ctx.fillRect(LEFT, base, 560 - LEFT, 2);
  }
  // 2曲以上歌ったアーティストがいなければ順位に意味がないので、名前だけ並べる
  const often = day.artists.filter((a) => a.songs > 1);
  const ranked = often.length > 0;
  const artists = (ranked ? often : day.artists).slice(0, 3);
  text(ranked ? "よく歌ったアーティスト" : "歌ったアーティスト", artistX, 404, {
    size: 24,
    weight: 700,
  });
  artists.forEach((a, i) => {
    const ay = 458 + i * 56;
    text(a.name, artistX, ay, { size: 26, max: RIGHT - artistX - 80 });
    if (ranked) text(`${a.songs}曲`, RIGHT, ay, { size: 24, weight: 700, align: "right" });
  });

  // 久しぶりに歌った曲
  let y = 626;
  if (day.comeback) {
    box(LEFT, y, RIGHT - LEFT, 56, 16, TAG_BG);
    const style = { size: 24, weight: 700, color: TAG_FG };
    // 曲名だけを切れるように、後ろの言葉の幅を先に測る
    const tail = `」は${day.comeback.days}日ぶり！`;
    ctx.font = `${style.weight} ${style.size}px ${body}`;
    const max = RIGHT - LEFT - 48 - ctx.measureText(tail).width;
    const w = text(`「${day.comeback.title}`, LEFT + 24, y + 37, { ...style, max });
    text(tail, LEFT + 24 + w, y + 37, style);
    y += 76;
  }

  // 曲の一覧。曲数に合わせて列数と行の高さを決め、入りきらない分は「ほか n曲」にまとめる
  divider(y);
  const top = y + 12;
  const cols = day.songs.length <= ONE_COLUMN_MAX ? 1 : 2;
  const maxRows = Math.floor((LIST_BOTTOM - top) / MIN_ROW);
  const over = day.songs.length > maxRows * cols;
  const shown = over ? day.songs.slice(0, maxRows * cols - 1) : day.songs;
  const rows = over ? maxRows : Math.ceil(shown.length / cols);
  const rowH = Math.min(MAX_ROW, (LIST_BOTTOM - top) / Math.max(rows, 1));
  const colGap = 36;
  const colW = (RIGHT - LEFT - colGap * (cols - 1)) / cols;
  const titleSize = Math.min(34, Math.round(rowH * 0.43));
  const artistSize = Math.min(22, Math.round(rowH * 0.31));
  // 曲名とアーティスト名の間。行が低いときは詰めて、次の曲との区切りを優先する
  const lineGap = 2 + (rowH - MIN_ROW) * 0.2;
  const cell = (i: number) => ({
    x: LEFT + Math.floor(i / rows) * (colW + colGap),
    // 曲名とアーティスト名の2行を、行の上下の中央に置く
    y: top + (i % rows) * rowH + (rowH - titleSize - artistSize - lineGap) / 2 + titleSize * 0.88,
  });

  shown.forEach((s, i) => {
    const p = cell(i);
    const badges = [...(s.first ? ["初"] : []), ...(s.count > 1 ? [`×${s.count}`] : [])];
    const badge = titleSize * 1.5;
    const w = text(s.title, p.x, p.y, {
      size: titleSize,
      weight: 700,
      max: colW - badges.length * (badge + 8),
    });
    badges.forEach((b, j) => {
      const bx = p.x + w + 8 + j * (badge + 8);
      box(bx, p.y - titleSize * 0.92, badge, titleSize * 1.14, 8, TAG_BG);
      text(b, bx + badge / 2, p.y - titleSize * 0.12, {
        size: Math.round(titleSize * 0.68),
        weight: 700,
        color: TAG_FG,
        align: "center",
      });
    });
    text(s.artist, p.x, p.y + artistSize + lineGap, { size: artistSize, color: MUTED, max: colW });
  });
  if (over) {
    const p = cell(shown.length);
    text(`ほか ${day.songs.length - shown.length}曲`, p.x, p.y + artistSize / 2, {
      size: titleSize,
      weight: 700,
      color: MUTED,
    });
  }
}

function loadIcon(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    // アイコンが読めなくても、画像そのものは作る
    img.onerror = () => resolve(null);
    img.src = "/icon.svg";
  });
}

/**
 * まとめ画像を PNG で作る。Web フォントは文字の範囲ごとに分割配信されているので、
 * 画像で使う文字の分を先に読み込んでから描く（読み込み前に描くと端末のフォントになる）
 */
export async function renderDayImage(day: DaySummary, showEase: boolean): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const family = (name: string) => {
    const v = css.getPropertyValue(name).trim();
    return v ? `${v}, sans-serif` : "sans-serif";
  };
  const fonts = { body: family("--font-zen-kaku"), hand: family("--font-klee") };
  const used = [
    ...day.songs.flatMap((s) => [s.title, s.artist]),
    ...EASE_LABELS,
    formatDayTitle(day.date),
    "Setlistic 歌った曲数組初めてよくアーティスト歌いやすさ「」は日ぶり！ほか×…0123456789",
  ].join("");
  const [icon] = await Promise.all([
    loadIcon(),
    // フォントが読めないとき（電波が弱いなど）は、端末のフォントで描く
    Promise.allSettled([
      document.fonts.load(`500 24px ${fonts.body}`, used),
      document.fonts.load(`700 24px ${fonts.body}`, used),
      document.fonts.load(`600 24px ${fonts.hand}`, "SET LIST"),
    ])
      // next/font の予備フォント（local の Arial）がない端末では load がすぐ失敗するので、
      // 本来のフォントの読み込みが終わるまで待ち直す
      .then(() => document.fonts.ready),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = IMAGE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas を使えません");
  drawDayImage(ctx, day, { showEase, fonts, icon });
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("画像を作れませんでした"))),
      "image/png",
    ),
  );
}
