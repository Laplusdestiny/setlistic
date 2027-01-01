"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./help.module.css";

type Props = {
  id: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
};

/** # 以降の id。壊れた URL エンコードのときはそのまま使う */
function hashId(hash: string): string {
  const raw = hash.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * ヘルプの1つの節。スマホでは見出しだけを出し、押すと開く。PC（900px 以上）では CSS で常に開いて見せる。
 * 閉じた中身は hidden="until-found" にして、ページ内検索で見つかったら開く（未対応のブラウザでは、ただ隠れる）。
 */
export function HelpSection({ id, title, hint, children }: Props) {
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** 開いたあとに移動する先（節の中の見出しへのリンクで開いたとき） */
  const pending = useRef<Element | null>(null);

  // React は hidden を真偽値としてしか出せないので、閉じているあいだは属性を直接書き換える
  useLayoutEffect(() => {
    if (!open) panel.current?.setAttribute("hidden", "until-found");
  }, [open]);

  useEffect(() => {
    if (!open || !pending.current) return;
    pending.current.scrollIntoView();
    pending.current = null;
  }, [open]);

  useEffect(() => {
    const el = panel.current;
    const onFound = () => setOpen(true);
    el?.addEventListener("beforematch", onFound);

    // この節（または中の見出し）へのリンクなら開く
    const reveal = (hash: string) => {
      const target = hash.length > 1 ? document.getElementById(hashId(hash)) : null;
      if (!target || !section.current?.contains(target)) return;
      // すでに開いていれば、移動はブラウザに任せる
      if (panel.current?.hasAttribute("hidden")) pending.current = target;
      setOpen(true);
    };
    const onHashChange = () => reveal(window.location.hash);
    // 同じ # をもう一度押したときは hashchange が起きないので、クリックでも確かめる
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (a?.hash && a.pathname === window.location.pathname) reveal(a.hash);
    };
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    document.addEventListener("click", onClick);
    return () => {
      el?.removeEventListener("beforematch", onFound);
      window.removeEventListener("hashchange", onHashChange);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <section ref={section} id={id} aria-labelledby={`h-${id}`} className={styles.fold}>
      <div className={styles.foldHead}>
        <h2 id={`h-${id}`}>
          <span className={styles.wideOnly}>{title}</span>
          <button
            type="button"
            className={styles.foldButton}
            aria-expanded={open}
            aria-controls={`p-${id}`}
            onClick={() => setOpen((v) => !v)}
          >
            {title}
          </button>
        </h2>
        {hint && !open && <p className={styles.hint}>{hint}</p>}
      </div>
      <div ref={panel} id={`p-${id}`} className={styles.panel} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
