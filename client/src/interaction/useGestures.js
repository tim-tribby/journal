import { useRef } from "react";

// Classifies free-form touch on the text into: tap, strike (a line through
// words), lasso (a drawn loop), or nothing. Vertical scrolling lives on the
// trackpad, so every gesture here is available for meaning.

const TAP_MOVE = 8, TAP_MS = 600;
const dbg = (...a) => window.__gospels?.log.push(a);

// A tap handled here also produces a synthetic `click` ~immediately after,
// which would land on whatever the tap just revealed (e.g. a nav button).
let suppressClicksUntil = 0;
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => {
    if (performance.now() < suppressClicksUntil) { e.stopPropagation(); e.preventDefault(); }
  }, true);
}

const pathLength = (pts) => pts.reduce((n, p, i) => (i ? n + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);

// Count direction reversals along one axis, ignoring jitter under `min` px.
function reversals(pts, axis, min = 6) {
  let dir = 0, run = 0, count = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = pts[i][axis] - pts[i - 1][axis];
    if (!d) continue;
    const sgn = Math.sign(d);
    if (sgn === dir) { run += Math.abs(d); continue; }
    if (run >= min && dir !== 0) count++;
    dir = sgn; run = Math.abs(d);
  }
  return count;
}

export function classify(pts) {
  if (pts.length < 2) return { type: "tap" };
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const dur = pts.at(-1).t - pts[0].t;
  const len = pathLength(pts);
  const gap = Math.hypot(pts.at(-1).x - pts[0].x, pts.at(-1).y - pts[0].y);
  if (Math.max(w, h) < TAP_MOVE && dur < TAP_MS) return { type: "tap" };
  // A squiggle: several back-and-forth reversals in a small area.
  // (a straight strike has none, a drawn loop has one per axis)
  if (Math.max(reversals(pts, "x"), reversals(pts, "y")) >= 3) return { type: "scribble", w, h };
  const closed = gap < Math.max(36, len * 0.3);
  if (w > 24 && h > 16 && closed && len > 90) return { type: "lasso", w, h };
  if (w > 28 && h < 30 && !closed) return { type: "strike", w, h };
  if (w > 24 && h > 16 && len > 140) return { type: "lasso", w, h }; // open-ish loop
  return { type: "none" };
}

