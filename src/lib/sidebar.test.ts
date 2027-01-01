// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isSidebarOpen,
  restoreSidebar,
  setSidebarOpen,
  SIDEBAR_SCRIPT,
  subscribeSidebar,
} from "./sidebar";

const root = document.documentElement;
/** 描画前のスクリプトを、ブラウザと同じように実行する */
const runScript = () => new Function(SIDEBAR_SCRIPT)();

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("data-sidebar");
  vi.restoreAllMocks();
});

describe("サイドバーの開閉の記憶", () => {
  it("一度も変えていなければ開いている", () => {
    runScript();
    expect(isSidebarOpen()).toBe(true);
  });

  it("閉じたら知らせ、次に開いたページでは描画前に閉じた状態へ戻す", () => {
    const notify = vi.fn();
    const stop = subscribeSidebar(notify);
    setSidebarOpen(false);
    expect(isSidebarOpen()).toBe(false);
    expect(notify).toHaveBeenCalledTimes(1);

    root.removeAttribute("data-sidebar"); // 次に開いたページ
    runScript();
    expect(isSidebarOpen()).toBe(false);

    stop();
    setSidebarOpen(true);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(isSidebarOpen()).toBe(true);
    runScript();
    expect(isSidebarOpen()).toBe(true);
  });

  it("属性が外れていたら、覚えた状態に合わせ直す", () => {
    setSidebarOpen(false);
    root.removeAttribute("data-sidebar");
    restoreSidebar();
    expect(isSidebarOpen()).toBe(false);
  });

  it("保存できない環境でも、そのページのあいだは開け閉めできる", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(runScript).not.toThrow();
    setSidebarOpen(false);
    restoreSidebar();
    expect(isSidebarOpen()).toBe(false);
  });
});
