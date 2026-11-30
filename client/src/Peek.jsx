import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon, iconFor } from "./icons.jsx";

// The "peek" stage. A band of lines around the finger stays frozen; the rest
// of the page slides away to the right with the finger while the neighbouring
// sections slide in from the left (phase 1). Keep dragging and the whole thing
// moves right while the books of the Bible come in (phase 2).

export const PHASE1 = () => Math.round(window.innerWidth * 0.42); // px of finger travel to full reveal
export const PHASE2 = 200;                                       // px more to bring the books in
const CARD_GAP = 52;   // space between the band (and its label) and the first card
const CARD_H = 40;     // fixed card height so stacks are predictable
const STACK_GAP = 4;   // between stacked cards
const TRAIL = 0.14;    // how much later each further card starts sliding in

export function progressFor(dx) {
  const p1 = PHASE1();
  return dx <= p1 ? Math.max(0, dx / p1) : 1 + Math.min(1.25, (dx - p1) / PHASE2);
}

const sectionTitle = (s) => s.heading ?? `${s.bookName} ${s.chapter}`;
const BOOK_H = 38, BOOK_PAD = 18; // fixed row height for the book list so it can be centred

export default function Peek({ peek, sections, books, onPick, onPickBook, onExit, onScrollBy }) {
  const { index, dx, y, mainRect, winTop, winBottom, textLeft, textWidth, released, scroll = 0, leaving = false, leave = 0, picked = null } = peek;
  const out = leaving ? leave : 0;                   // 0..1 reverse-exit progress
  const outX = -out * (textWidth + 40);              // cards/band slide back left
  const vw = window.innerWidth, vh = window.innerHeight;
  const p1 = PHASE1();
  const progress = progressFor(dx);
  const reveal = Math.min(1, progress);              // 0..1 neighbours sliding in
  const over = Math.max(0, dx - p1);                 // px past full reveal (phase 2)
  const booksIn = Math.min(1, over / PHASE2);

  const cur = sections[index];
  // As many neighbours as fit: stacking upward from the band and downward.
  // Fill to the edges; the outermost cards may clip off the top and bottom.
  // `scroll` shifts the whole stack vertically once released, so count cards
  // against the shifted positions.
  const nAbove = Math.max(0, Math.ceil((winTop + scroll - CARD_GAP) / (CARD_H + STACK_GAP)));
  const nBelow = Math.max(0, Math.ceil((vh - (winBottom + scroll + 18)) / (CARD_H + STACK_GAP)));
  const above = []; for (let d = 1; d <= nAbove && index - d >= 0; d++) above.push({ s: sections[index - d], i: index - d, d });
  const below = []; for (let d = 1; d <= nBelow && index + d < sections.length; d++) below.push({ s: sections[index + d], i: index + d, d });
  const [lit, setLit] = useState({ kind: "section", index });
  // The 66-book list scrolls; start with the current book centred on screen.
  const bookIdx = Math.max(0, books.findIndex((b) => b.id === cur.bookId));
  const listH = books.length * BOOK_H + BOOK_PAD * 2;
  const clampBooks = (v) => Math.min(0, Math.max(vh - listH, v));
  const [booksScroll, setBooksScroll] = useState(() => clampBooks(vh / 2 - (BOOK_PAD + bookIdx * BOOK_H + BOOK_H / 2)));
  const aboveRef = useRef(null), bandRef = useRef(null), belowRef = useRef(null);
  const stageRef = useRef(null);

  // Clone the on-screen sections three times (above / frozen band / below),
  // positioned exactly where the real text is, then hide the real text.
  useLayoutEffect(() => {
    const main = document.querySelector("main");
    const cs = getComputedStyle(main);
    const visible = [...main.querySelectorAll(".section")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > -40 && r.top < vh + 40;
    });
    const build = () => {
      const wrap = document.createElement("div");
      wrap.className = "peek-doc";
      Object.assign(wrap.style, { left: `${mainRect.left}px`, width: `${mainRect.width}px` });
      wrap.style.setProperty("--pl", cs.paddingLeft);
      wrap.style.setProperty("--pr", cs.paddingRight);
      for (const el of visible) {
        const c = el.cloneNode(true);
        c.removeAttribute("id");
        c.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
        c.style.top = `${el.getBoundingClientRect().top}px`;
        wrap.appendChild(c);
      }
      return wrap;
    };
    for (const ref of [aboveRef, bandRef, belowRef]) { ref.current.replaceChildren(build()); }
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // Which name is under the finger (vertical movement while dragging).
  useLayoutEffect(() => {
    if (released) return;
    const stage = stageRef.current;
    if (!stage) return;
    if (progress >= 1.5) {
      const el = [...stage.querySelectorAll(".peek-book")].find((b) => { const r = b.getBoundingClientRect(); return y >= r.top && y <= r.bottom; });
      if (el) setLit({ kind: "book", id: el.dataset.book });
    } else {
      const el = [...stage.querySelectorAll(".peek-card, .peek-label")].find((b) => { const r = b.getBoundingClientRect(); return y >= r.top - 8 && y <= r.bottom + 8; });
      if (el) setLit({ kind: "section", index: Number(el.dataset.index) });
      else if (y >= winTop && y <= winBottom) setLit({ kind: "section", index });
    }
  }, [y, progress, released, winTop, winBottom, index]);

  const isLit = (kind, v) => lit.kind === kind && (kind === "book" ? lit.id === v : lit.index === v);
  const restStyle = { transform: `translateX(${dx}px)`, opacity: 1 - reveal };
  const bandStyle = { transform: `translate(${over + outX}px, ${scroll}px)`, opacity: 1 - out };

  // After release, a vertical drag anywhere scrolls the stack (band + cards),
  // or the book list when the books are showing.
  const drag = useRef(null);
  const canScroll = released;
  const inBooks = progress >= 1.5;
  const scrollBy = (dy) => { if (inBooks) setBooksScroll((v) => clampBooks(v + dy)); else onScrollBy(dy); };
  const onPointerDown = (e) => {
    if (!canScroll) return;
    drag.current = { id: e.pointerId, y: e.clientY, moved: false, v: 0, t: e.timeStamp };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true;
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = 0.6 * d.v + 0.4 * (dy / dt); d.t = e.timeStamp; d.y = e.clientY;
    scrollBy(dy);
  };
  const onPointerUp = (e) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.moved) {
      // swallow the click that follows a drag, then coast a little
      const until = performance.now() + 400;
      stageRef.current.dataset.dragged = String(until);
      let v = Math.max(-2, Math.min(2, d.v)), last = performance.now();
      const step = (t) => { const dt = t - last; last = t; scrollBy(v * dt); v *= Math.pow(0.94, dt / 16.7); if (Math.abs(v) > 0.03) requestAnimationFrame(step); };
      if (Math.abs(v) > 0.1) requestAnimationFrame(step);
    }
  };
  const onClick = (e) => {
    const until = Number(stageRef.current.dataset.dragged || 0);
    if (performance.now() < until) { e.stopPropagation(); e.preventDefault(); return; }
    if (!e.target.closest("button")) onExit();
  };
  // Further cards begin their slide a little later, but all arrive together.
  const cardX = (d) => {
    const lag = TRAIL * (d - 1);
    const r = Math.min(1, Math.max(0, (reveal - lag) / (1 - lag)));
    return `translate(${(-1 + r) * (textWidth + 40) + over}px, ${scroll}px)`;
  };
  const Card = ({ s, i, d, style }) => {
    const isPicked = picked?.kind === "section" && picked.index === i;
    // On exit the picked card stays put and fades (the real heading takes its
    // place); the others slide back out to the left.
    const exitStyle = leaving ? (isPicked
      ? { opacity: 1 - out, transform: `translate(${over}px, ${scroll}px)` }
      : { opacity: 1 - out, transform: `translate(${over + outX}px, ${scroll}px)` }) : {};
    return (
      <button type="button" className={`peek-card ${isLit("section", i) ? "lit" : ""} ${isPicked ? "picked" : ""}`} data-index={i}
        style={{ left: textLeft, width: textWidth, height: CARD_H, transform: cardX(d), ...style, ...exitStyle }}
        onClick={(e) => onPick(i, e.currentTarget.getBoundingClientRect().top)}>
        <b>{s.heading && <Icon name={iconFor(s.heading)} />}{sectionTitle(s)}</b>
      </button>
    );
  };

  return (
    <div className={`peek ${canScroll ? "scrollable" : ""} ${leaving ? "leaving" : ""}`} ref={stageRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      <div className="peek-layer" ref={aboveRef} style={{ ...restStyle, clipPath: `inset(0 0 ${Math.max(0, vh - winTop)}px 0)` }} />
      <div className="peek-layer" ref={belowRef} style={{ ...restStyle, clipPath: `inset(${Math.max(0, winBottom)}px 0 0 0)` }} />
      <div className="peek-layer" ref={bandRef} style={{ ...bandStyle, clipPath: `inset(${winTop}px 0 ${Math.max(0, vh - winBottom)}px 0)` }} />

      {/* current section's name, above the frozen band */}
      <button type="button" className={`peek-label ${isLit("section", index) ? "lit" : ""}`} data-index={index}
        style={{ left: textLeft, top: winTop - 34, transform: `translate(${over + outX}px, ${scroll}px)`, opacity: reveal * (1 - out) }}
        onClick={() => onExit()}>
        {cur.heading && <Icon name={iconFor(cur.heading)} />}
        <span>{sectionTitle(cur)}</span>
      </button>

      {above.map(({ s, i, d }) => (
        <Card key={i} s={s} i={i} d={d} style={{ bottom: vh - (winTop - CARD_GAP) + (d - 1) * (CARD_H + STACK_GAP) }} />
      ))}
      {below.map(({ s, i, d }) => (
        <Card key={i} s={s} i={i} d={d} style={{ top: winBottom + 18 + (d - 1) * (CARD_H + STACK_GAP) }} />
      ))}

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