// `edgeStart(pt)` may claim a pointer that goes down near an edge; it then
// receives continuous onEdgeMove / onEdgeEnd instead of being classified.
// `freeMode()` true switches to plain dragging: vertical drags scroll the page
// (onFreeScroll / onFreeScrollEnd), rightward drags start the peek from
// anywhere (freePeekStart), and taps, ink and classification are off.
// `anywherePeek()` true lets a clearly rightward drag from anywhere on the
// page become the peek (instead of a strike), via freePeekStart.
// Press spotlight: `onPressStart(pt, target)` runs on pointer-down and may
// claim the press (return true). Any drag cancels it (onPressCancel) and the
// stroke continues as a normal gesture; a clean release commits it
// (onPressCommit) instead of a tap.
export function useGestures({ ignore, edgeStart, onEdgeMove, onEdgeEnd, onTap, onStrike, onLasso, onScribble, onInk, onInkEnd,
  freeMode, freePeekStart, onFreeScroll, onFreeScrollEnd, onFreeTap, anywherePeek, onPressStart, onPressCancel, onPressCommit,
  freeBreakStart, onBreakMove, onBreakEnd, shrinkStart, onShrinkMove, onShrinkEnd }) {
  const g = useRef(null);

  const onPointerDown = (e) => {
    dbg("down", e.pointerId, e.pointerType, e.target.tagName, e.target.className, ignore?.(e.target));
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (ignore?.(e.target)) return;
    const pt = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (freeMode?.()) {
      g.current = { id: e.pointerId, pts: [pt], target: e.target, free: true, axis: null, edge: false, dead: false, moved: 0, lastY: pt.y, lastT: pt.t, v: 0 };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }
    const edge = edgeStart?.(pt, e.target);
    const press = !edge && !!onPressStart?.(pt, e.target);
    g.current = { id: e.pointerId, pts: [pt], target: e.target, edge: !!edge, moved: 0, press, t0: e.timeStamp };
    if (edge) e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    const last = s.pts.at(-1);
    if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < 1.5) return;
    const pt = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    s.pts.push(pt);
    s.moved = Math.max(s.moved, Math.hypot(pt.x - s.pts[0].x, pt.y - s.pts[0].y));
    if (s.free) {
      if (s.dead) return;
      const dx0 = pt.x - s.pts[0].x, dy0 = pt.y - s.pts[0].y;
      if (!s.axis) {
        if (Math.hypot(dx0, dy0) < 8) return;
        s.axis = Math.abs(dx0) >= Math.abs(dy0) ? "x" : "y";
        if (s.axis === "y" && shrinkStart?.(s.pts[0])) s.shrink = true;   // begun on the pinned stack: the drag shrinks or restores it, not the page
        if (s.axis === "x") {
          if (dx0 > 0 && freePeekStart?.(s.pts[0], s.target)) s.edge = true;
          else if (dx0 < 0 && freeBreakStart?.(s.pts[0])) s.brk = true;
          else { s.dead = true; return; }
        }
      }
      if (s.shrink) onShrinkMove?.(dy0);
      else if (s.axis === "y") {
        const dy = pt.y - s.lastY, dt = Math.max(1, pt.t - s.lastT);
        s.v = 0.6 * s.v + 0.4 * (-dy / dt); s.lastY = pt.y; s.lastT = pt.t;
        onFreeScroll?.(-dy);
      } else if (s.edge) onEdgeMove?.(pt, dx0, dy0);
      else if (s.brk) onBreakMove?.(-dx0, pt);
      return;
    }
    if (s.edge) {
      const dx0 = pt.x - s.pts[0].x, dy0 = pt.y - s.pts[0].y;
      // a drag from a pinned line is the peek, unless it is decisively vertical and the stack takes it: then the peek lets go
      if (!s.shrinkChecked && s.moved >= 8) { s.shrinkChecked = true; if (Math.abs(dy0) > 1.5 * Math.abs(dx0) && shrinkStart?.(s.pts[0])) { s.edge = false; s.shrink = true; onEdgeEnd?.(pt, 0); onShrinkMove?.(dy0); return; } }
      onEdgeMove?.(pt, dx0, dy0); return;
    }
    if (s.press) {
      if (s.moved < TAP_MOVE) return;                         // still a press
      s.press = false; onPressCancel?.();                     // dragged: hand off to the ink gestures
    }
    // a decisive vertical drag that began on the pinned stack shrinks or restores it
    if (s.shrink) { onShrinkMove?.(pt.y - s.pts[0].y); return; }
    if (!s.shrinkChecked && s.moved >= 8) {
      s.shrinkChecked = true;
      const dx0 = pt.x - s.pts[0].x, dy0 = pt.y - s.pts[0].y;
      if (Math.abs(dy0) > 1.5 * Math.abs(dx0) && shrinkStart?.(s.pts[0])) { s.shrink = true; onInkEnd?.("none"); e.currentTarget.setPointerCapture?.(e.pointerId); onShrinkMove?.(dy0); return; }
    }
    // a decisive rightward drag anywhere can become the peek
    if (!s.peekChecked && anywherePeek?.()) {
      const dx0 = pt.x - s.pts[0].x, dy0 = pt.y - s.pts[0].y;
      if (Math.hypot(dx0, dy0) >= 14) {
        s.peekChecked = true;
        if (dx0 > 0 && Math.abs(dx0) > 2 * Math.abs(dy0) && freePeekStart?.(s.pts[0])) {
          s.edge = true; onInkEnd?.("none");
          e.currentTarget.setPointerCapture?.(e.pointerId);
          onEdgeMove?.(pt, dx0, dy0);
          return;
        }
      }
    }
    if (s.pts.length === 4) e.currentTarget.setPointerCapture?.(e.pointerId);
    if (s.pts.length >= 3) onInk?.(s.pts);
  };
  const finish = (e, cancelled) => {
    const s = g.current;
    dbg("finish", e.type, e.pointerId, s?.id, s?.pts.length);
    if (!s || s.id !== e.pointerId) return;
    g.current = null;
    if (s.free) {
      suppressClicksUntil = performance.now() + 400;
      if (s.shrink) onShrinkEnd?.();
      else if (s.axis === "y") { const paused = e.timeStamp - s.lastT > 80; onFreeScrollEnd?.(paused ? 0 : s.v); }
      else if (s.edge) { const pt = s.pts.at(-1); onEdgeEnd?.(pt, pt.x - s.pts[0].x); }
      else if (s.brk) { const pt = s.pts.at(-1); onBreakEnd?.(-(pt.x - s.pts[0].x)); }
      else if (!s.axis && s.moved < TAP_MOVE) onFreeTap?.(s.pts[0], s.target);   // taps are off in this mode, except on headings
      return;
    }
    if (s.shrink) { suppressClicksUntil = performance.now() + 400; onShrinkEnd?.(); return; }
    if (s.edge) {
      const pt = s.pts.at(-1);
      if (s.moved < TAP_MOVE) { suppressClicksUntil = performance.now() + 400; onTap?.(s.pts[0], s.target); }
      else onEdgeEnd?.(pt, pt.x - s.pts[0].x);
      return;
    }
    if (s.press) { suppressClicksUntil = performance.now() + 400; onInkEnd?.("none"); onPressCommit?.(); return; }
    // A cancel after real movement is almost always the browser deciding to
    // "scroll" something that cannot scroll; keep what was drawn.
    const kind = cancelled && s.pts.length < 3 ? { type: "none" } : classify(s.pts);
    onInkEnd?.(kind.type);
    if (kind.type === "tap") { suppressClicksUntil = performance.now() + 400; onTap?.(s.pts[0], s.target); }
    else if (kind.type === "strike") onStrike?.(s.pts);
    else if (kind.type === "lasso") onLasso?.(s.pts);
    else if (kind.type === "scribble") onScribble?.(s.pts);
  };
  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e) => finish(e, false),
    onPointerCancel: (e) => finish(e, true),
  };
}
