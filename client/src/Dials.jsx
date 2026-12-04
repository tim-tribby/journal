import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { verseAtY, viewH } from "./interaction/dom.js";

// Two quarter dials in the bottom corners, a map of what each swipe reveals
// for the passage being read ("the current node": the text at 45% of the
// viewport height).
//   bottom-left  (swipe left → right, the peek): its ancestors
//                groups · books · divisions (book groups)
//   bottom-right (swipe right → left, the breakout): its place in the text
//                verse numbers · section names (headed passages) · chapters
// Each level is a lane: a sequence written along a ring, clipped to the
// quarter. The closest level is the outer lane and the furthest the inner.
// The lanes turn as you scroll: the item being read sits on the marker (the
// corner's diagonal), with the fraction read so far already past it. Every
// sequence is continuous: it runs on across group, book and section
// boundaries rather than starting over.

export const DIAL_R = 168;
const BANDS = [[134, DIAL_R], [100, 134], [66, 100]];          // outer → inner
const SIZES = [11.5, 11, 10.5];
const COLORS = ["#e2e2e2", "#b9bebf", "#8f9596"];
const WIN_BEFORE = 6, WIN_AFTER = 10;                           // items rendered around the current one: enough to fill the quarter on both sides of the marker

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// a full ring starting at the top, running clockwise (so the glyphs face outward)
const ring = (cx, cy, r) => `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r}`;

// `lanes`: [{ items, cur, sep }] with `cur` the index (within items) of the item being read.
// `api.current.turn(progress)`: progress[i] = cur + fraction read; slides each lane along its ring (no React work).
// The text is positioned by its start offset along the ring (negative offsets are fine: glyphs before the ring's
// start are simply not drawn), so the item being read always sits on the marker whatever the window holds.
// Lengths are measured with a canvas in the same font: glyphs that fall off a ring measure wrong on the ring
// itself, and hidden SVG text measures unreliably across browsers.
const laneR = (i) => (BANDS[i][0] + BANDS[i][1]) / 2 - SIZES[i] * 0.36;
let ctx = null;
const measurer = (family, size) => { ctx ??= document.createElement("canvas").getContext("2d"); ctx.font = `${size}px ${family}`; return (str) => ctx.measureText(str).width; };
function Dial({ side, lanes, api }) {
  const cx = side === "left" ? 0 : DIAL_R, cy = DIAL_R;
  const markerDeg = side === "left" ? 45 : 315;               // the corner's diagonal, clockwise from the top
  const id = `dial-${side}`;
  const svgRef = useRef(null), tpRefs = useRef([]);
  const geom = useRef([]);                                    // per lane: { r, starts: [arc length to each item], lens, seps }
  const last = useRef(null);
  const turn = (progress) => {
    last.current = progress;
    lanes.forEach((ln, i) => {
      const tp = tpRefs.current[i], m = geom.current[i]; if (!tp || !m) return;
      const p = progress[i] ?? ln.cur, k = Math.max(0, Math.min(m.starts.length - 1, Math.floor(p))), f = p - k;
      // the reading point runs from the middle of the space before the item to the middle of the space after it,
      // so it crosses from one item to the next without a jump (the separator is never skipped)
      const sepW = m.seps[k] ?? m.seps[k - 1] ?? 0;
      const from = (m.starts[k] ?? 0) - (m.seps[k - 1] ?? sepW) / 2, to = (m.starts[k] ?? 0) + (m.lens[k] ?? 0) + sepW / 2;
      const at = from + f * (to - from);                                       // arc length of the reading point, from the text's start
      const markerArc = (markerDeg / 360) * 2 * Math.PI * m.r;
      tp.setAttribute("startOffset", (markerArc - at).toFixed(2));
    });
  };
  if (api) api.current = { turn };
  useLayoutEffect(() => {
    const family = svgRef.current ? getComputedStyle(svgRef.current).fontFamily : "serif";
    geom.current = lanes.map((ln, i) => {
      const w = measurer(family, SIZES[i]), r = laneR(i);
      const starts = [], lens = [], seps = []; let arc = 0;
      ln.items.forEach((it, k) => {
        const str = String(it);
        const L = w(str), S = w(ln.sep);
        starts.push(arc); lens.push(L); seps.push(S);
        arc += L + (k < ln.items.length - 1 ? S : 0);
      });
      return { r, starts, lens, seps };
    });
  });   // the parent applies the turn right after (its layout effect runs after this one)
  const spans = (ln) => ln.items.map((it, k) => <tspan key={k} className={k === ln.cur ? "cur" : undefined}>{String(it)}{k < ln.items.length - 1 ? ln.sep : ""}</tspan>);
  return (
    <svg ref={svgRef} className={`dial dial-${side}`} width={DIAL_R} height={DIAL_R} viewBox={`0 0 ${DIAL_R} ${DIAL_R}`} aria-hidden="true">
      <defs>
        <clipPath id={`${id}-clip`}><circle cx={cx} cy={cy} r={DIAL_R - 1} /></clipPath>
        {BANDS.map((_, i) => <path key={i} id={`${id}-p${i}`} d={ring(cx, cy, laneR(i))} />)}
      </defs>
      <circle cx={cx} cy={cy} r={DIAL_R} className="dial-disc" />
      {BANDS.map(([a], i) => <circle key={i} cx={cx} cy={cy} r={a} className="dial-ring" />)}
      <circle cx={cx} cy={cy} r={DIAL_R - 0.5} className="dial-rim" />
      <line className="dial-marker" x1={cx + Math.sin(markerDeg * Math.PI / 180) * BANDS[2][0]} y1={cy - Math.cos(markerDeg * Math.PI / 180) * BANDS[2][0]}
        x2={cx + Math.sin(markerDeg * Math.PI / 180) * DIAL_R} y2={cy - Math.cos(markerDeg * Math.PI / 180) * DIAL_R} />
      <g clipPath={`url(#${id}-clip)`}>
        {lanes.map((ln, i) => (
          <text key={i} className="dial-text" fontSize={SIZES[i]} fill={COLORS[i]}>
            <textPath ref={(el) => { tpRefs.current[i] = el; }} href={`#${id}-p${i}`}>{spans(ln)}</textPath>
          </text>
        ))}
      </g>
    </svg>
  );
}

