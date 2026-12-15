import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon, iconFor } from "./icons.jsx";
import { DishIcon } from "./DishIcon.jsx";
import { viewH } from "./interaction/dom.js";

// The "peek" stage, driven by how far the finger has travelled to the right.
//   0→1  the band of lines around the finger freezes, the rest of the page
//        slides away, neighbouring sections slide in as cards (name + 2 lines)
//   1→2  the cards leave to the right and the band collapses, while a grid of
//        icons arrives from the left: the current section stays as the only
//        named row, its group's icons above and below it under the group
//        name, and the other groups stacked beyond
//   2→3  the icons dissolve and the other groups leave to the right; the
//        current book's name and group rows remain (formed from the grid's
//        headings), and tiles arrive from the left: one per division of the
//        Bible (Pentateuch, Gospels…) listing its books
// After release, dragging right/left on the stage moves between stages, and
// dragging up/down scrolls.

// The plain swipe has two stops past the page: the cards, then the division view; the icon grid (the chapters a
// second time) is left out, the cards' leaving and the tiles' arriving playing together.
// With `skipCards` the card stage is left out: the first drag goes straight
// from the page to the icon grid, and the grid is kept (page → grid → books).
// `skipAll` goes from the page straight to the division view (books).
export function breakpoints(vw, skipCards = false, skipAll = false) {
  const p1 = Math.round(vw * 0.4), st = Math.round(vw * 0.3);
  if (skipAll) return [0, p1];
  return [0, p1, p1 + st];
}
export function stageOf(dx, vw, skipCards = false, skipAll = false) {
  const B = breakpoints(vw, skipCards, skipAll), last = B.length - 1;
  for (let k = 0; k < last; k++) if (dx < B[k + 1]) return k + Math.max(0, dx - B[k]) / (B[k + 1] - B[k]);
  return last + Math.min(0.5, (dx - B[last]) / 300);
}
export function nearestStage(dx, vw, skipCards = false, skipAll = false) {
  const B = breakpoints(vw, skipCards, skipAll);
  let best = 0;
  for (let k = 0; k < B.length; k++) if (Math.abs(dx - B[k]) < Math.abs(dx - B[best])) best = k;
  return best;
}

const CARD_GAP = 52, G1 = 8, HH1 = 30;            // stage 1: cards (a 40px head under 8px, 2px, then five lines of the page's own leading: H1 below) + group heading slots
const BLURB_LINES = 5;
const CELL = 40, G4 = 4, HDR = 30, GRP = 14, ROW = 34; // stage 2: icon grid, named current row
const BOOK_HDR = 64;                      // book name above a book's first group; a whole book's five lines of text (23.2px each, plus 2px) under its name                                     // book name above a book's first group
const OUT_H = 34, OUT_BOOK_H = 52, OUT_DIV_H = 40;       // rows: group / book / division heading
const CHIP_H = 28, CHIP_GAP = 4, TILE_PAD = 10;            // division tiles with book names (quiet)
const LIB_H = 44;                                          // the shelf's name over the first of its tiles
const TRAIL = 0.14;

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t) => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const sectionTitle = (s) => s.heading ?? s.chapterTitle ?? `${s.bookName} ${s.chapter}`;   // a titled chapter is named by its title, not "Book N"
// In chapter mode the item's mark is its number instead of an icon.
// A neighbouring card's head: the page's own heading markup under the page's own styles (the `section` class scopes them),
// hung from the top of the card's text exactly as the page hangs its heading over its paragraph, so a pick shows no shift
// (a recipe's icon rides in it, its colour coming in as the swipe goes on: `p` from the line drawing to the full icon)
const PageHead = ({ sec, p = 0, style }) => (
  <span className="section peek-card-head" style={style}>
    {sec.chapterTitle && <div className="group-label titled">{sec.library === "books" && <span className="chapter-num">{sec.chapter}</span>}{sec.dish && <DishIcon id={sec.dish} p={p} size={26} />}{sec.chapterTitle}</div>}
    {sec.num != null && !sec.chapterTitle && <h2>{sec.num}</h2>}
    {sec.heading && <h3><Icon name={iconFor(sec.heading)} />{sec.heading}</h3>}
  </span>
);
const Mark = ({ sec }) => (sec.num != null ? <span className="peek-num">{sec.num}</span> : sec.dish && sec.chapterTitle ? <DishIcon id={sec.dish} p={1} size={24} /> : <Icon name={iconFor(sectionTitle(sec))} />);   // a recipe's first section: its icon in colour
// A section's opening text, marked up as the page marks it (a verse span per verse, the Bible's numbers when they are shown)
// so its lines break where the page's do: the page can then fade up under it without a shift
const Blurb = ({ sec, nums, style }) => {
  // a section with a picture (a recipe's dish) shows the picture in place of its first lines: the photo and the title say more at a glance than the text
  if (sec.image) return <span className="peek-dish" style={style}><img src={sec.image.src} alt="" decoding="async" draggable={false} /></span>;
  const out = []; let n = 0;
  for (const v of sec.verses) { if (n > 600) break; n += v.text.length; out.push(<Fragment key={v.verse}><span className="verse">{nums && sec.library === "bible" && <sup>{v.verse}</sup>}{v.text}</span>{" "}</Fragment>); }
  return <i style={style}>{out}</i>;
};

