import { useEffect, useRef, useState } from "react";

// A small clock in the bottom-right corner. Its face keeps the time, and the
// events of the last hour are lines in from its rim at the minute they happened:
// a chapter arrived at through the keypad, or one read for a while. Nearer
// the centre, as far out as the hour hand reaches, each past hour with any
// reading has a line too, standing for the chapter that took most of it.
// Put a finger on the clock and the minute lines come up out of it as a
// column of thin horizontal lines, the most recent nearest the clock, while
// the hour lines slide out to the left as a row of vertical ones; draw the
// finger across either and each line it crosses names itself and becomes the
// page underneath. Lift to keep the one last crossed.

const H = 3600e3;
const keyOf = (p) => `${p.bookId}:${p.chapter}`;
const SHOWN = 12;

export default function Clock({ places, events = [], onGo, hidden = false }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 10e3); return () => clearInterval(t); }, []);
  const [stack, setStack] = useState(false);                  // the events are up out of the clock
  const [active, setActive] = useState(null);                 // the event under the finger (or last crossed)
  const touch = useRef(null), hide = useRef(0);
  useEffect(() => () => clearTimeout(hide.current), []);

  const under = (x, y) => document.elementsFromPoint(x, y).find((el) => el.classList?.contains("clock-item") || el.classList?.contains("clock-hitem"))?.dataset.key ?? null;
  const enter = (k) => { if (!k || k === active) return; setActive(k); const p = [...places, ...hours].find((x) => x.key === k || keyOf(x) === k); if (p) onGo?.(p); };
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
  // the chapter that took most of each of the last twelve hours: arrivals count a minute each plus the reading time that followed
  const hours = [];
  for (let h = Math.floor(now / H), i = 0; i < 12; h--, i++) {
    const tally = new Map();
    for (const e of events) { if (Math.floor(e.at / H) !== h) continue; const k = keyOf(e), t = tally.get(k) ?? { ...e, score: 0 }; t.score += 60e3 + (e.dur ?? 0); tally.set(k, t); }
    const top = [...tally.values()].sort((a, b) => b.score - a.score)[0];
    if (top) hours.push({ ...top, key: `h${h}`, hour: h });
  }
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
      <div className="clock-hours">
        {hours.map((p, i) => { const t = new Date(p.hour * H); return (
          <div key={p.key} data-key={p.key} className={`clock-hitem ${active === p.key ? "active" : ""}`} style={{ "--i": i }}>
            <span className="clock-label"><span className="clock-when">{t.getHours() % 12 || 12}{t.getHours() < 12 ? "am" : "pm"}</span> {p.bookName} {p.chapter}</span>
            <span className="clock-vline" />
          </div>
        ); })}
      </div>
      <div className="clock-face" aria-label="Clock">
        <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
          {recent.map((p) => { const m = new Date(p.at), deg = (m.getMinutes() + m.getSeconds() / 60) * 6; return (
            <g key={keyOf(p)} transform={`rotate(${deg} 22 22)`}><line x1="22" y1="1.5" x2="22" y2="5.5" className="clock-event" /></g>   /* a line in from the rim at the event's minute; it reaches further in under a finger */
          ); })}
          {hours.map((p) => { const deg = (new Date(p.hour * H).getHours() % 12) * 30; return (
            <g key={p.key} transform={`rotate(${deg} 22 22)`}><line x1="22" y1="13" x2="22" y2="16.5" className="clock-hourmark" /></g>   /* an hour's line, as far out as the hour hand's tip */
          ); })}
          <g className="clock-hands" stroke="currentColor">{hand(hr * 30, 9, 1.4)}{hand(min * 6, 14, 1)}</g>
          <circle cx="22" cy="22" r="1.1" fill="currentColor" />
        </svg>
      </div>
    </div>
  );
}
