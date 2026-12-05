import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { verseAtY, viewH } from "./interaction/dom.js";
import { Icon, iconFor, bookIcon } from "./icons.jsx";

// Rows of buttons along the bottom, a map of where the passage being read sits
// and a way to go anywhere. From the bottom up: the divisions of the Bible,
// the books of the current division, the groups (headed runs of sections) of
// the current book (off unless `showGroups`), then the digits of the chapter number, most significant
// first (a third digit row appears for a book with more than 99 chapters).
// Every row is icons apart from the digits; the buttons for where you are
// are lit, and a line above the rows spells them out.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export default function Keypad({ sections, groups, books, mainRef, scrollRef, hidden = false, besidePad = false, showGroups = false, onSection, onChapter }) {
  const [cur, setCur] = useState(-1);                        // index of the section being read (the text at 45% of the viewport height)
  const rootRef = useRef(null);

  // the divisions in order, each with its books; and each book's first section
  const { divisions, bookStart } = useMemo(() => {
    const divisions = [], bookStart = new Map();
    for (const b of books ?? []) {
      const name = b.division?.name ?? "Other", last = divisions[divisions.length - 1];
      if (!last || last.name !== name) divisions.push({ name, icon: b.division?.icon ?? "book", books: [b] }); else last.books.push(b);
    }
    sections.forEach((s, i) => { if (!bookStart.has(s.bookId)) bookStart.set(s.bookId, i); });
    return { divisions, bookStart };
  }, [books, sections]);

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

  // keep the lit button of every row in view
  useLayoutEffect(() => {
    rootRef.current?.querySelectorAll(".keys-row").forEach((row) => {
      const el = row.querySelector(".cur"); if (!el) return;
      const r = row.getBoundingClientRect(), e = el.getBoundingClientRect(), pad = 24;
      if (e.left < r.left + pad) row.scrollLeft -= r.left + pad - e.left;
      else if (e.right > r.right - pad) row.scrollLeft += e.right - (r.right - pad);
    });
  }, [cur, hidden]);

  const s = sections[cur];
  if (hidden || !s || !books) return null;
  const book = books.find((b) => b.id === s.bookId) ?? books[0];
  const div = divisions.find((d) => d.books.includes(book)) ?? divisions[0];
  const bookGroups = groups.map((g, i) => [g, i]).filter(([g]) => g.bookId === book.id);
  const group = groups[s.gidx];
  const maxCh = book.chapters.length, chapter = s.chapter;
  const places = Math.max(2, String(maxCh).length);         // digit rows, most significant first
  const digitRows = [];
  for (let p = places - 1; p >= 0; p--) {
    const unit = 10 ** p, top = p === places - 1 ? Math.floor(maxCh / unit) : 9;
    const d0 = Math.floor(chapter / unit) % 10;
    digitRows.push({ key: `d${p}`, items: Array.from({ length: top + 1 }, (_, d) => ({ key: d, label: String(d), cur: d === d0,
      go: () => onChapter?.(book.id, clamp(chapter + (d - d0) * unit, 1, maxCh)) })) });
  }
  // rows from the top down: the last digit first, then up the places, then groups, books, divisions
  const rows = [
    ...digitRows.slice().reverse(),
    ...(showGroups ? [{ key: "groups", items: bookGroups.map(([g, i]) => ({ key: g.key, icon: iconFor(g.name), title: g.name, cur: i === s.gidx, go: () => onSection?.(g.start) })) }] : []),
    { key: "books", items: div.books.map((b) => ({ key: b.id, icon: bookIcon(b.id), title: b.name, cur: b === book, go: () => onSection?.(bookStart.get(b.id) ?? 0) })) },
    { key: "divisions", items: divisions.map((d) => ({ key: d.name, icon: d.icon, title: d.name, cur: d === div, go: () => onSection?.(bookStart.get(d.books[0].id) ?? 0) })) },
  ];
  return (
    <div ref={rootRef} className={`keys ${besidePad ? "beside-pad" : ""}`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="keys-where">
        <span>{div.name}</span><i>·</i><span>{book.name}</span>{showGroups && group && <><i>·</i><span>{group.name}</span></>}<i>·</i><b>{chapter}</b>
      </div>
      {rows.map((row) => (
        <div key={row.key} className={`keys-row keys-${row.key}`}>
          {row.items.map((it) => (
            <button key={it.key} type="button" className={`key ${it.cur ? "cur" : ""}`} title={it.title} aria-label={it.title ?? it.label} aria-pressed={it.cur}
              onClick={it.go}>
              {it.icon ? <Icon name={it.icon} /> : it.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
