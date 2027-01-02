import { EASE_LABELS } from "@/lib/setlists/ease-flow";
import { formatDayTitle, type DayCount, type DaySummary } from "./day-summary";

// カラオケ1日のまとめ画像。端末の Canvas で描く（サーバーで作らないので費用がかからず、
// 歌唱記録の画像がサーバーに残らない）。ジャケット画像は規約上の理由で載せない（docs/open-questions.md）

/** 基本は 4:5。X でも Instagram でも切られずに収まる縦長。曲が多い日は、曲名が読めるように縦に伸ばす */
export const IMAGE_WIDTH = 1080;
export const IMAGE_HEIGHT = 1350;
/** 一言の長さの上限。全角で2行に収まる */
export const COMMENT_MAX = 56;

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
/** 曲の一覧の下端から画像の下端まで */
const BOTTOM_SPACE = 66;
const MIN_ROW = 50;
const MAX_ROW = 92;
/** 一覧の行数の上限。2列で26曲まで。これより多い分は「ほか n曲」にまとめる */
const MAX_ROWS = 13;
/** これを超えたら2列にする */
const ONE_COLUMN_MAX = 8;

export type DayImageOptions = {
  /** 歌いやすさの内訳を載せるか */
  showEase: boolean;
  /** 「初」の印と、初めて歌った曲の数を載せるか（記録を付ける前に歌った曲も「初」になるため、外せるようにする） */
  showFirst: boolean;
  /** 自分で書いた一言。空なら枠ごと出さない */
  comment: string;
  fonts: { body: string; hand: string };
  icon?: CanvasImageSource | null;
};

type Ctx = CanvasRenderingContext2D;

const segmenter = new Intl.Segmenter("ja");
/** 見た目の1文字ずつに分ける（👨‍👩‍👧 のような組み合わせの絵文字も1文字） */
const toChars = (text: string) => Array.from(segmenter.segment(text), (s) => s.segment);

