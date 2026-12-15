import { useEffect, useMemo, useRef, useState } from "react";
import { verseAtY, viewH } from "./interaction/dom.js";
import { setDial } from "./dial.js";
import { Icon, iconFor, bookIcon, ICON_PATHS } from "./icons.jsx";
import { DishGlyph, DishIcon } from "./DishIcon.jsx";
import { useDivisions } from "./Keypad.jsx";

// A round button in the bottom-right corner, where a clock once was: it shows
// the icon of the section being read (its heading's, or its group's, or its
// book's), and a tap on it brings up the dock of the chapters most gone to.
// The clock's events are kept for the column above it: the
// events of the last hour, and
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
// is off the right and bottom edges). Open into the strip, one more row comes
// in between them, the sections of the book; it is not shown in the rings. They turn as you scroll: the item being
// read sits on the corner's diagonal, with the fraction read so far already
// past it. Tap a number or a name to go there.
// Like the dial, the rings open into a strip across the bottom of the screen
// (tap them) and close again (pull the strip down). One number `t` runs from
// 0 (rings) to 1 (strip): every curve is a circle through its ring's top point
// with radius r / (1 − t)², so at t = 0 it is the ring, as t grows it flattens
// and its left end sweeps out to the left edge, and at t = 1 it is a line; the
// rings also drop by drop·t so the strip sits on the bottom edge. The face
// stays put at the far right, in front of the strip. Pressing the rings
// shrinks them a little under the finger. In the strip, a drag down puts its
// bottom row, the recents, away under the screen's edge (`hide`, 0 to 1; the
// type keeps its size), and, that away, bends it back into the rings; a drag
// up brings it back; a drag
// along a row moves that row, and the page with it, and coasts on when flung;
// a tap on an item goes there.

