import { Fragment, forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { fetchGospels } from "./api.js";
import Write from "./Write.jsx";
import { DishIcon } from "./DishIcon.jsx";
import { Icon, iconFor } from "./icons.jsx";
import Trackpad from "./Trackpad.jsx";
import Dials from "./Dials.jsx";
import Keypad from "./Keypad.jsx";
import Stepped from "./Stepped.jsx";
import Dock from "./Dock.jsx";
import { loadPlaces, savePlaces, withPlace, loadEvents, saveEvents, loadMinutes, saveMinutes } from "./Places.jsx";
const TICK_MS = 200, REST_MS = 400, REST_SLOP = 2, FLASH_MS = 1500, FLUSH_MS = 2000;   // the clock's minutes: how often a rest is credited, how long a stop takes to count as a rest, how far the scroll may drift and still be the same rest, how long a new line is lit   // the strip itself is hidden for now; the events show on the clock
import Clock from "./Clock.jsx";
import Overlay from "./Overlay.jsx";
import Hints from "./Hints.jsx";
import NavRail from "./NavRail.jsx";
import Hole from "./Hole.jsx";
import Peek, { breakpoints, nearestStage, stageOf } from "./Peek.jsx";
import Settings, { loadSettings } from "./Settings.jsx";
import Sticky from "./Sticky.jsx";
import Chests from "./Chests.jsx";
import SpotInfo from "./SpotInfo.jsx";
import { categorise, CATEGORIES } from "./interaction/context.js";
import Breakout, { B_STAGES, bNearest, lineFragments } from "./Breakout.jsx";
import { wordsOf } from "./interaction/dom.js";
import { useGestures } from "./interaction/useGestures.js";
import { actionsFor } from "./interaction/actions.js";
import {
  wordAt, wordsInPolygon, rangeFromOffsets, relRects, elRects, lineEndOffset, verseText, verseAtY, caretAt, viewH,
} from "./interaction/dom.js";

// iOS standalone sometimes reports a viewport that is shorter than the screen
// by the status-bar height while still drawing under it, leaving a blank band
// at the bottom. Size the page to the screen in that case.
function fitStandaloneViewport() {
  const sa = window.navigator.standalone;
  const short = screen.height - window.innerHeight;
  const portrait = window.innerWidth === screen.width;
  const h = sa && portrait && short > 0 && short < 120 ? `${screen.height}px` : "";
  document.documentElement.style.height = h;
  document.body.style.height = h;
}

const WORD = /[A-Za-z'’]/;
const EDGE = 28; // px: left/right edge tap zones

// Owns the breakout's React state so App (and the whole document) stays out of the render on the first move.
// The host div is always mounted so showing the overlay adds a subtree, not a new sibling of the document.
const BreakoutHost = forwardRef(function BreakoutHost({ render }, ref) {
  const [brk, setBrk] = useState(null);
  useImperativeHandle(ref, () => ({ set: setBrk }), []);
  return <div className="bk-host">{brk && render(brk)}</div>;
});

// Debug hooks for the console / automated tests: window.__gospels
import { classify } from "./interaction/useGestures.js";
import * as domHelpers from "./interaction/dom.js";
if (typeof window !== "undefined") window.__gospels = { classify, ...domHelpers, log: [] };
const dbg = (...a) => { const g = window.__gospels; g.log.push(a); if (g.log.length > 200) g.log.shift(); if (g.verbose) console.log("[gospels]", ...a); };

// ---- data shaping -----------------------------------------------------------

// Sections (headed passages) and the larger groups they belong to. A book's
// groups come from server/data/groups.json; books without any fall back to
// one group per chapter.
// `byChapter` makes each chapter one section (no headings, numbered) instead
// of each headed passage.
function flatten(books, byChapter = false) {
  const out = [], groups = [];
  for (const b of books) {
    const defs = b.groups?.length ? b.groups : b.chapters.map((c) => ({ name: c.title ?? `${b.name} ${c.chapter}`, chapter: c.chapter, verse: 1 }));   // a titled chapter (an article's section, a story's chapter, a recipe, a day) is its own group, named by its title
    let gi = -1;
    b.chapters.forEach((c, ci) => {
      let cur = null;
      c.verses.forEach((v, vi) => {
        // advance into the next group when its start verse is reached
        while (gi + 1 < defs.length && (c.chapter > defs[gi + 1].chapter || (c.chapter === defs[gi + 1].chapter && v.verse >= defs[gi + 1].verse))) {
          gi++;
          groups.push({ key: `${b.id}:${gi}`, name: defs[gi].name, bookId: b.id, bookName: b.name, start: out.length, end: out.length - 1, titled: !b.groups?.length && !!c.title,
            division: b.division ?? null, startsDivision: !!(b.division?.first && gi === 0), library: b.library ?? null });
        }
        if ((byChapter ? vi === 0 : v.heading) || !cur) {
          cur = {
            key: `${b.id}-${c.chapter}-${v.verse}`,
            bookId: b.id, bookName: b.name, chapter: c.chapter,
            firstOfBook: ci === 0 && vi === 0, firstOfChapter: vi === 0,
            firstOfDivision: ci === 0 && vi === 0 && !!b.division?.first, divisionName: b.division?.name ?? null,
            firstOfLibrary: ci === 0 && vi === 0 && !!b.library?.first, libraryName: b.library?.name ?? null, library: b.library?.id ?? "bible",
            heading: byChapter ? null : v.heading ?? null, num: byChapter ? c.chapter : null,
            chapterTitle: vi === 0 && !b.groups?.length ? c.title ?? null : null,   // a titled chapter (a recipe, a journal entry, an article): its name is its heading, with no number; a book's chapters (the books shelf) keep theirs
            image: vi === 0 ? c.image ?? null : null,   // the chapter's picture (a recipe's dish), under its title
            facts: vi === 0 ? c.facts ?? null : null,   // a recipe's servings and times, in a row under the picture
            dish: c.dish ?? null,   // the recipe's icon (DishIcon.jsx), on every section of the chapter: the page draws it by the title, the keypad and the swipe in colour
            verses: [], refs: [], gidx: groups.length - 1,
            groupName: groups[groups.length - 1].name,
            firstOfGroup: groups[groups.length - 1].end < groups[groups.length - 1].start,
          };
          out.push(cur);
          groups[groups.length - 1].end = out.length - 1;
        }
        const ref = `${b.id}-${c.chapter}-${v.verse}`;
        cur.verses.push({ ...v, ref });
        cur.refs.push(ref);
      });
    });
  }
  return { sections: out, groups };
}

const LAST_KEY = "gospels.last";   // where the page was last read: { bookId, chapter, rel (the scroll past the chapter's top) }
const loadMarks = () => { try { return JSON.parse(localStorage.getItem("gospels.marks") ?? "[]"); } catch { return []; } };
const saveMarks = (m) => localStorage.setItem("gospels.marks", JSON.stringify(m));
const uid = () => Math.random().toString(36).slice(2, 9);

// ---- verse body: plain text until it is touched ------------------------------

function VerseBody({ text, parts, cut, holeNode }) {
  if (!parts && cut == null) return text;
  const out = []; let key = 0;
  const emit = (s, e, isWord) => {
    const seg = text.slice(s, e);
    if (parts && isWord) {
      const f = parts.some((p) => s >= p.start && e <= p.end);
      const near = !f && parts.some((p) => Math.min(Math.abs(s - p.end), Math.abs(p.start - e)) <= 16);
      out.push(<span key={key++} className={`w ${f ? "focused" : near ? "near" : ""}`}>{seg}</span>);
    } else out.push(seg);
    if (e === cut) out.push(<Fragment key={key++}>{holeNode}</Fragment>);
  };
  if (cut === 0) out.push(<Fragment key={key++}>{holeNode}</Fragment>);
  const re = /[A-Za-z'’]+|[^A-Za-z'’]+/g; let m;
  while ((m = re.exec(text))) {
    const s = m.index, e = s + m[0].length, isWord = WORD.test(m[0][0]);
    if (cut != null && cut > s && cut < e) { emit(s, cut, isWord); emit(cut, e, isWord); } else emit(s, e, isWord);
  }
  return out;
}

// ---- one section; memoized so a state change in App re-renders only the
// sections whose props actually changed (there are ~3,000 of them) ----------
const Section = memo(function Section({ s, i, parts, holeRef, holeOffset, holeNode, byChapter, showNumbers }) {
  return (
    <section
      className="section"
      data-index={i}
      data-book={s.bookId}
      data-chapter={s.chapter}
      data-refs={s.refs.join(",")}
      id={s.firstOfChapter ? `${s.bookId}-${s.chapter}` : undefined}
    >
      {s.firstOfLibrary && <div className="library-label">{s.libraryName}</div>}
      {s.firstOfDivision && <div className="division-label">{s.divisionName}</div>}
      {s.firstOfBook && <h1 id={s.bookId}>{s.bookName}</h1>}
      {s.firstOfGroup && !s.chapterTitle && <div className="group-label">{s.groupName}</div>}
      {s.chapterTitle && <div className="group-label titled">{s.library === "books" && <span className="chapter-num">{s.chapter}</span>}{s.dish && <DishIcon id={s.dish} p={0} size={26} />}{s.chapterTitle}</div>}   {/* a recipe's icon by its title: the line drawing on the page */}
      {s.firstOfChapter && byChapter && !s.chapterTitle && <h2>{s.chapter}</h2>}
      {s.image && <figure className="dish"><img src={s.image.src} alt={s.image.alt ?? ""} loading="lazy" decoding="async" />{s.image.credit && <figcaption>Photo: {s.image.credit}{s.image.license ? `, ${s.image.license}` : ""}</figcaption>}</figure>}
      {s.facts && <dl className="dish-facts">{[["serves", "Serves"], ["prep", "Prep"], ["cook", "Cook"], ["wait", "Rising"]].filter(([k]) => s.facts[k]).map(([k, name]) => <div key={k}><dt>{name}</dt><dd>{s.facts[k]}</dd></div>)}</dl>}
      {s.heading && <h3><Icon name={iconFor(s.heading)} />{s.heading}</h3>}
      {/* a recipe's ingredients and steps are rows inside the paragraph, inside their verse, so the paragraph stays where the text is, the full column wide:
          the peek, the focus and the break-apart all measure it. (Search reads the sentence the rows came from, on the server.) */}
      <p className={s.verses.some((v) => v.items) ? "rows ingredients" : s.verses.some((v) => v.steps) ? "rows method" : s.verses.some((v) => v.lead) ? "lead" : undefined}>
        {s.verses.map((v) => (
          <Fragment key={v.verse}>
          <span className="verse" id={`v-${v.ref}`} data-ref={v.ref}>
            {/* verse numbers are the Bible's; the shelves' books show none */}
            {showNumbers && s.library === "bible" && <sup>{v.verse}</sup>}
            {v.items ? v.items.map((it, i) => <span key={i} className="row"><span className="tick" aria-hidden="true" />{it}</span>)
            : v.steps ? v.steps.map((st, i) => <span key={i} className="row"><span className="step-num" aria-hidden="true">{i + 1}</span><span>{st}</span></span>)
            : <VerseBody
              text={v.text}
              parts={parts?.[v.ref] ?? null}
              cut={holeRef === v.ref ? holeOffset : null}
              holeNode={holeNode}
            />}
          </span>{" "}
          </Fragment>
        ))}
      </p>
    </section>
  );
});

// ---- app ---------------------------------------------------------------------

export default function App() {
  const [books, setBooks] = useState(null);
  const [error, setError] = useState("");
  const [settings, setSettingsRaw] = useState(loadSettings);
  const keepRef = useRef(null); // verse to return to after a mode switch re-renders the page
  const setSettings = (next) => {
    const m = mainRef.current;
    if (m && (next.byChapter !== settings.byChapter || next.verseNumbers !== settings.verseNumbers)) {
      // remember the first verse visible near the top of the screen (scan the
      // DOM rather than hit-testing, since the settings scrim is in the way)
      let found = null;
      for (const sec of m.querySelectorAll(".section")) {
        const r = sec.getBoundingClientRect();
        if (r.bottom < 90 || r.top > viewH()) continue;
        for (const v of sec.querySelectorAll(".verse")) { const vr = v.getBoundingClientRect(); if (vr.bottom > 90) { found = v; break; } }
        if (found) break;
      }
      keepRef.current = found?.dataset.ref ?? null;
      reset();
    }
    setSettingsRaw(next);
  };
  useLayoutEffect(() => {
    const ref = keepRef.current; if (!ref) return;
    keepRef.current = null;
    const el = document.getElementById(`v-${ref}`);
    if (el && mainRef.current) scrollToEl(el, slotTop("h3") + 40);
    dbg("keep", ref, !!el, scrollRef.current.y);
  }, [settings.byChapter, settings.verseNumbers]); // eslint-disable-line react-hooks/exhaustive-deps
  const { sections, groups } = useMemo(() => (books ? flatten(books, settings.byChapter) : { sections: [], groups: [] }), [books, settings.byChapter]);
  const mainRef = useRef(null);
  const overlayRef = useRef(null);
  const scrollRef = useRef({ y: 0, scrollTo: null });

  const [focus, setFocus] = useState(null);   // what is lit up
  const [hole, setHole] = useState(null);     // { ref, offset, panel }
  const [nav, setNav] = useState(null);       // { bookId, chapter }
  const [peek, setPeek] = useState(null);     // left-edge drag stage (see Peek.jsx)
  const [spot, setSpot] = useState(null);     // pressed-word spotlight: { ref, verse, start, end, word, anchor, committed }
  // leftward-drag breakout: { index, released, textLeft, textWidth, paraTop, stackBottom } lives in BreakoutHost's own
  // state so starting it never re-renders the 3,000-section document (that alone cost ~10ms on the first move)
  const brkHost = useRef(null), brkAnim = useRef(0), brkPara = useRef(null);
  const brkModel = useRef({ d: 0, scroll: 0, pEl: null });   // continuous values live here, not in state
  const brkApi = useRef(null);
  const setBrk = (v) => brkHost.current?.set(v);
  const clearBrk = () => { setBrk(null); if (brkPara.current) { brkPara.current.style.visibility = ""; brkPara.current = null; } };
  // Where jumped-to content lands: the target section's first heading goes
  // exactly into its pinned slot (book / group / chapter / section), so the
  // stack above it reads correctly on arrival. Slot tops mirror Sticky.jsx.
  const safeTop = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sat")) || 0;
  const FALLBACK = { library: 8, division: 30, h1: 52, group: 102, h2: 120, h3: 138 };
  const slotTop = (k) => scrollRef.current.stickySlots?.[k] ?? safeTop() + FALLBACK[k];
  const topPad = (el) => {
    // land the section's lowest heading a hair above its slot; everything above it pins
    const sec = el?.closest?.(".section") ?? el;
    const k = sec?.querySelector?.(":scope > h3") ? "h3" : sec?.querySelector?.(":scope > h2") ? "h2" : sec?.querySelector?.(":scope > .group-label") ? "group" : "h1";
    return slotTop(k) - 1;
  };
  const peekAnim = useRef(0);
  const pendingPeek = useRef(null);           // measured at touch-down, shown on first move
  const [marks, setMarks] = useState(loadMarks);
  const [markRects, setMarkRects] = useState([]);
  const [flashes, setFlashes] = useState([]);
  const [debugOn, setDebugOn] = useState(() => new URLSearchParams(window.location.search).has("debug"));
  const [debugLines, setDebugLines] = useState(null);

  useEffect(() => { fetchGospels().then(setBooks).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    fitStandaloneViewport();
    window.addEventListener("resize", fitStandaloneViewport);
    window.addEventListener("orientationchange", fitStandaloneViewport);
    return () => { window.removeEventListener("resize", fitStandaloneViewport); window.removeEventListener("orientationchange", fitStandaloneViewport); };
  }, []);

  // Booting up: the page opens where it was last read (the chapter, and how far into it), or failing that at the newest place on the
  // path (the recents); a #hash deep link wins over both. Placed again once web fonts are in, since the swap reflows the whole document
  const restored = useRef(false);
  useEffect(() => {
    if (!books || restored.current) return;
    restored.current = true;
    if (window.location.hash) return;
    let last = null; try { last = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null"); } catch {}
    const ev = loadEvents()[0];
    const spot = last?.bookId ? last : ev ? { bookId: ev.bookId, chapter: ev.chapter, rel: null } : null;
    if (!spot) return;
    const go = () => {
      const el = document.getElementById(`${spot.bookId}-${spot.chapter}`), m = mainRef.current;
      if (!el || !m || !scrollRef.current.scrollTo) return;
      if (spot.rel == null) { scrollToEl(el); return; }
      scrollRef.current.scrollTo(el.getBoundingClientRect().top - m.getBoundingClientRect().top + spot.rel);
    };
    go();
    document.fonts?.ready.then(() => requestAnimationFrame(go));
  }, [books]); // eslint-disable-line react-hooks/exhaustive-deps

  // #hash deep links (e.g. #luke or #john-3). Re-run once web fonts are in,
  // since the swap reflows the whole document.
  useEffect(() => {
    if (!books || !window.location.hash) return;
    const go = () => {
      const el = document.getElementById(window.location.hash.slice(1));
      const m = mainRef.current;
      if (el && m && scrollRef.current.scrollTo) {
        scrollToEl(el);
      }
    };
    go();
    document.fonts?.ready.then(() => requestAnimationFrame(go));
    // a hash change must not let the browser scroll the (locked) body itself
    const onHash = () => { document.body.scrollTop = 0; document.documentElement.scrollTop = 0; go(); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [books]);
  useEffect(() => { saveMarks(marks); }, [marks]);

  // Reload when a new build is deployed and the app returns to the foreground.
  useEffect(() => {
    let known = null;
    const check = async () => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { version } = await res.json();
        if (known === null) known = version; else if (version !== known) window.location.reload();
      } catch {}
    };
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, []);

  // ---- helpers ---------------------------------------------------------------

  const main = () => mainRef.current;
  const verseEl = (ref) => document.getElementById(`v-${ref}`);
  // Where the hint chips go: just under the focused thing, kept on screen and
  // clear of the trackpad. `nearY` (main coords) anchors tall things to the tap.
  const anchorFor = (rects, nearY) => {
    if (!rects.length) return null;
    const m = main().getBoundingClientRect();
    const vw = window.innerWidth, vh = viewH();
    const chipsW = Math.min(290, vw - 100), chipsH = 76;
    const first = rects[0], last = rects[rects.length - 1];
    let top = nearY != null ? nearY + 26 : last.top + last.height + 10;
    const viewportTop = () => top + m.top;
    if (viewportTop() + chipsH > vh - 12) top = (nearY != null ? nearY : first.top) - chipsH - 6;
    if (viewportTop() < 8) top = 8 - m.top;
    const left = Math.max(6, Math.min(first.left, m.width - 100 - chipsW));
    return { left, top, width: chipsW };
  };
  const flash = (rects) => {
    const id = uid();
    setFlashes((f) => [...f, { id, rects }]);
    setTimeout(() => setFlashes((f) => f.filter((x) => x.id !== id)), 1000);
  };
  const scrollToEl = (el, pad = topPad(el)) => {
    const sec = el.closest?.(".section");
    const target = (sec && (sec.querySelector(":scope > h3") || sec.querySelector(":scope > h2") || sec.querySelector(":scope > .group-label") || sec.querySelector(":scope > h1"))) || el;
    const y = target.getBoundingClientRect().top - main().getBoundingClientRect().top - pad;
    scrollRef.current.scrollTo?.(y);
  };
  // Ease the page by `dy` pixels over a short moment.
  const glide = (dy, ms = 380) => {
    const from = scrollRef.current.y, t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      scrollRef.current.scrollTo?.(from + dy * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  // When a hole opens low on the screen, bring it up so its top is visible.
  useEffect(() => {
    if (!hole) return;
    const id = requestAnimationFrame(() => {
      const el = main()?.querySelector(".hole");
      if (!el) return;
      const r = el.getBoundingClientRect(), vh = viewH();
      dbg("hole-rect", Math.round(r.top), Math.round(r.height), vh);
      if (r.top > vh * 0.55) glide(r.top - vh * 0.3);
      else if (r.top < 0) glide(r.top - 80);
    });
    return () => cancelAnimationFrame(id);
  }, [hole]);
  const sectionMeta = (el) => {
    const sec = el?.closest(".section");
    return sec ? { bookId: sec.dataset.book, chapter: Number(sec.dataset.chapter), refs: sec.dataset.refs.split(","), el: sec } : null;
  };

  const tapTimes = useRef([]);
  const reset = useCallback(() => {
    dbg("reset"); setFocus(null); setHole(null); setNav(null); setPeek(null); setSpot(null); clearBrk();
    // Triple-tap the trackpad to toggle the on-screen debug log.
    const now = performance.now();
    tapTimes.current = [...tapTimes.current.filter((t) => now - t < 700), now];
    if (tapTimes.current.length >= 3) { tapTimes.current = []; setDebugOn((d) => !d); }
  }, []);
  useEffect(() => { dbg("nav", nav ? `${nav.bookId} ${nav.chapter}` : null); }, [nav]);

  // ---- focus builders --------------------------------------------------------

  const focusWord = (hit) => {
    const rects = relRects(rangeFromOffsets(hit.verseEl, hit.start, hit.end), main());
    const meta = sectionMeta(hit.verseEl);
    setFocus({ kind: "word", key: uid(), ref: hit.ref, start: hit.start, end: hit.end, text: hit.word,
      parts: { [hit.ref]: [{ start: hit.start, end: hit.end }] }, rects, anchor: anchorFor(rects), ...meta });
  };
  const focusVerse = (el) => {
    const rects = elRects(el, main());
    const meta = sectionMeta(el);
    setFocus({ kind: "verse", key: uid(), ref: el.dataset.ref, text: verseText(el), rects, anchor: anchorFor(rects), ...meta });
  };
  const focusSection = (sec, nearClientY) => {
    const p = sec.querySelector("p");
    const m = main().getBoundingClientRect(), r = p.getBoundingClientRect();
    const rects = [{ left: r.left - m.left, top: r.top - m.top, width: r.width, height: r.height }];
    const meta = sectionMeta(sec);
    const text = [...sec.querySelectorAll(".verse")].map((v) => verseText(v)).join(" ");
    const nearY = nearClientY != null ? nearClientY - m.top : null;
    setFocus({ kind: "section", key: uid(), ref: meta.refs[0], text, rects, anchor: anchorFor(rects, nearY), ...meta });
  };
  const focusWords = (hits) => {
    const parts = {};
    for (const h of hits) (parts[h.ref] ??= []).push({ start: h.start, end: h.end });
    const rects = [];
    for (const [ref, ps] of Object.entries(parts)) {
      const el = verseEl(ref);
      const s = Math.min(...ps.map((p) => p.start)), e = Math.max(...ps.map((p) => p.end));
      rects.push(...relRects(rangeFromOffsets(el, s, e), main()));
    }
    rects.sort((a, b) => a.top - b.top);
    const text = hits.map((h) => h.word).join(" ");
    const last = hits[hits.length - 1];
    const meta = sectionMeta(last.verseEl);
    setFocus({ kind: "words", key: uid(), ref: last.ref, end: last.end, text, parts, rects, anchor: anchorFor(rects), ...meta });
  };

  // ---- marks (persisted highlights) -----------------------------------------

  const addMarks = (parts, kind = "pen") => {
    const fresh = Object.entries(parts).flatMap(([ref, ps]) => ps.map((p) => ({ id: uid(), ref, start: p.start, end: p.end, kind, fresh: true })));
    setMarks((m) => [...m, ...fresh]);
    setTimeout(() => setMarks((m) => m.map((x) => ({ ...x, fresh: false }))), 1200);
  };
  const toggleMarksFor = (hits) => {
    const covered = hits.every((h) => marks.some((m) => m.ref === h.ref && m.start <= h.start && m.end >= h.end));
    if (covered) {
      setMarks((m) => m.filter((x) => !hits.some((h) => x.ref === h.ref && x.start <= h.start && x.end >= h.end)));
      return;
    }
    const parts = {};
    for (const h of hits) {
      const ps = (parts[h.ref] ??= []);
      const last = ps[ps.length - 1];
      if (last && h.start - last.end <= 2) last.end = h.end; else ps.push({ start: h.start, end: h.end });
    }
    addMarks(parts);
  };

  useLayoutEffect(() => {
    if (!books || !main()) return;
    const out = [];
    for (const mk of marks) {
      const el = verseEl(mk.ref);
      if (!el) continue;
      out.push({ ...mk, rects: relRects(rangeFromOffsets(el, mk.start, mk.end), main()) });
    }
    setMarkRects(out);
  }, [marks, books, hole, focus?.key]);

  // ---- commits ---------------------------------------------------------------

  const openHoleAfter = (ref, offset, panel) => { dbg("hole", ref, offset, panel.type); setHole({ ref, offset, panel }); };
  useEffect(() => { dbg("hole-state", hole ? `${hole.ref}@${hole.offset}` : null); }, [hole]);

  const commit = (id, how) => {
    dbg("commit", id, how, focus?.kind, focus?.ref);
    if (!focus) return;
    if (focus.kind === "mark") {
      if (id === "erase") { setMarks((m) => m.filter((x) => !focus.ids.includes(x.id))); flash(focus.rects); setFocus(null); }
      return;
    }
    const refs = focus.kind === "section" ? focus.refs : Object.keys(focus.parts ?? { [focus.ref]: 1 });
    const lastRef = refs[refs.length - 1];
    const el = verseEl(lastRef);
    const endOf = () => {
      if (focus.kind === "word" || focus.kind === "words") return lineEndOffset(el, focus.end);
      return verseText(el).length;
    };
    const label = focus.kind === "section" ? "this passage" : focus.kind === "verse" ? "this verse" : `“${focus.text}”`;
    switch (id) {
      case "find":
        openHoleAfter(lastRef, endOf(), { type: "find", query: focus.text });
        break;
      case "parallels":
        openHoleAfter(lastRef, endOf(), { type: "parallels", refs, subtitle: label });
        break;
      case "notes":
        openHoleAfter(lastRef, endOf(), { type: "notes", refs, subtitle: label });
        break;
      case "highlight": {
        const parts = focus.parts ?? { [focus.ref]: [{ start: 0, end: verseText(verseEl(focus.ref)).length }] };
        addMarks(parts);
        flash(focus.rects);
        setFocus(null);
        break;
      }
      case "copy":
        navigator.clipboard?.writeText(focus.text).catch(() => {});
        flash(focus.rects);
        setFocus(null);
        break;
      case "nav":
        if (!openKeysFor(focus.bookId)) setNav({ bookId: focus.bookId, chapter: focus.chapter });
        setFocus(null);
        break;
      case "erase":
        setMarks((m) => m.filter((x) => !focus.ids.includes(x.id)));
        flash(focus.rects);
        setFocus(null);
        break;
      default:
        break;
    }
  };

  const jump = (ref) => {
    setHole(null); setFocus(null); setNav(null); setSpot(null);
    requestAnimationFrame(() => {
      const el = verseEl(ref);
      if (!el) return;
      scrollToEl(el, slotTop("h3") + 40);
      requestAnimationFrame(() => focusVerse(el));
    });
  };
  // places arrived at through the 12-key pad, for the rail on the right
  const [places, setPlaces] = useState(loadPlaces);
  useEffect(() => { savePlaces(places); }, [places]);
  // every arrival is also logged with how long it was then read, for the clock's hours (the chapter that took most of each hour)
  const [events, setEvents] = useState(loadEvents);
  const [chests, setChests] = useState(false);
  // writing a journal entry: the blank page, and where to go once the entry is in the book
  const [writing, setWriting] = useState(false);
  const writeArea = useRef(null);
  const openWrite = () => { setFocus(null); setHole(null); setNav(null); flushSync(() => setWriting(true)); writeArea.current?.focus(); };   // focused in the tap itself, so the keyboard comes up
  const entryDate = new Date();
  const entryTitle = entryDate.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });   // "Wednesday 9 December", as the journal names its days
  const entryMonthId = `journal${entryDate.getFullYear()}${String(entryDate.getMonth() + 1).padStart(2, "0")}`;
  const entryNumber = (books?.find((b) => b.id === entryMonthId)?.chapters.length ?? 0) + 1;   // the next entry of the month
  const saveEntry = async (text) => {
    const d = new Date();
    const body = { text, title: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }), month: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }), monthId: `journal${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`, year: d.getFullYear() };
    const res = await fetch("/api/journal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Could not save (${res.status})`);
    const { books: journal, ...where } = await res.json();
    // the journal's books as they now stand go in where the shelf was (at the end if it is new); the page is laid out and
    // put on the entry in the same frame the writing page goes, so nothing of the old place shows between
    flushSync(() => setBooks((old) => { const rest = (old ?? []).filter((b) => b.library?.id !== "journal"), at = (old ?? []).findIndex((b) => b.library?.id === "journal"); return at < 0 ? [...rest, ...journal] : [...rest.slice(0, at), ...journal, ...rest.slice(at)]; }));
    setNav(null); setFocus(null); setHole(null);
    // the entry's heading lands exactly where the writing page drew it, so the words stay put as the page changes under them
    const el = document.getElementById(`${where.bookId}-${where.chapter}`), head = document.querySelector(".write-head .group-label");
    if (el) scrollToEl(el, head ? head.getBoundingClientRect().top : undefined);
    setWriting(false);
  };
  useEffect(() => { saveEvents(events); }, [events]);
  const dockApi = useRef(null);                               // the dock of the chapters most gone to, brought up by the round button at the corner
  const clockApi = useRef(null);                              // the clock: its column of events (brought up by holding the keypad's plus), and word of an arrival
  const arrive = (bookId, chapter) => {
    clockApi.current?.arrived?.();
    const b = books?.find((x) => x.id === bookId); if (!b) return;
    setPlaces((ps) => withPlace(ps, { bookId, bookName: b.name, chapter }));
    setEvents((es) => [{ bookId, bookName: b.name, chapter, at: Date.now(), dur: 0 }, ...es].slice(0, 600));
  };
  // the clock's minutes. A rest is the scroll standing still (for a beat, so a pause mid-swipe is not one): its position is the scroll offset. Every
  // second of a rest is credited to it in the clock minute the rest began in (a rest running on across minutes keeps its
  // start tick and makes no more lines), and each minute's line stands for the longest rest begun within it: a new rest
  // takes the minute as soon as it begins if the minute has no line yet, and otherwise only once it has outlasted the
  // line there. A line that is made or replaced is lit briefly. (A rest of 20s on a chapter is also an arrival for the
  // places and the hours' log, with its reading time added on.)
  const [minutes, setMinutes] = useState(loadMinutes);
  const minutesRef = useRef(minutes); useEffect(() => { minutesRef.current = minutes; saveMinutes(minutes); }, [minutes]);
  const [lineFlash, setLineFlash] = useState(null);           // the clock minute whose line was just made or replaced
  const rest = useRef({ y: null, since: 0, doneKey: null, chapterKey: null, chapterSince: 0, tally: new Map(), durAcc: 0, flushed: 0 });   // tally: minute → Map(y → { dur, at, ... }); durAcc: reading time on the done chapter not yet written to the events; flushed: when the growing counts were last written to state (every FLUSH_MS, not every tick: each write re-renders the app and saves to storage, which would stutter the clock's animation)
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now(), r = rest.current, y = Math.round(scrollRef.current?.y ?? 0);
      if (document.visibilityState !== "visible") { r.y = null; r.chapterKey = null; return; }   // nothing counts while the screen is off or the app is away: the rest starts afresh on return
      const el = r.elY === y && r.el?.isConnected ? r.el : ((mainRef.current && domHelpers.verseAtY(mainRef.current, domHelpers.viewH() * 0.45)?.closest(".section")) ?? null);   // the nearest section to the middle, even when a heading or gap is there; the same as last tick's while the scroll stands still (the search costs a hit test of the whole page)
      r.el = el; r.elY = y;
      // the ground: grey under a screen that is mostly running text, black under one that is mostly pictures, lists and space (a recipe).
      // The share of the screen's height that prose paragraphs (not a list's rows) cover decides, with a margin either way so a screen half and
      // half does not flicker between the two. Measured once the scroll has stood still a tick (not while it moves, nor under the swipe's view),
      // from the sizes of the few sections on the screen, walked out from the one at the reading line: no hit tests, which on a page millions of
      // pixels tall are costly enough to starve the frames (the page then painted late, blank or behind)
      const still = y === r.tickY; r.tickY = y;
      if (still && el && y !== r.groundY && mainRef.current && !mainRef.current.classList.contains("peeking")) {
        r.groundY = y;
        const top = (scrollRef.current.pinned?.bottom ?? 0) + 8, bottom = domHelpers.viewH() - 24;
        let s0 = el, n = 0; while (s0.previousElementSibling && n++ < 40 && s0.previousElementSibling.getBoundingClientRect().bottom > top) s0 = s0.previousElementSibling;
        let text = 0;
        for (let sec = s0, k = 0; sec && k < 60; sec = sec.nextElementSibling, k++) {
          const sr = sec.getBoundingClientRect(); if (sr.top >= bottom) break; if (sr.bottom <= top) continue;
          for (const para of sec.querySelectorAll(":scope > p")) { if (para.classList.contains("rows")) continue; const pr = para.getBoundingClientRect(); text += Math.max(0, Math.min(pr.bottom, bottom) - Math.max(pr.top, top)); }
        }
        const share = text / Math.max(1, bottom - top), dark = r.groundDark ?? false;
        const next = share > 0.55 ? false : share < 0.4 ? true : dark;
        if (next !== r.groundDark || !r.groundSet) {
          r.groundDark = next; r.groundSet = true;
          document.documentElement.style.setProperty("--ground", next ? "#000000" : "#2b3031"); document.documentElement.classList.toggle("ground-dark", next);   // the surfaces over it take black's own palette (styles.css)
          document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next ? "#000000" : "#2b3031");
        }
      }
      const bookId = el?.dataset.book, chapter = Number(el?.dataset.chapter), b = bookId && books?.find((x) => x.id === bookId);
      // where the page is: the chapter and how far into it, for the next boot
      if (b && restored.current && y !== r.savedY) { const ch = document.getElementById(`${bookId}-${chapter}`), m = mainRef.current; if (ch && m) { r.savedY = y; try { localStorage.setItem(LAST_KEY, JSON.stringify({ bookId, chapter, rel: Math.round(y - (ch.getBoundingClientRect().top - m.getBoundingClientRect().top)) })); } catch {} } }
      // the chapter rested on, for the places and the hours' log
      const ck = b ? `${bookId}:${chapter}` : null;
      if (ck !== r.chapterKey) { r.chapterKey = ck; r.chapterSince = now; }
      else if (ck && ck !== r.doneKey && now - r.chapterSince >= 20e3) { r.doneKey = ck; arrive(bookId, chapter); }
      else if (ck && ck === r.doneKey) r.durAcc += TICK_MS;
      const flush = now - r.flushed >= FLUSH_MS; if (flush) r.flushed = now;
      if (flush && r.durAcc && r.doneKey) { const add = r.durAcc, key = r.doneKey; r.durAcc = 0; setEvents((es) => { const i = es.findIndex((e) => `${e.bookId}:${e.chapter}` === key); return i < 0 ? es : es.map((e, j) => (j === i ? { ...e, dur: (e.dur ?? 0) + add } : e)); }); }
      // the rest: the scroll offset standing still
      if (r.y === null || Math.abs(y - r.y) > REST_SLOP) { r.y = y; r.since = now; return; }
      if (now - r.since < REST_MS || !b) return;
      const minute = Math.floor(r.since / 60e3), tally = r.tally.get(minute) ?? new Map(); r.tally.set(minute, tally);
      const mine = tally.get(r.since) ?? { dur: 0, at: r.since, y: r.y, bookId, bookName: b.name, chapter }; mine.dur += TICK_MS; tally.set(r.since, mine);
      for (const m of r.tally.keys()) if (m < minute - 2) r.tally.delete(m);
      // one line per chapter in the hour: its position is that of the longest rest in the chapter so far, its tick the first rest's
      const ms = minutesRef.current, same = (x) => x.bookId === bookId && x.chapter === chapter, held = ms.find((x) => same(x) && now - x.at < 3600e3);
      if (held && (held.rest ?? held.at) === r.since) { if (flush) setMinutes(ms.map((x) => (x === held ? { ...x, dur: mine.dur } : x))); }   // the rest that owns the line, still going: its count written now and then
      else if (held) { if (mine.dur > held.dur) setMinutes(ms.map((x) => (x === held ? { ...x, y: r.y, dur: mine.dur, rest: r.since } : x))); }   // a longer rest in the chapter takes the position over, quietly
      else {   // the chapter's first rest this hour: a new line, in place of any older one it had; only this flashes
        setLineFlash({ key: `m${minute}:${bookId}:${chapter}`, t: now });
        setMinutes([{ minute, ...mine, rest: r.since }, ...ms.filter((x) => !same(x))].sort((a, c) => c.at - a.at).slice(0, 180));
      }
    }, TICK_MS);
    return () => clearInterval(t);
  }, [books]);
  useEffect(() => { if (!lineFlash) return; const t = setTimeout(() => setLineFlash(null), FLASH_MS); return () => clearTimeout(t); }, [lineFlash]);
  const jumpSection = (index) => {
    setNav(null); setFocus(null); setHole(null);
    requestAnimationFrame(() => {
      const el = mainRef.current?.querySelector(`.section[data-index="${index}"]`);
      if (el) scrollToEl(el);
    });
  };
  const jumpChapter = (bookId, chapter) => {
    setNav(null); setFocus(null); setHole(null);
    // from the dial while the swipe's view is up: the view leaves and the page comes up at the chapter
    if (peekRef.current) { const el = document.getElementById(`${bookId}-${chapter}`); if (el) { leavePeekRef.current?.(el, 24, null, false); return; } }
    requestAnimationFrame(() => {
      const el = document.getElementById(`${bookId}-${chapter}`);
      if (el) scrollToEl(el);
    });
  };

  // ---- peek (left-edge drag) ---------------------------------------------------

  // A pointer-down / tap on a chapter or section heading, on the page or in
  // the pinned stack. Returns { index, pinned } or null.
  // what a tap landed on: a heading in the body or a pinned line; `line` names its level (library / division / h1 / group / h2 / h3)
  const headingHit = (pt, target) => {
    const el = target?.nodeType === 1 ? target : target?.parentElement;
    const sel = settings.tapsToKeypad ? ".section > .library-label, .section > .division-label, .section > h1, .section > .group-label, .section > h2, .section > h3" : ".section > h1, .section > h2, .section > h3";
    const h = el?.closest?.(sel);
    if (h && main().contains(h)) return { index: Number(h.closest(".section").dataset.index), pinned: false, book: h.tagName === "H1", line: h.tagName === "H1" ? "h1" : h.tagName === "H2" ? "h2" : h.tagName === "H3" ? "h3" : h.classList.contains("group-label") ? "group" : h.classList.contains("library-label") ? "library" : "division" };
    const pinned = scrollRef.current.pinned;
    for (const k of settings.tapsToKeypad ? ["h3", "h2", "group", "h1", "division", "library"] : ["h3", "h2", "h1"]) {   // with the keypad toggle, every pinned line is a target
      const slot = pinned?.[k];
      if (slot && pt.y >= slot.top - 4 && pt.y <= slot.top + slot.height + 4) return { index: slot.index, pinned: true, book: k === "h1", line: k };
    }
    return null;
  };
  // options for a heading-started peek: books go straight to the division view
  // (a book hit anchors on the section currently in view, not the book's first section)
  const hitOpts = (hh) => (hh.book ? { fromPinned: true, skipAll: true } : { index: hh.index, fromPinned: hh.pinned, skip: true });

  // the peek's fields for the section under a point (or a given section): its band of text and where it sits on the screen
  const peekFields = (pt, anywhere = false, opts = {}) => {
    if ((!anywhere && pt.x >= EDGE) || nav) return null;
    const m = main().getBoundingClientRect();
    let meta;
    if (opts.index != null) meta = sectionMeta(main().querySelector(`.section[data-index="${opts.index}"]`));
    else meta = sectionMeta(verseAtY(main(), pt.y));
    if (!meta) return null;
    let index = Number(meta.el.dataset.index), secEl = meta.el;
    let topMode = null;
    // "Swipe from the top": the pinned section is the current one and the band
    // is its text directly under the pinned stack.
    const pinned = scrollRef.current.pinned;
    const pinnedLeaf = pinned && (pinned.h3 ?? pinned.h2 ?? pinned.group ?? pinned.h1);
    if ((settings.peekFromTop || opts.fromPinned) && pinnedLeaf && Number.isFinite(pinnedLeaf.index) && (opts.index == null || pinnedLeaf.index === opts.index)) {
      index = pinnedLeaf.index;
      secEl = main().querySelector(`.section[data-index="${index}"]`) ?? secEl;
      topMode = {
        stackBottom: pinned.bottom,
        anchorY: pinnedLeaf.top, anchorH: pinnedLeaf.height,
        h1: pinned.h1 ? { top: pinned.h1.top, height: pinned.h1.height } : null,
        group: pinned.group ? { top: pinned.group.top, height: pinned.group.height } : null,
      };
    }
    const p = secEl.querySelector("p");
    const pR = p.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(p).lineHeight) || 33;
    const lines = Math.max(1, Math.round(pR.height / lh));
    let winTop, winBottom, photo = false, lift = 0, title = null, photoEl = null;
    if (topMode) {
      // include the line that is partly under the stack; the band is clipped at the stack's edge
      const k0 = Math.max(0, Math.floor((topMode.stackBottom - pR.top) / lh));
      const k1 = Math.min(lines, k0 + 7);
      winTop = pR.top + k0 * lh; winBottom = Math.max(winTop, pR.top + k1 * lh);
    } else {
      // Lines in a paragraph sit at pR.top + k*lh; snap the touched line to k.
      // The band is text only, never the heading: the current card names the section above the band,
      // so a heading in the band would show twice
      const k = opts.index != null ? 0 : Math.max(0, Math.floor((pt.y - pR.top) / lh));
      const k0 = Math.max(0, k - 3), k1 = Math.min(lines, k + 4);
      winTop = pR.top + k0 * lh;
      winBottom = pR.top + k1 * lh;
      // begun on the section's picture (a recipe's dish): the band is the picture, so it stays where it is as the page slides away, under its card's title
      const img = opts.index == null ? secEl.querySelector("figure.dish img") : null, iR = img?.getBoundingClientRect();
      if (iR && iR.height && pt.y >= iR.top - 6 && pt.y < pR.top) {
        winTop = Math.round(iR.top); winBottom = Math.round(iR.bottom); photo = true;
        // the whole photo, never cropped: if part of it is under the pinned headings or off the screen, the stage carries it into full view as the page slides away, just under the pinned headings (where its own title stays pinned when the page comes back)
        // when the recipe's title is the pinned one, the photo goes where it sits with its title exactly in that pinned row (so the title stays pinned)
        const gl = secEl.querySelector(".group-label.titled"), slot = pinned?.group && pinned.group.index === index ? pinned.group : null;
        const gR = gl?.getBoundingClientRect(), stackB = pinned?.bottom ?? 0;
        // its title as it is on the screen: in the pinned row, or on the page below the pinned lines; one under the pinned lines (sliding in under
        // the previous recipe's name) is not to be seen, and the photo is brought down far enough for its title to clear them
        const covered = !slot && gR && gR.top < stackB - 1;
        const minTop = Math.max(stackB + 2, slot && gR ? slot.top + (iR.top - gR.top) : covered ? stackB + 4 + (iR.top - gR.top) : stackB + 8), maxBottom = viewH() - 16;
        lift = iR.top < minTop ? minTop - iR.top : iR.bottom > maxBottom ? Math.max(minTop - iR.top, maxBottom - iR.bottom) : 0;
        // the card's title starts where the title was seen and stays (none seen: it comes in with the photo, as on any card)
        title = slot ? { top: slot.top, h: slot.height } : gR && !covered ? { top: gR.top, h: gR.height } : null;
        // the photo's copy for the swipe, made and decoded now, as the finger comes down, so it is ready to paint in the frame the page gives way to it
        photoEl = img.cloneNode(); photoEl.removeAttribute("loading"); photoEl.decode?.().catch(() => {});
      }
    }
    return { index, dx: 0, y: pt.y, mainRect: { left: m.left, width: m.width }, winTop, winBottom, textLeft: pR.left, textWidth: pR.width, released: false, topMode,
      stackBottom: pinned?.bottom ?? 0, skip: !!opts.skip, skipAll: !!opts.skipAll, photo, lift, title, photoEl };
  };
  const startPeek = (pt, anywhere = false, opts = {}) => {
    const f = peekFields(pt, anywhere, opts);
    if (!f) return false;
    cancelAnimationFrame(peekAnim.current);
    peekLeaving.current = false;
    pendingPeek.current = f;
    dbg("peek-ready", f.index, Math.round(f.winTop), Math.round(f.winBottom));
    return true;
  };
  // the dial under the peek: moving the page with it (a drag along a row, a tap on a chapter) moves the peek to the section
  // now being read, keeping its stage. The peek's own leave scrolls the page too; that is not followed
  const peekLeaving = useRef(false), peekFollow = useRef(0);
  useEffect(() => {
    scrollRef.current.onScrollPeek = () => {
      if (!peekRef.current || peekRef.current.leaving || peekLeaving.current || peekFollow.current) return;
      peekFollow.current = requestAnimationFrame(() => {
        peekFollow.current = 0;
        const p = peekRef.current; if (!p || p.leaving || peekLeaving.current) return;
        const meta = sectionMeta(verseAtY(main(), viewH() * 0.45)); if (!meta) return;
        const index = Number(meta.el.dataset.index); if (index === p.index) return;
        const f = peekFields({ x: 0, y: viewH() * 0.45 }, true, { index, skip: p.skip, skipAll: p.skipAll }); if (!f) return;
        setPeek((q) => (q && !q.leaving ? { ...q, ...f, dx: q.dx, x: q.x, y: q.y, released: q.released, dragging: q.dragging } : q));
      });
    };
    return () => { scrollRef.current.onScrollPeek = null; cancelAnimationFrame(peekFollow.current); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const movePeek = (pt, dx) => {
    const pending = pendingPeek.current;
    if (pending) { pendingPeek.current = null; setFocus(null); setHole(null); setNav(null); setPeek(null); }
    setPeek((p) => (p ? { ...p, dx: Math.max(0, dx), y: pt.y, x: pt.x } : pending ? { ...pending, dx: Math.max(0, dx), y: pt.y, x: pt.x } : p));
  };
  const peekDx = useRef(0), peekRef = useRef(null);
  useEffect(() => { peekRef.current = peek; peekDx.current = peek?.dx ?? 0; peekSkip.current = !!peek?.skip; peekSkipAll.current = !!peek?.skipAll; }, [peek]);
  // Dragging on the released stage: horizontal moves between stages.
  const dragPeekX = (ddx, x, y) => setPeek((p) => (p ? { ...p, dx: Math.max(0, p.dx + ddx), x, y, dragging: true } : p));
  const peekSkip = useRef(false), peekSkipAll = useRef(false);
  const snapPeek = (dx) => {
    const skip = settings.skipCards || peekSkip.current, all = peekSkipAll.current;
    const k = nearestStage(dx, window.innerWidth, skip, all);
    dbg("peek-snap", Math.round(dx), k);
    setPeek((p) => (p ? { ...p, dragging: false } : p));
    if (k === 0) animatePeek(0, () => setPeek(null));
    else animatePeek(breakpoints(window.innerWidth, skip, all)[k]);
  };
  const animatePeek = (to, onDone) => {
    cancelAnimationFrame(peekAnim.current);
    let from = null; const t0 = performance.now(), ms = 260;
    const step = (t) => {
      setPeek((p) => {
        if (!p) return p;
        if (from === null) from = p.dx;
        const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
        return { ...p, dx: from + (to - from) * e, released: true };
      });
      if (t - t0 < ms) peekAnim.current = requestAnimationFrame(step); else onDone?.();
    };
    peekAnim.current = requestAnimationFrame(step);
  };
  const endPeek = (pt, dx) => {
    pendingPeek.current = null;
    snapPeek(Math.max(0, dx));
  };
  // out of the view at once (no fade): the page under it, moved as far as the stage was scrolled, so it does not jump back
  const exitPeek = () => { cancelAnimationFrame(peekAnim.current); const p = peekRef.current; if (p && !p.topMode && p.scroll) scrollRef.current.scrollTo?.(scrollRef.current.y - p.scroll); setPeek(null); };
  // a tap on the stage at a later stop: back to the stop before it (the cards), not out to the page
  const backPeek = () => {
    const p = peekRef.current; if (!p) return;
    const skip = settings.skipCards || !!p.skip, all = !!p.skipAll, B = breakpoints(window.innerWidth, skip, all);
    const k = nearestStage(p.dx, window.innerWidth, skip, all);
    if (k <= 1) { exitPeek(); return; }
    animatePeek(B[k - 1]);
  };
  // Tap on a chapter/section heading: open the swipe at that section and run
  // it straight to the icon grid (the tiles stage is skipped for this gesture).
  const openGridFor = (hit, pt) => {
    if (!startPeek(pt, true, hitOpts(hit))) return false;
    const pending = pendingPeek.current; pendingPeek.current = null;
    setFocus(null); setHole(null); setNav(null);
    setPeek({ ...pending, dx: 0, released: true });
    requestAnimationFrame(() => animatePeek(breakpoints(window.innerWidth, true, hit.book)[1]));
    return true;
  };

  // Leave the stage in reverse: position the real page under the stage, then
  // slide the cards/band back out to the left while the page comes in from
  // the right and fades up. `targetEl` lands at `landTop` (viewport px).
  // `slide`: the page comes in from the right (false: it fades up in place, under a card that stays put)
  // `align`: { el, to }: once the page is placed (the scroll is whole pixels), the picked card is nudged by the fraction of a pixel
  // between `el`'s top and `to`, so it sits exactly on the page's text and the fade shows no shift at all
  const leavePeekRef = useRef(null);   // for callers defined above it (the dial's jump)
  const leavePeek = (targetEl, landTop, picked, slide = true, align = null) => {
    cancelAnimationFrame(peekAnim.current);
    peekLeaving.current = true;
    const m = main();
    if (targetEl) {
      const want = targetEl.getBoundingClientRect().top - m.getBoundingClientRect().top - landTop;
      scrollRef.current.scrollTo?.(want);
      dbg("leave", targetEl.id || targetEl.dataset.index, Math.round(want), scrollRef.current.y);
    }
    if (align && picked) picked = { ...picked, nudge: align.el.getBoundingClientRect().top - align.to };
    const fromX = slide ? Math.max(40, Math.min(breakpoints(window.innerWidth, settings.skipCards || !!peek?.skip, !!peek?.skipAll)[1], peek?.dx ?? 160)) : 0;
    m.style.opacity = "0";
    scrollRef.current.x = fromX; scrollRef.current.apply?.();
    setPeek((p) => (p ? { ...p, leaving: true, leave: 0, picked } : p));
    const t0 = performance.now(), ms = 420;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      scrollRef.current.x = fromX * (1 - e); scrollRef.current.apply?.();
      m.style.opacity = String(e);
      setPeek((p) => (p ? { ...p, leave: e } : p));
      if (k < 1) peekAnim.current = requestAnimationFrame(step);
      else { scrollRef.current.x = 0; scrollRef.current.apply?.(); m.style.opacity = ""; setPeek(null); }
    };
    peekAnim.current = requestAnimationFrame(step);
  };
  leavePeekRef.current = leavePeek;
  const peekPick = (i, cardTop) => {
    const el = main().querySelector(`.section[data-index="${i}"]`);
    // the card come from (the band of the page's own lines): the page comes back where the band now is, moved as far as the stage
    // was scrolled, so the lines under the finger do not jump; not from the pinned stack, which does not scroll
    if (peek && i === peek.index && !peek.topMode) { leavePeek(null, 0, { kind: "section", index: i }, false); scrollRef.current.scrollTo?.(scrollRef.current.y - (peek.scroll ?? 0) - (peek.lift ?? 0) * Math.min(1, stageOf(peek.dx, window.innerWidth))); return; }
    // from the cards: the picked card stays frozen and the page fades up under it, its heading centred on the card's head (32px below the card's top);
    // only the blurb's trailing dots give way to the text. From the grid the page slides in from the right as before
    const onCards = !!peek && !peek.skipAll && !peek.skip && !settings.skipCards && stageOf(peek.dx, window.innerWidth) < 1.5;
    // the card's text (the page's own type and leading) starts 50px under the card's top: the page's first line lands on it
    const para = onCards && el ? el.querySelector("figure.dish img") ?? el.querySelector("p") : null;   // a recipe's card shows its photo there, not its text: the photo lands on it
    // a recipe's card crops its photo from the middle: the page's photo (as wide, so at the same scale) lands centred on the card's, the picture where it was
    const cardImg = para?.tagName === "IMG" ? document.querySelector(`.peek-card[data-index="${i}"] .peek-dish img`)?.getBoundingClientRect() : null;
    const to = cardImg ? cardImg.top + cardImg.height / 2 - para.getBoundingClientRect().height / 2 : (cardTop ?? 24) + 50;
    const landTop = para
      ? to - (para.getBoundingClientRect().top - el.getBoundingClientRect().top)
      : (cardTop ?? 24) + 8;
    leavePeek(el, landTop, { kind: "section", index: i }, !onCards, para ? { el: para, to } : null);
    if (cardImg) uncrop(para, (para.getBoundingClientRect().height - cardImg.height) / 2);
  };
  // the page's photo opens out from the card's crop: the sharp picture's clip grows from the card's band to the whole photo, and the
  // parts the crop hid come up out of a blur (a blurred copy under it, sharpening as the clip reaches it)
  const uncrop = (img, c) => {
    if (!(c > 1) || !img.animate) return;
    const ghost = img.cloneNode(); ghost.removeAttribute("loading"); ghost.alt = ""; ghost.className = "dish-ghost";
    Object.assign(ghost.style, { top: `${img.offsetTop}px`, left: `${img.offsetLeft}px`, width: `${img.offsetWidth}px`, height: `${img.offsetHeight}px` });
    img.before(ghost);
    const ms = 640, easing = "cubic-bezier(0.2, 0.7, 0.2, 1)";
    img.animate([{ clipPath: `inset(${c}px 0 ${c}px 0 round 12px)` }, { clipPath: "inset(0px 0 0px 0 round 14px)" }], { duration: ms, easing });
    ghost.animate([{ filter: "blur(16px)", opacity: 1 }, { filter: "blur(6px)", opacity: 1, offset: 0.55 }, { filter: "blur(0px)", opacity: 0 }], { duration: ms, easing }).onfinish = () => ghost.remove();
  };
  const peekPickBook = (bookId) => {
    leavePeek(document.getElementById(bookId), 24, { kind: "book", id: bookId });
  };

  // ---- gestures --------------------------------------------------------------

  // with "Taps open the keypad" on, a tap that would open the rail or the grid opens the keypad at that book instead
  const keysApi = useRef(null);
  // `line`: which level to open at (the tapped line's: library → the shelves, division → the divisions, h1 → the books, group → the groups, else the chapter pad)
  const openKeysFor = (bookId, line = "h3") => {
    if (!settings.tapsToKeypad || settings.bottomView !== "buttons" || !keysApi.current) return false;
    setFocus(null); setHole(null); setNav(null);
    keysApi.current.open(bookId, line === "library" ? "lib" : line === "division" ? "div" : line === "h1" ? "book" : line === "group" ? "group" : "chapter");
    return true;
  };
  const openNavAt = (y) => {
    const v = verseAtY(main(), y);
    const meta = sectionMeta(v) ?? { bookId: sections[0]?.bookId, chapter: 1 };
    dbg("openNavAt", Math.round(y), v?.id, meta.bookId, meta.chapter);
    setFocus(null);
    setNav({ bookId: meta.bookId, chapter: meta.chapter });
  };

  // ---- breakout (Scroll on body mode, leftward drag) -------------------------
  const startBreak = (pt) => {
    if (peek || nav || spot) return false;
    const v = verseAtY(main(), pt.y);
    const sec = v?.closest(".section"); if (!sec) return false;
    const pEl = sec.querySelector("p");
    const pR = pEl.getBoundingClientRect();
    cancelAnimationFrame(brkAnim.current);
    setFocus(null); setHole(null);
    brkModel.current = { d: 0, scroll: 0, pEl, frags: lineFragments(pEl) };   // measured now, before the overlay exists
    setBrk({ index: Number(sec.dataset.index), released: false, phraseBlock: false, tokenBlock: false, textLeft: pR.left, textWidth: pR.width, paraTop: pR.top, anchorX: pt.x, anchorY: pt.y, stackBottom: scrollRef.current.pinned?.bottom ?? 0 });
    brkPara.current = pEl;                                                     // hidden by Breakout in the same paint its overlay appears
    dbg("break-start", sec.dataset.index);
    return true;
  };
  // structure flags flip at stage thresholds (rare); everything else is imperative
  const setBreakD = (d) => { brkModel.current.d = Math.max(0, d); brkApi.current?.update(); };
  const moveBreak = (d, pt) => { brkApi.current?.pointer?.(pt); setBreakD(d); };
  const animateBreak = (to, onDone) => {
    cancelAnimationFrame(brkAnim.current);
    const from = brkModel.current.d, t0 = performance.now(), ms = 260;
    setBrk((b) => (b ? { ...b, released: true } : b));
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      setBreakD(from + (to - from) * e);
      if (k < 1) brkAnim.current = requestAnimationFrame(step); else onDone?.();
    };
    brkAnim.current = requestAnimationFrame(step);
  };
  const snapBreak = (d) => {
    const k = bNearest(Math.max(0, d), window.innerWidth);
    dbg("break-snap", Math.round(d), k);
    if (k === 0) animateBreak(0, clearBrk); else animateBreak(B_STAGES(window.innerWidth)[k]);
  };
  const exitBreak = () => { cancelAnimationFrame(brkAnim.current); clearBrk(); };

  // ---- press spotlight (trackpad mode) ----------------------------------------
  // The document itself is never restyled (that would invalidate ~3,000
  // sections, ~40ms). Instead an opaque cover slides over the page carrying
  // clones of the section's headings and of the pressed word, positioned
  // exactly where the originals are. The fact panel renders inside the cover.
  const coverRef = useRef(null);
  const coverCats = useRef([]);
  const coverScroll = useRef({ y: 0, el: null, drag: null, raf: 0 });
  const applyCoverScroll = () => { const c = coverScroll.current; if (c.el) c.el.style.transform = `translate3d(0, ${-c.y}px, 0)`; };
  const coverScrollBy = (dy) => {
    const c = coverScroll.current, el = c.el; if (!el) return;
    const panel = el.querySelector(".spot");
    const maxY = panel ? Math.max(0, panel.offsetTop + panel.offsetHeight + 40 - viewH()) : 0;
    c.y = Math.min(maxY, Math.max(0, c.y + dy)); applyCoverScroll();
  };
  const coverDown = (e) => { const c = coverScroll.current; cancelAnimationFrame(c.raf); c.drag = { id: e.pointerId, y: e.clientY, t: e.timeStamp, v: 0, moved: 0, onButton: !!e.target.closest("button") }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const coverMove = (e) => { const d = coverScroll.current.drag; if (!d || d.id !== e.pointerId) return; const dy = d.y - e.clientY, dt = Math.max(1, e.timeStamp - d.t); d.moved += Math.abs(dy); d.v = 0.6 * d.v + 0.4 * (dy / dt); d.y = e.clientY; d.t = e.timeStamp; coverScrollBy(dy); };
  const coverUp = (e) => {
    const c = coverScroll.current, d = c.drag; if (!d || d.id !== e.pointerId) return; c.drag = null;
    if (d.moved < 6) { if (!d.onButton) setSpot(null); return; }                 // a tap on empty cover dismisses; on a result, the click runs
    coverRef.current.dataset.dragged = String(performance.now() + 400);          // a drag must not also click a result
    let v = e.timeStamp - d.t > 80 ? 0 : Math.max(-2, Math.min(2, d.v)), last = performance.now();
    const step = (t) => { const dt = t - last; last = t; coverScrollBy(v * dt); v *= Math.pow(0.94, dt / 16.7); if (Math.abs(v) > 0.03) c.raf = requestAnimationFrame(step); };
    if (Math.abs(v) > 0.1) c.raf = requestAnimationFrame(step);
  };
  const showCover = (hit) => {
    const cover = coverRef.current; if (!cover) return;
    const m = main().getBoundingClientRect();
    const sec = hit.verseEl.closest(".section");
    const frag = document.createDocumentFragment();
    for (const h of sec.querySelectorAll(":scope > h1, :scope > .group-label, :scope > h2, :scope > h3")) {
      const r = h.getBoundingClientRect();
      const wrap = document.createElement("div");
      wrap.className = "section cover-clone";
      wrap.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px`;
      const c = h.cloneNode(true); c.removeAttribute("id"); wrap.appendChild(c);
      frag.appendChild(wrap);
    }
    // The text up to and including the pressed word is cloned over the
    // original (same left, top, width, font => identical layout), so nothing
    // appears to move: categorised words change colour in place, the rest keep
    // theirs, and everything after the pressed word is covered.
    const present = new Set();
    const pEl = sec.querySelector("p");
    const pr = pEl.getBoundingClientRect();
    const wrap = document.createElement("div");
    wrap.className = "section cover-para";
    wrap.style.cssText = `left:${pr.left}px;top:${pr.top}px;width:${pr.width}px`;
    const para = document.createElement("p");
    let budget = 120;
    outer: for (const v of pEl.querySelectorAll(".verse")) {
      const text = verseText(v);
      const words = wordsOf(text);
      const inVerse = v === hit.verseEl;
      const cats = categorise(text, words, { start: hit.start, end: hit.end, word: hit.word }, inVerse);
      const vs = document.createElement("span"); vs.className = "verse";
      const sup = v.querySelector(":scope > sup"); if (sup) vs.appendChild(sup.cloneNode(true));   // keep verse numbers so wrapping matches
      let pos = 0;
      for (let k = 0; k < words.length; k++) {
        const w = words[k];
        if (w.start > pos) vs.appendChild(document.createTextNode(text.slice(pos, w.start)));
        const isPressed = inVerse && w.start === hit.start;
        const span = document.createElement("span");
        if (isPressed) span.className = "cover-word";
        else if (cats[k] && budget > 0) { span.className = `cover-ctx cat-${cats[k]}`; present.add(cats[k]); budget--; }
        span.textContent = w.word;
        vs.appendChild(span);
        pos = w.end;
        if (isPressed) { para.appendChild(vs); break outer; }
      }
      if (pos < text.length) vs.appendChild(document.createTextNode(text.slice(pos)));
      para.appendChild(vs); para.appendChild(document.createTextNode(" "));
    }
    wrap.appendChild(para);
    frag.appendChild(wrap);
    coverCats.current = CATEGORIES.filter((c) => present.has(c.id));
    const inner = cover.querySelector(".cover-scroll");
    inner.querySelectorAll(".cover-clone, .cover-para").forEach((n) => n.remove());
    inner.prepend(frag);
    coverScroll.current.el = inner; coverScroll.current.y = 0; applyCoverScroll();
    cover.classList.add("on");
    void m;
  };
  const hideCover = () => { const c = coverRef.current; if (c) { c.classList.remove("on"); } };
  useEffect(() => { if (!spot) hideCover(); }, [spot]);

  const pressStart = (pt, target) => {
    if (settings.bodyScroll || peek || nav) return false;
    const hit = wordAt(pt.x, pt.y);
    if (!hit) return false;
    const rects = relRects(rangeFromOffsets(hit.verseEl, hit.start, hit.end), main());
    if (!rects.length) return false;
    const last = rects[rects.length - 1];
    const verse = Number(hit.ref.split("-").pop());
    showCover(hit);              // visible this frame; no document restyle
    setFocus(null); setHole(null);
    setSpot({ ref: hit.ref, verse, start: hit.start, end: hit.end, word: hit.word, committed: false,
      anchor: (() => { const pr = hit.verseEl.closest("p").getBoundingClientRect(); const mr = main().getBoundingClientRect(); const wr = rangeFromOffsets(hit.verseEl, hit.start, hit.end).getBoundingClientRect(); return { left: pr.left - mr.left, top: wr.bottom + 14, width: pr.width }; })() });
    dbg("press", hit.word);
    return true;
  };
  const pressCancel = () => { dbg("press-cancel"); hideCover(); setSpot(null); };
  const pressCommit = () => { dbg("press-commit"); setSpot((sp) => (sp ? { ...sp, committed: true } : sp)); };

  const gestures = useGestures({
    ignore: (t) => !!t.closest?.(".hints, .hole, .navrail, .trackpad, .peek"),
    // a vertical drag begun on the pinned headings shrinks the stack a line at a time (the section name goes last), or brings it back
    shrinkStart: (pt) => !!scrollRef.current.stickyShrink?.begin(pt), onShrinkMove: (dy) => scrollRef.current.stickyShrink?.move(dy), onShrinkEnd: () => scrollRef.current.stickyShrink?.end(),
    edgeStart: (pt, target) => {
      const hh = headingHit(pt, target);
      if (hh) return startPeek(pt, true, hitOpts(hh));
      return startPeek(pt);
    },
    onEdgeMove: movePeek,
    onEdgeEnd: endPeek,
    // "Scroll on body" setting: plain drags only
    freeMode: () => settings.bodyScroll,
    freePeekStart: (pt, target) => { const hh = headingHit(pt, target); return hh ? startPeek(pt, true, hitOpts(hh)) : startPeek(pt, true); },
    anywherePeek: () => settings.peekFromTop,
    onPressStart: pressStart, onPressCancel: pressCancel, onPressCommit: pressCommit,
    freeBreakStart: startBreak, onBreakMove: moveBreak, onBreakEnd: snapBreak,
    onFreeTap: (pt, target) => {
      if (peek) return exitPeek();
      const hh = headingHit(pt, target);
      if (hh && !openKeysFor(sections[hh.index]?.bookId, hh.line)) openGridFor(hh, pt);
    },
    onFreeScroll: (dy) => { scrollRef.current.stop?.(); scrollRef.current.scrollBy?.(dy); },
    onFreeScrollEnd: (v) => scrollRef.current.fling?.(v),
    onInk: (pts) => overlayRef.current?.ink(pts, main().getBoundingClientRect()),
    onInkEnd: (kind) => overlayRef.current?.endInk(kind),
    onTap: (pt, target) => {
      const el = target.nodeType === 1 ? target : target.parentElement;
      dbg("tap", Math.round(pt.x), Math.round(pt.y), el.tagName, el.className);
      pendingPeek.current = null;
      if (peek) return exitPeek();
      if (spot) return setSpot(null);
      if (pt.x < EDGE) return openKeysFor(sectionMeta(verseAtY(main(), pt.y))?.bookId ?? sections[0]?.bookId) || openNavAt(pt.y);
      if (pt.x > window.innerWidth - EDGE) {
        const v = verseAtY(main(), pt.y); const meta = sectionMeta(v);
        return meta ? focusSection(meta.el, pt.y) : reset();
      }
      const hh = headingHit(pt, target);
      if (hh && (openKeysFor(sections[hh.index]?.bookId, hh.line) || openGridFor(hh, pt))) return;
      const sup = el.closest("sup");
      if (sup) return focusVerse(sup.closest(".verse"));
      const hit = wordAt(pt.x, pt.y);
      if (hit) return focusWord(hit);
      reset();
    },
    onStrike: (pts) => {
      dbg("strike", pts.length);
      const seen = new Map();
      for (const p of pts) { const h = wordAt(p.x, p.y); if (h) seen.set(`${h.ref}:${h.start}`, h); }
      // also sample between points so fast strokes don't skip words
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        for (let t = 0.5; t < 1; t += 0.5) { const h = wordAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t); if (h) seen.set(`${h.ref}:${h.start}`, h); }
      }
      const hits = [...seen.values()].sort((a, b) => a.ref === b.ref ? a.start - b.start : 0);
      if (!hits.length) return;
      toggleMarksFor(hits);
      setFocus(null);
    },
    onScribble: (pts) => {
      // Marks touched or nearly touched by the squiggle.
      const m = main().getBoundingClientRect();
      const xs = pts.map((p) => p.x - m.left), ys = pts.map((p) => p.y - m.top);
      const PADN = 16;
      const box = { left: Math.min(...xs) - PADN, right: Math.max(...xs) + PADN, top: Math.min(...ys) - PADN, bottom: Math.max(...ys) + PADN };
      const hit = markRects.filter((mk) => mk.rects.some((r) =>
        r.left < box.right && r.left + r.width > box.left && r.top < box.bottom && r.top + r.height > box.top));
      dbg("scribble", pts.length, "marks", hit.length);
      if (!hit.length) return;
      const rects = hit.flatMap((mk) => mk.rects).sort((a, b) => a.top - b.top);
      const nearY = Math.max(...ys);
      setFocus({ kind: "mark", key: uid(), ids: hit.map((mk) => mk.id), count: hit.length, rects, anchor: anchorFor(rects, nearY) });
    },
    onLasso: (pts) => {
      const hits = wordsInPolygon(main(), pts);
      dbg("lasso", pts.length, "hits", hits.length);
      if (!hits.length) return;
      focusWords(hits);
    },
  });

  // ---- render ----------------------------------------------------------------

  useEffect(() => {
    if (!debugOn) { setDebugLines(null); return; }
    const t = setInterval(() => {
      const probe = document.querySelector(".statusbar-shield");
      const metrics = `vp ${window.innerWidth}x${window.innerHeight} screen ${screen.width}x${screen.height} body ${Math.round(document.body.getBoundingClientRect().height)} html ${document.documentElement.clientHeight} shield ${probe ? Math.round(probe.getBoundingClientRect().height) : "?"} standalone ${window.navigator.standalone ? "y" : "n"}`;
      setDebugLines([metrics, ...window.__gospels.log.slice(-8).map((a) => a.join(" "))]);
    }, 250);
    return () => clearInterval(t);
  }, [debugOn]);

  if (error) return <p className="status">{error}</p>;
  if (!books) return <p className="status">Loading…</p>;

  const holeNode = hole ? <Hole panel={hole.panel} onJump={jump} onClose={() => setHole(null)} /> : null;
  const actions = actionsFor(focus);

  return (
    <>
      <div className="statusbar-shield" aria-hidden="true" />
      <main ref={mainRef} {...gestures} className={`${focus || hole ? "has-focus" : ""} ${peek && !peek.leaving ? "peeking" : ""} ${settings.bodyScroll ? "body-scroll" : ""}`}>
        {sections.map((s, i) => {
          // per-section props, kept referentially stable when nothing touches this section
          const inHole = hole ? s.refs.includes(hole.ref) : false;
          let parts = null;
          if (focus?.parts) for (const r of s.refs) if (focus.parts[r]) { (parts ??= {})[r] = focus.parts[r]; }
          return (
            <Section key={s.key} s={s} i={i} parts={parts}
              holeRef={inHole ? hole.ref : null} holeOffset={inHole ? hole.offset : null} holeNode={inHole ? holeNode : null}
              byChapter={settings.byChapter} showNumbers={settings.verseNumbers} />
          );
        })}
        <Overlay ref={overlayRef} focusRects={hole ? [] : (focus?.rects ?? [])} focusKey={focus?.key} marks={markRects} flashes={flashes} />
        {focus && !hole && <Hints anchor={focus.anchor} actions={actions} onCommit={commit} />}

      </main>
      <BreakoutHost ref={brkHost} render={(brk) => (
        <Breakout brk={brk} model={brkModel.current} api={brkApi} section={sections[brk.index]} onExit={exitBreak}
          onScrollBy={(dy) => { brkModel.current.scroll += dy; brkApi.current?.update(); }}
          onDragX={(ddx) => setBreakD(brkModel.current.d - ddx)}
          onDragXEnd={() => snapBreak(brkModel.current.d)}
          onPickVerse={(ref) => { exitBreak(); jump(ref); }} />
      )} />
      {peek && (
        <Peek peek={peek} keepBand={!!settings.peekKeepBand} verseNumbers={!!settings.verseNumbers} sections={sections} groups={groups} books={books} skipCards={settings.skipCards || !!peek.skip} skipAll={!!peek.skipAll} bookLayout={settings.bookLayout} onPick={peekPick} onPickBook={peekPickBook} onExit={exitPeek} onBack={backPeek}
          onScrollBy={(dy) => setPeek((p) => (p ? { ...p, scroll: (p.scroll ?? 0) + dy } : p))}
          onDragX={dragPeekX} onDragXEnd={() => snapPeek(peekDx.current)} />
      )}
      {nav && (
        <NavRail books={books} currentBook={nav.bookId} currentChapter={nav.chapter}
          onPick={jumpChapter} onPickBook={(b) => setNav({ bookId: b, chapter: nav.bookId === b ? nav.chapter : 0 })} onClose={() => setNav(null)} />
      )}
      <div ref={coverRef} className="spotcover" aria-hidden={!spot}
        onPointerDown={coverDown} onPointerMove={coverMove} onPointerUp={coverUp} onPointerCancel={coverUp}
        onClickCapture={(e) => { if (performance.now() < Number(coverRef.current?.dataset.dragged || 0)) { e.stopPropagation(); e.preventDefault(); } }}>
        <div className="cover-scroll">
          {spot && <SpotInfo spot={spot} sectionsByRef={(ref) => sections.find((x) => x.refs.includes(ref))} onJump={jump}
            anchorLeft={(mainRef.current?.getBoundingClientRect().left ?? 0)} legend={coverCats.current} />}
        </div>
      </div>
      <Sticky mainRef={mainRef} scrollRef={scrollRef} measureKey={`${sections.length}:${hole ? hole.ref + hole.offset : ""}`} hidden={!!peek && !peek.leaving && !peek.photo} />   {/* begun on a photo, the pinned lines stay and fade under the swipe's ground as it opens, rather than going in one frame (a flicker); the card's title sits on its own line there */}
      <Trackpad mainRef={mainRef} scrollRef={scrollRef} onTap={reset} hidden={settings.bodyScroll}
        redirect={(dy) => { if (!coverRef.current?.classList.contains("on")) return false; coverScrollBy(dy); return true; }} />
      {settings.bottomView === "dial" && <Dials sections={sections} groups={groups} books={books} mainRef={mainRef} scrollRef={scrollRef} hidden={!!nav} showRight={settings.bodyScroll} lockLanes={!!settings.dialLock} />}
      {settings.bottomView === "buttons" && settings.keysStepped && <Dock api={dockApi} events={events} sections={sections} books={books} hidden={!!nav || writing} onGo={(bookId, chapter) => { jumpChapter(bookId, chapter); arrive(bookId, chapter); }} />}
      {settings.bottomView === "buttons" && settings.keysStepped && <Stepped api={keysApi} clockApi={clockApi} events={events} onArrive={arrive} sections={sections} groups={groups} books={books} mainRef={mainRef} scrollRef={scrollRef} hidden={!!nav} besidePad={!settings.bodyScroll} showGroups={!!settings.keysGroups} onSection={jumpSection} onChapter={jumpChapter} onWrite={openWrite} />}
      {settings.bottomView === "buttons" && settings.keysStepped && <Clock api={clockApi} tabDesign={settings.tabDesign} onFace={() => { setFocus(null); setHole(null); setNav(null); keysApi.current?.open(null, "recent"); }} onOpenKeys={(bookId, at) => { if (!bookId || !keysApi.current) return; setFocus(null); setHole(null); setNav(null); keysApi.current.open(bookId, at); }} places={minutes} events={events} books={books} sections={sections} groups={groups} mainRef={mainRef} scrollRef={scrollRef} onChapter={jumpChapter} onGo={(p) => { if (p.y != null && scrollRef.current?.scrollTo) { setNav(null); setFocus(null); setHole(null); scrollRef.current.scrollTo(p.y); } else jumpChapter(p.bookId, p.chapter); }} hidden={!!nav} />}   /* the clock stays up through the peek */
      {settings.bottomView === "buttons" && !settings.keysStepped && <Keypad api={keysApi} sections={sections} groups={groups} books={books} mainRef={mainRef} scrollRef={scrollRef} hidden={!!nav || (!!peek && !peek.leaving)} besidePad={!settings.bodyScroll} showGroups={!!settings.keysGroups} onSection={jumpSection} onChapter={jumpChapter} />}
      <Settings settings={settings} onChange={setSettings} onResetSticky={() => scrollRef.current.stickyShrink?.reset()} onChests={() => setChests(true)} />
      {writing && <Write areaRef={writeArea} title={entryTitle} number={entryNumber} onClose={() => setWriting(false)} onSave={saveEntry} />}
      {chests && <Chests places={[...events, ...minutes, ...places]} sections={sections} style={settings.chestsStyle} onStyle={(id) => setSettingsRaw({ ...settings, chestsStyle: id })} onClose={() => setChests(false)} onGo={(p) => { setChests(false); jumpChapter(p.bookId, p.chapter); }} />}
      {debugLines && <pre className="debug">{debugLines.join("\n")}</pre>}
    </>
  );
}
