import { useEffect, useRef, useState, type TouchEvent } from "react";
import { scenes } from "./edition";

// The committed slide stays readable until its replacement has decoded.
// Consecutive steps advance from the last requested slide even on a slow link.
export function useGallery() {
  const [{ index, previous }, display] = useState<{
    index: number;
    previous?: number;
  }>({ index: 0 });
  const [requested, request] = useState(0);
  const [unavailable, fail] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (requested === index) return;
    let current = true;
    const next = new Image();
    next.src = scenes[requested].image;
    next.decode().then(
      () => {
        if (current) display({ index: requested, previous: index });
      },
      () => {
        if (current) {
          request(index);
          fail(true);
        }
      },
    );
    return () => {
      current = false;
    };
  }, [index, requested]);
  useEffect(() => {
    if (previous === undefined) return;
    const timer = window.setTimeout(() => display({ index }), 850);
    return () => window.clearTimeout(timer);
  }, [index, previous]);
  function select(n: number) {
    fail(false);
    request(n);
  }
  function step(n: number) {
    fail(false);
    request((prev) => (prev + n + scenes.length) % scenes.length);
  }
  function onTouchStart(e: TouchEvent) {
    drag.current = null;
    if (e.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1.01)
      return;
    const { clientX: x, clientY: y } = e.touches[0];
    const atEdge = x < 24 || x > window.innerWidth - 24;
    const control = (e.target as Element).closest(
      "header,dialog,a,button:not(.artPlay)",
    );
    if (!control && !atEdge) drag.current = { x, y };
  }
  function onTouchEnd(e: TouchEvent) {
    const start = drag.current;
    drag.current = null;
    if (!start || e.touches.length) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > Math.max(48, Math.abs(dy) * 1.7)) step(dx < 0 ? 1 : -1);
  }
  return {
    index,
    underlay: previous === undefined ? undefined : scenes[previous],
    requested,
    unavailable,
    select,
    step,
    gestures: {
      onTouchStart,
      onTouchEnd,
      onTouchCancel: () => {
        drag.current = null;
      },
    },
  };
}