const RING = true;                                            // the rings of chapters and books around the clock
const HOURS = false;                                          // the hour lines are off for now; set true to bring them back
const SLOT = 18, SLOT1 = 17, CH_GAP = 12;                     // arc length per chapter number in the rings, and in the strip; the room after a titled chapter
const BOOK_R = 66, ROW = 22, ROW1 = 33.4;                     // the books ring's centreline, from the clock's centre; a row's height in the rings, and in the strip (a little taller)
// the rows sit a row apart: at t the pitch is ROW + (ROW1 − ROW)·t; the books are the rings' inner ring at BOOK_R, and the chapters at
// BOOK_R + pitch beyond them (in the Bible their numbers alone; on the other shelves each chapter's number and its title together,
// the title alone where a book has one chapter);
// the recents (the chapters last gone to, their icons with their names under) in a taller row (TAB_EXTRA more) under the books, a row the strip alone has: the hub's edge moves in by it as the strip opens to make room
const CH_R = BOOK_R + ROW;
const BOOK_PX = 10.5, CH_PX = 11.5;                           // their type sizes; a row's text path runs a little inside its centreline so the glyphs sit centred in the band
const textR = (r, px) => r - px * 0.36;
const BOOK_GAP = 14;                                          // room between book names along their lane
const BH = 260;                                               // the height of the SVG the rings are drawn in; it spans the screen's width, hung off the bottom-right corner
const CY = BH - 55, CORNER = 55;                              // the clock's centre in it: 55px in from the right and bottom (the corner radius)
const FACE_GAP = 4;                                           // the face sits this far in from the corner (styles.css --gap)
const STRIP_BASE = 12, HOME_CLEAR = 14;                       // the strip's inner edge (the tabs' feet) sits this far up from the bottom edge at t = 1, on the screen: or, on a phone with a home indicator, this far short of its safe-area inset, so the tabs stand just over the bar
const dropFor = (base) => BH - base - (CY - (BOOK_R - ROW1 * (1.5 + TAB_EXTRA)));   // how far the rings drop as they open, so the strip's inner edge (under the parts row) lands `base` (the drawing's units) up from the bottom edge
const RHO_MAX = 40000;                                        // past this the arc is a line to the eye
const PULL = 170;                                             // finger travel that opens or closes the strip completely
const PRESS = 0.06;                                           // how much the rings and face shrink under the finger
const ZOOM_MIN = 1.35;                                        // the open strip's zoom: it is drawn at this scale, so its rows and type read large (the zoom does not change)
const TAB_EXTRA = 0.4;                                        // the recents row is this much taller than the others, for the names under the icons
const HIDE_MAX = 1, HIDE_ROWS = [ROW1 * (1 + TAB_EXTRA) * ZOOM_MIN, ROW1 * ZOOM_MIN];   // how many of the strip's bottom rows a drag down can put away (the recents alone; the books stay), and the finger travel per row: the row's height on the screen, so the row follows the finger
const hidePx = (h) => (h <= 1 ? h * HIDE_ROWS[0] : HIDE_ROWS[0] + (h - 1) * HIDE_ROWS[1]), hideAt = (px) => (px <= HIDE_ROWS[0] ? px / HIDE_ROWS[0] : 1 + (px - HIDE_ROWS[0]) / HIDE_ROWS[1]);   // rows put away ↔ finger travel
const GAP = 10;                                               // extra room between items per unit of zoom
const TAP_SLOP = 10;
const MARK = 1 / 3;                                           // where the item being read sits across the open strip: at the end of its first third (a hairline marks it)
const markX = (W) => W * MARK;
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const safeBottom = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sab")) || 0;   // styles.css: env(safe-area-inset-bottom)
// the curve for ring radius `r` at shape `t`, in an SVG `W` wide: a circle through the ring's (dropped) top point, growing flat
function curve(r, t, W, drop) {
  const cx = W - CORNER, yTop = CY - r + drop * t;
  const rho = t >= 1 ? Infinity : Math.min(RHO_MAX, r / ((1 - t) * (1 - t)));
  const cyc = yTop + rho;
  const P = (a) => (rho === Infinity ? [cx + a, yTop] : [cx + rho * Math.sin(a / rho), cyc - rho * Math.cos(a / rho)]);   // the point at arc length a clockwise from the top point
  const path = (L0, L1) => {   // a path running clockwise from arc length −L0 to +L1 (L0 + L1 < the circumference)
    if (rho === Infinity) return `M ${(cx - L0).toFixed(2)} ${yTop.toFixed(2)} L ${(cx + L1).toFixed(2)} ${yTop.toFixed(2)}`;
    const [x0, y0] = P(-L0), [xm, ym] = P((L1 - L0) / 2), [x1, y1] = P(L1);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${rho.toFixed(2)} ${rho.toFixed(2)} 0 0 1 ${xm.toFixed(2)} ${ym.toFixed(2)} A ${rho.toFixed(2)} ${rho.toFixed(2)} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const reach = Math.min(rho === Infinity ? Infinity : 0.95 * Math.PI * rho, cx + 60);   // how far either way the path is drawn: as far as the screen's left edge and a little past it (the top point sits CORNER in from the right edge), no further: every unit of path is laid out each frame, the type along it most of all
  return { P, path, reach };
}

const H = 3600e3;
const TAB_W = 48, TAB_GAP = 2, TAB_IN = 3, TAB_PAD = 4, TAB_MAX = 10, TAB_NAME_PX = 8;   // the recents row's tabs: one per chapter last gone to (this many at most, and as many as fit), its icon with its name under it, set close together from the left of the strip (the row does not scroll) this wide, this far apart, this far in from the gutter and the screen's edge, their tops this far under the hairline above and their feet on the strip's inner edge; the name's type size (the drawing's units)
const HEAD_W = 40;                                            // the gutter's width on the screen (styles.css .clock-head)
const PART_COLOR = { "The Bible": "#a9823f", "Books": "#5f8f79", "Wikipedia": "#4f82ab", "Recipes": "#b56d4c", "Journal": "#8c6ea8" };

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
const keyOf = (p) => (p.minute != null ? `m${p.minute}:${p.bookId}:${p.chapter}` : `${p.bookId}:${p.chapter}`);   // one line per chapter in the hour, at the minute of its first rest
const PITCH = 22;                                             // the column's row height, matching --pitch in the stylesheet
let ctx = null;                                               // book names are measured on a canvas in the lane's font (text on a path measures unreliably)
const widthCaches = new Map();
const measureAt = (px) => { ctx ??= document.createElement("canvas").getContext("2d"); let cache = widthCaches.get(px); if (!cache) widthCaches.set(px, (cache = new Map())); return (str) => { let v = cache.get(str); if (v == null) { ctx.font = `500 ${px}px "Inter", system-ui, sans-serif`; v = ctx.measureText(str).width; cache.set(str, v); } return v; }; };
const measure = () => measureAt(BOOK_PX);

export default function Clock({ api, onOpenKeys, onFace, tabDesign = "underline", places, events = [], books, sections = [], groups = [], mainRef, scrollRef, onChapter, onGo, hidden = false }) {
  // the chapter being read and how far through it, kept up with the scroll
  const [at, setAt] = useState(null);                         // { bookId, chapter, frac }
  useEffect(() => {
    if (!RING) return;
    let raf = 0;
    const compute = () => {
      raf = 0; const m = mainRef?.current; if (!m) return;
      const y = viewH() * 0.45, v = verseAtY(m, y), sec = v?.closest(".section"); if (!sec) return;
      const r = sec.getBoundingClientRect(), fracS = clamp01((y - r.top) / r.height), index = Number(sec.dataset.index);
      // the fraction through the chapter: from its first section's top to the next chapter's (the next book's first, after a
      // book's last chapter). The chapter is the one whose span holds the line: above its first section's top (in the gap and
      // heading over it, where the nearest verse is already this chapter's) the line is still in the chapter before, nearly
      // through it, so the numbers run on without a jump at the boundary
      const bookId = sec.dataset.book; let chapter = Number(sec.dataset.chapter);
      const bi = books?.findIndex((b) => b.id === bookId) ?? -1, nextBook = bi >= 0 ? books[bi + 1] : null;
      const topOf = (el) => el?.getBoundingClientRect().top;
      const c0 = document.getElementById(`${bookId}-${chapter}`);
      let top = topOf(c0) ?? r.top, end = topOf(document.getElementById(`${bookId}-${chapter + 1}`)) ?? topOf(nextBook && document.getElementById(`${nextBook.id}-1`)) ?? Math.max(r.bottom, top + 1);
      if (c0 && y < top && chapter > 1) { const cp = topOf(document.getElementById(`${bookId}-${chapter - 1}`)); if (cp != null) { chapter -= 1; end = top; top = cp; } }
      const frac = c0 ? clamp01((y - top) / (end - top)) : fracS;
      setAt((old) => (old && old.index === index && old.chapter === chapter && Math.abs(old.frac - frac) < 0.005 && Math.abs(old.fracS - fracS) < 0.005 ? old : { bookId, chapter, frac, index, fracS }));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(compute); };
    if (scrollRef) scrollRef.current.onScrollRing = schedule;
    schedule();
    return () => { if (scrollRef) scrollRef.current.onScrollRing = null; cancelAnimationFrame(raf); };
  }, [mainRef, scrollRef, books]);
  // every chapter of every book in the library's order, and where each book's run starts in it
  const { allCh, chBase } = useMemo(() => { const allCh = [], chBase = new Map(); for (const b of books ?? []) { chBase.set(b.id, allCh.length); const titled = !!b.library && b.library.id !== "bible"; b.chapters.forEach((c, i) => allCh.push({ bookId: b.id, n: i + 1, titled, label: titled ? (b.library.id === "books" && b.chapters.length > 1 ? `${i + 1} ${c.title ?? ""}`.trim() : c.title ?? String(i + 1)) : String(i + 1) })); } return { allCh, chBase }; }, [books]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 10e3); return () => clearInterval(t); }, []);
  // the shape: t from 0 (rings) to 1 (strip across the bottom), press (the finger on the rings), zoom (the strip's size)
  const { divisions } = useDivisions(books, sections);
  // the parts: the shelves of the library, the Bible one of them (both testaments together under its name), each a run of books
  // drawn in the strip as coloured tiles with an icon each: the Bible a cross, the other shelves their own icons
  const parts = useMemo(() => { const out = []; for (const b of books ?? []) { const name = b.library?.name ?? "The Bible", last = out[out.length - 1]; if (last && last.name === name) last.books.push(b); else out.push({ name, books: [b], icon: b.testament ? "cross" : b.library?.icon ?? "book", color: PART_COLOR[name] ?? "#6f7a7c" }); } return out; }, [books]);
  const [shape, setShapeState] = useState({ t: 0, press: 0, zoom: ZOOM_MIN, hide: 0 }); const shapeRef = useRef(shape), anim = useRef(0), drag = useRef(null);
  const setShape = (v) => { shapeRef.current = v; setShapeState(v); };
  const [W, setW] = useState(() => window.innerWidth);
  const [sab, setSab] = useState(() => safeBottom());   // the safe-area inset at the bottom (the home indicator's), in px
  useEffect(() => { const f = () => { setW(window.innerWidth); setSab(safeBottom()); }; window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const svgRef = useRef(null), geom = useRef(null);
  const animate = (to, ms) => {
    cancelAnimationFrame(anim.current);
    const from = { ...shapeRef.current }, t0 = performance.now();
    const step = (now) => {
      const x = Math.min(1, (now - t0) / ms), e = easeOut(x);
      setShape({ t: from.t + ((to.t ?? from.t) - from.t) * e, press: from.press + ((to.press ?? from.press) - from.press) * e, zoom: from.zoom + ((to.zoom ?? from.zoom) - from.zoom) * e, hide: from.hide + ((to.hide ?? from.hide) - from.hide) * e });
      if (x < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(anim.current), []);
  // a point on the screen, in the drawing's own coordinates (the strip's zoom scales the drawing about the marker's foot)
  const unscaled = (clientX, clientY) => {
    const box = svgRef.current?.getBoundingClientRect(), k = 1 + (shapeRef.current.zoom - 1) * shapeRef.current.t, xm = markX(W);
    const x = clientX - (box?.left ?? 0), y = clientY - (box?.top ?? 0);
    return [xm + (x - xm) / k, BH + (y - BH) / k];
  };
  // what a tap on the strip landed on: the chapter number or book name nearest the point along its row, if any
  const itemAt = (clientX, clientY) => {
    const g = geom.current; if (!g) return null;
    const [x, y] = unscaled(clientX, clientY), near = (p) => Math.hypot(p[0] - x, p[1] - y);
    let best = null;   // measured from the band's centreline, so a point must be within the band and near the item along it
    // the item tapped last, tapped again once it is the current one, opens the keypad at its own level instead: the chapter pad for a chapter, the division's books for a book, the book's groups for a section, the shelf's divisions for a division, the shelves for a part
    const again = (key, isCur) => isCur && onOpenKeys && (lastTap.current === key || lastTap.current === "*");
    const pick = (key, open, go) => () => { if (again(key, open !== null) && open) { lastTap.current = null; open(); } else { lastTap.current = key; go(); } };
    for (const sl of g.chSlots) for (let q = 0; q <= 1; q += 0.1) { const d = near(g.cv.chBand.P(sl.arc + q * sl.w)); if (d < 12 && (!best || d < best.d)) best = { d, go: pick(`ch:${sl.bookId}:${sl.n}`, sl.bookId === g.at.bookId && sl.n === g.at.chapter ? () => onOpenKeys(sl.bookId, "chapter") : null, () => onChapter?.(sl.bookId, sl.n)) }; }
    for (const row of g.nameRows) for (const sl of row.slots) for (let k = 0; k <= 1; k += 0.1) { const d = near(row.band.P(sl.arc + k * sl.w)); if (d < (row.still ? 24 : 11) && (!best || d < best.d)) best = { d, go: row.key === "recent" ? (() => { const p = g.recent[sl.i]; return pick(`recent:${p.key}`, sl.i === row.cur ? () => onOpenKeys(p.bookId, "chapter") : null, () => onChapter?.(p.bookId, p.chapter)); })() : pick(`${row.key}:${sl.i}`, sl.i === row.cur ? () => onOpenKeys(row.key === "book" ? g.books[sl.i]?.id : row.key === "div" ? g.divisions[sl.i]?.books[0]?.id : row.key === "part" ? g.parts[sl.i]?.books[0]?.id : groups[sl.i]?.bookId, row.key === "book" ? "book" : row.key === "div" ? "div" : row.key === "part" ? "lib" : "group") : null, () => seekNames(row.key, sl.i, 0)) }; }
    return best;
  };
  // scroll the page so that a point of a chapter's section is at the reading point; returns the pixels moved
  const scrollSo = (yAtRef) => { const sr = scrollRef?.current; if (!sr?.scrollTo) return 0; const before = sr.y; sr.scrollTo(before + yAtRef - viewH() * 0.45); return sr.y - before; };
  const seekChapter = (bookId, ch, frac) => { const el = document.getElementById(`${bookId}-${ch}`); if (!el) return 0; const r = el.getBoundingClientRect(); return scrollSo(r.top + clamp01(frac) * r.height); };
  const seekSection = (index, fracS) => { const el = mainRef?.current?.querySelector(`.section[data-index="${index}"]`); if (!el) return 0; const r = el.getBoundingClientRect(); return scrollSo(r.top + clamp01(fracS) * r.height); };
  // a names row's item i, a fraction `through` into it, as a place on the page
  const seekNames = (row, i, through) => {
    const G = geom.current; if (!G) return 0;
    if (row === "sec") { const g = groups[i]; if (!g) return 0; const n = g.end - g.start + 1, u = Math.min(n - 0.001, through * n); return seekSection(g.start + Math.floor(u), u - Math.floor(u)); }
    if (row === "book") { const b = G.books[i]; if (!b) return 0; const m = b.chapters.length, u = Math.min(m - 0.001, through * m); return seekChapter(b.id, 1 + Math.floor(u), u - Math.floor(u)); }
    if (row === "div" || row === "part") { const d = (row === "div" ? G.divisions : G.parts)[i]; if (!d) return 0; const m = d.books.length, u = Math.min(m - 0.001, through * m); return seekNames("book", G.books.indexOf(d.books[Math.floor(u)]), u - Math.floor(u)); }
    return 0;
  };
  const stripDown = (e, row) => {
    e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); cancelAnimationFrame(anim.current);
    const sh = shapeRef.current;
    drag.current = { kind: sh.t < 0.5 ? "dial" : "strip", row, id: e.pointerId, x: e.clientX, y: e.clientY, t0: sh.t, h0: sh.hide, moved: false, vx: 0, vy: 0, lx: e.clientX, ly: e.clientY, lt: performance.now(), ratio: 0 };
    if (drag.current.kind === "dial") animate({ press: 1 }, 120);
  };
  const stripMove = (e) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return;
    const dy = e.clientY - g.y, dx = e.clientX - g.x, now = performance.now(), stepX = e.clientX - g.lx, sh = shapeRef.current;
    if (now > g.lt) { g.vy = 0.6 * g.vy + 0.4 * ((e.clientY - g.ly) / (now - g.lt)); g.vx = 0.6 * g.vx + 0.4 * (stepX / (now - g.lt)); g.ly = e.clientY; g.lt = now; }
    g.lx = e.clientX;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < TAP_SLOP) return; g.moved = true;
      if (g.kind === "dial") animate({ press: 0 }, 150);
      // on a strip row a sideways drag moves that row (and the page with it); up or down resizes the strip
      if (g.kind === "strip" && sh.t >= 1 && g.row !== "hub" && g.row !== "part" && Math.abs(dx) > Math.abs(dy) && geom.current?.at) {
        const G = geom.current; g.kind = "lane";
        if (g.row === "ch") { g.P = G.g0 + G.at.frac; }
        else { const row = G.nameRows.find((r) => r.key === g.row); if (!row) { g.kind = "strip"; return; } g.i = row.cur; g.pos = row.through * row.width(row.cur); }
        return;
      }
    }
    const k = 1 + (sh.zoom - 1) * sh.t;
    if (g.kind === "lane") {   // the text follows the finger: the reading point moves the other way along the row
      const G = geom.current; if (!G?.at) return; let moved = 0;
      if (g.row === "ch") {   // the position (a chapter counted from 1, and the fraction through it) runs on from one chapter to the next, each its own width
        let i = Math.floor(g.P), pos = (g.P - i) * G.chW(i - 1) - stepX / k;
        while (pos >= G.chW(i - 1) && i < G.allCh.length) { pos -= G.chW(i - 1); i++; }
        while (pos < 0 && i > 1) { i--; pos += G.chW(i - 1); }
        pos = Math.max(0, Math.min(G.chW(i - 1) * 0.999, pos)); g.P = i + pos / G.chW(i - 1);
        const c = G.allCh[i - 1]; if (c) moved = seekChapter(c.bookId, c.n, g.P - i);
      }
      else {   // along a names row: the position runs on from one name to the next, across the gaps
        const row = G.nameRows.find((r) => r.key === g.row); if (!row) return;
        g.pos -= stepX / k;
        while (g.pos > row.width(g.i) + row.gap && g.i < row.n - 1) { g.pos -= row.width(g.i) + row.gap; g.i++; }
        while (g.pos < -row.gap && g.i > 0) { g.i--; g.pos += row.width(g.i) + row.gap; }
        // the running position may stand in the gap either side of the name (it is only clamped at the row's two ends): clamped to the name on
        // every move, a slow drag could never gather the gap's width in one step, and stuck at the start of a name going back (at its end going on)
        g.pos = Math.max(g.i > 0 ? -row.gap : 0, Math.min(row.width(g.i) + (g.i < row.n - 1 ? row.gap : 0), g.pos));
        moved = seekNames(row.key, g.i, clamp01(g.pos / row.width(g.i)));
      }
      if (stepX) g.ratio = 0.5 * g.ratio + 0.5 * Math.abs(moved / (stepX / k));
      return;
    }
    if (g.kind === "dial") { setShape({ ...sh, t: clamp01(g.t0 - dy / PULL), press: 0, hide: 0 }); return; }   // up opens the rings, into the whole strip (any row put away comes back)
    // the strip: down puts its bottom rows away one by one, and, all away, bends it back into the rings; up brings them back
    const budget = hidePx(HIDE_MAX) - hidePx(g.h0);
    if (dy <= budget) setShape({ ...sh, t: g.t0, press: 0, hide: Math.max(0, Math.min(HIDE_MAX, hideAt(hidePx(g.h0) + dy))) });
    else setShape({ ...sh, t: clamp01(g.t0 - (dy - budget) / PULL), press: 0, hide: HIDE_MAX });
  };
  const stripUp = (e, cancelled) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return; drag.current = null;
    const sh = shapeRef.current;
    if (g.kind === "dial") {
      if (!g.moved && !cancelled) animate({ t: 1, press: 0, hide: 0 }, 420);        // a tap on the rings opens them, into the whole strip
      else animate({ t: cancelled ? g.t0 : sh.t > 0.25 ? 1 : 0, press: 0, hide: 0 }, 200);
    } else if (g.kind === "lane") {
      if (!cancelled && performance.now() - g.lt < 80 && scrollRef?.current?.fling) { const k = 1 + (sh.zoom - 1) * sh.t; const v = -(g.vx / k) * g.ratio; if (Number.isFinite(v)) scrollRef.current.fling(v); }   // coast on
    } else if (!g.moved) {
      if (!cancelled && sh.t >= 1) itemAt(e.clientX, e.clientY)?.go();           // a tap on an item in the strip goes there
    } else {
      const closing = !cancelled && (sh.t < 0.5 || (g.vy > 0.4 && sh.t < 0.92));
      const hide = cancelled ? g.h0 : Math.max(0, Math.min(HIDE_MAX, Math.round(sh.hide + (g.vy > 0.3 ? 0.4 : g.vy < -0.3 ? -0.4 : 0))));   // the rows settle on a whole number put away, a flick carrying them on
      animate({ t: closing ? 0 : 1, press: 0, hide }, 160 + 260 * Math.max(Math.abs((closing ? 0 : 1) - sh.t), Math.abs(hide - sh.hide) / 2));
    }
  };
  const [stack, setStack] = useState(false);                  // the events are up out of the clock
  const [active, setActive] = useState(null);                 // the event under the finger (or last crossed)
  const touch = useRef(null), hide = useRef(0);
  // the paths gone, newest first, one per chapter, each with its icon: a swipe up on the button runs back through the older ones, a swipe down forward through the newer
  const chapterIcon = useMemo(() => { const icon = new Map(); for (const sec of sections) { const k = `${sec.bookId}-${sec.chapter}`; if (!icon.has(k)) icon.set(k, sec.heading ? iconFor(sec.heading) : sec.groupName && sec.firstOfGroup ? iconFor(sec.groupName) : bookIcon(sec.bookId)); } return icon; }, [sections]);   // a chapter's icon: its first heading's, or its group's, or its book's; the face and the recents show the same
  // a chapter's name where it is shown on its own: a titled one (a recipe, a journal entry, an article) by its title, a Bible chapter or a book's by its book and number
  const chTitle = useMemo(() => { const m = new Map(); for (const b of books ?? []) if (b.library && b.library.id !== "bible" && b.library.id !== "books") for (const c of b.chapters) if (c.title) m.set(`${b.id}-${c.chapter}`, c.title); return m; }, [books]);
  const nm = (bookId, name, chapter) => chTitle.get(`${bookId}-${chapter}`) ?? `${name} ${chapter}`;
  const chapterDish = useMemo(() => { const m = new Map(); for (const sec of sections) if (sec.dish) m.set(`${sec.bookId}-${sec.chapter}`, sec.dish); return m; }, [sections]);   // a recipe's dish, for its tab's coloured icon
  const recentPaths = useMemo(() => {
    const icon = chapterIcon;
    const seen = new Set(), out = [];
    for (const e of [...events].sort((a, b) => b.at - a.at)) { const k = `${e.bookId}-${e.chapter}`; if (seen.has(k) || !icon.has(k)) continue; seen.add(k); out.push({ ...e, key: k, icon: icon.get(k), dish: chapterDish.get(k), name: (books ?? []).find((b) => b.id === e.bookId)?.name ?? e.bookName }); }
    return out;
  }, [events, chapterIcon, chapterDish, books]);
  const [lift, setLift] = useState(null);                     // the button drawn like a joystick: { off (the column's travel, up positive), k (paths back, or forward if negative), col (the column), settle, target }
  const DISC = 102, LIFT_PITCH = DISC + 10, LIFT_GAIN = 1;     // the discs' size and pitch in the column; the column moves with the finger, pixel for pixel
  const lastTap = useRef(null);                               // the strip item tapped last: tapped again, once current, it opens the keypad
  useEffect(() => () => clearTimeout(hide.current), []);

  const under = (x, y) => document.elementsFromPoint(x, y).find((el) => el.classList?.contains("clock-item") || el.classList?.contains("clock-hitem"))?.dataset.key ?? null;
  const enter = (k) => { if (!k || k === active) return; setActive(k); haptic(); const p = [...places, ...hours].find((x) => x.key === k || keyOf(x) === k); if (p) onGo?.(p); };
  // the column of events is brought up by holding the plus above the dial (not by the face): the holder calls these as the finger presses, moves and lifts
  if (api) api.current = {
    press: () => { clearTimeout(hide.current); cancelAnimationFrame(anim.current); setActive(null); setStack(true); animate({ press: 1 }, 120); },
    move: (x, y) => enter(under(x, y)),
    release: () => { setStack(false); setActive(null); animate({ press: 0 }, 150); },
    arrived: () => { lastTap.current = "*"; },   // come here by the keypad: we are centred, so one tap on any current item in the strip opens the keypad again
  };
  const down = (e) => {
    e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); clearTimeout(hide.current); cancelAnimationFrame(anim.current);
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, lifting: false, k: 0, open: shapeRef.current.t > 0 }; setActive(null);
    animate({ press: 1 }, 120);   // the face gives a little under the finger, like the rings
  };
  const move = (e) => {
    const t = touch.current; if (!t || t.id !== e.pointerId) return;
    const dx = e.clientX - t.x, dy = t.y - e.clientY;
    if (!t.moved && Math.hypot(dx, dy) > TAP_SLOP) { t.moved = true; animate({ press: 0 }, 150); if (Math.abs(dy) > Math.abs(dx) && recentPaths.length) t.lifting = true; }
    if (t.lifting) {   // drawn up or down like a joystick: the rings stay and clip it. The column is the paths in time: up runs back to the older ones (below the current), down forward to the newer (above it)
      if (!t.col) {   // the column is fixed for the drag's length: the paths older than the current chapter below it, the newer ones above (none, if the chapter was not come to by a path)
        const i = at ? recentPaths.findIndex((p) => p.bookId === at.bookId && p.chapter === at.chapter) : -1;
        t.col = { below: recentPaths.slice(i + 1), above: i > 0 ? recentPaths.slice(0, i).reverse() : [] };
      }
      const { below, above } = t.col, max = below.length * LIFT_PITCH, min = -above.length * LIFT_PITCH;
      let off = dy * LIFT_GAIN; if (off > max) off = max + (off - max) * 0.25; else if (off < min) off = min + (off - min) * 0.25;   // past the last disc either way the column gives only a little
      t.k = Math.min(below.length, Math.max(-above.length, Math.round(off / LIFT_PITCH)));
      if (t.k !== (t.kLast ?? 0)) { haptic(); t.kLast = t.k; }
      setLift({ off, k: t.k, col: t.col, settle: false });
      return;
    }
    enter(under(e.clientX, e.clientY));
  };
  const up = (e) => {
    const t = touch.current; if (!t || t.id !== e.pointerId) return; touch.current = null;
    setStack(false); setActive(null);   // the lines go the moment the finger lifts
    animate({ press: 0 }, 150);
    if (t.lifting) {   // let go: the disc nearest the centre settles there, and the page goes to its path; the column is let go of once the page is there (see below), the disc then being the current one
      const col = t.col ?? { below: [], above: [] }, p = e.type !== "pointercancel" ? (t.k > 0 ? col.below[t.k - 1] : t.k < 0 ? col.above[-t.k - 1] : null) : null;
      if (p) { setLift({ off: t.k * LIFT_PITCH, k: t.k, col, settle: true, target: p }); onGo?.({ bookId: p.bookId, chapter: p.chapter }); }
      else { setLift({ off: 0, k: 0, col, settle: true }); }
      return;
    }
    if (!t.moved && e.type !== "pointercancel") onFace?.();   // a tap on the face brings up the recents pad (the rings open the strip)
  };
  // the chapter that took most of each of the last twelve hours: arrivals count a minute each plus the reading time that followed
  const hours = [];
  if (HOURS) for (let h = Math.floor(now / H), i = 0; i < 12; h--, i++) {
    const tally = new Map();
    for (const e of events) { if (Math.floor(e.at / H) !== h) continue; const k = keyOf(e), t = tally.get(k) ?? { ...e, score: 0 }; t.score += 60e3 + (e.dur ?? 0); tally.set(k, t); }
    const top = [...tally.values()].sort((a, b) => b.score - a.score)[0];
    if (top) hours.push({ ...top, key: `h${h}`, hour: h });
  }
  // the top of the dial on the screen, up from the bottom edge: the outer ring's edge at rest, the strip's top edge when open, zoom and all; published for the plus above it (a hook, so it sits before the early return below)
  // the strip's base, on the screen: the tabs' feet this far up from the bottom edge whatever the zoom (in the drawing's units it is that over the zoom)
  const basePx = Math.max(STRIP_BASE, sab - HOME_CLEAR), dropAt = (k, pitch, tabH) => dropFor(basePx / k) + Math.min(shape.hide, 1) * tabH + Math.max(0, shape.hide - 1) * pitch;   // the rows put away take the strip down a row each (the recents' taller), under the screen's edge
  const dialTop = (() => { const { t, zoom } = shape, k = 1 + (zoom - 1) * t, pitch = ROW + (ROW1 - ROW) * t, chR = BOOK_R + pitch; return (BH - CY + chR + pitch / 2 - dropAt(k, pitch, pitch * (1 + TAB_EXTRA * t)) * t) * k; })();
  useEffect(() => { setDial(dialTop, shape.t); }, [dialTop, shape.t]);   // and how far open the strip is, 0 to 1
  if (hidden) return null;

  // the face's icon: the section being read, by its heading, or its group's name, or its book
  const cur = at ? sections[at.index] : null, faceDish = (at && chapterDish.get(`${at.bookId}-${at.chapter}`)) || null, faceIcon = (at && chapterIcon.get(`${at.bookId}-${at.chapter}`)) || (cur ? bookIcon(cur.bookId) : "book");   // the chapter's icon, the same as its tab in the strip's recents
  // drawn up: a column of discs, the current one at the top and the paths before it below, one full disc each, moves up under the
  // hub's clip, so the next disc comes into view from below as the one above leaves; the column moves with the finger, pixel for pixel
  const liftCol = lift?.col ?? { below: [], above: [] };
  const liftPx = lift?.off ?? 0, liftPath = lift && !lift.settle ? (lift.k > 0 ? liftCol.below[lift.k - 1] : lift.k < 0 ? liftCol.above[-lift.k - 1] : null) : null;
  // settling: the column is let go of (and drawn afresh with the current disc at the top, the same picture) once the page is at the chosen path, or the spring home is done
  useEffect(() => {
    if (!lift?.settle) return;
    const arrived = !lift.target || (at && at.bookId === lift.target.bookId && at.chapter === lift.target.chapter);
    const id = setTimeout(() => setLift(null), arrived ? 320 : 1200);
    return () => clearTimeout(id);
  }, [lift, at]);
  // while the plus is held and the column of events is up, the button shows the clock instead: the time, the last hour's events as lines in from the rim at their minutes, and the hours' lines further in
  const d = new Date(now), min = d.getMinutes() + d.getSeconds() / 60, hr = (d.getHours() % 12) + min / 60;
  const hand = (deg, len, w) => <line x1="22" y1="22" x2={22 + len * Math.sin((deg * Math.PI) / 180)} y2={22 - len * Math.cos((deg * Math.PI) / 180)} strokeWidth={w} strokeLinecap="round" />;
  const recent = places.filter((p) => now - p.at < H);
  const list = places.slice(0, Math.ceil(viewH() / PITCH));   // as many as reach the top of the screen
  // the rings, at the shape. Pressed, the radii shrink about the clock's centre. The marker (the item being read) is a
  // quarter-turn's half before each ring's top point at t = 0 (the corner's diagonal) and a third of the way across the screen at t = 1.
  // Every path starts `reach` before the top point, so an item's offset along it is reach + its arc. The item being read
  // sits on the marker with the fraction read so far already past it: a chapter's slot is offset by how many chapters it is
  // ahead; a book's name starts its own fraction before the marker, and the names run on either way with a gap. The strip's
  // zoom scales the whole drawing about the marker's foot and opens the gaps between items.
  const { t, press, zoom, hide: hid } = shape, sc = 1 - PRESS * press * (1 - t), k = 1 + (zoom - 1) * t, gapExtra = GAP * (zoom - ZOOM_MIN) * t;
  const book = at && books?.find((b) => b.id === at.bookId), nCh = book?.chapters.length ?? 0;
  const xm = markX(W), drop = dropAt(k, ROW + (ROW1 - ROW) * t, (ROW + (ROW1 - ROW) * t) * (1 + TAB_EXTRA * t)), C = (r) => curve(r * sc, t, W, drop), marker = (r) => (1 - t) * (Math.PI / 4) * r * sc + t * (W - CORNER - markX(W));
  const pitch = ROW + (ROW1 - ROW) * t, chR = BOOK_R + pitch, tabH = pitch * (1 + TAB_EXTRA * t), partR = BOOK_R - pitch / 2 - tabH / 2, hubR = BOOK_R - pitch / 2 - tabH * t, extra = clamp01((t - 0.5) / 0.5);   // the strip-only rows fade in over the second half of the opening
  const cv = { ch: C(textR(chR, CH_PX)), chBand: C(chR), hub: C(hubR), mid1: C(BOOK_R + pitch / 2), mid3: C(BOOK_R - pitch / 2) };   // mid1, mid3: the hairlines between the rows
  // the chapters row runs on through the whole library, one book's chapters straight after the last's (1 2 3 1 2 3 …): the
  // chapter being read sits on the marker (a number centred on it, a titled chapter starting at it) with the fraction read
  // already past, and the rest follow in order either way, across the books. Each has a width: a number its slot, a titled
  // chapter its measure and a gap; `a0` is where in its width the chapter's reading point starts (a number's middle)
  const inView = (c, a, w) => { const [x0, y0] = c.P(a), [x1, y1] = c.P(a + w); return x1 > -60 && x0 < W + 60 && Math.min(y0, y1) < BH + 40 && Math.max(y0, y1) > -40; };   // an item from arc a, w long, on curve c: any of it on the screen? (only what shows is drawn: the rows reach far past the edges, and each text drawn costs the frame)
  const slot = SLOT + (SLOT1 - SLOT) * t + gapExtra, chMark = marker(textR(chR, CH_PX)), chSlots = [], wCh = measureAt(CH_PX);
  const chW = (i) => { const c = allCh[i]; return c?.titled ? wCh(c.label) + CH_GAP + gapExtra : slot; }, chA0 = (i) => (allCh[i]?.titled ? 0 : slot / 2);
  const g0 = at && book ? chBase.get(at.bookId) + at.chapter : 0;   // the chapter being read, counted through the library from 1
  if (at && nCh) {
    let arc = -chMark - at.frac * chW(g0 - 1) - chA0(g0 - 1);
    for (let g = g0; g <= allCh.length && arc < cv.ch.reach; g++) { if (inView(cv.ch, arc, chW(g - 1))) chSlots.push({ ...allCh[g - 1], g, arc, w: chW(g - 1), a0: chA0(g - 1), off: cv.ch.reach + arc }); arc += chW(g - 1); }
    arc = -chMark - at.frac * chW(g0 - 1) - chA0(g0 - 1);
    for (let g = g0 - 1; g >= 1; g--) { arc -= chW(g - 1); if (arc + chW(g - 1) < -cv.ch.reach) break; if (inView(cv.ch, arc, chW(g - 1))) chSlots.push({ ...allCh[g - 1], g, arc, w: chW(g - 1), a0: chA0(g - 1), off: cv.ch.reach + arc }); }
  }
  // the chapter numbers run on in order to the edge: nothing is pinned at the end, so the row reads continuously
  // the names rows: the name being read starts its own fraction before the marker, and the names run on either way with a gap
  const w = measure(), namesGap = BOOK_GAP + gapExtra;
  const fitName = (str, room) => { const sc = TAB_NAME_PX / 10.5; if (w(str) * sc <= room) return str; let n = str.length; while (n > 1 && w(str.slice(0, n) + "…") * sc > room) n--; return str.slice(0, n).replace(/\s+$/, "") + "…"; };   // a name cut to the room it has, an ellipsis after
  const namesRow = (key, r, px, names, cur, through, go, show, widthOf, gap) => {   // widthOf: an item's width along the row, the name's measure unless given (the parts row's tabs); gap: the room between items, the names' unless given
    const path = C(textR(r, px)), band = C(r), mark = marker(textR(r, px)), n = names.length, width = widthOf ?? ((i) => w(names[i])), nameGap = gap ?? namesGap, slots = [];
    if (show && cur >= 0 && cur < n) {
      let arc = -mark - through * width(cur);
      for (let i = cur; i < n && arc < path.reach; i++) { if (inView(path, arc, width(i))) slots.push({ i, name: names[i], arc, w: width(i), off: path.reach + arc }); arc += width(i) + nameGap; }
      arc = -mark - through * width(cur);
      for (let i = cur - 1; i >= 0; i--) { arc -= width(i) + nameGap; if (arc + width(i) < -path.reach) break; if (inView(path, arc, width(i))) slots.push({ i, name: names[i], arc, w: width(i), off: path.reach + arc }); }
    }
    return { key, path, band, slots, cur, through, n, width, gap: nameGap, go };
  };
  const tabsRow = (key, r, count, cur) => {   // a row of items set out still across the strip from the gutter, close together, TAB_W wide and TAB_GAP apart (the drawing's units, under its zoom), as many as fit before the screen's right edge
    const path = C(textR(r, BOOK_PX)), band = C(r), left = xm + (HEAD_W - xm) / k + TAB_PAD, right = xm + (W - xm) / k - TAB_PAD, cx = W - CORNER;
    const tw = TAB_W, gap = TAB_GAP, n = Math.max(0, Math.min(count, Math.floor((right - left + gap) / (tw + gap))));
    const slots = t > 0 ? Array.from({ length: n }, (_, i) => { const x = left + i * (tw + gap), arc = x - cx; return { i, name: "", arc, w: tw, off: path.reach + arc }; }) : [];
    return { key, path, band, slots, cur, through: 0, n, width: () => tw, gap, go: null, still: true };
  };
  const bi = book ? books.indexOf(book) : -1, throughBook = book ? (at.chapter - 1 + at.frac) / nCh : 0;
  // the chapters last gone to, newest first, the one being read first of all (put there if it is not among them, so the row always has it: the face's icon is its tab's), and marked
  const lastGone = useMemo(() => { const k = at ? `${at.bookId}-${at.chapter}` : null, out = recentPaths.filter((p) => p.key !== k); if (k) out.unshift(recentPaths.find((p) => p.key === k) ?? { bookId: at.bookId, chapter: at.chapter, key: k, icon: chapterIcon.get(k) ?? "book", dish: chapterDish.get(k), name: book?.name ?? "" }); return out.slice(0, TAB_MAX); }, [recentPaths, at?.bookId, at?.chapter, chapterIcon, chapterDish, book]);
  const ri = at ? lastGone.findIndex((p) => p.bookId === at.bookId && p.chapter === at.chapter) : -1;
  const nameRows = [
    namesRow("book", BOOK_R, BOOK_PX, (books ?? []).map((b) => b.name), bi, throughBook, null, true),   // the books: the rings' inner ring, under the chapters
    tabsRow("recent", partR, lastGone.length, ri),   // under the books: the chapters last gone to, a tab each, set out still across the row
  ];
  // the hub: the room inside the inner ring, down to the bottom edge (at t = 1 the strip has no hub: its inner edge is the bottom)
  const inside = (c) => { const [x0] = c.P(-c.reach), [x1] = c.P(c.reach); return `${c.path(c.reach, c.reach)} L ${x1.toFixed(2)} ${BH + 20} L ${x0.toFixed(2)} ${BH + 20} Z`; };   // the room inside a curve, down to the bottom edge
  const hubPath = inside(cv.hub), edge = C(hubR + Math.min(hid, 1) * tabH + Math.max(0, hid - 1) * pitch), basePath = inside(edge);   // the ground under the open strip: from the inner edge of the last row still in view (the rows put away slide down under it)
  geom.current = { cv, chSlots, nameRows, at, book, books: books ?? [], divisions, parts, recent: lastGone, nCh, slot, chW, allCh, g0 };
  const handlers = (row) => ({ onPointerDown: (e) => stripDown(e, row), onPointerMove: stripMove, onPointerUp: (e) => stripUp(e, false), onPointerCancel: (e) => stripUp(e, true) });
  const full = (c) => c.path(c.reach, c.reach);
  // the heads: a gutter down the left end of the strip, one cell per row, each a shade darker than its row and as tall, the rows' hairlines
  // running on through; on each a pick glyph (a chevron up and down). A tap opens the keypad at that row's level (the shelves,
  // the books, the groups, the chapters) to change what is read there, where the trail's nodes used to. The rows' names fade out as they
  // pass under the gutter. It sits on the rows' lines at the left edge, so it comes in only once the strip is all but flat, and rides with its zoom
  const headOn = clamp01((t - 0.75) / 0.25), headY = (r) => BH + (C(r).P(0)[1] - BH) * k;   // the line at radius r on the screen, the strip's zoom and all: a cell runs from its row's outer edge to its inner, the hairline there (a pixel wide, centred on the edge) drawn as the cell's own top edge
  const edgeY = headY(hubR + Math.min(hid, 1) * tabH + Math.max(0, hid - 1) * pitch);   // the ground's edge on the screen: a cell is cut there, and gone under it (the rows put away)
  const lib = book?.library ?? null;
  const heads = at && book ? [
    { key: "ch", r: chR, aria: "Change the chapter", at: "chapter" },
    { key: "book", r: BOOK_R, aria: "Change the book", at: "book" },
    { key: "part", r: partR, h: tabH, aria: "Recents", at: "recent" },   // the recents row's head opens the recents pad
  ].filter(Boolean).map((h) => ({ ...h, h: h.h ?? pitch })).filter((h) => headY(h.r + h.h / 2) < edgeY - 0.5) : [];
  return (
    <div className={`clock ${stack ? "stacked" : ""} ${t > 0 ? "opening" : ""}`} style={{ "--t": t, "--press": press, "--dial-top": `${dialTop.toFixed(1)}px` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {RING && <svg ref={svgRef} className="clock-ring" viewBox={`0 0 ${W} ${BH}`} width={W} height={BH} aria-hidden="true">
        <defs>
          <path id="clock-lane-ch" d={full(cv.ch)} />{nameRows.map((r) => <path key={r.key} id={`clock-lane-${r.key}`} d={full(r.path)} />)}
          {/* no notch and no clip: the face fades out as the strip opens, the rows run to the screen's edges, and the SVG's own box clips them */}
        </defs>
        <g transform={k === 1 ? undefined : `translate(${xm} ${BH}) scale(${k.toFixed(4)}) translate(${-xm} ${-BH})`}>
          {/* one solid ground under every row, a shade off the page, with a hairline between the rows */}
          <path d={full(cv.chBand)} className="clock-ring-band" style={{ strokeWidth: pitch }} {...handlers("ch")} />
          {nameRows.map((r) => <path key={r.key} d={full(r.band)} className="clock-ring-band" style={{ strokeWidth: r.key === "recent" ? tabH : pitch, ...(r.key === "book" ? {} : { opacity: extra, pointerEvents: extra > 0.5 ? undefined : "none" }) }} {...handlers(r.key)} />)}
          <path d={hubPath} className="clock-ring-hub" {...handlers("hub")} />
          <path d={full(cv.mid1)} className="clock-ring-edge" />
          <path d={full(cv.mid3)} className="clock-ring-edge" style={{ opacity: extra }} />
          {/* the marker: a hairline down the strip where the item being read sits, through the rows that scroll (not the tabs, which stand still) */}
          <line x1={xm} x2={xm} y1={cv.chBand.P(-cv.chBand.reach + (cv.chBand.reach + marker(chR)))[1] - pitch / 2} y2={Math.min(cv.mid3.P(-cv.mid3.reach + (cv.mid3.reach + marker(BOOK_R - pitch / 2)))[1], edge.P(-edge.reach + (edge.reach + marker(hubR + Math.min(hid, 1) * tabH + Math.max(0, hid - 1) * pitch)))[1])} className="clock-ring-mark" style={{ opacity: extra }} />
          {chSlots.map(({ n, bookId, g, off, arc, a0, titled, label }) => titled ? (
            <text key={g} className={`clock-ring-ch titled ${bookId === at.bookId && n === at.chapter ? "cur" : ""}`}>
              <textPath href="#clock-lane-ch" startOffset={(off + a0).toFixed(1)} textAnchor="start">{label}</textPath>
            </text>
          ) : (() => {   // a number: plain text set square to the curve at its middle (too short to show the curve, and text on a path costs the frame's layout)
            const a = arc + a0, [x, y] = cv.ch.P(a), [x0, y0] = cv.ch.P(a - 1), [x1, y1] = cv.ch.P(a + 1), ang = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
            return <text key={g} className={`clock-ring-ch ${bookId === at.bookId && n === at.chapter ? "cur" : ""}`} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${ang.toFixed(2)})`} textAnchor="middle">{label}</text>;
          })())}
          {nameRows.map((r) => (r.key === "book" || extra > 0.02) && r.slots.map((sl) => r.key === "recent" ? (() => {   // the recents: a tab each, set square to the row's curve, the chapter's icon with its name under it, in the design chosen (Settings: Recent tabs); the one being read marked
            const a = sl.arc + sl.w / 2, [x, y] = r.band.P(a), [x0, y0] = r.band.P(a - 1), [x1, y1] = r.band.P(a + 1), ang = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI, p = lastGone[sl.i], cur = sl.i === r.cur;
            const hw = sl.w / 2, top = -tabH / 2 + TAB_IN, foot = tabH / 2, gold = "#ffe9b8", grey = "#6c7476";
            // a recipe's tab carries its dish's icon in colour, a touch larger than the line icons (its square is its ground), the current one at full strength, the rest a little dimmed
            const icon = (fill, sc, dy) => p.dish ? <g transform={`translate(0 ${dy.toFixed(2)}) scale(${(sc * 28 / 60).toFixed(4)}) translate(-30 -30)`} opacity={cur ? 1 : 0.8}><DishGlyph id={p.dish} /></g> : <path d={ICON_PATHS[p.icon] ?? ICON_PATHS.book} transform={`translate(0 ${dy.toFixed(2)}) scale(${sc}) translate(-12 -12)`} fill="none" stroke={fill} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />;
            const label = fitName(nm(p.bookId, p.name, p.chapter), sl.w - 4), name = (fill, dy) => <text x="0" y={dy.toFixed(2)} textAnchor="middle" fontSize={TAB_NAME_PX} fontWeight={cur ? 600 : 500} fill={fill} style={{ fontFamily: '"Inter", system-ui, sans-serif', letterSpacing: "0.01em" }}>{label}</text>;
            let body;
            if (tabDesign === "pills") {   // a pill about the icon, the current one filled, the rest outlined; the name under
              const h = 22, cy = top + 2 + h / 2;
              body = <g opacity={cur ? 1 : 0.65}><rect x={-hw + 6} y={cy - h / 2} width={Math.max(0, sl.w - 12)} height={h} rx={h / 2} fill={cur ? gold : "none"} stroke={cur ? "none" : "#5a6264"} strokeWidth="1.2" />{icon(cur ? "#2b3031" : "#aab0b0", 0.62, cy)}{name(cur ? gold : "#aab0b0", foot - 6)}</g>;
            } else if (tabDesign === "underline") {   // the icon with its name under it, a bar as wide as the icon under each along the edge: a hairline under the rest, thick under the current
              const iw = 24 * 0.72, bh = cur ? 3 : 1;
              body = <g>{icon(cur ? gold : grey, 0.72, top + 14)}{name(cur ? gold : "#8a9192", foot - 8)}<rect x={-iw / 2} y={foot - bh} width={iw} height={bh} rx={bh / 2} fill={cur ? gold : grey} /></g>;
            } else if (tabDesign === "folders") {   // a file-folder tab with sloping sides, the current one taller and in front
              const sl2 = 6, tp = cur ? top : top + 4, fill = cur ? "#4a4f51" : "#3a4042";
              body = <g><path d={`M ${-hw - 3} ${foot} L ${-hw + sl2} ${tp + 2} Q ${-hw + sl2 + 2} ${tp} ${-hw + sl2 + 5} ${tp} H ${hw - sl2 - 5} Q ${hw - sl2 - 2} ${tp} ${hw - sl2} ${tp + 2} L ${hw + 3} ${foot} Z`} fill={fill} stroke={cur ? "rgba(255,233,184,0.35)" : "none"} strokeWidth="1" />{icon(cur ? gold : "#aab0b0", 0.62, tp + 13)}{name(cur ? gold : "#aab0b0", foot - 6)}</g>;
            } else {   // shoulders: a block with rounded shoulders, its foot on the edge, the current one lit
              const rx = 7, fill = cur ? "#4a4f51" : "#3a4042";
              body = <g opacity={cur ? 1 : 0.8}><path d={`M ${-hw} ${foot} V ${top + rx} Q ${-hw} ${top} ${-hw + rx} ${top} H ${hw - rx} Q ${hw} ${top} ${hw} ${top + rx} V ${foot} Z`} fill={fill} />{icon(cur ? gold : "#aab0b0", 0.62, top + 13)}{name(cur ? gold : "#aab0b0", foot - 6)}</g>;
            }
            return (<g key={`${r.key}:${p.key}`} className={`clock-ring-tile ${cur ? "cur" : ""}`} style={{ opacity: extra }}>
              <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${ang.toFixed(2)})`}>{body}</g>
            </g>);
          })() : (
            <text key={`${r.key}:${sl.i}`} className={`clock-ring-book ${sl.i === r.cur ? "cur" : ""}`} style={r.key === "book" ? undefined : { opacity: extra }}>
              <textPath href={`#clock-lane-${r.key}`} startOffset={sl.off.toFixed(1)}>{sl.name}</textPath>
            </text>
          )))}
          {t > 0 && t < 1 && (() => {   // the strip opening (or closing): the face's icon flies from the button's centre to its chapter's tab in the recents, the same icon, so the two read as one; drawn in the group, so in the drawing's coordinates under its zoom
            if (ri < 0) return null;
            // the tab's icon centre where it will be once the strip is open (t = 1, zoom ZOOM_MIN), brought into the drawing's coordinates under the zoom of the moment
            const k1 = ZOOM_MIN, tabH1 = ROW1 * (1 + TAB_EXTRA), partR1 = BOOK_R - ROW1 / 2 - tabH1 / 2;
            const xt = xm + (HEAD_W - xm) / k1 + TAB_PAD + ri * (TAB_W + TAB_GAP) + TAB_W / 2, yt = CY - partR1 + dropAt(k1, ROW1, tabH1) - tabH1 / 2 + TAB_IN + 14;
            const tx = xm + (xt - xm) * k1 / k, ty = BH + (yt - BH) * k1 / k;
            const fx = xm + (W - CORNER - xm) / k, fy = BH + (CY - BH) / k;   // the face's centre, in the drawing's coordinates
            const e = t * t * (3 - 2 * t), px = fx + (tx - fx) * e, py = fy + (ty - fy) * e, sc = (38 / 24 / k) + (0.72 - 38 / 24 / k) * e;   // eased; from the face's 38px icon to the tab's
            const dish = lastGone[ri]?.dish, op = hid > 0 ? 1 - e : 1;
            // a recipe: the face's coloured icon flies down to its tab, the same icon all the way
            const linePath = <path d={ICON_PATHS[faceIcon] ?? ICON_PATHS.book} transform={`translate(${px.toFixed(2)} ${py.toFixed(2)}) scale(${sc.toFixed(3)}) translate(-12 -12)`} fill="none" stroke="#ffe9b8" strokeWidth={(1.4 + 0.5 * e).toFixed(2)} strokeLinecap="round" strokeLinejoin="round" style={{ opacity: dish ? op * (1 - e) : op }} />;
            const gs = 34 / 60 / k + (0.72 * 28 / 60 - 34 / 60 / k) * e;   // from the face's 34px coloured icon to the tab's
            return dish ? <g transform={`translate(${px.toFixed(2)} ${py.toFixed(2)}) scale(${gs.toFixed(4)}) translate(-30 -30)`} opacity={op.toFixed(3)}><DishGlyph id={dish} /></g> : linePath;
          })()}
          {/* under the open strip the ground is darker: the tabs stand on the strip's edge, not run off the screen; drawn last, the rows put away slide down under it */}
          <path d={basePath} className="clock-ring-base" style={{ opacity: extra, pointerEvents: extra > 0.5 ? "auto" : "none" }} {...handlers("hub")} />
          <path d={full(edge)} className="clock-ring-edge" style={{ opacity: extra }} />
        </g>
      </svg>}
      {RING && headOn > 0 && onOpenKeys && <div className="clock-heads" style={{ opacity: headOn, pointerEvents: t >= 1 ? undefined : "none" }}>
        {heads.map((h) => (
          <button key={h.key} type="button" className={`clock-head head-${h.key}`} style={{ top: `${headY(h.r + h.h / 2).toFixed(2)}px`, height: `${(Math.min(headY(h.r - h.h / 2), edgeY) - headY(h.r + h.h / 2)).toFixed(2)}px` }} aria-label={h.aria}
            onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpenKeys(at.bookId, h.at)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4" /></svg>
          </button>
        ))}
      </div>}
      <div className="clock-stack">
        {list.map((p, i) => { const k = keyOf(p); return (
          <div key={k} data-key={k} className={`clock-item ${active === k ? "active" : ""}`} style={{ "--i": i }}>
            <span className="clock-label">{nm(p.bookId, p.bookName, p.chapter)}</span>
            <span className="clock-line" style={{ opacity: 0.12 + 0.88 * Math.pow(1 - (now - p.at) / H, 2) }} />   {/* the same gold, dimming with age, as its mark on the face */}
          </div>
        ); })}
      </div>
      <div className="clock-hours">
        {hours.map((p, i) => { const t = new Date(p.hour * H); return (
          <div key={p.key} data-key={p.key} className={`clock-hitem ${active === p.key ? "active" : ""}`} style={{ "--i": i }}>
            <span className="clock-label"><span className="clock-when">{t.getHours() % 12 || 12}{t.getHours() < 12 ? "am" : "pm"}</span> {nm(p.bookId, p.bookName, p.chapter)}</span>
            <span className="clock-vline" />
          </div>
        ); })}
      </div>
      {liftPath && <div className="clock-peek" aria-live="polite">{nm(liftPath.bookId, liftPath.name, liftPath.chapter)}</div>}
      <button type="button" className={`clock-face ${lift && !lift.settle ? "lifting" : ""} ${lift?.settle ? "settle" : ""}`} aria-label="Current: tap for the chapters most gone to, swipe up for the paths before">
        <div className="clock-face-col" style={{ transform: liftPx ? `translateY(${(-liftPx).toFixed(1)}px)` : undefined }}>
          <span className="clock-disc"><span className="clock-face-ring" aria-hidden="true" />{faceDish ? <DishIcon id={faceDish} p={1} size={34} /> : <Icon name={faceIcon} />}{book && at && <span className="clock-disc-name">{nm(at.bookId, book.name, at.chapter)}</span>}</span>
          {liftCol.below.map((p, i) => <span key={p.key} className="clock-disc" style={{ top: `${(i + 1) * LIFT_PITCH}px` }}><span className="clock-face-ring" aria-hidden="true" />{p.dish ? <DishIcon id={p.dish} p={1} size={34} /> : <Icon name={p.icon} />}<span className="clock-disc-name">{nm(p.bookId, p.name, p.chapter)}</span></span>)}
          {liftCol.above.map((p, i) => <span key={p.key} className="clock-disc" style={{ top: `${-(i + 1) * LIFT_PITCH}px` }}><span className="clock-face-ring" aria-hidden="true" />{p.dish ? <DishIcon id={p.dish} p={1} size={34} /> : <Icon name={p.icon} />}<span className="clock-disc-name">{nm(p.bookId, p.name, p.chapter)}</span></span>)}
        </div>
        {stack && <svg className="clock-dial" viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
          {recent.map((p) => { const m = new Date(p.at), deg = (m.getMinutes() + m.getSeconds() / 60) * 6; return (
            <g key={keyOf(p)} transform={`rotate(${deg} 22 22)`}><line x1="22" y1="1.5" x2="22" y2="5.5" className={`clock-event ${active === keyOf(p) ? "active" : ""}`} style={{ opacity: 0.12 + 0.88 * Math.pow(1 - (now - p.at) / H, 2) }} /></g>   /* a line in from the rim at the minute, brighter the nearer to now; lit while its line above is under the finger */
          ); })}
          {hours.map((p) => { const deg = (new Date(p.hour * H).getHours() % 12) * 30; return (
            <g key={p.key} transform={`rotate(${deg} 22 22)`}><line x1="22" y1="13" x2="22" y2="16.5" className="clock-hourmark" /></g>   /* an hour's line, as far out as the hour hand's tip */
          ); })}
          <g className="clock-hands" stroke="currentColor">{hand(hr * 30, 9, 1.4)}{hand(min * 6, 14, 1)}</g>
          <circle cx="22" cy="22" r="1.1" fill="currentColor" />
        </svg>}
      </button>
    </div>
  );
}
