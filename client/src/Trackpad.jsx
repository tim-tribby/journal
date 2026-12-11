import { useEffect, useRef } from "react";
import { viewH } from "./interaction/dom.js";

// The document never scrolls natively. The body is locked and <main> is moved
// with a composited translate3d, driven only from this trackpad. This avoids
// iOS WebKit's jank when scripts scroll the page during a touch.

const GAIN = 1;         // 1:1 with the finger
const FRICTION = 0.95;  // momentum decay per frame
const MIN_V = 0.02;     // px/ms below which momentum stops
const MAX_V = 2.5;      // px/ms cap on fling velocity

// `hidden` keeps the scroll engine alive but removes the pad from view (used
// when the "Scroll on body" setting makes it redundant).
export default function Trackpad({ mainRef, scrollRef, onTap, hidden = false, redirect }) {
  const ref = useRef(null);
  const state = useRef({ pointerId: null, lastY: 0, lastT: 0, v: 0, raf: 0, pending: 0, flush: 0 });

  const maxY = () => {
    const el = mainRef.current;
    if (!el) return 0;
    return Math.max(0, el.offsetHeight - viewH());
  };

  // `x` is a transient horizontal offset used by the peek stage's exit animation.
  const apply = () => {
    const el = mainRef.current;
    if (el) el.style.transform = `translate3d(${scrollRef.current.x || 0}px, ${-scrollRef.current.y}px, 0)`;
    scrollRef.current.onScroll?.(scrollRef.current.y);
    scrollRef.current.onScrollPeek?.(scrollRef.current.y);
    scrollRef.current.onScrollDials?.(scrollRef.current.y);
    scrollRef.current.onScrollKeys?.(scrollRef.current.y);
    scrollRef.current.onScrollRing?.(scrollRef.current.y);
  };

  // Move by whole pixels only; keep the fractional remainder for the next frame.
  const queueScroll = (dy) => {
    if (redirect?.(dy)) return;          // e.g. the press spotlight's info panel scrolls instead
    const s = state.current;
    s.pending += dy;
    if (!s.flush) {
      s.flush = requestAnimationFrame(() => {
        s.flush = 0;
        const d = Math.trunc(s.pending); s.pending -= d;
        if (!d) return;
        scrollRef.current.y = Math.min(maxY(), Math.max(0, scrollRef.current.y + d));
        apply();
      });
    }
  };

  // Expose a jump function (used for #hash deep links) and keep the
  // position valid if the layout changes (e.g. verses hidden, rotation).
  useEffect(() => {
    scrollRef.current.scrollTo = (y) => { scrollRef.current.y = Math.min(maxY(), Math.max(0, Math.round(y))); apply(); };
    scrollRef.current.apply = apply;
    // shared with body-scroll mode (see App): same per-frame batching and coast
    scrollRef.current.scrollBy = (dy) => queueScroll(dy);
    scrollRef.current.stop = () => stopMomentum();
    scrollRef.current.fling = (v) => { state.current.v = Math.max(-MAX_V, Math.min(MAX_V, v)); if (Math.abs(v) > MIN_V) momentum(); };
    const onResize = () => { scrollRef.current.y = Math.min(maxY(), scrollRef.current.y); apply(); };
    window.addEventListener("resize", onResize);
    const ro = new ResizeObserver(onResize);
    if (mainRef.current) ro.observe(mainRef.current);
    apply();
    return () => { window.removeEventListener("resize", onResize); ro.disconnect(); };
  }, [mainRef, scrollRef]);

  // Block every other way of moving the page.
  useEffect(() => {
    const inside = (t) => ref.current && ref.current.contains(t);
    const onTouchMove = (e) => { if (!e.target.closest?.(".navrail, .settings-sheet, .write, .chests")) e.preventDefault(); };   // the writing page, the chests and the designs views scroll themselves
    const onWheel = (e) => { if (e.target.closest?.(".write, .chests, .settings-sheet, .navrail")) return; e.preventDefault(); if (inside(e.target)) queueScroll(e.deltaY); };
    const onKey = (e) => {
      if (e.target.closest?.("textarea, input, [contenteditable]")) return;   // typing: the space is a space
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) e.preventDefault();
    };
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("wheel", onWheel);
      document.removeEventListener("keydown", onKey);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Diagnostic: ?drive=<pxPerFrame>[,frames] replays a synthetic drag on the
  // trackpad through the real pointer handlers, for recording on a simulator.
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("drive");
    if (!m || !ref.current) return;
    const [step, frames = 240] = m.split(",").map(Number);
    const el = ref.current;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2; let y = r.top + r.height - 20;
    const fire = (type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: "touch", clientX: x, clientY: y, isPrimary: true }));
    let n = 0;
    const t0 = setTimeout(() => {
      fire("pointerdown");
      const tick = () => { y -= step; fire("pointermove"); if (++n < frames) requestAnimationFrame(tick); else fire("pointerup"); };
      requestAnimationFrame(tick);
    }, 1500);
    return () => clearTimeout(t0);
  }, []);

  const stopMomentum = () => { cancelAnimationFrame(state.current.raf); state.current.raf = 0; };

  const momentum = () => {
    const s = state.current;
    let last = performance.now();
    let carry = 0;
    const step = (now) => {
      const dt = now - last; last = now;
      carry += s.v * dt;
      const d = Math.trunc(carry); carry -= d;
      if (d) {
        const before = scrollRef.current.y;
        scrollRef.current.y = Math.min(maxY(), Math.max(0, before + d));
        apply();
        if (scrollRef.current.y === before) { s.raf = 0; return; } // hit an edge
      }
      s.v *= Math.pow(FRICTION, dt / 16.7);
      if (Math.abs(s.v) > MIN_V) s.raf = requestAnimationFrame(step);
      else s.raf = 0;
    };
    s.raf = requestAnimationFrame(step);
  };

  const onPointerDown = (e) => {
    const s = state.current;
    stopMomentum();
    s.pending = 0;
    s.pointerId = e.pointerId; s.lastY = e.clientY; s.lastT = e.timeStamp; s.v = 0;
    s.downY = e.clientY; s.downT = e.timeStamp; s.moved = 0;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    ref.current.classList.add("active");
  };
  const onPointerMove = (e) => {
    const s = state.current;
    if (s.pointerId !== e.pointerId) return;
    const dy = (s.lastY - e.clientY) * GAIN;      // drag up = scroll down
    s.moved += Math.abs(dy);
    const dt = Math.max(1, e.timeStamp - s.lastT);
    queueScroll(dy);
    s.v = Math.max(-MAX_V, Math.min(MAX_V, 0.6 * s.v + 0.4 * (dy / dt)));
    s.lastY = e.clientY; s.lastT = e.timeStamp;
  };
  const onPointerUp = (e) => {
    const s = state.current;
    if (s.pointerId !== e.pointerId) return;
    s.pointerId = null;
    ref.current.classList.remove("active");
    if (s.moved < 6 && e.timeStamp - s.downT < 350) { s.v = 0; onTap?.(); return; } // a tap: "back to normal"
    if (e.timeStamp - s.lastT > 80) s.v = 0;     // finger paused: no fling
    if (Math.abs(s.v) > MIN_V) momentum();
  };

  return (
    <div
      ref={ref}
      className={`trackpad ${hidden ? "hidden" : ""}`}
      role="slider"
      aria-label="Scroll"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <span className="trackpad-grip" />
    </div>
  );
}