const ABBR = { genesis: "Gen", exodus: "Exo", leviticus: "Lev", numbers: "Num", deuteronomy: "Deu", joshua: "Jos", judges: "Jdg", ruth: "Rut", "1samuel": "1Sa", "2samuel": "2Sa", "1kings": "1Ki", "2kings": "2Ki", "1chronicles": "1Ch", "2chronicles": "2Ch", ezra: "Ezr", nehemiah: "Neh", esther: "Est", job: "Job", psalms: "Psa", proverbs: "Pro", ecclesiastes: "Ecc", songofsolomon: "Sng", isaiah: "Isa", jeremiah: "Jer", lamentations: "Lam", ezekiel: "Ezk", daniel: "Dan", hosea: "Hos", joel: "Jol", amos: "Amo", obadiah: "Oba", jonah: "Jon", micah: "Mic", nahum: "Nah", habakkuk: "Hab", zephaniah: "Zep", haggai: "Hag", zechariah: "Zec", malachi: "Mal", matthew: "Mat", mark: "Mrk", luke: "Luk", john: "Jhn", acts: "Act", romans: "Rom", "1corinthians": "1Co", "2corinthians": "2Co", galatians: "Gal", ephesians: "Eph", philippians: "Php", colossians: "Col", "1thessalonians": "1Th", "2thessalonians": "2Th", "1timothy": "1Ti", "2timothy": "2Ti", titus: "Tit", philemon: "Phm", hebrews: "Heb", james: "Jas", "1peter": "1Pe", "2peter": "2Pe", "1john": "1Jn", "2john": "2Jn", "3john": "3Jn", jude: "Jud", revelation: "Rev" };

