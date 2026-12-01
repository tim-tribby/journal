import { useLayoutEffect, useRef, useState } from "react";
import { Icon, iconFor } from "./icons.jsx";

// The "peek" stage, driven by how far the finger has travelled to the right.
// Stages (each a layout; the view interpolates between neighbours):
//   0→1  the band of lines around the finger freezes, the rest of the page
//        slides away, neighbouring sections slide in as cards (name + 2 lines)
//   1→2  the two lines collapse; cards become single rows; the band collapses
//   2→3  rows reflow into 2–3 columns of icon + name
//   3→4  names fade; icons pack into a dense grid under group headings
//   4→5  everything moves right while the book list slides in
// After release, dragging right/left on the stage moves between stages, and
// dragging up/down scrolls the list.

export function breakpoints(vw) {
  const p1 = Math.round(vw * 0.4), st = Math.round(vw * 0.28);
  return [0, p1, p1 + st, p1 + 2 * st, p1 + 3 * st, p1 + 3 * st + 150];
}
// continuous stage value for a finger travel dx (0..5, a little past 5 when overshooting)
export function stageOf(dx, vw) {
  const B = breakpoints(vw);
  for (let k = 0; k < 5; k++) if (dx < B[k + 1]) return k + Math.max(0, dx - B[k]) / (B[k + 1] - B[k]);
  return 5 + Math.min(0.5, (dx - B[5]) / 300);
}
export function nearestStage(dx, vw) {
  const B = breakpoints(vw);
  let best = 0;
  for (let k = 0; k < B.length; k++) if (Math.abs(dx - B[k]) < Math.abs(dx - B[best])) best = k;
  return best;
}

const CARD_GAP = 52, H1 = 94, G1 = 8;        // stage 1: cards with two lines
const H2 = 40, G2 = 4;                        // stage 2: rows
const H3 = 40, G3 = 4, GX3 = 8;               // stage 3: grid of icon + name
const CELL = 40, G4 = 4, HDR = 30, GRP = 14;  // stage 4: icon grid under group headers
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
  const t12 = ease(s - 1), t23 = ease(s - 2), t34 = ease(s - 3);
  const over = Math.max(0, dx - B[4]);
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
  const L1 = (i) => {
    const k = i - index;
    if (k === 0) return { x: textLeft, y: anchorY, w: textWidth, h: 34 };
    if (k < 0) return { x: textLeft, y: winTop - CARD_GAP - H1 - (-k - 1) * (H1 + G1), w: textWidth, h: H1 };
    return { x: textLeft, y: winBottom + 18 + (k - 1) * (H1 + G1), w: textWidth, h: H1 };
  };
  const L2 = (i) => ({ x: textLeft, y: anchorY + (i - index) * (H2 + G2), w: textWidth, h: H2 });
  // Stage 3 reads down the first column, then continues in the next
  // (newspaper order). Each group contributes a heading slot before its
  // items. A "page" is one screenful of columns; pages stack.
  const C3 = vw < 480 ? 2 : 3;
  const cellW3 = (textWidth - GX3 * (C3 - 1)) / C3;
  const R3 = Math.max(4, Math.floor((vh - 40) / (H3 + G3)));
  const PAGE_GAP = 24, perPage = C3 * R3, pageH = R3 * (H3 + G3) + PAGE_GAP;
  const slotOfItem = (i) => i + sections[i].gidx + 1;      // one heading slot per preceding group
  const slotOfGroup = (g) => groups[g].start + g;
  const cell3 = (slot) => { const page = Math.floor(slot / perPage), local = slot - page * perPage; return { page, col: Math.floor(local / R3), row: local % R3 }; };
  const cur3 = cell3(slotOfItem(index));
  const boxForSlot = (slot) => {
    const c = cell3(slot);
    return {
      x: textLeft + c.col * (cellW3 + GX3),
      y: anchorY + (c.page - cur3.page) * pageH + (c.row - cur3.row) * (H3 + G3),
      w: cellW3, h: H3,
    };
  };
  const L3 = (i) => boxForSlot(slotOfItem(i));
  const L3h = (g) => boxForSlot(slotOfGroup(g));
  // stage 4: groups stacked, each a header plus rows of icons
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
    if (s <= 2) return lerpBox(L1(i), L2(i), t12);
    if (s <= 3) return lerpBox(L2(i), L3(i), t23);
    const b4 = L4(i);
    if (!b4) return null;
    return lerpBox(L3(i), b4, t34);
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
  if (s > 1.5) {
    const gLo = sections[lo].gidx, gHi = sections[hi].gidx;
    for (let g = gLo; g <= gHi; g++) {
      let b;
      if (s <= 3) b = L3h(g);
      else { const b4 = L4h(g); if (!b4) continue; b = s >= 4 ? b4 : lerpBox(L3h(g), b4, t34); }
      const yy = b.y + scroll;
      if (yy + b.h < -60 || yy > vh + 60) continue;
      headers.push({ g, b });
    }
  }
  const headerOp = s <= 3 ? t23 : 1;

  // ---- highlight under the finger -----------------------------------------------
  useLayoutEffect(() => {
    if (released && !peek.dragging) return;
    const stage = stageRef.current; if (!stage) return;
    const hitList = s >= 4.5 ? ".peek-book" : ".peek-item";
    const el = [...stage.querySelectorAll(hitList)].find((b) => { const r = b.getBoundingClientRect(); return y >= r.top - 4 && y <= r.bottom + 4 && (s < 2.5 || (fx >= r.left - 4 && fx <= r.right + 4)); });
    if (!el) return;
    setLit(el.dataset.book ? { kind: "book", id: el.dataset.book } : { kind: "section", index: Number(el.dataset.index) });
  }, [y, fx, s, released, peek.dragging]); // eslint-disable-line react-hooks/exhaustive-deps
  const isLit = (kind, v) => lit.kind === kind && (kind === "book" ? lit.id === v : lit.index === v);

  // ---- pointer handling on the released stage ----------------------------------
  const drag = useRef(null);
  const inBooks = s >= 4.5;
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
  const nameOp = 1 - t34, blurbOp = s < 1 ? 1 : 1 - t12;
  const dense = t34; // 0 rows … 1 icon cells

  return (
    <div className={`peek ${released ? "scrollable" : ""} ${leaving ? "leaving" : ""}`} ref={stageRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      <div className="peek-layer" ref={aboveRef} style={{ ...restStyle, clipPath: `inset(0 0 ${Math.max(0, vh - winTop)}px 0)` }} />
      <div className="peek-layer" ref={belowRef} style={{ ...restStyle, clipPath: `inset(${Math.max(0, winBottom)}px 0 0 0)` }} />
      {s < 2 && <div className="peek-layer" ref={bandRef} style={{ ...bandStyle, clipPath: `inset(${winTop}px 0 ${Math.max(0, vh - winBottom)}px 0)` }} />}

      {headers.map(({ g, b }) => (
        <div key={`g${g}`} className="peek-group" style={{ width: b.w, height: b.h, transform: `translate(${b.x + over + outX}px, ${b.y + scroll}px)`, opacity: headerOp * (1 - out) }}>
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
