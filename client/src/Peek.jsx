import { useLayoutEffect, useRef, useState } from "react";
import { Icon, iconFor } from "./icons.jsx";

// The "peek" stage, driven by how far the finger has travelled to the right.
// Stages (each a layout; the view interpolates between neighbours):
//   0→1  the band of lines around the finger freezes, the rest of the page
//        slides away, neighbouring sections slide in as cards (name + 2 lines)
//   1→2  the two lines collapse; cards become single rows; the band collapses
//   2→3  names fade; icons pack into a dense grid under group headings
//   3→4  everything moves right while the book list slides in
// After release, dragging right/left on the stage moves between stages, and
// dragging up/down scrolls the list.

export function breakpoints(vw) {
  const p1 = Math.round(vw * 0.4), st = Math.round(vw * 0.28);
  return [0, p1, p1 + st, p1 + 2 * st, p1 + 2 * st + 150];
}
// continuous stage value for a finger travel dx (0..4, a little past 4 when overshooting)
export function stageOf(dx, vw) {
  const B = breakpoints(vw);
  const last = B.length - 1;
  for (let k = 0; k < last; k++) if (dx < B[k + 1]) return k + Math.max(0, dx - B[k]) / (B[k + 1] - B[k]);
  return last + Math.min(0.5, (dx - B[last]) / 300);
}
export function nearestStage(dx, vw) {
  const B = breakpoints(vw);
  let best = 0;
  for (let k = 0; k < B.length; k++) if (Math.abs(dx - B[k]) < Math.abs(dx - B[best])) best = k;
  return best;
}

const CARD_GAP = 52, H1 = 94, G1 = 8, HH1 = 30; // stage 1: cards with two lines (+ group heading slots)
const H2 = 32, G2 = 0;                        // stage 2: rows (tight)
const CELL = 40, G4 = 4, HDR = 30, GRP = 14;  // stage 3: icon grid under group headers
const TRAIL = 0.14;
const BOOK_H = 38, BOOK_PAD = 18;

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t) => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerpBox = (A, B, t) => ({ x: lerp(A.x, B.x, t), y: lerp(A.y, B.y, t), w: lerp(A.w, B.w, t), h: lerp(A.h, B.h, t) });
const sectionTitle = (s) => s.heading ?? `${s.bookName} ${s.chapter}`;
const sectionBlurb = (s) => s.verses.map((v) => v.text).join(" ").slice(0, 220);

