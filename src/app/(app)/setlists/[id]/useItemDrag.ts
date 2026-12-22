"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

/** ドロップ先：itemId を index 番目へ移す */
export type ItemDrop = { itemId: string; index: number };

export const LONG_PRESS_MS = 400;
const TOUCH_SLOP = 8;
const MOUSE_SLOP = 4;
const EDGE = 56;
const SCROLL_STEP = 8;
export const DRAG_Y = "--drag-y";

export function findItemDrop(container: HTMLElement, itemId: string, y: number): number {
  let index = 0;
  for (const row of container.querySelectorAll<HTMLElement>("[data-item-id]")) {
    if (row.dataset.itemId === itemId) continue;
    const r = row.getBoundingClientRect();
    if (r.top + r.height / 2 < y) index++;
  }
  return index;
}

/**
 * セットリストの曲行をドラッグ（PC）・長押し移動（スマホ）で並べ替える。
 * タグ管理（useTagDrag）と同じ Pointer Events 方式。Esc でキャンセル。
 */
export function useItemDrag(enabled: boolean, onDrop: (drop: ItemDrop) => void) {
  const container = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<ItemDrop | null>(null);
  const onDropRef = useRef(onDrop);
  const pressing = useRef<{ active: boolean; stop: () => void } | null>(null);
  const suppressClick = useRef(false);
  const grab = useRef<{ itemId: string; offset: number; y: number } | null>(null);
  const shifted = useRef<{ el: HTMLElement; dy: number } | null>(null);

  function follow() {
    const g = grab.current;
    const el = [...(container.current?.querySelectorAll<HTMLElement>("[data-item-id]") ?? [])].find(
      (row) => row.dataset.itemId === g?.itemId,
    );
    if (!g || !el) return;
    const prev = shifted.current?.el === el ? shifted.current.dy : 0;
    const dy = g.y - g.offset - (el.getBoundingClientRect().top - prev);
    el.style.setProperty(DRAG_Y, `${dy}px`);
    shifted.current = { el, dy };
  }

  useLayoutEffect(() => {
    if (drag) follow();
  });

  useEffect(() => {
    onDropRef.current = onDrop;
  });

  useEffect(() => {
    if (!enabled) return;
    const block = (e: TouchEvent) => {
      if (pressing.current?.active) e.preventDefault();
    };
    window.addEventListener("touchmove", block, { passive: false });
    return () => window.removeEventListener("touchmove", block);
  }, [enabled]);

  useEffect(() => () => pressing.current?.stop(), []);

  function onPointerDown(e: ReactPointerEvent, itemId: string) {
    if (!enabled || e.button !== 0 || pressing.current) return;
    if ((e.target as Element).closest("[data-no-drag], button, input, a")) return;
    const pointerId = e.pointerId;
    const touch = e.pointerType === "touch";
    const startX = e.clientX;
    const startY = e.clientY;
    const offset = startY - e.currentTarget.getBoundingClientRect().top;
    let y = startY;
    let current: ItemDrop = { itemId, index: -1 };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    const target = e.target as EventTarget;
    const block = (ev: Event) => {
      if (state.active) ev.preventDefault();
    };
    const body = document.body.style;
    const saved = { userSelect: body.userSelect, cursor: body.cursor };

    const update = () => {
      if (!container.current) return;
      const idx = findItemDrop(container.current, itemId, y);
      if (idx !== current.index) {
        current = { itemId, index: idx };
        setDrag(current);
      }
      if (grab.current) grab.current.y = y;
      follow();
    };
    const autoScroll = () => {
      const dy = y < EDGE ? -SCROLL_STEP : y > window.innerHeight - EDGE ? SCROLL_STEP : 0;
      if (dy) {
        window.scrollBy(0, dy);
        update();
      }
      frame = requestAnimationFrame(autoScroll);
    };
    const begin = () => {
      state.active = true;
      grab.current = { itemId, offset, y };
      body.userSelect = "none";
      body.cursor = "grabbing";
      window.getSelection()?.removeAllRanges();
      if (touch) navigator.vibrate?.(10);
      update();
      frame = requestAnimationFrame(autoScroll);
    };
    const finish = (drop: boolean) => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      target.removeEventListener("touchmove", block);
      pressing.current = null;
      if (!state.active) return;
      body.userSelect = saved.userSelect;
      body.cursor = saved.cursor;
      shifted.current?.el.style.removeProperty(DRAG_Y);
      shifted.current = null;
      grab.current = null;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      setDrag(null);
      if (drop && current.index >= 0) onDropRef.current(current);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      y = ev.clientY;
      if (state.active) return update();
      const distance = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (touch) {
        if (distance > TOUCH_SLOP) finish(false);
      } else if (distance > MOUSE_SLOP) begin();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) finish(true);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) finish(false);
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") finish(false);
    };

    const state = { active: false, stop: () => finish(false) };
    pressing.current = state;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    target.addEventListener("touchmove", block, { passive: false });
    if (touch) timer = setTimeout(begin, LONG_PRESS_MS);
  }

  const rowProps = (itemId: string) => ({
    "data-item-id": itemId,
    "data-dragging": drag?.itemId === itemId ? "" : undefined,
    onPointerDown: (e: ReactPointerEvent) => onPointerDown(e, itemId),
    onClickCapture: (e: ReactMouseEvent) => {
      if (!suppressClick.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
    onContextMenu: (e: ReactMouseEvent) => {
      if (pressing.current) e.preventDefault();
    },
  });

  return { container, drag, rowProps };
}
