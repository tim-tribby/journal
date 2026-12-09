import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { verseAtY, viewH } from "./interaction/dom.js";
import { Icon, iconFor, bookIcon } from "./icons.jsx";

// Rows of buttons along the bottom, a map of where the passage being read sits
// and a way to go anywhere. From the bottom up: the divisions of the Bible,
// the books of the current division, the groups (headed runs of sections) of
// the current book (off unless `showGroups`), then one row of digits to type
// a chapter number: tap the digits in turn (2, then 3, for chapter 23); the
// number goes when no further digit could extend it, or a moment after the
// last tap. Every row is icons apart from the digits; the buttons for where
// you are are lit (the digits of the chapter), and a line above the rows
// spells them out.
// Drag anywhere on the keypad (a key included) up and it grows: the keys
// widen, wrapping onto more lines, and names appear under the icons. Drag it
// down to shrink it. A tap on the grip flips between the two sizes.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TYPE_MS = 900;                                         // the pause after a digit that sends the number as typed
const PULL = 150;                                            // finger travel that takes the keypad from small to big
const TAP_SLOP = 8;
const easeOut = (x) => 1 - Math.pow(1 - x, 3);

// the index of the section being read (the text at 45% of the viewport height), kept up to date as the page scrolls
export function useCurrentSection(sections, mainRef, scrollRef) {
  const [cur, setCur] = useState(-1);
  useEffect(() => {
    let raf = 0;
    const compute = () => {
      raf = 0;
      const m = mainRef.current; if (!m) return;
      const v = verseAtY(m, viewH() * 0.45); const secEl = v?.closest(".section");
      const index = Number(secEl?.dataset.index); if (!Number.isInteger(index)) return;
      setCur((old) => (old === index ? old : index));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(compute); };
    scrollRef.current.onScrollKeys = schedule;
    schedule();
    return () => { scrollRef.current.onScrollKeys = null; cancelAnimationFrame(raf); };
  }, [sections]); // eslint-disable-line react-hooks/exhaustive-deps
  return cur;
}
// the divisions in order, each with its books; the shelves of the library (the Bible, then the other collections), each with its divisions; and each book's first section
export function useDivisions(books, sections) {
  return useMemo(() => {
    const divisions = [], libraries = [], bookStart = new Map();
    for (const b of books ?? []) {
      const name = b.division?.name ?? "Other", last = divisions[divisions.length - 1];
      let d = last;
      if (!last || last.name !== name) { d = { name, icon: b.division?.icon ?? "book", books: [b], library: b.library?.id ?? "bible" }; divisions.push(d); } else last.books.push(b);
      const libId = b.library?.id ?? "bible", lib = libraries[libraries.length - 1];
      if (!lib || lib.id !== libId) libraries.push({ id: libId, name: b.library?.name ?? "The Bible", icon: b.library?.icon ?? "book", divisions: [d] });
      else if (!lib.divisions.includes(d)) lib.divisions.push(d);
    }
    sections.forEach((s, i) => { if (!bookStart.has(s.bookId)) bookStart.set(s.bookId, i); });
    return { divisions, libraries, bookStart };
  }, [books, sections]);
}

