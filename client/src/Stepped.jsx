import { useEffect, useRef, useState } from "react";
import { Icon, iconFor, bookIcon } from "./icons.jsx";
import { useCurrentSection, useDivisions } from "./Keypad.jsx";

// The keypad one level at a time, like a phone's 12-key pad: first the
// divisions of the Bible, then the books of the one you picked, then (with the
// groups toggle on) the groups of that book, then a number pad to type the
// chapter. Each level is a grid of big keys with icons and names, four rows
// tall whatever it holds (a level with more than twelve keys goes four across). Nothing is
// lit to mark where you are reading: a key only lights under the finger. The
// line above is the path so far: tap a step of it to go back to that level.
// The pad stays out of the way: a small keypad button in the bottom-right
// corner opens it, and it closes by itself once a chapter has been sent (or
// with its × button); after an arrival it starts again from the divisions.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export default function Stepped({ api, sections, groups, books, mainRef, scrollRef, hidden = false, besidePad = false, showGroups = false, onSection, onChapter }) {
  const { divisions, bookStart } = useDivisions(books, sections);
  const cur = useCurrentSection(sections, mainRef, scrollRef);   // only to know there is a page to stand on
  const [pick, setPick] = useState({ level: "div", div: null, book: null });   // the path chosen so far (names / ids) and the level on show
  const [typed, setTyped] = useState(0);                     // the chapter number being typed, 0 while none is
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);              // the pad is sliding away; it unmounts when the slide ends
  const close = () => { if (open) setLeaving(true); };
  // opened from a tap on the page: straight to that book's chapters
  if (api) api.current = { open: (bookId) => {
    const b = (books ?? []).find((x) => x.id === bookId), d = b && divisions.find((x) => x.books.includes(b));
    setPick(d ? { level: showGroups ? "group" : "chapter", div: d.name, book: b.id } : { level: "div", div: null, book: null });
    setLeaving(false); setOpen(true);
  } };
  const gone = () => { setLeaving(false); setOpen(false); };
  useEffect(() => { setTyped(0); }, [pick.level, pick.book]);

  const s = sections[cur];
  if (hidden || !s || !books) return null;
  if (!open) return (
    <button type="button" className="steps-open" aria-label="Keypad" onPointerDown={(e) => e.stopPropagation()} onClick={() => { setLeaving(false); setOpen(true); }}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={6 + c * 6} cy={5 + r * 5.5} r="1.7" />))}<circle cx="12" cy="21" r="1.7" />
      </svg>
    </button>
  );
  const div = divisions.find((d) => d.name === pick.div) ?? null;
  const book = books.find((b) => b.id === pick.book) ?? null;
  const level = pick.level === "div" || (pick.level !== "div" && !div) ? "div" : (pick.level === "chapter" || pick.level === "group") && !book ? "book" : pick.level;

  const goDiv = (d) => { setPick({ level: "book", div: d.name, book: null }); onSection?.(bookStart.get(d.books[0].id) ?? 0); };
  const goBook = (b) => { setPick({ level: showGroups ? "group" : "chapter", div: div.name, book: b.id }); onSection?.(bookStart.get(b.id) ?? 0); };
  const goGroup = (g) => { setPick({ ...pick, level: "chapter" }); onSection?.(g.start); };

  let keys = [], crumbs = [{ label: "Bible", go: () => setPick({ level: "div", div: null, book: null }) }];
  if (level === "div") {
    keys = divisions.map((d) => ({ key: d.name, icon: d.icon, label: d.name.replace(/^The /, ""), go: () => goDiv(d) }));
  } else if (level === "book") {
    crumbs.push({ label: div.name.replace(/^The /, ""), go: () => setPick({ level: "book", div: div.name, book: null }) });
    keys = div.books.map((b) => ({ key: b.id, icon: bookIcon(b.id), label: b.name, go: () => goBook(b) }));
  } else {
    crumbs.push({ label: div.name.replace(/^The /, ""), go: () => setPick({ level: "book", div: div.name, book: null }) });
    crumbs.push({ label: book.name, go: () => setPick({ level: showGroups ? "group" : "chapter", div: div.name, book: book.id }) });
    if (level === "group") {
      keys = groups.map((g, i) => [g, i]).filter(([g]) => g.bookId === book.id).map(([g, i]) => ({ key: g.key, icon: iconFor(g.name), label: g.name, go: () => goGroup(g) }));
    } else {
      if (showGroups && groups[s.gidx]?.bookId === book.id) crumbs.push({ label: groups[s.gidx].name, go: () => setPick({ ...pick, level: "group" }) });
      const maxCh = book.chapters.length;
      const send = (n) => { setTyped(0); if (n > 0) { onChapter?.(book.id, clamp(n, 1, maxCh)); close(); setPick({ level: "div", div: null, book: null }); } };   // arrived: the pad goes away and starts over from the Bible next time
      const type = (d) => { const n = typed * 10 + d; if (n === 0) return; if (n * 10 > maxCh) send(n); else setTyped(n); };
      const digit = (d) => ({ key: d, label: String(d), big: true, go: () => type(d) });
      keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit);
      keys.push({ key: "del", label: "⌫", big: true, dim: true, go: () => setTyped(Math.floor(typed / 10)) }, digit(0), { key: "go", label: "↵", big: true, dim: !typed, go: () => send(typed) });
    }
  }
  const title = level === "chapter" && typed ? `${typed}_` : null;
  return (
    <div className={`keys steps ${besidePad ? "beside-pad" : ""} ${leaving ? "leaving" : ""}`} onPointerDown={(e) => e.stopPropagation()}
      onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) gone(); }}>
      <div className="steps-path">
        {crumbs.map((c, i) => <button key={i} type="button" className="steps-crumb" onClick={c.go}>{c.label}</button>)}
        {title && <b className="typing">{title}</b>}
        <button type="button" className="steps-close" aria-label="Close" onClick={close}>×</button>
      </div>
      <div key={level} className={`steps-grid steps-${level}`} style={keys.length > 12 ? { gridTemplateColumns: "repeat(4, 1fr)" } : undefined}>
        {keys.map((k) => (
          <button key={k.key} type="button" className={`key ${k.big ? "big" : ""} ${k.dim ? "dim" : ""}`} aria-label={k.label} onClick={k.go}>
            {k.icon && <Icon name={k.icon} />}<small>{k.label}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
