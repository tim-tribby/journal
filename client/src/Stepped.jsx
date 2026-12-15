import { useEffect, useRef, useState } from "react";
import { useDial, dialVars } from "./dial.js";
import { Icon, iconFor, bookIcon } from "./icons.jsx";
import { DishIcon } from "./DishIcon.jsx";
// the recents pad's tabs: how far back each looks, each with the places' shape for that span (the circle with a dot, the circle, the dot, the bar, the square) and a colour of its own
const SPANS = [["minute", "Minute", "#e0609f", 60e3], ["hour", "Hour", "#ef8a3c", 3600e3], ["day", "Day", "#e3b232", 24 * 3600e3], ["week", "Week", "#3aa86e", 7 * 24 * 3600e3], ["month", "Month", "#3d7fd3", 30 * 24 * 3600e3]];
const RECENT_MAX = 12;
import { useCurrentSection, useDivisions } from "./Keypad.jsx";
import { Shape } from "./Places.jsx";
// the divisions drawn as the spines of books on a shelf: muted bindings in the picture's tones, with a short name on each
export const TILE_NAME = { "Pentateuch": "Law", "Historical Books": "History", "Wisdom and Poetry": "Poetry", "Major Prophets": "Prophets", "Minor Prophets": "Minor", "Gospels": "Gospels", "Acts": "Acts", "Paul's Letters": "Paul", "General Letters": "Letters", "Revelation": "Rev.",
  "Scripture and History": "History", "Food and Nature": "Food", "Everyday Cooking": "Everyday", "Sweets and Baking": "Sweets", "Notebook 2026": "2026" };
// the shelf's colours, one per group, bright as a picture book's; every spine of a group takes the same
const SHELF_COLOR = ["#d9534f", "#ef8a3c", "#e3b232", "#8db53a", "#3aa86e", "#2ea3b7", "#3d7fd3", "#6f5fd8", "#b55cc7", "#e0609f"];
// the root's tiles: a bright colour per shelf, the Bible's first
const ROOT_COLOR = ["#d9534f", "#3d7fd3", "#3aa86e", "#ef8a3c", "#b55cc7", "#2ea3b7", "#e3b232", "#6f5fd8", "#8db53a", "#e0609f"];
const TILE_COLOR = ["#857866", "#6b7e78", "#86707a", "#6d7585", "#a8b5a0", "#788590", "#8e8577", "#7b7489", "#6e8177", "#8a7a6d"];

// The keypad one level at a time, like a phone's 12-key pad: first the
// shelves of the library (the Bible, books, Wikipedia, recipes, the journal),
// then the divisions of the shelf you picked (a shelf with a single division
// skips to its books), then the books of the one you picked, then (with the
// groups toggle on) the groups of that book, then a number pad to type the
// chapter. Each level is a grid of big keys with icons and names, four rows
// tall whatever it holds (a level with more than twelve keys goes four across). Nothing is
// lit to mark where you are reading: a key only lights under the finger.
// The pad stays out of the way: a small keypad button beside the settings gear
// opens it, and it closes by itself once a chapter has been sent (or with a
// swipe down); after an arrival it starts again from the divisions. The number
// typed so far shows on the send key.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// the shelf's names are set as large as the spine allows, and a name too long for its column is set smaller to fit, as on a real spine; measured on a canvas
const SPINE_PX = 16, SPINE_MIN_PX = 7, SPINE_PAD = 19;   // (the padding takes in the spine's outline and the pages' block at its end)   // the type size, the smallest a long name goes to, the spine's padding and page edge together
let spineCtx = null;
// a name that would go below 10px on one line breaks onto two (the spine is tall enough), between its words, or at a long word's hyphen point,
// each line then as large as the longer allows
const HYPHEN = { Deuteronomy: ["Deuter", "onomy"], Ecclesiastes: ["Ecclesi", "astes"], Lamentations: ["Lamen", "tations"], Thessalonians: ["Thessa", "lonians"], Corinthians: ["Corin", "thians"], Philippians: ["Philip", "pians"], Colossians: ["Colos", "sians"], Chronicles: ["Chron", "icles"], Zephaniah: ["Zeph", "aniah"], Zechariah: ["Zech", "ariah"], Revelation: ["Reve", "lation"], Habakkuk: ["Habak", "kuk"], Ephesians: ["Ephe", "sians"], Galatians: ["Gala", "tians"], Nehemiah: ["Nehe", "miah"], Leviticus: ["Levi", "ticus"], Philemon: ["Phile", "mon"] };
const spineFont = (name, room) => {
  spineCtx ??= document.createElement("canvas").getContext("2d"); spineCtx.font = `700 ${SPINE_PX}px "Inter", system-ui, sans-serif`;   // the spines' own weight
  const fit = (str, px, min = SPINE_MIN_PX) => { const w = spineCtx.measureText(str).width; return w <= room ? px : Math.max(min, px * room / w); };
  const one = fit(name, SPINE_PX), words = name.split(" ");
  if (one >= 10) return { px: one, wrap: false };
  const two = (lines) => ({ px: Math.min(SPINE_PX * 0.68, ...lines.map((l) => fit(l, SPINE_PX, 7))), wrap: true, lines });   // two lines of up to 10.9px fit the spine's height
  const last = words[words.length - 1], h = HYPHEN[last];
  if (words.length < 2) return h ? two([`${h[0]}-`, h[1]]) : { px: one, wrap: false };
  const half = Math.ceil(words.length / 2), split = two([words.slice(0, half).join(" "), words.slice(half).join(" ")]);
  if (split.px >= 9 || !h) return split;
  return two([`${words.slice(0, -1).join(" ")} ${h[0]}-`, h[1]]);   // "1 Thessa-" / "lonians"
};

