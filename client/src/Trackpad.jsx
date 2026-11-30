import { useEffect, useRef } from "react";

const GAIN = 1;         // 1:1 with the finger, same as native scrolling
const FRICTION = 0.95;  // momentum decay per frame
const MIN_V = 0.02;     // px/ms below which momentum stops
const MAX_V = 2.5;      // px/ms cap on fling velocity

export default function Trackpad() {
  const ref = useRef(null);
  const state = useRef({ pointerId: null, lastY: 0, lastT: 0, v: 0, raf: 0, pending: 0, flush: 0 });

  // Coalesce scroll deltas so the page moves at most once per frame.
  const queueScroll = (dy) => {
    const s = state.current;
    s.pending += dy;
    if (!s.flush) {
      s.flush = requestAnimationFrame(() => {
        s.flush = 0;
        // Only ever move by whole pixels; keep the fractional remainder so slow
        // drags still add up. Sub-pixel scroll positions make text shimmer.
        const d = Math.trunc(s.pending); s.pending -= d;
        if (d) window.scrollBy(0, d);
      });
    }
  };

  // Block every other way of scrolling the page.
  useEffect(() => {
    const inside = (t) => ref.current && ref.current.contains(t);
    // We do all scrolling ourselves, so native touch scrolling is always off.
    const onTouchMove = (e) => e.preventDefault();
    const onWheel = (e) => {
      if (inside(e.target)) { e.preventDefault(); window.scrollBy(0, e.deltaY); }
      else e.preventDefault();
    };
    const onKey = (e) => {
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
      if (d) window.scrollBy(0, d);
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
    window.scrollTo(0, Math.round(window.scrollY)); // start from a whole pixel
    s.pointerId = e.pointerId; s.lastY = e.clientY; s.lastT = e.timeStamp; s.v = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
    ref.current.classList.add("active");
  };
  const onPointerMove = (e) => {
    const s = state.current;
    if (s.pointerId !== e.pointerId) return;
    const dy = (s.lastY - e.clientY) * GAIN;      // drag up = scroll down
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
    if (e.timeStamp - s.lastT > 80) s.v = 0;     // finger paused: no fling
    if (Math.abs(s.v) > MIN_V) momentum();
  };

  return (
    <div
      ref={ref}
      className="trackpad"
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
