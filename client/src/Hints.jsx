import { useRef } from "react";
import { Icon } from "./icons.jsx";

// Small chips that float in beside the focused thing. Tap to commit, or drag
// the chip a short way in any direction to commit (a "swipe to do it").
// Commit is triggered by whichever arrives first: pointerup or click. Some
// browsers (iOS in particular) are inconsistent about which one a tap yields.

const COMMIT_DRAG = 22;
const dbg = (...a) => window.__gospels?.log.push(a);

export default function Hints({ anchor, actions, onCommit }) {
  const drag = useRef(null);
  const last = useRef({ id: null, t: 0 });
  if (!anchor || !actions.length) return null;

  const fire = (id, how) => {
    const now = performance.now();
    if (last.current.id === id && now - last.current.t < 600) { dbg("hint-dup", id, how); return; }
    last.current = { id, t: now };
    dbg("hint", id, how);
    onCommit(id, how);
  };
  const start = (e, id) => {
    e.stopPropagation();
    drag.current = { id, x: e.clientX, y: e.clientY, done: false };
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
  };
  const move = (e) => {
    const d = drag.current; if (!d || d.done) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > COMMIT_DRAG) { d.done = true; fire(d.id, "swipe"); }
  };
  const end = (e, id) => {
    const d = drag.current; drag.current = null; e.stopPropagation();
    if (d && !d.done && d.id === id) fire(id, "tap");
  };

  return (
    <div className="hints" style={{ left: anchor.left, top: anchor.top, maxWidth: anchor.width }}
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      {actions.map((a, i) => (
        <button
          key={a.id}
          type="button"
          className="hint"
          style={{ animationDelay: `${80 + i * 55}ms` }}
          onPointerDown={(e) => start(e, a.id)}
          onPointerMove={move}
          onPointerUp={(e) => end(e, a.id)}
          onPointerCancel={(e) => { dbg("hint-cancel", a.id); drag.current = null; }}
          onClick={(e) => { e.stopPropagation(); fire(a.id, "click"); }}
        >
          <Icon name={a.glyph} />
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  );
}
