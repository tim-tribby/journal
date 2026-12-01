import { useLayoutEffect, useRef, useState } from "react";
import { Icon, iconFor } from "./icons.jsx";

// The "peek" stage, driven by how far the finger has travelled to the right.
//   0→1  the band of lines around the finger freezes, the rest of the page
//        slides away, neighbouring sections slide in as cards (name + 2 lines)
//   1→2  the cards leave to the right and the band collapses, while a grid of
//        icons arrives from the left: the current section stays as the only
//        named row, its group's icons above and below it under the group
//        name, and the other groups stacked beyond
//   2→3  the current group's icons stay (its named row becomes a plain icon),
//        the other groups leave to the right, and an outline of book names
//        and group names slides in from the left around the frozen grid
//   3→4  the current book's name and group rows stay, the icons dissolve, the
//        other books leave to the right, and tiles arrive from the left: one
//        per division of the Bible (Pentateuch, Gospels…) listing its books
// After release, dragging right/left on the stage moves between stages, and
// dragging up/down scrolls.

export function breakpoints(vw) {
  const p1 = Math.round(vw * 0.4), st = Math.round(vw * 0.3);
  return [0, p1, p1 + st, p1 + 2 * st, p1 + 3 * st];
}
export function stageOf(dx, vw) {
  const B = breakpoints(vw), last = B.length - 1;
  for (let k = 0; k < last; k++) if (dx < B[k + 1]) return k + Math.max(0, dx - B[k]) / (B[k + 1] - B[k]);
  return last + Math.min(0.5, (dx - B[last]) / 300);
}
export function nearestStage(dx, vw) {
  const B = breakpoints(vw);
  let best = 0;
  for (let k = 0; k < B.length; k++) if (Math.abs(dx - B[k]) < Math.abs(dx - B[best])) best = k;
  return best;
}

const CARD_GAP = 52, H1 = 104, G1 = 8, HH1 = 30;  // stage 1: cards (+ group heading slots)
const CELL = 40, G4 = 4, HDR = 30, GRP = 14, ROW = 34; // stage 2: icon grid, named current row
const BOOK_HDR = 64;                                     // book name above a book's first group
const OUT_H = 34, OUT_BOOK_H = 52, OUT_DIV_H = 72;       // stage 3 outline rows: group / book / division
const CHIP_H = 32, CHIP_GAP = 8, TILE_PAD = 22;            // stage 4 division tiles with book chips
const TRAIL = 0.14;

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t) => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const sectionTitle = (s) => s.heading ?? `${s.bookName} ${s.chapter}`;
// In chapter mode the item's mark is its number instead of an icon.
const Mark = ({ sec }) => (sec.num != null ? <span className="peek-num">{sec.num}</span> : <Icon name={iconFor(sectionTitle(sec))} />);
const sectionBlurb = (s) => s.verses.map((v) => v.text).join(" ").slice(0, 220);

