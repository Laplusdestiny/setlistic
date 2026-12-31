import { describe, expect, it } from "vitest";
import { currentHelpSection, HELP_SECTIONS, HELP_TOC, helpHref } from "./help";

describe("helpHref", () => {
  it("節があれば # を付ける", () => {
    expect(helpHref()).toBe("/help");
    expect(helpHref("homeScreen")).toBe("/help#home-screen");
  });
});

describe("HELP_TOC", () => {
  it("節の中の見出し（対応サービス・ランダム）を除くすべての節を、1回ずつ載せる", () => {
    const ids = HELP_TOC.flatMap((g) => g.items.map((i) => i.id));
    const inner = ["services", "random"];
    expect([...ids].sort()).toEqual(
      Object.keys(HELP_SECTIONS)
        .filter((k) => !inner.includes(k))
        .sort(),
    );
  });
});

describe("currentHelpSection", () => {
  const at = (...tops: number[]) => tops.map((top, i) => ({ id: "abcd"[i], top }));
  const middle = { atBottom: false, viewportHeight: 900, hash: "" };

  it("いちばん上では最初の節、見出しが上に来たらその節", () => {
    expect(currentHelpSection(at(300, 800, 1500), middle)).toBe("a");
    expect(currentHelpSection(at(-700, 120, 800), middle)).toBe("b");
    expect(currentHelpSection(at(-700, 121, 800), middle)).toBe("a");
  });

  it("末尾では最後の節。リンク先の節が見えていればそれ", () => {
    const sections = at(-900, 200, 400, 600);
    const bottom = { ...middle, atBottom: true };
    expect(currentHelpSection(sections, bottom)).toBe("d");
    expect(currentHelpSection(sections, { ...bottom, hash: "c" })).toBe("c");
    expect(currentHelpSection(sections, { ...bottom, hash: "a" })).toBe("d");
  });

  it("節が無ければ null", () => {
    expect(currentHelpSection([], middle)).toBeNull();
  });
});
