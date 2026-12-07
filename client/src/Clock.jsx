import { useEffect, useRef, useState } from "react";
import { verseAtY, viewH } from "./interaction/dom.js";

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
// Around the clock runs a ring of the chapters of the book being read, a
// quarter of it on the screen (the rest is off the right and bottom edges).
// It turns as you scroll: the chapter being read sits on the corner's
// diagonal, with the fraction read so far already past it. Tap a number to go
// to that chapter.

const RING = true;                                            // the rings of chapters and books around the clock
const HOURS = false;                                          // the hour lines are off for now; set true to bring them back
const SLOT = 26;                                              // arc length per chapter number
const BOOK_R = 66, CH_R = 88;                                 // the lanes' centrelines, from the clock's centre: books inside, chapters outside
const BOOK_PX = 10.5, CH_PX = 11.5;                           // their type sizes; a lane's text path runs a little inside its centreline so the glyphs sit centred in the band
const textR = (r, px) => r - px * 0.36;
const BOOK_GAP = 14;                                          // room between book names along their lane
const BOX = 240;                                              // the SVG square the ring is drawn in, hung off the screen corner

const H = 3600e3;

// a click under the finger as it crosses onto a new event. Android has navigator.vibrate; iOS Safari has no such
// call, but toggling a switch-style checkbox through its label clicks the Taptic engine (iOS 17.4 and later).
let tapSwitch = null;
const haptic = () => {
  try { if (navigator.vibrate) { navigator.vibrate(8); return; } } catch {}
  try {
    if (!tapSwitch) {
      const box = document.createElement("input"); box.type = "checkbox"; box.setAttribute("switch", ""); box.id = "clock-haptic";
      const label = document.createElement("label"); label.htmlFor = box.id;
      for (const el of [box, label]) { el.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px"; document.body.appendChild(el); }
      tapSwitch = label;
    }
    tapSwitch.click();
  } catch {}
};
const keyOf = (p) => (p.minute != null ? `m${p.minute}` : `${p.bookId}:${p.chapter}`);   // one line per minute
const PITCH = 22;                                             // the column's row height, matching --pitch in the stylesheet
let ctx = null;                                               // book names are measured on a canvas in the lane's font (text on a path measures unreliably)
const measure = () => { ctx ??= document.createElement("canvas").getContext("2d"); ctx.font = '500 10.5px "Inter", system-ui, sans-serif'; return (str) => ctx.measureText(str).width; };

export default function Clock({ places, flash = null, events = [], books, mainRef, scrollRef, onChapter, onGo, hidden = false }) {
  // the chapter being read and how far through it, kept up with the scroll
  const [at, setAt] = useState(null);                         // { bookId, chapter, frac }
  useEffect(() => {
    if (!RING) return;
    let raf = 0;
    const compute = () => {
      raf = 0; const m = mainRef?.current; if (!m) return;
      const y = viewH() * 0.45, v = verseAtY(m, y), sec = v?.closest(".section"); if (!sec) return;
      const r = sec.getBoundingClientRect(), frac = Math.max(0, Math.min(1, (y - r.top) / r.height));
      setAt((old) => (old && old.bookId === sec.dataset.book && old.chapter === Number(sec.dataset.chapter) && Math.abs(old.frac - frac) < 0.01 ? old : { bookId: sec.dataset.book, chapter: Number(sec.dataset.chapter), frac }));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(compute); };
    if (scrollRef) scrollRef.current.onScrollRing = schedule;
    schedule();
    return () => { if (scrollRef) scrollRef.current.onScrollRing = null; cancelAnimationFrame(raf); };
  }, [mainRef, scrollRef]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 10e3); return () => clearInterval(t); }, []);
  const [stack, setStack] = useState(false);                  // the events are up out of the clock
  const [active, setActive] = useState(null);                 // the event under the finger (or last crossed)
  const touch = useRef(null), hide = useRef(0);
  useEffect(() => () => clearTimeout(hide.current), []);

  const under = (x, y) => document.elementsFromPoint(x, y).find((el) => el.classList?.contains("clock-item") || el.classList?.contains("clock-hitem"))?.dataset.key ?? null;
  const enter = (k) => { if (!k || k === active) return; setActive(k); haptic(); const p = [...places, ...hours].find((x) => x.key === k || keyOf(x) === k); if (p) onGo?.(p); };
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
    setStack(false); setActive(null);   // the lines go the moment the finger lifts
  };
  // the chapter that took most of each of the last twelve hours: arrivals count a minute each plus the reading time that followed
  const hours = [];
  if (HOURS) for (let h = Math.floor(now / H), i = 0; i < 12; h--, i++) {
    const tally = new Map();
    for (const e of events) { if (Math.floor(e.at / H) !== h) continue; const k = keyOf(e), t = tally.get(k) ?? { ...e, score: 0 }; t.score += 60e3 + (e.dur ?? 0); tally.set(k, t); }
    const top = [...tally.values()].sort((a, b) => b.score - a.score)[0];
    if (top) hours.push({ ...top, key: `h${h}`, hour: h });
  }
  if (hidden) return null;

  const d = new Date(now), min = d.getMinutes() + d.getSeconds() / 60, hr = (d.getHours() % 12) + min / 60;
  const hand = (deg, len, w) => <line x1="22" y1="22" x2={22 + len * Math.sin((deg * Math.PI) / 180)} y2={22 - len * Math.cos((deg * Math.PI) / 180)} strokeWidth={w} strokeLinecap="round" />;
  const recent = places.filter((p) => now - p.at < H);
  const list = places.slice(0, Math.ceil(viewH() / PITCH));   // as many as reach the top of the screen
  // the rings: the marker is the corner's diagonal. Each lane's path starts at 6 o'clock (off the bottom edge) and runs
  // clockwise through 9 and 12, so everything on the visible quarter has a positive offset along it (a glyph before a
  // path's start is not drawn at all). The item being read sits on the marker with the fraction read so far already past it:
  // a chapter's slot is offset by how many chapters it is ahead; a book's name starts its own fraction before the marker,
  // and the names run on along the lane either way with a gap between.
  const book = at && books?.find((b) => b.id === at.bookId), nCh = book?.chapters.length ?? 0;
  const cx = BOX - 55, cy = BOX - 55;
  const lanePath = (r) => `M ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r}`;
  const visible = (r, off) => off > 0 && off < r * Math.PI * 1.5;
  const chMark = (textR(CH_R, CH_PX) * Math.PI * 3) / 4, chSlots = [];
  if (at && nCh) for (let n = 1; n <= nCh; n++) { const off = chMark + (n - at.chapter - at.frac) * SLOT; if (visible(CH_R, off)) chSlots.push({ n, off }); }
  const bookMark = (textR(BOOK_R, BOOK_PX) * Math.PI * 3) / 4, bookSlots = [];
  if (book && books) {
    const w = measure(), bi = books.indexOf(book), through = (at.chapter - 1 + at.frac) / nCh;
    let off = bookMark - through * w(book.name);
    for (let i = bi; i < books.length && visible(BOOK_R, off); i++) { bookSlots.push({ b: books[i], off }); off += w(books[i].name) + BOOK_GAP; }
    off = bookMark - through * w(book.name);
    for (let i = bi - 1; i >= 0; i--) { off -= w(books[i].name) + BOOK_GAP; if (off + w(books[i].name) < 0) break; bookSlots.push({ b: books[i], off }); }
  }
  return (
    <div className={`clock ${stack ? "stacked" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {RING && <svg className="clock-ring" viewBox={`0 0 ${BOX} ${BOX}`} width={BOX} height={BOX} aria-hidden="true">
        <defs><path id="clock-lane-ch" d={lanePath(textR(CH_R, CH_PX))} /><path id="clock-lane-book" d={lanePath(textR(BOOK_R, BOOK_PX))} /></defs>
        {/* one solid disc under both lanes, a shade off the page with a soft lighter edge; the inner lane a shade deeper, with no hard line between */}
        <circle cx={cx} cy={cy} r={CH_R + 11} className="clock-ring-band" />
        <circle cx={cx} cy={cy} r={BOOK_R + 11} className="clock-ring-band inner" />
        <circle cx={cx} cy={cy} r={CH_R + 11} className="clock-ring-edge" />
        {chSlots.map(({ n, off }) => (
          <text key={n} className={`clock-ring-ch ${n === at.chapter ? "cur" : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => onChapter?.(at.bookId, n)}>
            <textPath href="#clock-lane-ch" startOffset={off.toFixed(1)} textAnchor="middle">{n}</textPath>
          </text>
        ))}
        {bookSlots.map(({ b, off }) => (
          <text key={b.id} className={`clock-ring-book ${b === book ? "cur" : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => onChapter?.(b.id, 1)}>
            <textPath href="#clock-lane-book" startOffset={off.toFixed(1)}>{b.name}</textPath>
          </text>
        ))}
      </svg>}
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
            <g key={keyOf(p)} transform={`rotate(${deg} 22 22)`}><line x1="22" y1="1.5" x2="22" y2="5.5" className={`clock-event ${active === keyOf(p) ? "active" : ""} ${flash === keyOf(p) ? "flash" : ""}`} style={{ opacity: 0.35 + 0.65 * (1 - (now - p.at) / H) }} /></g>   /* a line in from the rim at the minute, brighter the nearer to now; lit while its line above is under the finger, and briefly when just made */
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
