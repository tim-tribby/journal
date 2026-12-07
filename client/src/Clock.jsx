import { useEffect, useRef, useState } from "react";

// A small clock in the bottom-right corner. Its face keeps the time, and the
// events of the last hour are lines in from its rim at the minute they happened:
// a chapter arrived at through the keypad, or one read for a while. Put a
// finger on the clock and the events come up out of it as a column of thin
// lines, the most recent nearest the clock; draw the finger upward and each
// line it crosses names itself and becomes the page underneath. Lift to keep
// the one last crossed.

const H = 3600e3;
const keyOf = (p) => `${p.bookId}:${p.chapter}`;
const SHOWN = 12;

export default function Clock({ places, onGo, hidden = false }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 10e3); return () => clearInterval(t); }, []);
  const [stack, setStack] = useState(false);                  // the events are up out of the clock
  const [active, setActive] = useState(null);                 // the event under the finger (or last crossed)
  const touch = useRef(null), hide = useRef(0);
  useEffect(() => () => clearTimeout(hide.current), []);

  const under = (x, y) => document.elementsFromPoint(x, y).find((el) => el.classList?.contains("clock-item"))?.dataset.key ?? null;
  const enter = (k) => { if (!k || k === active) return; setActive(k); const p = places.find((x) => keyOf(x) === k); if (p) onGo?.(p); };
  const down = (e) => {
    e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); clearTimeout(hide.current);
    touch.current = { id: e.pointerId }; setActive(null); setStack(true);
  };
  const move = (e) => {
    const t = touch.current; if (!t || t.id !== e.pointerId) return;
    enter(under(e.clientX, e.clientY));
  };
  const up = (e) => {
    const t = touch.current; if (!t || t.id !== e.pointerId) return; touch.current = null;
    hide.current = setTimeout(() => { setStack(false); setActive(null); }, 700);
  };
  if (hidden) return null;

  const d = new Date(now), min = d.getMinutes() + d.getSeconds() / 60, hr = (d.getHours() % 12) + min / 60;
  const hand = (deg, len, w) => <line x1="22" y1="22" x2={22 + len * Math.sin((deg * Math.PI) / 180)} y2={22 - len * Math.cos((deg * Math.PI) / 180)} strokeWidth={w} strokeLinecap="round" />;
  const recent = places.filter((p) => now - p.at < H);
  const list = places.slice(0, SHOWN);
  return (
    <div className={`clock ${stack ? "stacked" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="clock-stack">
        {list.map((p, i) => { const k = keyOf(p), t = new Date(p.at); return (
          <div key={k} data-key={k} className={`clock-item ${active === k ? "active" : ""}`} style={{ "--i": i }}>
            <span className="clock-label"><span className="clock-when">{t.getHours() % 12 || 12}:{String(t.getMinutes()).padStart(2, "0")}</span> {p.bookName} {p.chapter}</span>
            <span className="clock-line" />
          </div>
        ); })}
      </div>
      <div className="clock-face" aria-label="Clock">
        <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
          {recent.map((p) => { const m = new Date(p.at), deg = (m.getMinutes() + m.getSeconds() / 60) * 6; return (
            <g key={keyOf(p)} transform={`rotate(${deg} 22 22)`}><line x1="22" y1="1.5" x2="22" y2="5.5" className="clock-event" /></g>   /* a line in from the rim at the event's minute; it reaches further in under a finger */
          ); })}
          {[[12, 0], [3, 90], [6, 180], [9, 270]].map(([n, a]) => <text key={n} x={22 + 9 * Math.sin((a * Math.PI) / 180)} y={22 - 9 * Math.cos((a * Math.PI) / 180)} className="clock-hour">{n}</text>)}   {/* the quarter hours, as far from the centre as the hour hand reaches */}
          <g className="clock-hands" stroke="currentColor">{hand(hr * 30, 9, 1.4)}{hand(min * 6, 14, 1)}</g>
          <circle cx="22" cy="22" r="1.1" fill="currentColor" />
        </svg>
      </div>
    </div>
  );
}