/** 幅に収まらない文字列を「…」で切る。絵文字などの途中では切らない */
export function fitText(ctx: Pick<Ctx, "measureText">, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  const chars = toChars(text);
  while (chars.length > 0 && ctx.measureText(`${chars.join("")}…`).width > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

/** 幅で折り返す。maxLines を超える分は、最後の行を「…」で切る */
export function wrapText(
  ctx: Pick<Ctx, "measureText">,
  text: string,
  max: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  let rest = toChars(text);
  while (rest.length > 0 && lines.length < maxLines - 1) {
    let n = rest.length;
    while (n > 1 && ctx.measureText(rest.slice(0, n).join("")).width > max) n--;
    lines.push(rest.slice(0, n).join(""));
    rest = rest.slice(n);
  }
  return rest.length > 0 ? [...lines, fitText(ctx, rest.join(""), max)] : lines;
}

const COMMENT_LINE = 42;
const commentFont = (hand: string) => `600 30px ${hand}`;

/** 一言の行・曲の一覧の行数・画像の高さを決める。高さは Canvas に描き始める前に要る */
export function planDayImage(ctx: Ctx, day: DaySummary, opts: DayImageOptions) {
  ctx.font = commentFont(opts.fonts.hand);
  const comment = wrapText(ctx, opts.comment.trim(), RIGHT - LEFT - 48, 2);
  /** 一言の枠の分、それより下をずらす量 */
  const shift = comment.length > 0 ? comment.length * COMMENT_LINE + 48 : 0;

  let y = 626 + shift;
  const genresY = y;
  if (day.genres.length > 0) y += 54;
  const tagsY = y;
  if (day.tags.length > 0) y += 54;
  const comebackY = y;
  if (day.comeback) y += 76;
  const listTop = y + 12;

  const cols = day.songs.length <= ONE_COLUMN_MAX ? 1 : 2;
  const over = day.songs.length > MAX_ROWS * cols;
  const shown = over ? MAX_ROWS * cols - 1 : day.songs.length;
  const rows = Math.max(1, over ? MAX_ROWS : Math.ceil(shown / cols));
  const listBottom = Math.max(IMAGE_HEIGHT - BOTTOM_SPACE, listTop + rows * MIN_ROW);
  const height = listBottom + BOTTOM_SPACE;
  const rowH = Math.min(MAX_ROW, (listBottom - listTop) / rows);
  return { comment, shift, genresY, tagsY, comebackY, listTop, cols, shown, rows, rowH, height };
}

export type DayImagePlan = ReturnType<typeof planDayImage>;

export function drawDayImage(
  ctx: Ctx,
  day: DaySummary,
  opts: DayImageOptions,
  plan: DayImagePlan,
): void {
  const { body, hand } = opts.fonts;
  const { shift } = plan;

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
  ctx.fillRect(0, 0, IMAGE_WIDTH, plan.height);
  box(40, 40, IMAGE_WIDTH - 80, plan.height - 80, 32, PAPER, BORDER);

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

  // 自分で書いた一言
  if (plan.comment.length > 0) {
    box(LEFT, 220, RIGHT - LEFT, shift - 20, 16, TAG_BG);
    plan.comment.forEach((line, i) => {
      ctx.font = commentFont(hand);
      ctx.fillStyle = TAG_FG;
      ctx.textAlign = "left";
      ctx.fillText(line, LEFT + 24, 220 + 46 + i * COMMENT_LINE);
    });
  }

  // 数字。1つの枠に「数字・単位」の組を並べる（合計時間は「1時間27分」で2組）
  const { minutes, songs: timed } = day.time;
  const hours = Math.floor(minutes / 60);
  const stats: [name: string, parts: [number, string][]][] = [
    ["歌った曲", [[day.songs.length, "曲"]]],
    ["アーティスト", [[day.artists.length, "組"]]],
    ...(opts.showFirst
      ? ([["初めて歌った曲", [[day.firstTimes, "曲"]]]] as [string, [number, string][]][])
      : []),
  ];
  // 長さの分からない曲があるときは、何曲分の合計かを書く
  if (timed > 0)
    stats.push([
      timed === day.songs.length ? "合計時間" : `${timed}曲の合計時間`,
      [...(hours > 0 ? ([[hours, "時間"]] as [number, string][]) : []), [minutes % 60, "分"]],
    ]);
  const gap = 18;
  const tile = (RIGHT - LEFT - gap * (stats.length - 1)) / stats.length;
  stats.forEach(([name, parts], i) => {
    const x = LEFT + i * (tile + gap);
    box(x, shift + 224, tile, 128, 20, BG);
    text(name, x + 20, shift + 264, { size: 21, color: MUTED });
    let px = x + 20;
    for (const [value, unit] of parts) {
      px += text(String(value), px, shift + 328, { size: 50, weight: 700 }) + 4;
      px += text(unit, px, shift + 328, { size: 22, color: MUTED }) + 6;
    }
  });

  // 歌いやすさの内訳（左）と、よく歌ったアーティスト（右）
  const showEase = opts.showEase && day.ease.some((n) => n > 0);
  const artistX = showEase ? 620 : LEFT;
  if (showEase) {
    text("歌いやすさ", LEFT, shift + 404, { size: 24, weight: 700 });
    const max = Math.max(...day.ease);
    const slot = (560 - LEFT) / day.ease.length;
    const base = shift + 568;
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
  text(ranked ? "よく歌ったアーティスト" : "歌ったアーティスト", artistX, shift + 404, {
    size: 24,
    weight: 700,
  });
  artists.forEach((a, i) => {
    const ay = shift + 458 + i * 56;
    text(a.name, artistX, ay, { size: 26, max: RIGHT - artistX - 80 });
    if (ranked) text(`${a.songs}曲`, RIGHT, ay, { size: 24, weight: 700, align: "right" });
  });

  // ジャンルとタグの内訳。1行に入るところまで多い順に並べ、残りは「ほか n」にまとめる
  function breakdown(name: string, counts: DayCount[], y: number) {
    text(name, LEFT, y + 29, { size: 24, weight: 700 });
    let x = LEFT + 124;
    counts.some((c, i) => {
      const rest = counts.length - i;
      const label = `${c.name} ${c.songs}`;
      ctx.font = `500 22px ${body}`;
      // 後ろに「ほか n」が続くときは、その分を空けておく
      const room = RIGHT - x - (rest > 1 ? 90 : 0);
      if (i > 0 && ctx.measureText(label).width + 32 > room) {
        text(`ほか ${rest}`, x + 4, y + 28, { size: 22, color: MUTED });
        return true;
      }
      // 1つ目だけで幅を使い切る長い名前は、曲数が残るように名前のほうを切る
      const tail = ` ${c.songs}`;
      const fitted = fitText(ctx, c.name, room - 32 - ctx.measureText(tail).width) + tail;
      const w = ctx.measureText(fitted).width + 32;
      box(x, y, w, 40, 20, BG);
      text(fitted, x + 16, y + 28, { size: 22 });
      x += w + 10;
      return false;
    });
  }
  if (day.genres.length > 0) breakdown("ジャンル", day.genres, plan.genresY);
  if (day.tags.length > 0) breakdown("タグ", day.tags, plan.tagsY);

  // 久しぶりに歌った曲
  if (day.comeback) {
    const y = plan.comebackY;
    box(LEFT, y, RIGHT - LEFT, 56, 16, TAG_BG);
    const style = { size: 24, weight: 700, color: TAG_FG };
    // 曲名だけを切れるように、後ろの言葉の幅を先に測る
    const tail = `」は${day.comeback.days}日ぶり！`;
    ctx.font = `${style.weight} ${style.size}px ${body}`;
    const max = RIGHT - LEFT - 48 - ctx.measureText(tail).width;
    const w = text(`「${day.comeback.title}`, LEFT + 24, y + 37, { ...style, max });
    text(tail, LEFT + 24 + w, y + 37, style);
  }

  // 曲の一覧
  const { listTop: top, cols, rows, rowH } = plan;
  const shown = day.songs.slice(0, plan.shown);
  divider(top - 12);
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
    const badges = [
      ...(s.first && opts.showFirst ? ["初"] : []),
      ...(s.count > 1 ? [`×${s.count}`] : []),
    ];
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
  if (shown.length < day.songs.length) {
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
export async function renderDayImage(
  day: DaySummary,
  choice: Pick<DayImageOptions, "showEase" | "showFirst" | "comment">,
): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const family = (name: string) => {
    const v = css.getPropertyValue(name).trim();
    return v ? `${v}, sans-serif` : "sans-serif";
  };
  const fonts = { body: family("--font-zen-kaku"), hand: family("--font-klee") };
  const used = [
    ...day.songs.flatMap((s) => [s.title, s.artist]),
    ...[...day.genres, ...day.tags].map((c) => c.name),
    ...EASE_LABELS,
    formatDayTitle(day.date),
    "Setlistic 歌った曲数組初めてよくアーティスト歌いやすさ「」は日ぶり！ほか×…ジャンルタグの合計時間分0123456789",
  ].join("");
  const [icon] = await Promise.all([
    loadIcon(),
    // フォントが読めないとき（電波が弱いなど）は、端末のフォントで描く
    Promise.allSettled([
      document.fonts.load(`500 24px ${fonts.body}`, used),
      document.fonts.load(`700 24px ${fonts.body}`, used),
      document.fonts.load(`600 24px ${fonts.hand}`, `SET LIST${choice.comment}…`),
    ])
      // next/font の予備フォント（local の Arial）がない端末では load がすぐ失敗するので、
      // 本来のフォントの読み込みが終わるまで待ち直す
      .then(() => document.fonts.ready),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas を使えません");
  const opts = { ...choice, fonts, icon };
  const plan = planDayImage(ctx, day, opts);
  canvas.height = plan.height; // 高さを変えると Canvas の状態が消えるので、描く前に決める
  drawDayImage(ctx, day, opts, plan);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("画像を作れませんでした"))),
      "image/png",
    ),
  );
}
