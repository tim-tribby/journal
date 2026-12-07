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
// Around the clock run two rings, the chapters of the book being read outside
// and the books of the Bible inside, a quarter of them on the screen (the rest
// is off the right and bottom edges). They turn as you scroll: the item being
// read sits on the corner's diagonal, with the fraction read so far already
// past it. Tap a number or a name to go there.
// Like the dial, the rings open into a strip across the bottom of the screen
// (tap them) and close again (pull the strip down). One number `t` runs from
// 0 (rings) to 1 (strip): every curve is a circle through its ring's top point
// with radius r / (1 − t)², so at t = 0 it is the ring, as t grows it flattens
// and its left end sweeps out to the left edge, and at t = 1 it is a line; the
// rings also drop by DROP·t so the strip sits on the bottom edge. The face
// fades as the strip opens.

const RING = true;                                            // the rings of chapters and books around the clock
const HOURS = false;                                          // the hour lines are off for now; set true to bring them back
const SLOT = 26;                                              // arc length per chapter number
const BOOK_R = 66, CH_R = 88;                                 // the lanes' centrelines, from the clock's centre: books inside, chapters outside
const BOOK_PX = 10.5, CH_PX = 11.5;                           // their type sizes; a lane's text path runs a little inside its centreline so the glyphs sit centred in the band
const textR = (r, px) => r - px * 0.36;
const BOOK_GAP = 14;                                          // room between book names along their lane
const BH = 260;                                               // the height of the SVG the rings are drawn in; it spans the screen's width, hung off the bottom-right corner
const CY = BH - 55, CORNER = 55;                              // the clock's centre in it: 55px in from the right and bottom (the corner radius)
const STRIP_BOTTOM = 20;                                      // how far above the bottom edge the strip's inner edge sits at t = 1
const DROP = BH - STRIP_BOTTOM - (CY - (BOOK_R - 11));        // how far the rings drop as they open, so the inner edge lands there
const RHO_MAX = 40000;                                        // past this the arc is a line to the eye
const PULL = 170;                                             // finger travel that opens or closes the strip completely
const TAP_SLOP = 10;
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// the curve for ring radius `r` at shape `t`, in an SVG `W` wide: a circle through the ring's (dropped) top point, growing flat
function curve(r, t, W) {
  const cx = W - CORNER, yTop = CY - r + DROP * t;
  const rho = t >= 1 ? Infinity : Math.min(RHO_MAX, r / ((1 - t) * (1 - t)));
  const cyc = yTop + rho;
  const P = (a) => (rho === Infinity ? [cx + a, yTop] : [cx + rho * Math.sin(a / rho), cyc - rho * Math.cos(a / rho)]);   // the point at arc length a clockwise from the top point
  const path = (L0, L1) => {   // a path running clockwise from arc length −L0 to +L1 (L0 + L1 < the circumference)
    if (rho === Infinity) return `M ${(cx - L0).toFixed(2)} ${yTop.toFixed(2)} L ${(cx + L1).toFixed(2)} ${yTop.toFixed(2)}`;
    const [x0, y0] = P(-L0), [xm, ym] = P((L1 - L0) / 2), [x1, y1] = P(L1);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${rho.toFixed(2)} ${rho.toFixed(2)} 0 0 1 ${xm.toFixed(2)} ${ym.toFixed(2)} A ${rho.toFixed(2)} ${rho.toFixed(2)} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const reach = rho === Infinity ? 2 * W : Math.min(0.95 * Math.PI * rho, 2 * W);   // how far either way the path is drawn
  return { P, path, reach };
}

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
  // the strip: t from 0 (rings) to 1 (strip across the bottom); a tap on the rings opens it, a pull down closes it
  const [t, setT] = useState(0); const tRef = useRef(0), anim = useRef(0), pull = useRef(null);
  const [W, setW] = useState(() => window.innerWidth);
  const svgRef = useRef(null), geom = useRef(null);
  // what a tap on the rings landed on: the chapter number or book name nearest the point along its lane, if any
  const itemAt = (clientX, clientY) => {
    const g = geom.current, box = svgRef.current?.getBoundingClientRect(); if (!g || !box) return null;
    const x = clientX - box.left, y = clientY - box.top, near = (p) => Math.hypot(p[0] - x, p[1] - y);
    let best = null;   // measured from the band's centreline, so a point must be within the band (11px) and near the item along it
    for (const sl of g.chSlots) { const d = near(g.cv.chBand.P(sl.arc)); if (d < 12 && (!best || d < best.d)) best = { d, go: () => onChapter?.(g.at.bookId, sl.n) }; }
    for (const sl of g.bookSlots) for (let k = 0; k <= 1; k += 0.1) { const d = near(g.cv.bookBand.P(sl.arc + k * sl.w)); if (d < 11 && (!best || d < best.d)) best = { d, go: () => onChapter?.(sl.b.id, 1) }; }
    return best;
  };
  useEffect(() => { const f = () => setW(window.innerWidth); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const show = (v) => { tRef.current = v; setT(v); };
  const animateTo = (target) => {
    cancelAnimationFrame(anim.current);
    const from = tRef.current, t0 = performance.now(), dur = 240 * Math.max(0.3, Math.abs(target - from));
    const step = (now) => { const k = Math.min(1, (now - t0) / dur); show(from + (target - from) * easeOut(k)); if (k < 1) anim.current = requestAnimationFrame(step); };
    anim.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(anim.current), []);
  const stripDown = (e) => {
    e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); cancelAnimationFrame(anim.current);
    pull.current = { id: e.pointerId, y: e.clientY, from: tRef.current, moved: false };
  };
  const stripMove = (e) => {
    const g = pull.current; if (!g || g.id !== e.pointerId) return;
    const dy = e.clientY - g.y; if (!g.moved && Math.abs(dy) < TAP_SLOP) return; g.moved = true;
    show(clamp01(g.from - dy / PULL));   // up opens, down closes
  };
  const stripUp = (e, cancelled) => {
    const g = pull.current; if (!g || g.id !== e.pointerId) return; pull.current = null;
    if (cancelled) { animateTo(g.from); return; }
    if (!g.moved) {   // a tap on the rings opens them into the strip; in the strip, where the names read upright, a tap on an item goes there
      if (g.from < 0.5) { animateTo(1); return; }
      itemAt(e.clientX, e.clientY)?.go(); return;
    }
    animateTo(tRef.current > (g.from < 0.5 ? 0.25 : 0.75) ? 1 : 0);
  };
  const [stack, setStack] = useState(false);                  // the events are up out of the clock
  const [active, setActive] = useState(null);                 // the event under the finger (or last crossed)
  const touch = useRef(null), hide = useRef(0);
  useEffect(() => () => clearTimeout(hide.current), []);

  const under = (x, y) => document.elementsFromPoint(x, y).find((el) => el.classList?.contains("clock-item") || el.classList?.contains("clock-hitem"))?.dataset.key ?? null;
  const enter = (k) => { if (!k || k === active) return; setActive(k); haptic(); const p = [...places, ...hours].find((x) => x.key === k || keyOf(x) === k); if (p) onGo?.(p); };
  const down = (e) => {
    if (tRef.current > 0) return;   // the strip is open: the face is away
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
  // the rings, at shape t. The marker (the item being read) is a quarter-turn's half before each ring's top point, i.e. on the
  // corner's diagonal at t = 0; every path starts `reach` before the top point, so an item's offset along it is reach + its arc.
  // The item being read sits on the marker with the fraction read so far already past it: a chapter's slot is offset by how many
  // chapters it is ahead; a book's name starts its own fraction before the marker, and the names run on either way with a gap.
  const book = at && books?.find((b) => b.id === at.bookId), nCh = book?.chapters.length ?? 0;
  const cv = { ch: curve(textR(CH_R, CH_PX), t, W), book: curve(textR(BOOK_R, BOOK_PX), t, W), chBand: curve(CH_R, t, W), bookBand: curve(BOOK_R, t, W), edge: curve(CH_R + 11, t, W), hub: curve(BOOK_R - 11, t, W) };
  const chMark = (textR(CH_R, CH_PX) * Math.PI) / 4, chSlots = [];
  if (at && nCh) for (let n = 1; n <= nCh; n++) { const arc = -chMark + (n - at.chapter - at.frac) * SLOT; if (arc > -cv.ch.reach && arc < cv.ch.reach) chSlots.push({ n, arc, off: cv.ch.reach + arc }); }
  const bookMark = (textR(BOOK_R, BOOK_PX) * Math.PI) / 4, bookSlots = [];
  if (book && books) {
    const w = measure(), bi = books.indexOf(book), through = (at.chapter - 1 + at.frac) / nCh;
    let arc = -bookMark - through * w(book.name);
    for (let i = bi; i < books.length && arc < cv.book.reach; i++) { bookSlots.push({ b: books[i], arc, w: w(books[i].name), off: cv.book.reach + arc }); arc += w(books[i].name) + BOOK_GAP; }
    arc = -bookMark - through * w(book.name);
    for (let i = bi - 1; i >= 0; i--) { arc -= w(books[i].name) + BOOK_GAP; if (arc + w(books[i].name) < -cv.book.reach) break; bookSlots.push({ b: books[i], arc, w: w(books[i].name), off: cv.book.reach + arc }); }
  }
  // the hub: the room inside the inner ring, down to the bottom edge (at t = 1 the strip has no hub: its inner edge is the bottom)
  const hubPath = (() => { const c = cv.hub, [x0] = c.P(-c.reach), [x1] = c.P(c.reach); return `${c.path(c.reach, c.reach)} L ${x1.toFixed(2)} ${BH + 20} L ${x0.toFixed(2)} ${BH + 20} Z`; })();
  geom.current = { cv, chSlots, bookSlots, at };
  const stripHandlers = { onPointerDown: stripDown, onPointerMove: stripMove, onPointerUp: (e) => stripUp(e, false), onPointerCancel: (e) => stripUp(e, true) };
  return (
    <div className={`clock ${stack ? "stacked" : ""} ${t > 0 ? "opening" : ""}`} style={{ "--t": t }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {RING && <svg ref={svgRef} className="clock-ring" viewBox={`0 0 ${W} ${BH}`} width={W} height={BH} aria-hidden="true">
        <defs><path id="clock-lane-ch" d={cv.ch.path(cv.ch.reach, cv.ch.reach)} /><path id="clock-lane-book" d={cv.book.path(cv.book.reach, cv.book.reach)} /></defs>
        {/* one solid band under both lanes, a shade off the page with a soft lighter edge; the inner lane a shade deeper, with no hard line between */}
        <g {...stripHandlers}>
          <path d={cv.chBand.path(cv.chBand.reach, cv.chBand.reach)} className="clock-ring-band" />
          <path d={cv.bookBand.path(cv.bookBand.reach, cv.bookBand.reach)} className="clock-ring-band inner" />
          <path d={hubPath} className="clock-ring-hub" />
          <path d={cv.edge.path(cv.edge.reach, cv.edge.reach)} className="clock-ring-edge" />
        </g>
        {chSlots.map(({ n, off }) => (
          <text key={n} className={`clock-ring-ch ${n === at.chapter ? "cur" : ""}`}>
            <textPath href="#clock-lane-ch" startOffset={off.toFixed(1)} textAnchor="middle">{n}</textPath>
          </text>
        ))}
        {bookSlots.map(({ b, off }) => (
          <text key={b.id} className={`clock-ring-book ${b === book ? "cur" : ""}`}>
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