// a window of a sequence around index k: { items, cur (k within the window), base (absolute index of items[0]) }
const windowOf = (all, k) => { const base = Math.max(0, k - WIN_BEFORE); return { items: all.slice(base, Math.min(all.length, k + WIN_AFTER + 1)), cur: k - base, base }; };
// The whole Bible as one run of verses, with the starts of its chapters, headed passages and divisions
// (book groups) as positions in that run, so those lanes are continuous whatever the section mode.
function buildAtlas(books) {
  const at = new Map();                            // "book-chapter-verse" → position in the run
  const chapters = [], passages = [], divisions = [];
  let n = 0;
  for (const b of books) {
    const dname = b.division?.name ?? "Other", last = divisions[divisions.length - 1];
    if (!last || last.name !== dname) divisions.push({ name: dname, start: n, books: [b.id] }); else last.books.push(b.id);
    for (const c of b.chapters) {
      chapters.push({ name: `Chapter ${c.chapter}`, start: n });
      c.verses.forEach((v, vi) => {
        if (v.heading || (passages.length === 0) || (c === b.chapters[0] && vi === 0)) passages.push({ name: v.heading ?? `${b.name} ${c.chapter}`, start: n });
        at.set(`${b.id}-${c.chapter}-${v.verse}`, n++);
      });
    }
  }
  return { at, chapters, passages, divisions, total: n };
}
// index of the last run whose start ≤ pos, and the position's fraction of that run
const locate = (runs, pos, total) => {
  let lo = 0, hi = runs.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (runs[mid].start <= pos) lo = mid; else hi = mid - 1; }
  const start = runs[lo].start, end = runs[lo + 1]?.start ?? total;
  return [lo, (pos - start) / Math.max(1, end - start)];
};