export default function Peek({ peek, sections, groups, books, onPick, onPickBook, onExit, onScrollBy, onDragX, onDragXEnd }) {
  const { index, dx, y, x: fx = 0, mainRect, winTop, winBottom, textLeft, textWidth, released, scroll = 0, leaving = false, leave = 0, picked = null } = peek;
  const vw = window.innerWidth, vh = window.innerHeight;
  const B = breakpoints(vw);
  const s = stageOf(dx, vw);
  const reveal = clamp01(s);
  const t12 = ease(s - 1), t23 = ease(s - 2);
  const over = Math.max(0, dx - B[3]);
  const booksIn = Math.min(1, over / 150);
  const out = leaving ? leave : 0;
  const outX = -out * (textWidth + 40);

  const cur = sections[index];
  const anchorY = winTop - 34;              // where the current section's name sits
  const stageRef = useRef(null);
  const aboveRef = useRef(null), bandRef = useRef(null), belowRef = useRef(null);
  const [lit, setLit] = useState({ kind: "section", index });

  // ---- book list (stage 5) ----
  const bookIdx = Math.max(0, books.findIndex((b) => b.id === cur.bookId));
  const listH = books.length * BOOK_H + BOOK_PAD * 2;
  const clampBooks = (v) => Math.min(0, Math.max(vh - listH, v));
  const [booksScroll, setBooksScroll] = useState(() => clampBooks(vh / 2 - (BOOK_PAD + bookIdx * BOOK_H + BOOK_H / 2)));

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

  // ---- layouts ---------------------------------------------------------------
  // Items and group headings share one sequence of "slots": each group
  // contributes a heading slot before its first section.
  const slotOfItem = (i) => i + sections[i].gidx + 1;
  const slotOfGroup = (g) => groups[g].start + g;
  const slotCur = slotOfItem(index);
  // Stage 1: cards stack outward from the band; headings are shorter slots.
  // Build positions by walking slots away from the current one.
  const slotKind = new Map(); // slot -> {header:g} | {item:i}
  for (let g = Math.max(0, cur.gidx - 40); g < Math.min(groups.length, cur.gidx + 40); g++) slotKind.set(slotOfGroup(g), { header: g });
  const L1box = new Map();
  {
    let bottom = winTop - CARD_GAP;
    for (let slot = slotCur - 1, n = 0; slot >= 0 && n < 40; slot--, n++) {
      const h = slotKind.has(slot) ? HH1 : H1;
      L1box.set(slot, { x: textLeft, y: bottom - h, w: textWidth, h });
      bottom -= h + G1;
    }
    let top = winBottom + 18;
    for (let slot = slotCur + 1, n = 0; n < 40; slot++, n++) {
      const h = slotKind.has(slot) ? HH1 : H1;
      L1box.set(slot, { x: textLeft, y: top, w: textWidth, h });
      top += h + G1;
    }
  }
  const L1 = (i) => (i === index ? { x: textLeft, y: anchorY, w: textWidth, h: 34 } : L1box.get(slotOfItem(i)) ?? null);
  const L1h = (g) => L1box.get(slotOfGroup(g)) ?? null;
  // Stage 2 is one column of rows.
  const rowAt = (slot) => ({ x: textLeft, y: anchorY + (slot - slotCur) * (H2 + G2), w: textWidth, h: H2 });
  const L2 = (i) => rowAt(slotOfItem(i));
  const L2h = (g) => rowAt(slotOfGroup(g));
  // stage 3: groups stacked, each a header plus rows of icons
  const C4 = Math.max(4, Math.floor((textWidth + G4) / (CELL + G4)));
  const gBlockH = (g) => HDR + Math.ceil((g.end - g.start + 1) / C4) * (CELL + G4) + GRP;
  const gc = cur.gidx;
  const gTop = {};
  {
    const curRow = Math.floor((index - groups[gc].start) / C4);
    gTop[gc] = anchorY - HDR - curRow * (CELL + G4);
    for (let g = gc + 1, yy = gTop[gc] + gBlockH(groups[gc]); g < groups.length && yy < vh * 3; g++) { gTop[g] = yy; yy += gBlockH(groups[g]); }
    for (let g = gc - 1, yy = gTop[gc]; g >= 0 && yy > -vh * 3; g--) { yy -= gBlockH(groups[g]); gTop[g] = yy; }
  }
  const L4 = (i) => {
    const g = sections[i].gidx, top = gTop[g];
    if (top == null) return null;
    const local = i - groups[g].start;
    return { x: textLeft + (local % C4) * (CELL + G4), y: top + HDR + Math.floor(local / C4) * (CELL + G4), w: CELL, h: CELL };
  };
  const place = (i) => {
    if (s <= 1) return L1(i);
    if (s <= 2) { const a = L1(i); return a ? lerpBox(a, L2(i), t12) : L2(i); }
    const b4 = L4(i);
    if (!b4) return null;
    return s >= 3 ? b4 : lerpBox(L2(i), b4, t23);
  };

  // ---- which items are on screen ---------------------------------------------
  const items = [];
  const lo = Math.max(0, index - 600), hi = Math.min(sections.length - 1, index + 600);
  for (let i = lo; i <= hi; i++) {
    const b = place(i); if (!b) continue;
    const yy = b.y + scroll;
    if (yy + b.h < -80 || yy > vh + 80) continue;
    items.push({ i, b });
  }
  const L4h = (g) => (gTop[g] == null ? null : { x: textLeft, y: gTop[g], w: textWidth, h: HDR });
  const headers = [];
  {
    const gLo = sections[lo].gidx, gHi = sections[hi].gidx;
    for (let g = gLo; g <= gHi; g++) {
      let b;
      if (s <= 1) b = L1h(g);
      else if (s <= 2) { const a = L1h(g); b = a ? lerpBox(a, L2h(g), t12) : L2h(g); }
      else { const b4 = L4h(g); if (!b4) continue; b = s >= 3 ? b4 : lerpBox(L2h(g), b4, t23); }
      if (!b) continue;
      const yy = b.y + scroll;
      if (yy + b.h < -60 || yy > vh + 60) continue;
      headers.push({ g, b });
    }
  }
  const headerOp = s < 1 ? reveal : 1;

  // ---- highlight under the finger -----------------------------------------------
  useLayoutEffect(() => {
    if (released && !peek.dragging) return;
    const stage = stageRef.current; if (!stage) return;
    const hitList = s >= 3.5 ? ".peek-book" : ".peek-item";
    const el = [...stage.querySelectorAll(hitList)].find((b) => { const r = b.getBoundingClientRect(); return y >= r.top - 4 && y <= r.bottom + 4 && (s < 2.5 || (fx >= r.left - 4 && fx <= r.right + 4)); });
    if (!el) return;
    setLit(el.dataset.book ? { kind: "book", id: el.dataset.book } : { kind: "section", index: Number(el.dataset.index) });
  }, [y, fx, s, released, peek.dragging]); // eslint-disable-line react-hooks/exhaustive-deps
  const isLit = (kind, v) => lit.kind === kind && (kind === "book" ? lit.id === v : lit.index === v);

  // ---- pointer handling on the released stage ----------------------------------
  const drag = useRef(null);
  const inBooks = s >= 3.5;
  const scrollBy = (dy) => { if (inBooks) setBooksScroll((v) => clampBooks(v + dy)); else onScrollBy(dy); };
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
  const bandStyle = { transform: `translate(${over + outX}px, ${scroll}px) scaleY(${bandCollapse})`, transformOrigin: `0 ${winTop}px`, opacity: bandCollapse * (1 - out) };
  const slideX = (k) => { const lag = TRAIL * Math.max(0, Math.abs(k) - 1); const r = clamp01((reveal - lag) / (1 - lag)); return (-1 + r) * (textWidth + 40); };
  const nameOp = 1 - t23, blurbOp = s < 1 ? 1 : 1 - t12;

  return (
    <div className={`peek ${released ? "scrollable" : ""} ${leaving ? "leaving" : ""}`} ref={stageRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      <div className="peek-layer" ref={aboveRef} style={{ ...restStyle, clipPath: `inset(0 0 ${Math.max(0, vh - winTop)}px 0)` }} />
      <div className="peek-layer" ref={belowRef} style={{ ...restStyle, clipPath: `inset(${Math.max(0, winBottom)}px 0 0 0)` }} />
      {s < 2 && <div className="peek-layer" ref={bandRef} style={{ ...bandStyle, clipPath: `inset(${winTop}px 0 ${Math.max(0, vh - winBottom)}px 0)` }} />}

      {headers.map(({ g, b }) => (
        <div key={`g${g}`} className="peek-group" style={{ width: b.w, height: b.h, transform: `translate(${b.x + (s < 1 ? slideX(2) : 0) + over + outX}px, ${b.y + scroll}px)`, opacity: headerOp * (1 - out) }}>
          {groups[g].name}
        </div>
      ))}

      {items.map(({ i, b }) => {
        const sec = sections[i], k = i - index;
        const isCur = k === 0, isPicked = picked?.kind === "section" && picked.index === i;
        const sx = (s < 1 && !isCur ? slideX(k) : 0) + over + (isPicked ? 0 : outX);
        return (
          <button type="button" key={sec.key} data-index={i}
            className={`peek-item ${isCur ? "current" : ""} ${isLit("section", i) ? "lit" : ""} ${isPicked ? "picked" : ""}`}
            style={{ width: b.w, height: b.h, transform: `translate(${b.x + sx}px, ${b.y + scroll}px)`, opacity: (isCur && s < 1 ? reveal : 1) * (1 - out) || 0 }}
            onClick={(e) => onPick(i, e.currentTarget.getBoundingClientRect().top)}>
            <span className="peek-item-head" style={{ height: Math.min(b.h, 40) }}>
              <Icon name={iconFor(sectionTitle(sec))} />
              <b style={{ opacity: nameOp, maxWidth: Math.max(0, b.w - 44) }}>{sectionTitle(sec)}</b>
            </span>
            {!isCur && blurbOp > 0.02 && <i style={{ opacity: blurbOp }}>{sectionBlurb(sec)}</i>}
          </button>
        );
      })}

      <div className="peek-books" style={{ transform: `translateX(${(-1 + booksIn - out) * 100}%)`, opacity: booksIn * (1 - out) }}>
        <div className="peek-books-list" style={{ transform: `translateY(${booksScroll}px)`, padding: `${BOOK_PAD}px 0` }}>
          {books.map((b) => (
            <button type="button" key={b.id} data-book={b.id} style={{ height: BOOK_H }}
              className={`peek-book ${isLit("book", b.id) ? "lit" : ""} ${b.id === cur.bookId ? "current" : ""}`}
              onClick={() => onPickBook(b.id)}>
              {b.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