export default function Stepped({ clockApi, api, events = [], sections, groups, books, mainRef, scrollRef, hidden = false, besidePad = false, showGroups = false, onSection, onChapter, onArrive, onWrite }) {
  const { divisions, libraries, bookStart } = useDivisions(books, sections);
  const cur = useCurrentSection(sections, mainRef, scrollRef);   // only to know there is a page to stand on
  const START = { level: "lib", lib: null, div: null, book: null };
  const [pick, setPick] = useState(START);                   // the path chosen so far (ids / names) and the level on show
  const [typed, setTyped] = useState(0);                     // the chapter number being typed, 0 while none is
  const [span, setSpan] = useState("day");                   // the recents pad's tab on show: how far back it looks
  const [arrival, setArrival] = useState(null);              // the place just arrived at: its name floats down from the card to the top of the dial, then fades
  useEffect(() => { if (!arrival) return; const id = setTimeout(() => setArrival(null), 3600); return () => clearTimeout(id); }, [arrival]);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);              // the pad is sliding away; it unmounts when the slide ends
  const close = () => { if (open) setLeaving(true); };
  // opened from a tap on the page or the dial, at the tapped line's level: the shelves, that book's shelf (its books as spines, for a division or a book), its groups, or its chapter pad
  if (api) api.current = { open: (bookId, at = "chapter") => {
    const b = (books ?? []).find((x) => x.id === bookId), d = b && divisions.find((x) => x.books.includes(b)), l = d && libraries.find((x) => x.divisions.includes(d));
    const level = at === "recent" ? "recent" : !d || at === "lib" ? "lib" : at === "div" || at === "book" ? "div" : at === "group" && showGroups ? "group" : "chapter";   // a book asked for from the dial opens the whole shelf, every book on it to pick
    if (level === "recent") { const now = Date.now(); setSpan((SPANS.find(([, , , ms]) => events.some((e) => now - e.at < ms)) ?? SPANS[2])[0]); }   // the recents open on the nearest tab with anything in it
    setPick(level === "lib" ? START : level === "recent" ? { ...START, level } : { level, lib: l?.id ?? null, div: level === "div" ? null : d.name, book: level === "div" || level === "book" ? null : b.id });   // (the recents need no book: the face opens them too)
    setLeaving(false); setOpen(true);
  } };
  // swipe the pad down to dismiss it, or off to the right to go back a level (at the top level, there being nowhere back to go, that dismisses it too):
  // it follows the finger on whichever axis the drag starts along, and goes if let go far enough. Going back, the level's grid slides out, not the whole pad
  const rootRef = useRef(null), gridRef = useRef(null), swipe = useRef(null), suppress = useRef(0), backRef = useRef(null);
  const [backing, setBacking] = useState(false);
  const swipeDown = (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); swipe.current = { id: e.pointerId, y: e.clientY, x: e.clientX, d: 0, axis: null, moved: false, l: 0, lt: performance.now(), v: 0, back: false }; };
  const swipeMove = (e) => {
    const g = swipe.current; if (!g || g.id !== e.pointerId || !rootRef.current) return;
    const dy = e.clientY - g.y, dx = e.clientX - g.x, now = performance.now();
    if (!g.moved) { if (Math.hypot(dx, dy) < 8) return; g.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; if (g.axis === "x" && dx < 0) { swipe.current = null; return; } g.back = g.axis === "x" && !!backRef.current; g.moved = true; g.l = g.axis === "x" ? e.clientX : e.clientY; }
    const el = g.back ? gridRef.current : rootRef.current; if (!el) return;
    const p = g.axis === "x" ? e.clientX : e.clientY;
    if (now > g.lt) { g.v = 0.6 * g.v + 0.4 * ((p - g.l) / (now - g.lt)); g.l = p; g.lt = now; }
    g.d = Math.max(0, g.axis === "x" ? dx : dy);
    el.style.transition = "none"; el.style.transform = g.axis === "x" ? `translateX(${g.d}px)` : `translateY(${g.d}px)`;
    if (g.back) el.style.opacity = String(Math.max(0.3, 1 - g.d / 300));
  };
  const swipeUp = (e, cancelled) => {
    const g = swipe.current; if (!g || g.id !== e.pointerId) return; swipe.current = null;
    const el = g.back ? gridRef.current : rootRef.current;
    if (!g.moved || !el) return;
    suppress.current = performance.now() + 300;
    const go = !cancelled && (g.d > 70 || (g.v > 0.5 && g.d > 20));
    el.style.transition = "transform 0.12s cubic-bezier(.4,0,.8,.4), opacity 0.12s";
    el.style.transform = go ? (g.axis === "x" ? "translateX(100%)" : "translateY(100%)") : "";
    if (g.back) { el.style.opacity = go ? "0" : ""; if (go) { el.style.pointerEvents = "none"; el.addEventListener("transitionend", () => { setBacking(true); backRef.current?.(); }, { once: true }); } return; }
    if (go) { el.style.pointerEvents = "none"; el.addEventListener("transitionend", () => gone(), { once: true }); }
  };
  const gone = () => { setLeaving(false); setOpen(false); };
  // the plus at the top right: a tap opens the pad; a hold (a quarter second) brings the clock's column of events up instead, the finger then runs up the lines and lifts on one
  const hold = useRef(null);
  const [holding, setHolding] = useState(false);              // the plus is held: it is lit with a ring while the column is up
  const plusDown = (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); clearTimeout(hold.current?.timer); hold.current = { id: e.pointerId, held: false, timer: setTimeout(() => { hold.current.held = true; setHolding(true); clockApi?.current?.press(); }, 250) }; };
  const plusMove = (e) => { const h = hold.current; if (!h || h.id !== e.pointerId || !h.held) return; clockApi?.current?.move(e.clientX, e.clientY); };
  const plusUp = (e) => { const h = hold.current; if (!h || h.id !== e.pointerId) return; clearTimeout(h.timer); if (h.held) { clockApi?.current?.release(); setHolding(false); setTimeout(() => { hold.current = null; }, 0); } else hold.current = null; };
  useEffect(() => () => clearTimeout(hold.current?.timer), []);
  useEffect(() => { setTyped(0); }, [pick.level, pick.book]);

  const s = sections[cur];
  const dial = useDial(), dv = dialVars(dial), stripOpen = dial.open >= 1;   // where the dial is: the buttons and the card sit above it; and whether it is the strip
  if (hidden || !s || !books) return null;
  const plus = (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
  );
  if (!open) return (<>
    {arrival && <div key={arrival.at} className="steps-arrival" style={dv} aria-hidden="true">{arrival.text}</div>}
    <button type="button" className={`steps-open ${holding ? "holding" : ""}`} style={dv} aria-label="Keypad" onPointerDown={plusDown} onPointerMove={plusMove} onPointerUp={plusUp} onPointerCancel={plusUp}
      onClick={(e) => { if (hold.current?.held) { e.preventDefault(); return; } setPick(START); setLeaving(false); setOpen(true); }}>{plus}</button>   /* the plus always opens at the root, the shelves, wherever the pad was last left */
    {onWrite && <button type="button" className="steps-write" aria-label="Write in the journal" onPointerDown={(e) => e.stopPropagation()} onClick={onWrite}><Icon name="pen" /></button>}
  </>);
  const lib = libraries.find((l) => l.id === pick.lib) ?? null;
  const div = divisions.find((d) => d.name === pick.div) ?? null;
  const book = books.find((b) => b.id === pick.book) ?? null;
  const level = pick.level === "recent" ? "recent" : pick.level === "lib" || !lib ? "lib" : pick.level === "div" || !div ? "div" : (pick.level === "chapter" || pick.level === "group") && !book ? "book" : pick.level;

  const goLib = (l) => { setPick(l.divisions.length === 1 ? { level: "book", lib: l.id, div: l.divisions[0].name, book: null } : { level: "div", lib: l.id, div: null, book: null }); onSection?.(bookStart.get(l.divisions[0].books[0].id) ?? 0); };   // one division only: straight to its books
  // a book picked on the shelf: the page goes to it and the pad goes away (the shelf is where the book is chosen; the chapter is picked on the page or the dial)
  // (a book of recipes opens its recipes instead, as app icons: the page goes to the book meanwhile)
  const goSpine = (b, d) => { onSection?.(bookStart.get(b.id) ?? 0); if (b.chapters?.some((c) => c.dish)) { setPick({ level: "chapter", lib: lib.id, div: d.name, book: b.id }); return; } onArrive?.(b.id, 1); done(b.name); };
  // with the strip open its chapters row is there to pick the chapter on, so a pick that would end at the chapter pad ends here instead: the page is
  // at the place picked and the pad goes away (the pad opened at the chapter pad itself, from a chapter, still shows it)
  const done = (text) => { setArrival({ text, at: Date.now() }); close(); setPick(START); };
  const goBook = (b) => { onSection?.(bookStart.get(b.id) ?? 0); if (stripOpen && !showGroups) { done(b.name); return; } setPick({ level: showGroups ? "group" : "chapter", lib: lib.id, div: div.name, book: b.id }); };
  // a level back from here (nothing at the top level): divisions to the shelves, books to the shelf's divisions (or the shelves, when it has just the one), chapters or groups to the books
  backRef.current = level === "lib" ? null : level === "div" || level === "recent" ? () => setPick(START) : level === "book" ? () => setPick(lib.divisions.length === 1 ? START : { level: "div", lib: lib.id, div: null, book: null }) : () => setPick({ level: "book", lib: lib.id, div: div.name, book: null });
  const goGroup = (g) => { onSection?.(g.start); if (stripOpen) { done(g.name); return; } setPick({ ...pick, level: "chapter" }); };

  let keys = [];
  if (level === "recent") {
    // the chapters last gone to within the tab's span, newest first, one key each with the chapter's icon (its first heading's, or its group's, or its book's, as on the clock)
    const now = Date.now(), ms = SPANS.find(([k]) => k === span)?.[3] ?? Infinity, seen = new Set(), icon = new Map();
    const dish = new Map();   // a recipe's own icon, in colour, in place of its heading's
    for (const sec of sections) { const k = `${sec.bookId}-${sec.chapter}`; if (sec.dish) dish.set(k, sec.dish); if (!icon.has(k)) icon.set(k, sec.heading ? iconFor(sec.heading) : sec.groupName && sec.firstOfGroup ? iconFor(sec.groupName) : bookIcon(sec.bookId)); }
    for (const e of [...events].sort((a, b) => b.at - a.at)) {
      if (now - e.at >= ms || keys.length >= RECENT_MAX) break;
      const k = `${e.bookId}-${e.chapter}`; if (seen.has(k) || !icon.has(k)) continue; seen.add(k);
      const name = (books ?? []).find((b) => b.id === e.bookId)?.name ?? e.bookName, bk = (books ?? []).find((b) => b.id === e.bookId), title = bk?.library && bk.library.id !== "bible" && bk.library.id !== "books" ? bk.chapters.find((c) => c.chapter === e.chapter)?.title : null, label = title ?? `${name} ${e.chapter}`;   // a titled chapter by its title alone
      const d = divisions.find((x) => x.books.some((b) => b.id === e.bookId));   // the tile's colour is its book's group's, as on the shelf: the same chapter is the same colour on every tab, so a path through them can be followed by eye
      keys.push({ key: k, icon: icon.get(k), dish: dish.get(k), label, tile: SHELF_COLOR[Math.max(0, divisions.indexOf(d)) % SHELF_COLOR.length], go: () => { onChapter?.(e.bookId, e.chapter); onArrive?.(e.bookId, e.chapter); done(label); } });
    }
  } else if (level === "lib") {
    keys = libraries.map((l, i) => ({ key: l.id, icon: l.icon, label: l.name.replace(/^The /, ""), tile: ROOT_COLOR[i % ROOT_COLOR.length], hero: i === 0, count: l.divisions.reduce((n, d) => n + d.books.length, 0), go: () => goLib(l) }));   // the shelves: big bright tiles, the first across the whole card, each with its icon, name and the count of its books
  } else if (level === "div") {
    keys = [];   // the shelf: every book of the shelf as a spine, stacked in columns, each group of books (a division) in a colour of its own; a tap on a spine goes to that book and the pad goes away (see below)
  } else if (level === "book") {
    keys = div.books.map((b) => ({ key: b.id, icon: bookIcon(b.id), label: b.name, go: () => goBook(b) }));
  } else {
    if (level === "group") {
      keys = groups.map((g, i) => [g, i]).filter(([g]) => g.bookId === book.id).map(([g, i]) => ({ key: g.key, icon: iconFor(g.name), label: g.name, go: () => goGroup(g) }));
    } else if (book.chapters.some((c) => c.dish)) {
      // a book of recipes: its recipes as app icons on a home screen, each its dish in colour with its name under it; a tap goes to the recipe
      keys = book.chapters.map((c) => ({ key: c.chapter, dish: c.dish, label: c.title ?? `${book.name} ${c.chapter}`, go: () => { onChapter?.(book.id, c.chapter); onArrive?.(book.id, c.chapter); done(c.title ?? `${book.name} ${c.chapter}`); } }));
    } else {
      const maxCh = book.chapters.length;
      const send = (n) => { setTyped(0); if (n > 0) { onChapter?.(book.id, clamp(n, 1, maxCh)); onArrive?.(book.id, clamp(n, 1, maxCh)); setArrival({ text: `${book.name} ${clamp(n, 1, maxCh)}`, at: Date.now() }); close(); setPick(START); } };   // arrived: the pad goes away and starts over from the shelves next time
      const type = (d) => { const n = typed * 10 + d; if (n === 0) return; if (n * 10 > maxCh) send(n); else setTyped(n); };
      const digit = (d) => ({ key: d, label: String(d), big: true, go: () => type(d) });
      keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit);
      keys.push({ key: "del", label: "⌫", big: true, dim: true, go: () => setTyped(Math.floor(typed / 10)) }, digit(0), { key: "go", label: typed ? `${typed} ↵` : "↵", big: true, dim: !typed, go: () => send(typed) });
    }
  }
  // the shelf (the divisions level): the shelf's books as spines in columns of up to fourteen, read down then across (the Bible's 66 in five), the names as large as the spine's width allows; the spines of a group share its colour, lighter and darker by turns
  const shelf = level === "div" ? (() => {
    // the parts: the shelf's books under their testaments (the Bible's), or all under the shelf's name; each a banner over a stack of spines in columns of up to fourteen
    const parts = [];
    for (const d of lib.divisions) for (const b of d.books) {
      const name = b.testament?.name ?? lib.name, last = parts[parts.length - 1];
      const sp = { b, d, color: SHELF_COLOR[divisions.indexOf(d) % SHELF_COLOR.length], first: d.books[0] === b, last: d.books[d.books.length - 1] === b };
      if (last && last.name === name) last.spines.push(sp); else parts.push({ name, spines: [sp] });
    }
    const total = parts.reduce((n, p) => n + p.spines.length, 0), rows = clamp(Math.ceil(total / Math.ceil(total / 14)), 8, 14);
    for (const p of parts) p.cols = Math.max(1, Math.ceil(p.spines.length / rows));
    const cols = parts.reduce((n, p) => n + p.cols, 0);
    const room = (window.innerWidth - 2 * 10 - 2 * 12 - 10 * (parts.length - 1) - 5 * (cols - parts.length)) / cols - SPINE_PAD;   // a column's width inside the card's sides and padding, less the spine's own
    for (const p of parts) for (const sp of p.spines) Object.assign(sp, spineFont(sp.b.name, room));
    return { parts, rows, cols };
  })() : null;
  return (<>
    {/* where we are going, floating above the card's top right corner, outside it: it fills in as the levels are picked through */}
    <div className={`steps-where-to ${level === "lib" ? "ask" : ""} ${leaving ? "leaving" : ""} ${shelf ? "tall" : ""}`} style={dv} aria-live="polite">
      {level === "lib" ? "Where to?" : level === "recent" ? "Recents" : level === "div" ? <>{(lib?.name ?? "").replace(/^The /, "")} <i>›</i></> : level === "book" ? <>{(div?.name ?? "").replace(/^The /, "")} <i>›</i></> : level === "group" ? <>{book?.name} <i>›</i></> : book?.chapters?.some((c) => c.dish) ? <>{book.name} <i>›</i></> : <>{book?.name} {typed ? <b>{typed}</b> : <i>…</i>}</>}
    </div>
    <div ref={rootRef} className={`keys steps ${besidePad ? "beside-pad" : ""} ${leaving ? "leaving" : ""} ${shelf ? "tall" : ""}`} style={dv}
      onPointerDown={swipeDown} onPointerMove={swipeMove} onPointerUp={(e) => swipeUp(e, false)} onPointerCancel={(e) => swipeUp(e, true)}
      onClickCapture={(e) => { if (performance.now() < suppress.current) { e.preventDefault(); e.stopPropagation(); } }}
      onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) gone(); }}>
      {shelf ? (
        <div key={level} ref={gridRef} className={`steps-shelf ${backing ? "back" : ""}`} style={{ "--rows": shelf.rows }} onAnimationEnd={(e) => { if (e.target === e.currentTarget) setBacking(false); }}
          >
          {shelf.parts.map((p) => (
            <div key={p.name} className="steps-part" style={{ "--cols": p.cols, flex: p.cols }}>
              <div className="steps-banner"><b>{p.name.replace(/^The /, "")}</b><small>{p.spines.length}</small></div>
              <div className="steps-stack">
                {p.spines.map((sp) => (
                  <button key={sp.b.id} type="button" className={`steps-spine ${sp.first ? "first" : ""} ${sp.last ? "last" : ""} ${sp.wrap ? "two" : ""}`} style={{ "--tile": sp.color, fontSize: `${sp.px.toFixed(2)}px` }} aria-label={`${sp.d.name}: ${sp.b.name}`}
                    onClick={() => goSpine(sp.b, sp.d)}><small>{sp.wrap ? <>{sp.lines[0]}<br />{sp.lines[1]}</> : sp.b.name}</small></button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : level === "recent" ? (
        <div key={level} ref={gridRef} className={`steps-recent-wrap ${backing ? "back" : ""}`} onAnimationEnd={(e) => { if (e.target === e.currentTarget) setBacking(false); }}>
          <div className="steps-tabs" role="tablist" aria-label="How far back">
            {SPANS.map(([k, name, color]) => (
              <button key={k} type="button" role="tab" aria-selected={k === span} className={`steps-tab ${k === span ? "cur" : ""}`} style={{ "--tile": color }} onClick={() => setSpan(k)}><Shape bucket={k} /><small>{name}</small></button>
            ))}
          </div>
          {keys.length ? (
            <div key={span} className="steps-grid steps-recent">
              {keys.map((k, i) => (
                <button key={k.key} type="button" className="key tile" aria-label={k.label} onClick={k.go} style={{ "--tile": k.tile, "--i": i }}>{k.dish ? <DishIcon id={k.dish} p={1} size={28} /> : <Icon name={k.icon} />}<small>{k.label}</small></button>
              ))}
            </div>
          ) : <div className="steps-empty">Nothing gone to in the last {span}</div>}
        </div>
      ) : (
      <div key={level} ref={gridRef} className={`steps-grid steps-${level} ${level === "lib" ? "steps-root" : ""} ${keys.some((k) => k.dish) ? "steps-apps" : ""} ${keys.length > 12 ? "cols4" : ""} ${backing ? "back" : ""}`} onAnimationEnd={(e) => { if (e.target === e.currentTarget) setBacking(false); }}>
        {keys.map((k, i) => (
          <button key={k.key} type="button" className={`key ${k.big ? "big" : ""} ${k.dim ? "dim" : ""} ${k.tile ? "tile" : ""} ${k.hero ? "hero" : ""}`} aria-label={k.label} onClick={k.go} style={k.tile ? { "--tile": k.tile, "--i": i } : undefined}>
            {k.dish ? <DishIcon id={k.dish} p={1} size={58} /> : k.icon && <Icon name={k.icon} />}<small>{k.label}</small>{k.count > 0 && <b className="key-count">{k.count}</b>}
          </button>
        ))}
      </div>
      )}
    </div>
  </>);
}
