/** 歌唱記録の歌いやすさ（1=余裕 〜 5=辛かった）のラベル */
export const EASE_LABELS = ["余裕", "歌いやすい", "ふつう", "やや辛い", "辛かった"] as const;

export type EaseTrend = "insufficient" | "rising" | "falling" | "steady";

export type EaseFlowPoint = {
  itemId: string;
  index: number;
  title: string;
  ease: number | null;
};

export type EaseFlowSummary = {
  points: EaseFlowPoint[];
  totalCount: number;
  recordedCount: number;
  trend: EaseTrend;
  /** 流れの要約メッセージ */
  message: string;
  /** 先頭曲が難しめ（4〜5）のときのワンポイント（該当しなければ null） */
  openerHint: string | null;
};

export function easeLabel(ease: number | null): string | null {
  if (ease === null || !Number.isInteger(ease) || ease < 1 || ease > 5) return null;
  return EASE_LABELS[ease - 1];
}

/** 曲順に沿った「歌いやすさの流れ」を計算する（1=余裕 → 5=辛かった） */
export function analyzeEaseFlow(
  items: { itemId: string; title: string; lastEase: number | null }[],
): EaseFlowSummary {
  const points: EaseFlowPoint[] = items.map((item, index) => ({
    itemId: item.itemId,
    index,
    title: item.title,
    ease:
      item.lastEase !== null &&
      Number.isInteger(item.lastEase) &&
      item.lastEase >= 1 &&
      item.lastEase <= 5
        ? item.lastEase
        : null,
  }));

  const recorded = points.filter((p): p is EaseFlowPoint & { ease: number } => p.ease !== null);
  const totalCount = points.length;
  const recordedCount = recorded.length;

  const firstEase = points[0]?.ease ?? null;
  const openerHint =
    firstEase !== null && firstEase >= 4
      ? "1曲目がやや難しめです。声出ししやすい曲を先頭にすると歌い始めやすいです。"
      : null;

  if (recordedCount < 2) {
    return {
      points,
      totalCount,
      recordedCount,
      trend: "insufficient",
      message:
        totalCount === 0
          ? "曲を追加すると、歌いやすさの流れを確認できます。"
          : "歌いやすさの記録がある曲が2曲以上あると、流れの傾向を表示します。",
      openerHint,
    };
  }

  // 記録済みの曲を前半と後半に分けて平均値を比べる（奇数件なら中央の曲は両方に含めない）
  const half = Math.floor(recordedCount / 2);
  const firstHalf = recorded.slice(0, half);
  const secondHalf = recorded.slice(recordedCount - half);
  const avg = (arr: { ease: number }[]) => arr.reduce((sum, x) => sum + x.ease, 0) / arr.length;
  const diff = avg(secondHalf) - avg(firstHalf);

  let trend: EaseTrend;
  let message: string;
  if (diff >= 0.5) {
    trend = "rising";
    message = "前半は余裕・後半に向けて難しめの流れです。";
  } else if (diff <= -0.5) {
    trend = "falling";
    message = "前半が難しめ・後半に向けて軽めの流れです。";
  } else {
    trend = "steady";
    message = "全体を通して同じくらいの歌いやすさです。";
  }

  return {
    points,
    totalCount,
    recordedCount,
    trend,
    message,
    openerHint,
  };
}