export default function Peek({ peek, keepBand = false, verseNumbers = false, sections, groups: groups0, books, skipCards = false, skipAll = false, bookLayout = "flow", onPick, onPickBook, onExit, onBack, onScrollBy, onDragX, onDragXEnd }) {
  const { index, dx, y, x: fx = 0, mainRect, winTop, winBottom, textLeft, textWidth, released, scroll: scroll0 = 0, photo = false, lift = 0, title = null, photoEl = null, leaving = false, leave = 0, picked = null, topMode = null, stackBottom = 0 } = peek;
  const vw = window.innerWidth, vh = viewH();
  const B = breakpoints(vw, skipCards, skipAll);
  const real = stageOf(dx, vw, skipCards, skipAll);
  // `s` is the virtual stage the layouts are written against (1 = cards,
  // 2 = grid, 3 = tiles). Skipping cards shifts the real stage up by one so
  // the first drag plays "page slides away" and "grid arrives" together;
  // skipping everything shifts by two (page → division view). The plain swipe
  // skips the grid instead: past the cards the real stage runs 1→2 while the
  // virtual one runs 1→3, and the two hand-offs (cards out, tiles in) play as one
  const plain = !skipCards && !skipAll;
  const s = skipAll ? real + 2 : skipCards ? real + 1 : real <= 1 ? real : 1 + 2 * (real - 1);
  const reveal = clamp01(real);
  const scroll = scroll0 + lift * ease(reveal);
  const liftNow = lift * ease(reveal);   // the current card's title does not ride it: it stays where the page's title was (photo begun on)   // a photo begun on is carried fully into view (App.jsx peekFields)
  const dishP = ease(clamp01((real - 0.15) / 0.7));   // a recipe's icon on the cards: the page's line drawing, filling with colour as the swipe opens the cards
  const t12 = plain ? ease(real - 1) : ease(s - 1), t23 = plain ? ease(real - 1) : ease(s - 2);
  const over = 0;
  const out = leaving ? leave : 0;
  const outX = -out * (textWidth + 40);

  // In this view a book of titled chapters (recipes, days, an article's sections) is one group named by the
  // book, its chapters the icons, not one group per chapter: the chapters' names are not listed, the book's is
  const { groups, gidx } = useMemo(() => {
    const out = [], gidx = new Array(sections.length);
    for (const g of groups0) {
      const last = out[out.length - 1];
      if (g.titled && last?.whole && last.bookId === g.bookId) last.end = g.end;
      else out.push(g.titled ? { ...g, name: g.bookName, whole: true } : g);
      for (let i = g.start; i <= g.end; i++) gidx[i] = out.length - 1;
    }
    return { groups: out, gidx };
  }, [groups0, sections]);
  const cur = sections[index];
  // the page's leading (the body's line height at this screen size): the cards' text is set in the page's own type, five lines of it
  const LH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--lh")) || 33;
  const H1 = 50 + BLURB_LINES * LH, BLURB_H = 2 + BLURB_LINES * LH;
  // Where the current section's name sits in every stage: just above the band,
  // or (swipe-from-the-top) exactly where it is pinned.
  const anchorY = topMode ? topMode.anchorY - (34 - topMode.anchorH) / 2 : photo && title ? title.top + title.h / 2 - 17 : winTop - 34;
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
        // a copied photo is drawn in the same frame as the copy: not lazy (a lazy image in a layer can wait for its own load check) and decoded
        // with the frame rather than after it, which left the photo blank for a frame or two as the swipe began, a flicker
        c.querySelectorAll("img").forEach((im) => { im.removeAttribute("loading"); im.decoding = "sync"; });
        c.style.top = `${el.getBoundingClientRect().top}px`; wrap.appendChild(c);
      }
      return wrap;
    };
    const wraps = [aboveRef, bandRef, belowRef].map((ref) => { if (!ref.current) return null; const w = build(); ref.current.replaceChildren(w); return w; });
    // a band begun on a photo holds the photo alone, placed where it was when the finger came down: the page can still be moving under the
    // touch (a scroll coasting, a late reflow) as the copy is taken, and a whole copy would then slip inside the band, the text above the
    // photo showing through it for a frame or two (a flicker)
    const im = photo && bandRef.current ? main.querySelector(`.section[data-index="${index}"] figure.dish img`) : null;
    if (im) {
      const fig = document.createElement("figure"); fig.className = "dish";
      const r = im.getBoundingClientRect();
      Object.assign(fig.style, { position: "absolute", margin: "0", left: `${r.left}px`, top: `${winTop}px`, width: `${r.width}px`, height: `${winBottom - winTop}px` });
      const c = photoEl ?? im.cloneNode(); c.removeAttribute("loading"); c.decoding = "sync"; Object.assign(c.style, { width: "100%", height: "100%", aspectRatio: "auto" });
      fig.appendChild(c); bandRef.current.replaceChildren(fig); wraps[1] = null;
    }
    // a section whose first line's top margin collapses through it on the page (a book's first chapter, under its shelf's and book's names) would
    // sit that margin lower in its clone, which is positioned on its own: each clone is set so its first child is where the page's is
    const w0 = wraps.find(Boolean);
    if (w0) visible.forEach((el, k) => {
      const c = w0.children[k], a = el.firstElementChild, ac = c?.firstElementChild; if (!a || !ac) return;
      const d = (a.getBoundingClientRect().top - el.getBoundingClientRect().top) - (ac.getBoundingClientRect().top - c.getBoundingClientRect().top);
      if (Math.abs(d) > 0.5) for (const w of wraps) if (w?.children[k]) w.children[k].style.top = `${parseFloat(w.children[k].style.top) + d}px`;
    });
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- stage 1: card stack (items + group heading slots) ----------------------
  const slotOfItem = (i) => i + gidx[i] + 1;
  const slotOfGroup = (g) => groups[g].start + g;
  const slotCur = slotOfItem(index);
  const headerSlots = new Set();
  const titledSlots = new Set();   // a titled chapter's group has no heading row of its own: its card carries the name
  for (let g = Math.max(0, gidx[index] - 40); g < Math.min(groups.length, gidx[index] + 40); g++) (groups[g].whole ? titledSlots : headerSlots).add(slotOfGroup(g));
  // a recipe's photo on its card: as the page shows it (its full 3:2 frame, as wide as the text), the card as tall as it needs; only a photo
  // taller than it is wide is cropped to the card's usual band of five lines (and opens out of it when picked)
  const photoH = (sec) => (sec?.image && !(sec.image.h > sec.image.w) ? Math.round(textWidth * 2 / 3) : 0);
  const cardH = (i) => { const ph = photoH(sections[i]); return ph ? 54 + ph : H1; };
  const itemAt = new Map();
  for (let i = Math.max(0, index - 60); i < Math.min(sections.length, index + 60); i++) itemAt.set(slotOfItem(i), i);
  const L1box = new Map();
  {
    let bottom = winTop - CARD_GAP;
    for (let slot = slotCur - 1, n = 0; slot >= 0 && n < 40; slot--, n++) {
      const h = headerSlots.has(slot) ? HH1 : titledSlots.has(slot) ? 0 : itemAt.has(slot) ? cardH(itemAt.get(slot)) : H1;
      L1box.set(slot, { x: textLeft, y: bottom - h, w: textWidth, h }); bottom -= h ? h + G1 : 0;
    }
    let top = winBottom + 18;
    for (let slot = slotCur + 1, n = 0; n < 40; slot++, n++) {
      const h = headerSlots.has(slot) ? HH1 : titledSlots.has(slot) ? 0 : itemAt.has(slot) ? cardH(itemAt.get(slot)) : H1;
      L1box.set(slot, { x: textLeft, y: top, w: textWidth, h }); top += h ? h + G1 : 0;
    }
  }
  const L1 = (i) => (i === index
    ? (topMode ? { x: textLeft, y: topMode.anchorY, w: textWidth, h: topMode.anchorH } : { x: textLeft, y: anchorY, w: textWidth, h: 34 })
    : L1box.get(slotOfItem(i)) ?? null);
  const L1h = (g) => L1box.get(slotOfGroup(g)) ?? null;

  // ---- stage 2: icon grid under group headings; the current section is a
  // full-width named row splitting its own group into "before" and "after" ----
  const C4 = Math.max(4, Math.floor((textWidth + G4) / (CELL + G4)));
  const rowsOf = (n) => Math.ceil(n / C4);
  const gc = gidx[index];
  const before = topMode ? 0 : index - groups[gc].start, after = topMode ? groups[gc].end - groups[gc].start : groups[gc].end - index;
  const startsBook = (g) => g === 0 || groups[g].bookId !== groups[g - 1].bookId;
  const bookHdr = (g) => (startsBook(g) ? BOOK_HDR : 0);
  const hdrOf = (g) => (groups[g].whole ? 0 : HDR);   // a whole book has no group heading: the book header right above it is the name
  // with the band kept, what follows the current row in stages 2 and 3 starts under the band (as the cards do in stage 1), not right under the row
  const belowY = keepBand ? winBottom + 18 : anchorY + ROW + G4, bandShift = belowY - (anchorY + ROW + G4);
  // a whole book shows no icons and no named row: under its name, the first lines of its text (the current one: the band itself)
  const blockH = (g) => bookHdr(g) + (g === gc
    ? (groups[g].whole ? 0 : hdrOf(g) + rowsOf(before) * (CELL + G4) + ROW) + G4 + bandShift + (groups[g].whole ? 0 : rowsOf(after) * (CELL + G4)) + GRP
    : groups[g].whole ? BLURB_H + GRP : hdrOf(g) + rowsOf(groups[g].end - groups[g].start + 1) * (CELL + G4) + GRP);
  const gTop = {};
  gTop[gc] = groups[gc].whole ? anchorY + ROW - bookHdr(gc) : anchorY - hdrOf(gc) - rowsOf(before) * (CELL + G4) - bookHdr(gc);
  for (let g = gc + 1, yy = gTop[gc] + blockH(gc); g < groups.length && yy < vh * 3; g++) { gTop[g] = yy; yy += blockH(g); }
  for (let g = gc - 1, yy = gTop[gc]; g >= 0 && yy > -vh * 3; g--) { yy -= blockH(g); gTop[g] = yy; }
  const L4 = (i) => {
    const g = gidx[i];
    if (gTop[g] == null || groups[g].whole) return null;
    const top = gTop[g] + bookHdr(g);
    if (g !== gc) { const local = i - groups[g].start; return { x: textLeft + (local % C4) * (CELL + G4), y: top + hdrOf(g) + Math.floor(local / C4) * (CELL + G4), w: CELL, h: CELL }; }
    if (i === index) return { x: textLeft, y: anchorY, w: textWidth, h: ROW };
    if (!topMode && i < index) { const local = i - groups[g].start; return { x: textLeft + (local % C4) * (CELL + G4), y: top + hdrOf(g) + Math.floor(local / C4) * (CELL + G4), w: CELL, h: CELL }; }
    const j = topMode ? (i - groups[g].start) - (i > index ? 1 : 0) : i - index - 1, y0 = belowY;
    return { x: textLeft + (j % C4) * (CELL + G4), y: y0 + Math.floor(j / C4) * (CELL + G4), w: CELL, h: CELL };
  };
  const L4h = (g) => (gTop[g] == null || groups[g].whole ? null : { x: textLeft, y: gTop[g] + bookHdr(g), w: textWidth, h: HDR });
  const L4t = (g) => (gTop[g] == null || !groups[g].whole || g === gc ? null : { x: textLeft, y: gTop[g] + bookHdr(g), w: textWidth, h: BLURB_H });
  const L4b = (g) => (gTop[g] == null || !startsBook(g) ? null : { x: textLeft, y: gTop[g], w: textWidth, h: BOOK_HDR });

  // ---- stage 3: the current book's rows remain; division tiles above/below ----
  const bookGroups = []; for (let g = 0; g < groups.length; g++) if (groups[g].bookId === cur.bookId) bookGroups.push(g);
  const gb0 = bookGroups[0];
  const curRowY = topMode
    ? (topMode.h1 ? topMode.h1.top + topMode.h1.height + 14 : topMode.group ? topMode.group.top : anchorY) + (gc - gb0) * OUT_H
    : gTop[gc] + bookHdr(gc) + (hdrOf(gc) - OUT_H) / 2;            // the current group's name, where it already is
  const L6row = (g) => ({ x: textLeft, y: curRowY + (g - gc) * OUT_H, w: textWidth, h: OUT_H });
  // the book's name sits where the current section's row was, just above the band; its sections are not listed in this view
  const L6book = topMode && topMode.h1
    ? { x: textLeft, y: topMode.h1.top, w: textWidth, h: topMode.h1.height }
    : { x: textLeft, y: anchorY + 34 - OUT_BOOK_H, w: textWidth, h: OUT_BOOK_H };
  const blockTop6 = L6book.y, blockBottom6 = keepBand && !topMode ? Math.max(L6book.y + L6book.h, winBottom + 18) : L6book.y + L6book.h;
  // divisions in order, from the books list
  const divisions = [];
  for (const b of books) {
    const name = b.division?.name ?? "Other";
    const last = divisions[divisions.length - 1];
    const entry = { id: b.id, name: b.name, g: groups.findIndex((gr) => gr.bookId === b.id), chapters: b.chapters.length };
    if (last && last.name === name) last.books.push(entry); else divisions.push({ name, icon: b.division?.icon, books: [entry], lib: b.library?.first ? b.library : null });   // the first division of a shelf carries the shelf
  }
  const chipW = (name) => Math.min(textWidth, 22 + name.length * 9);
  // One of several layouts for a division's books (settings → Books layout).
  // Each returns { rows: [[{...bk, x, w, (y, h, label, rot)}]], h, hdr }.
  const tileLayout = (d) => {
    const t = tileLayout0(d); if (!d.lib) return t;
    for (const r of t.rows) for (const bk of r) bk.y += LIB_H;      // room for the shelf's name above the division's
    return { ...t, h: t.h + LIB_H, hdr: t.hdr + LIB_H };
  };
  const tileLayout0 = (d) => {
    const hdr = OUT_DIV_H;
    if (bookLayout === "columns") {          // three columns: left / centre / right aligned, filled down each column
      const n = d.books.length, per = Math.ceil(n / 3), colW = textWidth / 3, rowH = 24;
      const rows = [];
      d.books.forEach((bk, i) => {
        const c = Math.floor(i / per), r = i % per;
        rows.push([{ ...bk, x: c * colW, w: colW, y: hdr + r * rowH, h: rowH, cls: `col${c}` }]);
      });
      return { rows, h: hdr + per * rowH + TILE_PAD, hdr };
    }
    if (bookLayout === "shelf") {            // spines across a shelf, taller for longer books
      const SW = 24, SG = 3, perRow = Math.max(4, Math.floor((textWidth + SG) / (SW + SG)));
      const maxCh = 150, hFor = (c, name) => Math.max(name.length * 6.6 + 18, Math.round(48 + 64 * Math.min(1, Math.log1p(c) / Math.log1p(maxCh))));
      const rows = []; let y = hdr, rowMax = 0, row = [];
      d.books.forEach((bk, i) => {
        if (i && i % perRow === 0) { rows.push(row); y += rowMax + 6; row = []; rowMax = 0; }
        const h = hFor(bk.chapters, bk.name); rowMax = Math.max(rowMax, h);
        row.push({ ...bk, x: (i % perRow) * (SW + SG), w: SW, y, h, cls: "spine", label: bk.name });
      });
      if (row.length) rows.push(row);
      // bottom-align spines within each row (books stand on the shelf)
      for (const r of rows) { const m = Math.max(...r.map((b) => b.h)); for (const b of r) b.y += m - b.h; }
      y += rowMax;
      return { rows, h: y + TILE_PAD, hdr };
    }
    if (bookLayout === "abbr") {             // dense grid of 3-letter abbreviations
      const CW = 50, CH = 24, GX = 4, perRow = Math.max(4, Math.floor((textWidth + GX) / (CW + GX)));
      const rows = []; let row = [];
      d.books.forEach((bk, i) => {
        if (i && i % perRow === 0) { rows.push(row); row = []; }
        row.push({ ...bk, x: (i % perRow) * (CW + GX), w: CW, y: hdr + Math.floor(i / perRow) * CH, h: CH, cls: "abbr", label: ABBR[bk.id] ?? bk.name.slice(0, 3) });
      });
      if (row.length) rows.push(row);
      return { rows, h: hdr + rows.length * CH + TILE_PAD, hdr };
    }
    if (bookLayout === "index") {            // two tight columns, like a contents page
      const n = d.books.length, per = Math.ceil(n / 2), colW = textWidth / 2, rowH = 22;
      const rows = [];
      d.books.forEach((bk, i) => {
        const c = Math.floor(i / per), r = i % per;
        rows.push([{ ...bk, x: c * colW, w: Math.min(colW - 8, chipW(bk.name)), y: hdr + r * rowH, h: rowH, cls: "idx" }]);
      });
      return { rows, h: hdr + per * rowH + TILE_PAD, hdr };
    }
    // flow (default): names wrapped into rows
    const rows = []; let x = 0, row = [], ri = 0;
    for (const bk of d.books) { const w = chipW(bk.name); if (x + w > textWidth && row.length) { rows.push(row); row = []; x = 0; ri++; } row.push({ ...bk, x, w, y: hdr + ri * (CHIP_H + CHIP_GAP), h: CHIP_H }); x += w + CHIP_GAP; }
    if (row.length) rows.push(row);
    return { rows, h: hdr + rows.length * (CHIP_H + CHIP_GAP) + TILE_PAD, hdr };
  };
  const dCur = divisions.findIndex((d) => d.books.some((bk) => bk.id === cur.bookId));
  const tiles = [];
  {
    // from a book name (skipAll) the book's own division sits right under its name
    const firstBelow = skipAll ? dCur : dCur + 1;
    let yy = blockTop6 - 12;
    for (let d = firstBelow - 1; d >= 0 && yy > -vh * 1.5; d--) { const t = tileLayout(divisions[d]); yy -= t.h; tiles.push({ d, ...t, b: { x: textLeft, y: yy, w: textWidth, h: t.h } }); }
    yy = blockBottom6 + 12;
    for (let d = firstBelow; d < divisions.length && yy < vh * 2.5; d++) { const t = tileLayout(divisions[d]); tiles.push({ d, ...t, b: { x: textLeft, y: yy, w: textWidth, h: t.h } }); yy += t.h; }
  }

  // ---- what to draw ------------------------------------------------------------
  const lo = Math.max(0, index - 600), hi = Math.min(sections.length - 1, index + 600);
  const gLo = gidx[lo], gHi = gidx[hi];
  const onScreen = (b) => b && b.y + scroll + b.h > -80 && b.y + scroll < vh + 80;
  const cards = [], cardHeaders = [], grid = [], gridHeaders = [], bookHeaders = [], blurbs = [];
  if (plain ? real < 2 : s < 2 && !skipCards) {   // the cards, until they have left
    // swipe-from-the-top: the pinned stack owns the top, so nothing stacks above the current item
    for (let i = lo; i <= hi; i++) { if (topMode && i < index) continue; const b = L1(i); if (onScreen(b)) cards.push({ i, b }); }
    for (let g = gLo; g <= gHi; g++) { if (groups[g].whole || (topMode && slotOfGroup(g) < slotCur)) continue; const b = L1h(g); if (onScreen(b)) cardHeaders.push({ g, b }); }
  }
  const lerpBox = (A, Bx, t) => ({ x: A.x + (Bx.x - A.x) * t, y: A.y + (Bx.y - A.y) * t, w: A.w + (Bx.w - A.w) * t, h: A.h + (Bx.h - A.h) * t });
  if (s > 1 && s < 3 && !skipAll && !plain) {   // the grid: not in the plain swipe
    for (let i = lo; i <= hi; i++) { const b = L4(i); if (onScreen(b)) grid.push({ i, b, inCur: gidx[i] === gc }); }
    for (let g = gLo; g <= gHi; g++) {
      const isCurBook = groups[g].bookId === cur.bookId;
      if (topMode && g === gc) continue;                      // the pinned labels stand in for these
      // the current book's headings become its rows once the hand-off starts
      if (!(s > 2 && isCurBook)) { const b = L4h(g); if (onScreen(b)) gridHeaders.push({ g, b }); }
      if (!(s > 2 && isCurBook)) { const bb = L4b(g); if (onScreen(bb)) bookHeaders.push({ g, b: bb }); }
      if (!(s > 2 && isCurBook)) { const bt = L4t(g); if (onScreen(bt)) blurbs.push({ g, b: bt }); }
    }
  }
  // the current book's rows for stage 3 (morphing from the grid's headings)
  const bookRows = [];
  if (s > 2) {
    const push = (kind, g, from, to) => { const b = s >= 3 || !from ? to : lerpBox(from, to, t23); if (onScreen(b)) bookRows.push({ kind, g, b, fresh: !from }); };
    if (!(topMode && topMode.h1)) push("book", gb0, plain ? null : L4b(gb0), L6book);     // in top mode the pinned book name is the row; in the plain swipe there is no grid heading to come from, so it fades in
    // the book's sections are not listed here: the division tiles follow the band (or the name) directly
  }
  // Top mode: the pinned book and group labels, carried through the stages.
  // Book stays put; the group label travels to its row in stage 3.
  const topVals = [];
  if (topMode) {
    if (topMode.h1) topVals.push({ kind: "book", b: { x: textLeft, y: topMode.h1.top, w: textWidth, h: topMode.h1.height }, text: cur.bookName });
    if (topMode.group && !skipAll) {
      const from = { x: textLeft, y: topMode.group.top, w: textWidth, h: topMode.group.height };
      const b = from;   // it stays where it is pinned: there are no section rows in the book view for it to travel to
      topVals.push({ kind: "group", b, text: cur.groupName, g: gc });
    }
  }
  const tileRows = s > 2 ? tiles.filter(({ b }) => onScreen(b)) : [];

  // ---- highlight under the finger -----------------------------------------------
  useLayoutEffect(() => {
    if (released && !peek.dragging) return;
    const stage = stageRef.current; if (!stage) return;
    const sel = s >= 2.5 ? ".peek-outline, .peek-chip" : s >= 1.5 ? ".peek-grid, .peek-blurb" : ".peek-card";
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
    if (e.target.closest("button")) return;
    // a tap on the stage steps back one view: from the last stop to the one before it; from the first stop, out to the page, which
    // comes back under the band wherever the band now is (the same return as a tap on the band's own name)
    if (Math.round(real) >= 2) onBack?.(); else onPick(index, L1(index).y + scroll);
  };

  // ---- render --------------------------------------------------------------------
  const restStyle = { transform: `translateX(${dx}px)`, opacity: 1 - reveal };
  const bandCollapse = keepBand ? 1 : 1 - t12;   // the band of lines stays through the later views when kept
  const bandStyle = { transform: `translate(${outX}px, ${scroll}px) scaleY(${bandCollapse})`, transformOrigin: `0 ${winTop}px`, opacity: bandCollapse * (1 - out) };
  const slideIn = (k) => { const lag = TRAIL * Math.max(0, Math.abs(k) - 1); const r = clamp01((reveal - lag) / (1 - lag)); return (-1 + r) * (textWidth + 40); };
  const cardsOutX = t12 * (vw + 40);                      // stage 1→2: cards leave to the right
  const gridInX = -(1 - t12) * (textWidth + 40);          // stage 1→2: grid arrives from the left
  const cardOp = 1 - t12, gridOp = t12;
  const othersOutX = t23 * (vw + 40);                      // stage 2→3: other groups leave to the right
  const outlineInX = -(1 - t23) * (textWidth + 40);        // stage 2→3: outline arrives from the left
  const tilesInX = -(1 - t23) * (textWidth + 40);          // stage 2→3: division tiles arrive from the left
  const iconsOp = 1 - t23;                                 // stage 2→3: the current group's icons dissolve
  const pickedIs = (i) => picked?.kind === "section" && picked.index === i;
  const curBlurb = (i) => i === index;

  return (
    <div className={`peek ${released ? "scrollable" : ""} ${leaving ? "leaving" : ""}`} ref={stageRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      {/* the stage dims to the document's grey as the page slides away */}
      <div className="peek-bg" style={{ opacity: reveal * (1 - out) }} />
      <div className="peek-layer" ref={aboveRef} style={{ ...restStyle, clipPath: `inset(${Math.max(0, stackBottom)}px 0 ${Math.max(0, vh - Math.max(photo && title ? Math.min(title.top, winTop) : winTop, stackBottom))}px 0)` }} />
      <div className="peek-layer" ref={belowRef} style={{ ...restStyle, clipPath: `inset(${Math.max(0, winBottom)}px 0 0 0)` }} />
      {(keepBand || s < 2) && <div className="peek-layer" ref={bandRef} style={{ ...bandStyle, clipPath: photo ? `polygon(0 ${winTop}px, 100% ${winTop}px, 100% ${winBottom}px, 0 ${winBottom}px)` /* the whole photo, even the part below the screen's edge (an inset stops at the layer's box) */ : `inset(${Math.max(winTop, stackBottom)}px 0 ${Math.max(0, vh - winBottom)}px 0)` }} />}

      {/* stage 1: cards */}
      {cardHeaders.map(({ g, b }) => (
        <div key={`ch${g}`} className="peek-group" style={{ width: b.w, height: b.h, transform: `translate(${b.x + (s < 1 ? slideIn(2) : cardsOutX) + outX}px, ${b.y + scroll}px)`, opacity: (s < 1 ? reveal : cardOp) * (1 - out) }}>
          {groups[g].name}
        </div>
      ))}
      {cards.map(({ i, b }) => {
        const sec = sections[i], k = i - index, isCur = k === 0;
        const sx = isCur ? 0 : s < 1 ? slideIn(k) : cardsOutX;
        const still = isCur && photo && title;   // begun on a photo: the title is the page's own, already there, so it neither fades in nor moves
        const op = isCur ? (s < 1 ? (still ? 1 : reveal) : cardOp) : cardOp;
        // the picked card: nudged by a fraction of a pixel onto the page's text; it stays opaque, backed, until the page is in place
        // under it, and only then goes (a cut, not a crossfade: two half-faded copies of the same text would thin it for a moment)
        const pk = pickedIs(i), ty = b.y + scroll - (still ? liftNow : 0) + (pk ? picked.nudge ?? 0 : 0);
        return (
          <button type="button" key={`c${sec.key}`} data-index={i}
            className={`peek-item peek-card ${sec.image ? "has-dish" : ""} ${isCur ? "current" : ""} ${isCur && topMode ? "tm" : ""} ${isLit("section", i) ? "lit" : ""} ${pk ? "picked" : ""}`}
            style={pk
              ? { width: b.w, height: b.h, left: b.x, top: ty, transform: "none", willChange: "auto", opacity: 1 }   /* placed in layout, not by a transform: a fractional transform is resampled, a fractional position is rastered crisp like the page */
              : { width: b.w, height: b.h, transform: `translate(${b.x + sx + outX}px, ${ty}px)`, opacity: op * (1 - out) }}
            onClick={(e) => onPick(i, e.currentTarget.getBoundingClientRect().top)}>
            {isCur
              ? <span className="peek-item-head" style={{ height: Math.min(b.h, 40) }}>
                  {sec.chapterTitle
                    ? <span className="group-label titled" style={{ maxWidth: Math.max(0, b.w - 14) }}>{sec.library === "books" && <span className="chapter-num">{sec.chapter}</span>}{sec.dish && <DishIcon id={sec.dish} p={dishP} size={26} />}<span className="group-label-text">{sec.chapterTitle}</span></span>   /* a titled chapter's heading, just as the document draws it */
                    : <><Mark sec={sec} /><b style={{ maxWidth: Math.max(0, b.w - 44) }}>{sectionTitle(sec)}</b></>}
                </span>
              /* a picked recipe: its title gives way to the page's as the page fades up */
              : <PageHead sec={sec} p={dishP} style={pk && sec.image ? { opacity: 1 - out } : undefined} />}
            {!curBlurb(i) && <Blurb sec={sec} nums={verseNumbers} style={photoH(sec) ? { height: photoH(sec) } : undefined} />}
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
      {blurbs.map(({ g, b }) => {
        const i = groups[g].start, op = gridOp * (1 - t23);
        return (
          <button type="button" key={`b${g}`} data-index={i} className={`peek-item peek-blurb ${isLit("section", i) ? "lit" : ""}`}
            style={{ width: b.w, height: b.h, transform: `translate(${b.x + gridInX + othersOutX + (pickedIs(i) ? 0 : outX)}px, ${b.y + scroll}px)`, opacity: op * (1 - out) }}
            onClick={(e) => onPick(i, e.currentTarget.getBoundingClientRect().top)}>
            <Blurb sec={sections[i]} nums={verseNumbers} />
          </button>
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

      {/* swipe-from-the-top: an opaque backing for the pinned region so nothing scrolls under the labels */}
      {topMode && <div className="peek-topback" style={{ height: stackBottom, opacity: reveal * (1 - out) }} />}
      {/* swipe-from-the-top: the pinned book and group labels, in page styles */}
      {topVals.map((t) => {
        // pinned: no vertical scroll; the group label picks up the list's scroll as it travels to its row
        const sy = t.kind === "group" ? scroll * (s <= 2 ? 0 : s >= 3 ? 1 : t23) : 0;
        return (
        <button type="button" key={`tv${t.kind}`} className={`section peek-topval ${t.kind} ${t.kind === "group" && isLit("outline", `group:${t.g}`) ? "lit" : ""}`}
          data-outline={t.kind === "group" ? `group:${t.g}` : undefined}
          style={{ width: t.b.w, height: t.b.h, transform: `translate(${t.b.x + outX}px, ${t.b.y + sy}px)`, opacity: 1 - out }}
          onClick={(e) => onPick(t.kind === "group" ? groups[gc].start : groups[gb0].start, e.currentTarget.getBoundingClientRect().top)}>
          {t.kind === "book" ? <h1>{t.text}</h1> : <div className="group-label">{t.text}</div>}
        </button>
        );
      })}

      {/* stage 3: the current book's rows remain; division tiles above and below */}
      {bookRows.map(({ kind, g, b, fresh }) => (
        <button type="button" key={`r${kind}${g}`} data-outline={`${kind}:${g}`}
          className={`peek-outline ${kind} ${g === gc && kind === "group" ? "current" : ""} ${isLit("outline", `${kind}:${g}`) ? "lit" : ""}`}
          style={{ width: b.w, height: b.h, transform: `translate(${b.x + outX}px, ${b.y + scroll}px)`, opacity: (fresh ? t23 : 1) * (1 - out) }}
          onClick={(e) => onPick(groups[g].start, e.currentTarget.getBoundingClientRect().top)}>
          {kind === "book" ? groups[g].bookName : groups[g].name}
        </button>
      ))}
      {tileRows.map(({ d, rows, b }) => (
        <div key={`t${d}`} className={`peek-tile layout-${bookLayout} ${d === dCur ? "current" : ""}`} style={{ width: b.w, height: b.h, transform: `translate(${b.x + tilesInX + outX}px, ${b.y + scroll}px)`, opacity: t23 * (1 - out) }}>
          {divisions[d].lib && <div className="peek-lib-head"><Icon name={divisions[d].lib.icon ?? "book"} /><span>{divisions[d].lib.name}</span></div>}
          <div className="peek-tile-head" style={divisions[d].lib ? { top: LIB_H } : undefined}>{divisions[d].icon && <Icon name={divisions[d].icon} />}<span>{divisions[d].name}</span></div>
          {rows.map((row) => row.map((bk) => (
            <button type="button" key={bk.id} data-outline={`chip:${bk.id}`}
              className={`peek-chip ${bk.cls ?? ""} ${bk.id === cur.bookId ? "current" : ""} ${isLit("outline", `chip:${bk.id}`) ? "lit" : ""}`}
              style={{ left: bk.x, top: bk.y, width: bk.w, height: bk.h }}
              onClick={(e) => bk.g >= 0 && onPick(groups[bk.g].start, e.currentTarget.getBoundingClientRect().top)}>
              <span>{bk.label ?? bk.name}</span>
            </button>
          )))}
        </div>
      ))}

    </div>
  );
}
