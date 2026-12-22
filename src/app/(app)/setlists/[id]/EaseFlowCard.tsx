"use client";

import { analyzeEaseFlow, easeLabel } from "@/lib/setlists/ease-flow";
import type { SetlistItem } from "@/lib/setlists/types";
import styles from "../setlists.module.css";

function easeColor(ease: number | null): string {
  if (ease === null) return "var(--color-ink-faint)";
  if (ease <= 2) return "var(--color-success)";
  if (ease === 3) return "var(--color-primary)";
  return "var(--color-danger)";
}

/**
 * 曲順に沿った「歌いやすさの流れ（1=余裕 〜 5=辛かった）」を視覚化するカード。
 * 声出ししやすい曲から難しい曲へ移っていけるかをひと目で確認できる。
 */
export function EaseFlowCard({ items }: { items: SetlistItem[] }) {
  const flow = analyzeEaseFlow(items);
  if (flow.totalCount === 0) return null;

  const stepX = 40;
  const padL = 56;
  const padR = 20;
  const padT = 16;
  const padB = 26;
  const plotH = 88;
  const width = Math.max(320, padL + padR + Math.max(flow.totalCount - 1, 1) * stepX);
  const height = padT + plotH + padB;

  const xOf = (i: number) =>
    flow.totalCount === 1
      ? padL + (width - padL - padR) / 2
      : padL + (i * (width - padL - padR)) / (flow.totalCount - 1);
  // 1（余裕）が下、5（辛かった）が上になるように配置
  const yOf = (ease: number) => padT + ((5 - ease) / 4) * plotH;

  const recordedPoints = flow.points
    .filter((p): p is typeof p & { ease: number } => p.ease !== null)
    .map((p) => `${xOf(p.index)},${yOf(p.ease)}`)
    .join(" ");

  return (
    <section className={styles.flowCard} aria-labelledby="ease-flow-h">
      <div className={styles.flowHead}>
        <h2 id="ease-flow-h">歌いやすさの流れ</h2>
        <span className={styles.flowSub}>
          記録済み {flow.recordedCount} / {flow.totalCount} 曲（直近の歌唱記録）
        </span>
      </div>

      <div className={styles.flowChartWrap}>
        <svg
          className={styles.flowSvg}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`曲順ごとの歌いやすさの流れ。${flow.message}`}
        >
          {[5, 3, 1].map((level) => {
            const y = yOf(level);
            return (
              <g key={level}>
                <line
                  x1={padL - 6}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="var(--color-divider)"
                  strokeDasharray={level === 3 ? "3 3" : undefined}
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--color-ink-muted)"
                >
                  {level === 5 ? "辛い" : level === 3 ? "ふつう" : "余裕"}
                </text>
              </g>
            );
          })}

          {flow.recordedCount >= 2 && (
            <polyline
              fill="none"
              stroke="var(--color-primary)"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.7"
              points={recordedPoints}
            />
          )}

          {flow.points.map((p) => {
            const cx = xOf(p.index);
            const no = String(p.index + 1).padStart(2, "0");
            const label = easeLabel(p.ease);
            return (
              <g key={p.itemId}>
                {p.ease !== null ? (
                  <>
                    <line
                      x1={cx}
                      y1={yOf(1)}
                      x2={cx}
                      y2={yOf(p.ease)}
                      stroke={easeColor(p.ease)}
                      strokeWidth="3"
                      opacity="0.22"
                    />
                    <circle
                      cx={cx}
                      cy={yOf(p.ease)}
                      r="5"
                      fill={easeColor(p.ease)}
                      stroke="var(--color-paper)"
                      strokeWidth="1.5"
                    >
                      <title>{`${no} ${p.title}: ${label}`}</title>
                    </circle>
                  </>
                ) : (
                  <circle
                    cx={cx}
                    cy={yOf(3)}
                    r="3.5"
                    fill="var(--color-paper)"
                    stroke="var(--color-ink-faint)"
                    strokeWidth="1.5"
                    strokeDasharray="2 2"
                  >
                    <title>{`${no} ${p.title}: 未記録`}</title>
                  </circle>
                )}
                <text
                  x={cx}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--color-ink-muted)"
                >
                  {no}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <p className={styles.flowMessage}>{flow.message}</p>
      {flow.openerHint && <p className={styles.flowHint}>{flow.openerHint}</p>}
    </section>
  );
}
