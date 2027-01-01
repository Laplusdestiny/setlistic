// PC の左サイドバーを開いているか閉じているか（Issue #94）。端末ごとに localStorage に覚える。
// 状態は <html> の data-sidebar に持ち、見た目は CSS だけで切り替える。React が動く前に
// 正しい幅で描けるので、読み込み直しても開いてから閉じるちらつきが出ない。

const KEY = "setlistic:sidebar";
const CLOSED = "closed";

/** 描画の前に、覚えた状態を <html> へ反映するスクリプト。ルートのレイアウトの <head> に置く */
export const SIDEBAR_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="${CLOSED}")document.documentElement.setAttribute("data-sidebar","${CLOSED}")}catch{}`;

const listeners = new Set<() => void>();

export function subscribeSidebar(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export const isSidebarOpen = (): boolean => document.documentElement.dataset.sidebar !== CLOSED;

function apply(open: boolean) {
  if (open) delete document.documentElement.dataset.sidebar;
  else document.documentElement.dataset.sidebar = CLOSED;
  listeners.forEach((fn) => fn());
}

export function setSidebarOpen(open: boolean): void {
  apply(open);
  try {
    if (open) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, CLOSED);
  } catch {
    // 保存できない環境では、このページのあいだだけ効く
  }
}

/** 開発中の Strict Mode では React が <html> の属性を外すので、覚えた状態に合わせ直す（本番では何も変わらない） */
export function restoreSidebar(): void {
  try {
    if (localStorage.getItem(KEY) === CLOSED && isSidebarOpen()) apply(false);
  } catch {
    // 読めない環境では、いまの状態のまま
  }
}
