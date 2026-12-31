"use client";

import { useEffect, useRef, useState } from "react";
import { currentHelpSection, HELP_SECTIONS, HELP_TOC } from "@/lib/help";
import { useMediaQuery } from "@/lib/useMediaQuery";
import styles from "./help.module.css";

const WIDE = "(min-width: 900px)";
const IDS = HELP_TOC.flatMap((g) => g.items.map((i) => HELP_SECTIONS[i.id]));

/** PC で本文の横に固定する目次。いま読んでいる節を示す。スマホでは出さない（閉じた見出しが目次の代わり） */
export function HelpToc() {
  const wide = useMediaQuery(WIDE);
  const [current, setCurrent] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!wide) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const root = document.documentElement;
      setCurrent(
        currentHelpSection(
          IDS.flatMap((id) => {
            const el = document.getElementById(id);
            return el ? [{ id, top: el.getBoundingClientRect().top }] : [];
          }),
          {
            atBottom: window.scrollY + window.innerHeight >= root.scrollHeight - 2,
            viewportHeight: window.innerHeight,
            hash: window.location.hash.slice(1),
          },
        ),
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, [wide]);

  // 画面が低くて目次が収まらないときは、いまの節が見えるように目次の中だけを動かす
  useEffect(() => {
    const box = nav.current;
    const link = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !link) return;
    const b = box.getBoundingClientRect();
    const l = link.getBoundingClientRect();
    if (l.top < b.top) box.scrollTop -= b.top - l.top;
    else if (l.bottom > b.bottom) box.scrollTop += l.bottom - b.bottom;
  }, [current]);

  return (
    <nav ref={nav} className={styles.toc} aria-label="ヘルプの目次">
      {HELP_TOC.map((g) => (
        <div key={g.label} role="group" aria-label={g.label}>
          <p aria-hidden="true">{g.label}</p>
          <ul>
            {g.items.map((t) => {
              const id = HELP_SECTIONS[t.id];
              return (
                <li key={id}>
                  <a href={`#${id}`} aria-current={current === id ? "location" : undefined}>
                    {t.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