export default function Keypad({ api, sections, groups, books, mainRef, scrollRef, hidden = false, besidePad = false, showGroups = false, onSection, onChapter }) {
  const [typed, setTyped] = useState(0);                     // the chapter number being typed, 0 while none is
  const typing = useRef({ n: 0, timer: 0 });
  const rootRef = useRef(null);
  const size = useRef(0), drag = useRef(null), anim = useRef(0);   // size: 0 = small, 1 = big (keys wide enough for names)
  const apply = (t) => {
    size.current = t;
    const el = rootRef.current; if (!el) return;
    el.style.setProperty("--kw", `${24 + 38 * t}px`);
    el.style.setProperty("--kh", `${40 + 16 * t}px`);
    el.style.setProperty("--lab", String(clamp((t - 0.35) / 0.65, 0, 1)));
    el.dataset.size = t.toFixed(2);
  };
  const animate = (to) => {
    cancelAnimationFrame(anim.current);
    const from = size.current, t0 = performance.now(), ms = 200 + 200 * Math.abs(to - from);
    const step = (now) => { const x = Math.min(1, (now - t0) / ms); apply(from + (to - from) * easeOut(x)); if (x < 1) anim.current = requestAnimationFrame(step); };
    anim.current = requestAnimationFrame(step);
  };
  // the whole keypad is the handle: a vertical drag that starts on a key resizes instead of tapping it
  const suppress = useRef(0);                                // clicks are swallowed until this time after a drag
  const padDown = (e) => { cancelAnimationFrame(anim.current); e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { id: e.pointerId, y: e.clientY, t0: size.current, moved: false, grip: !!e.target.closest(".keys-grip") }; };
  const padMove = (e) => { const g = drag.current; if (!g || g.id !== e.pointerId) return; const dy = e.clientY - g.y; if (Math.abs(dy) > TAP_SLOP) g.moved = true; if (g.moved) apply(clamp(g.t0 - dy / PULL, 0, 1)); };
  const padUp = (e) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return; drag.current = null;
    if (g.moved) { suppress.current = performance.now() + 300; animate(size.current < 0.5 ? 0 : 1); }
    else if (g.grip) animate(g.t0 < 0.5 ? 1 : 0);
  };
  const padClick = (e) => { if (performance.now() < suppress.current) { e.preventDefault(); e.stopPropagation(); } };
  useLayoutEffect(() => { apply(size.current); });
  if (api) api.current = { open: () => animate(1) };       // opened from a tap on the page: the big size, with names
  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  const { divisions, libraries, bookStart } = useDivisions(books, sections);
  const cur = useCurrentSection(sections, mainRef, scrollRef);

  // keep the lit button of every row in view
  useLayoutEffect(() => {
    rootRef.current?.querySelectorAll(".keys-row").forEach((row) => {
      const el = row.querySelector(".cur"); if (!el) return;
      const r = row.getBoundingClientRect(), e = el.getBoundingClientRect(), pad = 24;
      if (e.left < r.left + pad) row.scrollLeft -= r.left + pad - e.left;
      else if (e.right > r.right - pad) row.scrollLeft += e.right - (r.right - pad);
    });
  }, [cur, hidden]);

  // a typed number belongs to the book it was typed in
  const s = sections[cur];
  const bookId = s?.bookId;
  useEffect(() => { if (typing.current.n) { clearTimeout(typing.current.timer); typing.current = { n: 0, timer: 0 }; setTyped(0); } }, [bookId]);
  useEffect(() => () => clearTimeout(typing.current.timer), []);
  if (hidden || !s || !books) return null;
  const book = books.find((b) => b.id === s.bookId) ?? books[0];
  const div = divisions.find((d) => d.books.includes(book)) ?? divisions[0];
  const lib = libraries.find((l) => l.divisions.includes(div)) ?? libraries[0];
  const bookGroups = groups.map((g, i) => [g, i]).filter(([g]) => g.bookId === book.id);
  const group = groups[s.gidx];
  const maxCh = book.chapters.length, chapter = s.chapter;
  const send = (n) => { clearTimeout(typing.current.timer); typing.current = { n: 0, timer: 0 }; setTyped(0); if (n > 0) onChapter?.(book.id, clamp(n, 1, maxCh)); };
  const type = (d) => {
    const n = typing.current.n * 10 + d;
    if (n === 0) return;
    if (n * 10 > maxCh) { send(n); return; }                 // no further digit could make a chapter of this book
    clearTimeout(typing.current.timer);
    typing.current = { n, timer: setTimeout(() => send(n), TYPE_MS) };
    setTyped(n);
  };
  const litDigits = new Set(String(typed || chapter).split("").map(Number));
  // rows from the top down: digits, then groups, books, the divisions of the current shelf, the shelves
  const rows = [
    { key: "digits", items: Array.from({ length: 10 }, (_, d) => ({ key: d, label: String(d), cur: litDigits.has(d), go: () => type(d) })) },
    ...(showGroups ? [{ key: "groups", items: bookGroups.map(([g, i]) => ({ key: g.key, icon: iconFor(g.name), title: g.name, cur: i === s.gidx, go: () => onSection?.(g.start) })) }] : []),
    { key: "books", items: div.books.map((b) => ({ key: b.id, icon: bookIcon(b.id), title: b.name, cur: b === book, go: () => onSection?.(bookStart.get(b.id) ?? 0) })) },
    { key: "divisions", items: lib.divisions.map((d) => ({ key: d.name, icon: d.icon, title: d.name.replace(/^The /, ""), cur: d === div, go: () => onSection?.(bookStart.get(d.books[0].id) ?? 0) })) },
    { key: "libraries", items: libraries.map((l) => ({ key: l.id, icon: l.icon, title: l.name.replace(/^The /, ""), cur: l === lib, go: () => onSection?.(bookStart.get(l.divisions[0].books[0].id) ?? 0) })) },
  ];
  return (
    <div ref={rootRef} className={`keys ${besidePad ? "beside-pad" : ""}`} onPointerDown={(e) => { e.stopPropagation(); padDown(e); }} onPointerMove={padMove} onPointerUp={padUp} onPointerCancel={padUp} onClickCapture={padClick}>
      <div className="keys-grip"><i /></div>
      <div className="keys-where">
        <span>{lib.name.replace(/^The /, "")}</span><i>·</i><span>{div.name}</span><i>·</i><span>{book.name}</span>{showGroups && group && <><i>·</i><span>{group.name}</span></>}<i>·</i><b className={typed ? "typing" : undefined}>{typed || chapter}</b>
      </div>
      {rows.map((row) => (
        <div key={row.key} className={`keys-row keys-${row.key}`}>
          {row.items.map((it) => (
            <button key={it.key} type="button" className={`key ${it.cur ? "cur" : ""}`} title={it.title} aria-label={it.title ?? it.label} aria-pressed={it.cur}
              onClick={it.go}>
              {it.icon ? <><Icon name={it.icon} /><small>{it.title}</small></> : it.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