export default function Peek({ peek, sections, groups, books, onPick, onPickBook, onExit, onScrollBy, onDragX, onDragXEnd }) {
  const { index, dx, y, x: fx = 0, mainRect, winTop, winBottom, textLeft, textWidth, released, scroll = 0, leaving = false, leave = 0, picked = null } = peek;
  const vw = window.innerWidth, vh = window.innerHeight;
  const B = breakpoints(vw);
  const s = stageOf(dx, vw);
  const reveal = clamp01(s);
  const t12 = ease(s - 1), t23 = ease(s - 2), t34 = ease(s - 3);
  const over = 0;
  const out = leaving ? leave : 0;
  const outX = -out * (textWidth + 40);

  const cur = sections[index];
  const anchorY = winTop - 34;              // the current section's name sits here in every stage
  const stageRef = useRef(null);
  const aboveRef = useRef(null), bandRef = useRef(null), belowRef = useRef(null);
  const [lit, setLit] = useState({ kind: "section", index });

  // ---- clone the on-screen text into three clipped layers (stage 0→1) ----
  useLayoutEffect(() => {
    const main = document.querySelector("main");
    const cs = getComputedStyle(main);
    const visible = [...main.querySelectorAll(".section")].filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > -40 && r.top < vh + 40; });
    const build = () => {
      const wrap = document.createElement("div");
      wrap.className = "peek-doc";
      Object.assign(wrap.style, { left: `${mainRect.left}px`, width: `${mainRect.width}px` });
      wrap.style.setProperty("--pl", cs.paddingLeft); wrap.style.setProperty("--pr", cs.paddingRight);
      for (const el of visible) {
        const c = el.cloneNode(true); c.removeAttribute("id"); c.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
        c.style.top = `${el.getBoundingClientRect().top}px`; wrap.appendChild(c);
      }
      return wrap;
    };
    for (const ref of [aboveRef, bandRef, belowRef]) ref.current.replaceChildren(build());
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- stage 1: card stack (items + group heading slots) ----------------------
  const slotOfItem = (i) => i + sections[i].gidx + 1;
  const slotOfGroup = (g) => groups[g].start + g;
  const slotCur = slotOfItem(index);
  const headerSlots = new Set();
  for (let g = Math.max(0, cur.gidx - 40); g < Math.min(groups.length, cur.gidx + 40); g++) headerSlots.add(slotOfGroup(g));
  const L1box = new Map();
  {
    let bottom = winTop - CARD_GAP;
    for (let slot = slotCur - 1, n = 0; slot >= 0 && n < 40; slot--, n++) {
      const h = headerSlots.has(slot) ? HH1 : H1;
      L1box.set(slot, { x: textLeft, y: bottom - h, w: textWidth, h }); bottom -= h + G1;
    }
    let top = winBottom + 18;
    for (let slot = slotCur + 1, n = 0; n < 40; slot++, n++) {
      const h = headerSlots.has(slot) ? HH1 : H1;
      L1box.set(slot, { x: textLeft, y: top, w: textWidth, h }); top += h + G1;
    }
  }
  const L1 = (i) => (i === index ? { x: textLeft, y: anchorY, w: textWidth, h: 34 } : L1box.get(slotOfItem(i)) ?? null);
  const L1h = (g) => L1box.get(slotOfGroup(g)) ?? null;

  // ---- stage 2: icon grid under group headings; the current section is a
  // full-width named row splitting its own group into "before" and "after" ----
  const C4 = Math.max(4, Math.floor((textWidth + G4) / (CELL + G4)));
  const rowsOf = (n) => Math.ceil(n / C4);
  const gc = cur.gidx;
  const before = index - groups[gc].start, after = groups[gc].end - index;
  const startsBook = (g) => g === 0 || groups[g].bookId !== groups[g - 1].bookId;
  const bookHdr = (g) => (startsBook(g) ? BOOK_HDR : 0);
  const blockH = (g) => bookHdr(g) + (g === gc
    ? HDR + rowsOf(before) * (CELL + G4) + ROW + G4 + rowsOf(after) * (CELL + G4) + GRP
    : HDR + rowsOf(groups[g].end - groups[g].start + 1) * (CELL + G4) + GRP);
  const gTop = {};
  gTop[gc] = anchorY - HDR - rowsOf(before) * (CELL + G4) - bookHdr(gc);
  for (let g = gc + 1, yy = gTop[gc] + blockH(gc); g < groups.length && yy < vh * 3; g++) { gTop[g] = yy; yy += blockH(g); }
  for (let g = gc - 1, yy = gTop[gc]; g >= 0 && yy > -vh * 3; g--) { yy -= blockH(g); gTop[g] = yy; }
  const L4 = (i) => {
    const g = sections[i].gidx;
    if (gTop[g] == null) return null;
    const top = gTop[g] + bookHdr(g);
    if (g !== gc) { const local = i - groups[g].start; return { x: textLeft + (local % C4) * (CELL + G4), y: top + HDR + Math.floor(local / C4) * (CELL + G4), w: CELL, h: CELL }; }
    if (i === index) return { x: textLeft, y: anchorY, w: textWidth, h: ROW };
    if (i < index) { const local = i - groups[g].start; return { x: textLeft + (local % C4) * (CELL + G4), y: top + HDR + Math.floor(local / C4) * (CELL + G4), w: CELL, h: CELL }; }
    const j = i - index - 1, y0 = anchorY + ROW + G4;
    return { x: textLeft + (j % C4) * (CELL + G4), y: y0 + Math.floor(j / C4) * (CELL + G4), w: CELL, h: CELL };
  };
  const L4h = (g) => (gTop[g] == null ? null : { x: textLeft, y: gTop[g] + bookHdr(g), w: textWidth, h: HDR });
  const L4b = (g) => (gTop[g] == null || !startsBook(g) ? null : { x: textLeft, y: gTop[g], w: textWidth, h: BOOK_HDR });

  // ---- stage 3: the current group's icons as a plain grid (no named row),
  // with an outline of group names / book names stacked above and below ----
  const L5 = (i) => {
    const local = i - groups[gc].start, top = gTop[gc] + bookHdr(gc);
    return { x: textLeft + (local % C4) * (CELL + G4), y: top + HDR + Math.floor(local / C4) * (CELL + G4), w: CELL, h: CELL };
  };
  const block5H = bookHdr(gc) + HDR + rowsOf(groups[gc].end - groups[gc].start + 1) * (CELL + G4) + GRP;
  const outline = []; // { g, kind: "group" | "book" | "division", b }
  {
    const row = (g, kind, y, h) => outline.push({ g, kind, b: { x: textLeft, y, w: textWidth, h } });
    let yy = gTop[gc];
    if (groups[gc].startsDivision) { yy -= OUT_DIV_H; row(gc, "division", yy, OUT_DIV_H); }   // current book opens a division
    for (let g = gc - 1; g >= 0 && yy > -vh * 1.5; g--) {
      yy -= OUT_H; row(g, "group", yy, OUT_H);
      if (startsBook(g)) { yy -= OUT_BOOK_H; row(g, "book", yy, OUT_BOOK_H); }
      if (groups[g].startsDivision) { yy -= OUT_DIV_H; row(g, "division", yy, OUT_DIV_H); }
    }
    yy = gTop[gc] + block5H;
    for (let g = gc + 1; g < groups.length && yy < vh * 2.5; g++) {
      if (groups[g].startsDivision) { row(g, "division", yy, OUT_DIV_H); yy += OUT_DIV_H; }
      if (startsBook(g)) { row(g, "book", yy, OUT_BOOK_H); yy += OUT_BOOK_H; }
      row(g, "group", yy, OUT_H); yy += OUT_H;
    }
  }

  // ---- what to draw ------------------------------------------------------------
  const lo = Math.max(0, index - 600), hi = Math.min(sections.length - 1, index + 600);
  const gLo = sections[lo].gidx, gHi = sections[hi].gidx;
  const onScreen = (b) => b && b.y + scroll + b.h > -80 && b.y + scroll < vh + 80;
  const cards = [], cardHeaders = [], grid = [], gridHeaders = [], bookHeaders = [];
  if (s < 2) {
    for (let i = lo; i <= hi; i++) { const b = L1(i); if (onScreen(b)) cards.push({ i, b }); }
    for (let g = gLo; g <= gHi; g++) { const b = L1h(g); if (onScreen(b)) cardHeaders.push({ g, b }); }
  }
  // ---- stage 4: the current book's rows stay; division tiles above/below ----
  const bookGroups = []; for (let g = 0; g < groups.length; g++) if (groups[g].bookId === cur.bookId) bookGroups.push(g);
  const gb0 = bookGroups[0];
  const curRowY = gTop[gc] + bookHdr(gc) + (HDR - OUT_H) / 2;            // the current group's name, where it already is
  const L6row = (g) => ({ x: textLeft, y: curRowY + (g - gc) * OUT_H, w: textWidth, h: OUT_H });
  const L6book = { x: textLeft, y: curRowY - (gc - gb0) * OUT_H - OUT_BOOK_H, w: textWidth, h: OUT_BOOK_H };
  const blockTop6 = L6book.y, blockBottom6 = curRowY + (bookGroups[bookGroups.length - 1] - gc + 1) * OUT_H;
  // divisions in order, from the books list
  const divisions = [];
  for (const b of books) {
    const name = b.division?.name ?? "Other";
    const last = divisions[divisions.length - 1];
    const entry = { id: b.id, name: b.name, g: groups.findIndex((gr) => gr.bookId === b.id) };
    if (last && last.name === name) last.books.push(entry); else divisions.push({ name, icon: b.division?.icon, books: [entry] });
  }
  const chipW = (name) => Math.min(textWidth, 26 + name.length * 8.6);
  const tileLayout = (d) => {              // chips wrapped into rows
    const rows = []; let x = 0, row = [];
    for (const bk of d.books) { const w = chipW(bk.name); if (x + w > textWidth && row.length) { rows.push(row); row = []; x = 0; } row.push({ ...bk, x, w }); x += w + CHIP_GAP; }
    if (row.length) rows.push(row);
    return { rows, h: OUT_DIV_H + rows.length * (CHIP_H + CHIP_GAP) + TILE_PAD };
  };
  const dCur = divisions.findIndex((d) => d.books.some((bk) => bk.id === cur.bookId));
  const tiles = [];
  {
    let yy = blockTop6 - 12;
    for (let d = dCur; d >= 0 && yy > -vh * 1.5; d--) { const t = tileLayout(divisions[d]); yy -= t.h; tiles.push({ d, ...t, b: { x: textLeft, y: yy, w: textWidth, h: t.h } }); }
    yy = blockBottom6 + 12;
    for (let d = dCur + 1; d < divisions.length && yy < vh * 2.5; d++) { const t = tileLayout(divisions[d]); tiles.push({ d, ...t, b: { x: textLeft, y: yy, w: textWidth, h: t.h } }); yy += t.h; }
  }

  const lerpBox = (A, Bx, t) => ({ x: A.x + (Bx.x - A.x) * t, y: A.y + (Bx.y - A.y) * t, w: A.w + (Bx.w - A.w) * t, h: A.h + (Bx.h - A.h) * t });
  if (s > 1 && s < 4) {
    for (let i = lo; i <= hi; i++) {
      const inCur = sections[i].gidx === gc;
      if (s >= 3 && !inCur) continue;                       // other groups have left
      let b = L4(i);
      if (inCur && s > 2 && b) b = s >= 3 ? L5(i) : lerpBox(b, L5(i), t23);
      if (onScreen(b)) grid.push({ i, b, inCur });
    }
    for (let g = gLo; g <= gHi; g++) {
      if (s >= 3 && g !== gc) continue;
      const b = L4h(g); if (onScreen(b)) gridHeaders.push({ g, b });
      const bb = L4b(g); if (onScreen(bb)) bookHeaders.push({ g, b: bb });
    }
  }
  const isCurBookRow = (o) => (o.kind === "group" || o.kind === "book") && groups[o.g].bookId === cur.bookId;
  const outlineRows = s > 2 && s < 4 ? outline.filter((o) => onScreen(o.b) && !(s > 3 && isCurBookRow(o))) : [];
  // the current book's rows for stage 4 (morphing from their stage-3 places)
  const bookRows = [];
  if (s > 3) {
    const from3 = new Map(outline.filter(isCurBookRow).map((o) => [`${o.kind}:${o.g}`, o.b]));
    from3.set(`group:${gc}`, L4h(gc));
    if (!from3.has(`book:${gb0}`)) from3.set(`book:${gb0}`, L4b(gb0));
    const push = (kind, g, to) => { const a = from3.get(`${kind}:${g}`); const b = s >= 4 || !a ? to : lerpBox(a, to, t34); if (onScreen(b)) bookRows.push({ kind, g, b, fresh: !a }); };
    push("book", gb0, L6book);
    for (const g of bookGroups) push("group", g, L6row(g));
  }
  const tileRows = s > 3 ? tiles.filter(({ b }) => onScreen(b)) : [];

  // ---- highlight under the finger -----------------------------------------------
  useLayoutEffect(() => {
    if (released && !peek.dragging) return;
    const stage = stageRef.current; if (!stage) return;
    const sel = s >= 3.5 ? ".peek-outline, .peek-chip" : s >= 2.5 ? ".peek-grid, .peek-outline" : s >= 1.5 ? ".peek-grid" : ".peek-card";
    const el = [...stage.querySelectorAll(sel)].find((b) => { const r = b.getBoundingClientRect(); return y >= r.top - 4 && y <= r.bottom + 4 && (s < 1.5 || (fx >= r.left - 4 && fx <= r.right + 4)); });
    if (!el) return;
    setLit(el.dataset.outline ? { kind: "outline", id: el.dataset.outline } : { kind: "section", index: Number(el.dataset.index) });
  }, [y, fx, s, released, peek.dragging]); // eslint-disable-line react-hooks/exhaustive-deps
  const isLit = (kind, v) => lit.kind === kind && (kind === "outline" ? lit.id === v : lit.index === v);

  // ---- pointer handling on the released stage ----------------------------------
  const drag = useRef(null);
  const scrollBy = (dy) => onScrollBy(dy);
  const onPointerDown = (e) => {
    if (!released || leaving) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, axis: null, v: 0, t: e.timeStamp };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const dxTot = e.clientX - d.x0, dyTot = e.clientY - d.y0;
    if (!d.axis) { if (Math.hypot(dxTot, dyTot) < 6) return; d.axis = Math.abs(dxTot) > Math.abs(dyTot) ? "x" : "y"; }
    const ddx = e.clientX - d.x, ddy = e.clientY - d.y;
    if (d.axis === "y") { const dt = Math.max(1, e.timeStamp - d.t); d.v = 0.6 * d.v + 0.4 * (ddy / dt); d.t = e.timeStamp; scrollBy(ddy); }
    else onDragX(ddx, e.clientX, e.clientY);
    d.x = e.clientX; d.y = e.clientY;
  };
  const onPointerUp = (e) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.axis) return;
    stageRef.current.dataset.dragged = String(performance.now() + 400);
    if (d.axis === "x") { onDragXEnd(); return; }
    let v = Math.max(-2, Math.min(2, d.v)), last = performance.now();
    const step = (t) => { const dt = t - last; last = t; scrollBy(v * dt); v *= Math.pow(0.94, dt / 16.7); if (Math.abs(v) > 0.03) requestAnimationFrame(step); };
    if (Math.abs(v) > 0.1) requestAnimationFrame(step);
  };
  const onClick = (e) => {
    const until = Number(stageRef.current.dataset.dragged || 0);
    if (performance.now() < until) { e.stopPropagation(); e.preventDefault(); return; }
    if (!e.target.closest("button")) onExit();
  };

  // ---- render --------------------------------------------------------------------
  const restStyle = { transform: `translateX(${dx}px)`, opacity: 1 - reveal };
  const bandCollapse = 1 - t12;
  const bandStyle = { transform: `translate(${outX}px, ${scroll}px) scaleY(${bandCollapse})`, transformOrigin: `0 ${winTop}px`, opacity: bandCollapse * (1 - out) };
  const slideIn = (k) => { const lag = TRAIL * Math.max(0, Math.abs(k) - 1); const r = clamp01((reveal - lag) / (1 - lag)); return (-1 + r) * (textWidth + 40); };
  const cardsOutX = t12 * (vw + 40);                      // stage 1→2: cards leave to the right
  const gridInX = -(1 - t12) * (textWidth + 40);          // stage 1→2: grid arrives from the left
  const cardOp = 1 - t12, gridOp = t12;
  const othersOutX = t23 * (vw + 40);                      // stage 2→3: other groups leave to the right
  const outlineInX = -(1 - t23) * (textWidth + 40);        // stage 2→3: outline arrives from the left
  const booksOutX = t34 * (vw + 40);                       // stage 3→4: other books' rows leave to the right
  const tilesInX = -(1 - t34) * (textWidth + 40);          // stage 3→4: division tiles arrive from the left
  const iconsOp = 1 - t34;                                 // stage 3→4: the frozen icons dissolve
  const pickedIs = (i) => picked?.kind === "section" && picked.index === i;
  const curBlurb = (i) => i === index;

  return (
    <div className={`peek ${released ? "scrollable" : ""} ${leaving ? "leaving" : ""}`} ref={stageRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      <div className="peek-layer" ref={aboveRef} style={{ ...restStyle, clipPath: `inset(0 0 ${Math.max(0, vh - winTop)}px 0)` }} />
      <div className="peek-layer" ref={belowRef} style={{ ...restStyle, clipPath: `inset(${Math.max(0, winBottom)}px 0 0 0)` }} />
      {s < 2 && <div className="peek-layer" ref={bandRef} style={{ ...bandStyle, clipPath: `inset(${winTop}px 0 ${Math.max(0, vh - winBottom)}px 0)` }} />}

      {/* stage 1: cards */}
      {cardHeaders.map(({ g, b }) => (
        <div key={`ch${g}`} className="peek-group" style={{ width: b.w, height: b.h, transform: `translate(${b.x + (s < 1 ? slideIn(2) : cardsOutX) + outX}px, ${b.y + scroll}px)`, opacity: (s < 1 ? reveal : cardOp) * (1 - out) }}>
          {groups[g].name}
        </div>
      ))}
      {cards.map(({ i, b }) => {
        const sec = sections[i], k = i - index, isCur = k === 0;
        const sx = isCur ? 0 : s < 1 ? slideIn(k) : cardsOutX;
        const op = isCur ? (s < 1 ? reveal : cardOp) : cardOp;
        return (
          <button type="button" key={`c${sec.key}`} data-index={i}
            className={`peek-item peek-card ${isCur ? "current" : ""} ${isLit("section", i) ? "lit" : ""}`}
            style={{ width: b.w, height: b.h, transform: `translate(${b.x + sx + (pickedIs(i) ? 0 : outX)}px, ${b.y + scroll}px)`, opacity: op * (1 - out) }}
            onClick={(e) => onPick(i, e.currentTarget.getBoundingClientRect().top)}>
            <span className="peek-item-head" style={{ height: Math.min(b.h, 40) }}>
              <Mark sec={sec} />
              <b style={{ maxWidth: Math.max(0, b.w - 44) }}>{sectionTitle(sec)}</b>
            </span>
            {!curBlurb(i) && <i>{sectionBlurb(sec)}</i>}
          </button>
        );
      })}

      {/* stage 2: icon grid under group names; only the current section is named */}
      {bookHeaders.map(({ g, b }) => {
        const away = g === gc ? 0 : othersOutX, op = g === gc ? gridOp * iconsOp : gridOp * (1 - t23);
        return (
          <div key={`bh${g}`} className="peek-bookhdr" style={{ width: b.w, height: b.h, transform: `translate(${b.x + gridInX + away + outX}px, ${b.y + scroll}px)`, opacity: op * (1 - out) }}>
            {groups[g].bookName}
          </div>
        );
      })}
      {gridHeaders.map(({ g, b }) => {
        const away = g === gc ? 0 : othersOutX, op = g === gc ? gridOp * iconsOp : gridOp * (1 - t23);
        return (
          <div key={`gh${g}`} className="peek-group" style={{ width: b.w, height: b.h, transform: `translate(${b.x + gridInX + away + outX}px, ${b.y + scroll}px)`, opacity: op * (1 - out) }}>
            {groups[g].name}
          </div>
        );
      })}
      {grid.map(({ i, b, inCur }) => {
        const sec = sections[i], isCur = i === index;
        const away = inCur ? 0 : othersOutX, op = inCur ? gridOp * iconsOp : gridOp * (1 - t23);
        return (
          <button type="button" key={`g${sec.key}`} data-index={i}
            className={`peek-item peek-grid ${isCur ? "current" : ""} ${isLit("section", i) ? "lit" : ""}`}
            style={{ width: b.w, height: b.h, transform: `translate(${b.x + (isCur ? 0 : gridInX) + away + (pickedIs(i) ? 0 : outX)}px, ${b.y + scroll}px)`, opacity: op * (1 - out) }}
            onClick={(e) => onPick(i, e.currentTarget.getBoundingClientRect().top)}>
            <span className="peek-item-head" style={{ height: b.h }}>
              <Mark sec={sec} />
              {isCur && t23 < 1 && <b style={{ maxWidth: Math.max(0, b.w - 44), opacity: 1 - t23 }}>{sectionTitle(sec)}</b>}
            </span>
          </button>
        );
      })}

      {/* stage 3: outline of book names and group names around the frozen grid */}
      {outlineRows.map(({ g, kind, b }) => {
        const id = `${kind}:${g}`;
        return (
          <button type="button" key={`o${id}`} data-outline={id}
            className={`peek-outline ${kind} ${isLit("outline", id) ? "lit" : ""}`}
            style={{ width: b.w, height: b.h, transform: `translate(${b.x + outlineInX + booksOutX + outX}px, ${b.y + scroll}px)`, opacity: t23 * (1 - t34) * (1 - out) }}
            onClick={(e) => onPick(groups[g].start, e.currentTarget.getBoundingClientRect().top)}>
            {kind === "division" && groups[g].division?.icon && <Icon name={groups[g].division.icon} />}
            {kind === "division" ? groups[g].division?.name : kind === "book" ? groups[g].bookName : groups[g].name}
          </button>
        );
      })}

      {/* stage 4: the current book's rows stay; division tiles above and below */}
      {bookRows.map(({ kind, g, b, fresh }) => (
        <button type="button" key={`r${kind}${g}`} data-outline={`${kind}:${g}`}
          className={`peek-outline ${kind} ${g === gc && kind === "group" ? "current" : ""} ${isLit("outline", `${kind}:${g}`) ? "lit" : ""}`}
          style={{ width: b.w, height: b.h, transform: `translate(${b.x + outX}px, ${b.y + scroll}px)`, opacity: (fresh ? t34 : 1) * (1 - out) }}
          onClick={(e) => onPick(groups[g].start, e.currentTarget.getBoundingClientRect().top)}>
          {kind === "book" ? groups[g].bookName : groups[g].name}
        </button>
      ))}
      {tileRows.map(({ d, rows, b }) => (
        <div key={`t${d}`} className="peek-tile" style={{ width: b.w, height: b.h, transform: `translate(${b.x + tilesInX + outX}px, ${b.y + scroll}px)`, opacity: t34 * (1 - out) }}>
          <div className="peek-tile-head">{divisions[d].icon && <Icon name={divisions[d].icon} />}<span>{divisions[d].name}</span></div>
          {rows.map((row, ri) => row.map((bk) => (
            <button type="button" key={bk.id} data-outline={`chip:${bk.id}`}
              className={`peek-chip ${bk.id === cur.bookId ? "current" : ""} ${isLit("outline", `chip:${bk.id}`) ? "lit" : ""}`}
              style={{ left: bk.x, top: OUT_DIV_H + ri * (CHIP_H + CHIP_GAP), width: bk.w, height: CHIP_H }}
              onClick={(e) => bk.g >= 0 && onPick(groups[bk.g].start, e.currentTarget.getBoundingClientRect().top)}>
              {bk.name}
            </button>
          )))}
        </div>
      ))}

    </div>
  );
}
