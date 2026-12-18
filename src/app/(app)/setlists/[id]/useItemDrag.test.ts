// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { findItemDrop } from "./useItemDrag";

function mockRow(id: string, top: number, height = 60) {
  const el = document.createElement("li");
  el.dataset.itemId = id;
  el.getBoundingClientRect = () =>
    ({ top, bottom: top + height, height, left: 0, right: 300, width: 300 }) as DOMRect;
  return el;
}

describe("findItemDrop", () => {
  it("y 座標に応じて他の行の何番目に入るかを返す", () => {
    const ol = document.createElement("ol");
    ol.append(mockRow("a", 0), mockRow("b", 60), mockRow("c", 120));
    expect(findItemDrop(ol, "a", 10)).toBe(0); // b(中心90) より上
    expect(findItemDrop(ol, "a", 100)).toBe(1); // b より下、c(中心150) より上
    expect(findItemDrop(ol, "a", 200)).toBe(2); // c より下
  });
});
