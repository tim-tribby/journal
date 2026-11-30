import { useRef } from "react";
import { Icon } from "./icons.jsx";

// Small chips that float in beside the focused thing. Tap to commit, or drag
// the chip a short way in any direction to commit (a "swipe to do it").

const COMMIT_DRAG = 22;

export default function Hints({ anchor, actions, onCommit }) {
  const drag = useRef(null);
  if (!anchor || !actions.length) return null;
  const start = (e, id) => { drag.current = { id, x: e.clientX, y: e.clientY, done: false }; e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => {
    const d = drag.current; if (!d || d.done) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > COMMIT_DRAG) { d.done = true; onCommit(d.id, "swipe"); }
  };
  const end = (e, id) => { const d = drag.current; drag.current = null; e.stopPropagation(); if (d && !d.done && d.id === id) onCommit(id, "tap"); };

  return (
    <div className="hints" style={{ left: anchor.left, top: anchor.top, maxWidth: anchor.width }} onPointerDown={(e) => e.stopPropagation()}>
      {actions.map((a, i) => (
        <button
          key={a.id}
          className="hint"
          style={{ animationDelay: `${80 + i * 55}ms` }}
          onPointerDown={(e) => start(e, a.id)}
          onPointerMove={move}
          onPointerUp={(e) => end(e, a.id)}
          onPointerCancel={() => (drag.current = null)}
        >
          <Icon name={a.glyph} />
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  );
}