// `showRight`: the breakout (right → left) exists only in "Scroll on body" mode, and the trackpad sits in that corner otherwise.
export default function Dials({ sections, groups, books, mainRef, scrollRef, hidden = false, showRight = true }) {
  const [node, setNode] = useState(null);         // { index, vi, ph, w }: the section, verse, phrase and word being read (changes re-render the lanes)
  const leftApi = useRef(null), rightApi = useRef(null);
  const model = useRef(null);                     // derived lists for the current node, used per frame
  const atlas = useMemo(() => (books ? buildAtlas(books) : null), [books]);

  useEffect(() => {
    let raf = 0;
    const compute = () => {
      raf = 0;
      const m = mainRef.current; if (!m || !books || !atlas) return;
      const refY = viewH() * 0.45;
      const v = verseAtY(m, refY); const secEl = v?.closest(".section");
      const index = Number(secEl?.dataset.index); if (!Number.isInteger(index)) return;
      const s = sections[index]; if (!s) return;
      // progress within the verse runs from its first line's top to the next verse's first line's top: verses share
      // lines, so their own boxes overlap by a line and a fraction taken from them jumps at every line boundary
      const sr = secEl.getBoundingClientRect();
      const tops = [...secEl.querySelectorAll(".verse")].map((el) => el.getClientRects()[0]?.top ?? Infinity);
      let vi = 0; for (let k = 0; k < tops.length; k++) if (tops[k] <= refY) vi = k;
      vi = Math.min(vi, s.verses.length - 1);
      const vTop = tops[vi] ?? sr.top, vNext = tops[vi + 1] ?? sr.bottom;
      const fracV = clamp01((refY - vTop) / Math.max(1, vNext - vTop)), fracS = clamp01((refY - sr.top) / Math.max(1, sr.height));
      // progress per lane: absolute (index + fraction) within each continuous sequence
      const g = groups[s.gidx];
      const gSecs = g ? g.end - g.start + 1 : 1, gi = g ? index - g.start : 0;
      const bookGroups = groups.filter((x) => x.bookId === s.bookId), gb = Math.max(0, bookGroups.findIndex((x) => x === g));
      const bi = Math.max(0, books.findIndex((b) => b.id === s.bookId));
      const fracG = (gi + fracS) / gSecs, pGroup = s.gidx + fracG, fracB = (gb + fracG) / Math.max(1, bookGroups.length), pBook = bi + fracB;
      const A = atlas, pos = A.at.get(s.verses[vi].ref) ?? 0;
      const [di, divBooks] = (() => { const k = Math.max(0, A.divisions.findIndex((d) => d.books.includes(s.bookId))); return [k, A.divisions[k].books]; })();
      const pDiv = di + (Math.max(0, divBooks.indexOf(s.bookId)) + fracB) / divBooks.length;
      // the text lanes read their place from the verse run: the verse being read plus the fraction read of it
      const [pa, fracPa] = locate(A.passages, pos + fracV, A.total), [ch, fracCh] = locate(A.chapters, pos + fracV, A.total);
      // the verse lane is local to the section; the previous section's tail is prepended for continuity (see lanesFor)
      const prev = sections[index - 1], lead = prev ? prev.verses.length : 0;
      const pV = lead + vi + fracV;
      model.current = { index, vi, left: [pGroup, pBook, pDiv], right: [pV, pa + fracPa, ch + fracCh] };
      setNode((old) => (old && old.index === index && old.vi === vi && old.pa === pa && old.ch === ch ? old : { index, vi, pa, ch }));
      applyTurn();
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(compute); };
    scrollRef.current.onScrollDials = schedule;
    schedule();
    return () => { scrollRef.current.onScrollDials = null; cancelAnimationFrame(raf); };
  }, [sections, books, atlas]); // eslint-disable-line react-hooks/exhaustive-deps

  // the lanes are windows of the continuous sequences; progress is translated into each window
  const lanesFor = (node) => {
    const s = sections[node.index];
    const bi = Math.max(0, (books ?? []).findIndex((b) => b.id === s.bookId));
    const di = Math.max(0, atlas.divisions.findIndex((d) => d.books.includes(s.bookId)));
    const left = [
      { ...windowOf(groups.map((x) => x.name), s.gidx), sep: "  ·  " },
      { ...windowOf((books ?? []).map((b) => b.name), bi), sep: "  ·  " },
      { ...windowOf(atlas.divisions.map((d) => d.name), di), sep: "  ·  " },
    ];
    // previous and next sections' verses around this section's, so the lane runs on across section boundaries
    const around = (sec) => sec ? sec.verses : [];
    const vs = [...around(sections[node.index - 1]), ...s.verses, ...around(sections[node.index + 1])], lead = around(sections[node.index - 1]).length;
    const right = [
      { ...windowOf(vs.map((x) => x.verse), lead + node.vi), sep: "   " },
      { ...windowOf(atlas.passages.map((p) => p.name), node.pa), sep: "  ·  " },
      { ...windowOf(atlas.chapters.map((c) => c.name), node.ch), sep: "  ·  " },
    ];
    return { left, right };
  };
  const lanes = useRef(null);
  if (node && atlas) lanes.current = lanesFor(node);
  const applyTurn = () => {
    const m = model.current, L = lanes.current; if (!m || !L) return;
    leftApi.current?.turn(L.left.map((ln, i) => m.left[i] - ln.base));
    rightApi.current?.turn(L.right.map((ln, i) => m.right[i] - ln.base));
  };
  useLayoutEffect(() => { applyTurn(); });

  if (!node || hidden || !lanes.current || !atlas) return null;
  return (
    <>
      <Dial side="left" lanes={lanes.current.left} api={leftApi} />
      {showRight && <Dial side="right" lanes={lanes.current.right} api={rightApi} />}
    </>
  );
}
