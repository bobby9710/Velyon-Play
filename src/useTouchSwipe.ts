import { useRef, type TouchEvent } from "react";

type SwipePoint = { x: number; y: number; at: number };

export function useTouchSwipe(onPrevious?: () => void, onNext?: () => void) {
  const start = useRef<SwipePoint | null>(null);

  function onTouchStart(event: TouchEvent<HTMLElement>) {
    if (event.touches.length !== 1) { start.current = null; return; }
    const target = event.target;
    if (target instanceof Element && target.closest("button,a,input,select,textarea,[role=slider],[data-no-swipe]")) {
      start.current = null;
      return;
    }
    const touch = event.touches[0];
    const rect = event.currentTarget.getBoundingClientRect();
    const isVideo = target instanceof HTMLVideoElement || target instanceof Element && !!target.closest("video");
    if (isVideo && touch.clientY >= rect.bottom - 88) { start.current = null; return; }
    start.current = { x: touch.clientX, y: touch.clientY, at: Date.now() };
  }

  function onTouchEnd(event: TouchEvent<HTMLElement>) {
    const origin = start.current;
    start.current = null;
    if (!origin || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - origin.x;
    const dy = touch.clientY - origin.y;
    if (Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.25 || Date.now() - origin.at > 900) return;
    const action = dx < 0 ? onNext : onPrevious;
    if (!action) return;
    event.preventDefault();
    action();
  }

  return { onTouchStart, onTouchEnd, onTouchCancel: () => { start.current = null; } };
}
