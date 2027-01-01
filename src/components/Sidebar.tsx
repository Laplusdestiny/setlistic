"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { signOut } from "@/app/login/actions";
import { isSidebarOpen, restoreSidebar, setSidebarOpen, subscribeSidebar } from "@/lib/sidebar";
import { BrandLogo } from "./BrandLogo";
import styles from "./sidebar.module.css";

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

// アイコンは、スマホのタブバー（HomeTabBar）とレパートリーの見出しのボタンにそろえる
const ITEMS = [
  { href: "/", label: "レパートリー（曲一覧）", icon: <BrandLogo size={20} strokeWidth={1.8} /> },
  {
    href: "/setlists",
    label: "セットリスト",
    icon: (
      <Icon>
        <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
      </Icon>
    ),
  },
  {
    href: "/tags",
    label: "タグ管理",
    icon: (
      <Icon>
        <path d="M3 12V4h8l10 10-8 8z" />
        <circle cx="7.5" cy="8.5" r="1.3" />
      </Icon>
    ),
  },
  {
    href: "/stats",
    label: "振り返り",
    icon: (
      <Icon>
        <path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />
      </Icon>
    ),
  },
  {
    href: "/settings",
    label: "設定",
    icon: (
      <Icon>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
      </Icon>
    ),
  },
  {
    href: "/help",
    label: "ヘルプ",
    icon: (
      <Icon>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 16.8h.01" />
      </Icon>
    ),
  },
] as const;

/**
 * PC 用の左サイドバー（スマホでは非表示。スマホはタブバーを使う）。
 * 閉じるとアイコンだけの細い帯になる。文字は見た目だけ隠し、読み上げには残す。
 */
export function Sidebar() {
  const pathname = usePathname();
  const open = useSyncExternalStore(subscribeSidebar, isSidebarOpen, () => true);
  useLayoutEffect(restoreSidebar, []);
  /** 閉じているときは文字が見えないので、マウスを載せたら名前を出す */
  const tip = (label: string) => (open ? undefined : label);

  return (
    <nav aria-label="メインメニュー" className={styles.sidebar}>
      <div className={styles.top}>
        <div className={styles.logo}>
          <BrandLogo size={26} />
          <span>Setlistic</span>
        </div>
        <button
          type="button"
          className={styles.toggle}
          aria-label="サイドバー"
          aria-expanded={open}
          title={open ? "サイドバーを閉じる" : "サイドバーを開く"}
          onClick={() => setSidebarOpen(!open)}
        >
          <Icon>
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M9 4v16" />
          </Icon>
        </button>
      </div>
      {ITEMS.map((item) => {
        const active =
          item.href === "/"
            ? pathname === "/" || pathname.startsWith("/songs") || pathname.startsWith("/search")
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={styles.item}
            title={tip(item.label)}
            aria-current={active ? "page" : undefined}
          >
            {item.icon}
            <span className={styles.label}>{item.label}</span>
          </Link>
        );
      })}
      <Link
        href="/add"
        className={styles.add}
        title={tip("曲を登録")}
        aria-current={pathname.startsWith("/add") ? "page" : undefined}
      >
        <Icon>
          <path d="M12 5v14M5 12h14" />
        </Icon>
        <span className={styles.label}>曲を登録</span>
      </Link>
      <form action={signOut} className={styles.logout}>
        <button type="submit" title={tip("ログアウト")}>
          <Icon>
            <path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8M10 12h10M17 8.5l3.5 3.5-3.5 3.5" />
          </Icon>
          <span className={styles.label}>ログアウト</span>
        </button>
      </form>
    </nav>
  );
}

/** サイドバーの読み込み中の表示。同じ位置・同じトーンで骨組みだけを出す */
export function SidebarSkeleton() {
  return (
    <div className={styles.sidebar} aria-hidden="true">
      <span className={`${styles.bone} ${styles.boneLogo}`} />
      {ITEMS.map((item) => (
        <span key={item.href} className={styles.bone} />
      ))}
    </div>
  );
}
