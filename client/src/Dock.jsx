import { useEffect, useMemo, useRef, useState } from "react";
import { useDial, dialVars } from "./dial.js";
import { Icon, iconFor, bookIcon } from "./icons.jsx";

// A thin bar at the foot of the page, like a phone's home bar. A tap on it brings
// a dock up from the bottom: four large buttons in a row, like the bottom row of a
// phone, one for each of the four chapters most often gone to through the
// keypad (ties go to the one gone to last). A tap on a button goes there and
// counts as one more going; the dock is pulled down to close, or the bar tapped
// again. It sits above the dial's strip when that is open, as the keypad card does.

const pick = (events, sections, books) => {
  const tally = new Map();
  for (const e of events) { const k = `${e.bookId}-${e.chapter}`, t = tally.get(k) ?? { ...e, key: k, n: 0, at: 0 }; t.n += 1; t.at = Math.max(t.at, e.at); tally.set(k, t); }
  const icon = new Map();
  for (const s of sections) { const k = `${s.bookId}-${s.chapter}`; if (!icon.has(k)) icon.set(k, s.heading ? iconFor(s.heading) : s.groupName && s.firstOfGroup ? iconFor(s.groupName) : bookIcon(s.bookId)); }
  return [...tally.values()].filter((t) => icon.has(t.key)).sort((a, b) => b.n - a.n || b.at - a.at).slice(0, 4)
    .map((t) => ({ ...t, icon: icon.get(t.key), name: books.find((b) => b.id === t.bookId)?.name ?? t.bookName }));
};

export default function Dock({ events, sections, books, hidden = false, onGo }) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const paths = useMemo(() => pick(events ?? [], sections ?? [], books ?? []), [events, sections, books]);
  const dv = dialVars(useDial());
  const rootRef = useRef(null), drag = useRef(null), suppress = useRef(0);
  useEffect(() => { if (hidden) { setOpen(false); setLeaving(false); } }, [hidden]);
  const close = () => { if (open && !leaving) setLeaving(true); };
  const gone = () => { setLeaving(false); setOpen(false); };
  useEffect(() => { if (!leaving) return; const id = setTimeout(gone, 220); return () => clearTimeout(id); }, [leaving]);   // the slide's end unmounts it; a timer stands in should the animation's end never come
  // pulled down: the dock follows the finger, and goes if let go far or fast enough
  const down = (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { id: e.pointerId, y: e.clientY, d: 0, moved: false, l: e.clientY, lt: performance.now(), v: 0 }; };
  const move = (e) => {
    const g = drag.current, el = rootRef.current; if (!g || g.id !== e.pointerId || !el) return;
    const dy = e.clientY - g.y, now = performance.now();
    if (!g.moved) { if (Math.abs(dy) < 8) return; g.moved = true; g.l = e.clientY; }
    if (now > g.lt) { g.v = 0.6 * g.v + 0.4 * ((e.clientY - g.l) / (now - g.lt)); g.l = e.clientY; g.lt = now; }
    g.d = Math.max(0, dy);
    el.style.transition = "none"; el.style.transform = `translateY(${g.d}px)`;
  };
  const up = (e, cancelled) => {
    const g = drag.current, el = rootRef.current; if (!g || g.id !== e.pointerId) return; drag.current = null;
    if (!g.moved || !el) return;
    suppress.current = performance.now() + 300;
    const go = !cancelled && (g.d > 50 || (g.v > 0.5 && g.d > 16));
    el.style.transition = "transform 0.12s cubic-bezier(.4,0,.8,.4)"; el.style.transform = go ? "translateY(120%)" : "";
    if (go) { el.style.pointerEvents = "none"; el.addEventListener("transitionend", gone, { once: true }); }
  };
  if (hidden || !paths.length) return null;
  return (<>
    <button type="button" className={`dock-tab ${open && !leaving ? "up" : ""}`} style={dv} aria-label={open ? "Close the dock" : "Open the dock"} aria-expanded={open}
      onPointerDown={(e) => e.stopPropagation()} onClick={() => { if (open) close(); else { setLeaving(false); setOpen(true); } }}><i /></button>
    {open && (
      <div ref={rootRef} className={`dock ${leaving ? "leaving" : ""}`} style={dv} role="toolbar" aria-label="Most gone to"
        onPointerDown={down} onPointerMove={move} onPointerUp={(e) => up(e, false)} onPointerCancel={(e) => up(e, true)}
        onClickCapture={(e) => { if (performance.now() < suppress.current) { e.preventDefault(); e.stopPropagation(); } }}
        onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) gone(); }}>
        <div className="dock-row">
          {paths.map((p) => (
            <button key={p.key} type="button" className="dock-key" aria-label={`${p.name} ${p.chapter}`} onClick={() => { onGo?.(p.bookId, p.chapter); close(); }}>
              <span className="dock-cap"><Icon name={p.icon} /></span>
              <small>{p.name} {p.chapter}</small>
            </button>
          ))}
        </div>
      </div>
    )}
  </>);
}
