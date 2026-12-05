import { useEffect, useRef, useState } from "react";
import { Icon, iconFor, bookIcon } from "./icons.jsx";
import { useCurrentSection, useDivisions } from "./Keypad.jsx";

// The keypad one level at a time, like a phone's 12-key pad: first the
// divisions of the Bible, then the books of the one you picked, then (with the
// groups toggle on) the groups of that book, then a number pad to type the
// chapter. Each level is a grid of big keys with icons and names; the keys for
// where you are reading are lit. The line above is the path so far: tap a
// step of it to go back to that level.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export default function Stepped({ sections, groups, books, mainRef, scrollRef, hidden = false, besidePad = false, showGroups = false, onSection, onChapter }) {
  const { divisions, bookStart } = useDivisions(books, sections);
  const cur = useCurrentSection(sections, mainRef, scrollRef);
  const [pick, setPick] = useState({ level: "div", div: null, book: null });   // the path chosen so far (names / ids) and the level on show
  const [typed, setTyped] = useState(0);                     // the chapter number being typed, 0 while none is
  useEffect(() => { setTyped(0); }, [pick.level, pick.book]);

  const s = sections[cur];
  if (hidden || !s || !books) return null;
  const curBook = books.find((b) => b.id === s.bookId) ?? books[0];
  const curDiv = divisions.find((d) => d.books.includes(curBook)) ?? divisions[0];
  const div = divisions.find((d) => d.name === pick.div) ?? null;
  const book = books.find((b) => b.id === pick.book) ?? null;
  const level = pick.level === "div" || (pick.level !== "div" && !div) ? "div" : (pick.level === "chapter" || pick.level === "group") && !book ? "book" : pick.level;

  const goDiv = (d) => { setPick({ level: "book", div: d.name, book: null }); onSection?.(bookStart.get(d.books[0].id) ?? 0); };
  const goBook = (b) => { setPick({ level: showGroups ? "group" : "chapter", div: div.name, book: b.id }); onSection?.(bookStart.get(b.id) ?? 0); };
  const goGroup = (g) => { setPick({ ...pick, level: "chapter" }); onSection?.(g.start); };

  let keys = [], crumbs = [{ label: "Bible", go: () => setPick({ level: "div", div: null, book: null }) }];
  if (level === "div") {
    keys = divisions.map((d) => ({ key: d.name, icon: d.icon, label: d.name.replace(/^The /, ""), cur: d === curDiv, go: () => goDiv(d) }));
  } else if (level === "book") {
    crumbs.push({ label: div.name.replace(/^The /, ""), go: () => setPick({ level: "book", div: div.name, book: null }) });
    keys = div.books.map((b) => ({ key: b.id, icon: bookIcon(b.id), label: b.name, cur: b === curBook, go: () => goBook(b) }));
  } else {
    crumbs.push({ label: div.name.replace(/^The /, ""), go: () => setPick({ level: "book", div: div.name, book: null }) });
    crumbs.push({ label: book.name, go: () => setPick({ level: showGroups ? "group" : "chapter", div: div.name, book: book.id }) });
    if (level === "group") {
      keys = groups.map((g, i) => [g, i]).filter(([g]) => g.bookId === book.id).map(([g, i]) => ({ key: g.key, icon: iconFor(g.name), label: g.name, cur: i === s.gidx, go: () => goGroup(g) }));
    } else {
      if (showGroups && groups[s.gidx]?.bookId === book.id) crumbs.push({ label: groups[s.gidx].name, go: () => setPick({ ...pick, level: "group" }) });
      const maxCh = book.chapters.length, here = book === curBook ? s.chapter : 0;
      const send = (n) => { setTyped(0); if (n > 0) onChapter?.(book.id, clamp(n, 1, maxCh)); };
      const type = (d) => { const n = typed * 10 + d; if (n === 0) return; if (n * 10 > maxCh) send(n); else setTyped(n); };
      const lit = new Set(String(typed || here || "").split("").map(Number));
      const digit = (d) => ({ key: d, label: String(d), big: true, cur: lit.has(d), go: () => type(d) });
      keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit);
      keys.push({ key: "del", label: "⌫", big: true, dim: true, go: () => setTyped(Math.floor(typed / 10)) }, digit(0), { key: "go", label: "↵", big: true, dim: !typed, go: () => send(typed) });
    }
  }
  const title = level === "chapter" ? (typed ? `${typed}_` : (book === curBook ? String(s.chapter) : "chapter?")) : null;
  return (
    <div className={`keys steps ${besidePad ? "beside-pad" : ""}`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="steps-path">
        {crumbs.map((c, i) => <button key={i} type="button" className="steps-crumb" onClick={c.go}>{c.label}</button>)}
        {title && <b className={typed ? "typing" : undefined}>{title}</b>}
      </div>
      <div className={`steps-grid steps-${level}`}>
        {keys.map((k) => (
          <button key={k.key} type="button" className={`key ${k.cur ? "cur" : ""} ${k.big ? "big" : ""} ${k.dim ? "dim" : ""}`} aria-label={k.label} aria-pressed={!!k.cur} onClick={k.go}>
            {k.icon && <Icon name={k.icon} />}<small>{k.label}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
