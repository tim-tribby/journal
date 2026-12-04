import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { verseAtY, viewH } from "./interaction/dom.js";

// Two quarter dials in the bottom corners, a map of what each swipe reveals
// for the passage being read ("the current node": the text at 45% of the
// viewport height).
//   bottom-left  (swipe left → right, the peek): its ancestors
//                sections · groups · books
//   bottom-right (swipe right → left, the breakout): its descendants
//                verse numbers · phrases · words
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

const phrasesOf = (text) => (text.match(/[^.;:!?,]+[.;:!?,]*/g) ?? [text]).map((t) => t.trim()).filter(Boolean);
const wordsOf = (text) => text.split(/\s+/).filter(Boolean);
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
const sectionName = (s) => s.heading ?? (s.num ? `Chapter ${s.num}` : `${s.chapter}:${s.verses[0]?.verse ?? 1}`);

// `showRight`: the breakout (right → left) exists only in "Scroll on body" mode, and the trackpad sits in that corner otherwise.
export default function Dials({ sections, groups, books, mainRef, scrollRef, hidden = false, showRight = true }) {
  const [node, setNode] = useState(null);         // { index, vi, ph, w }: the section, verse, phrase and word being read (changes re-render the lanes)
  const leftApi = useRef(null), rightApi = useRef(null);
  const model = useRef(null);                     // derived lists for the current node, used per frame

  useEffect(() => {
    let raf = 0;
    const compute = () => {
      raf = 0;
      const m = mainRef.current; if (!m || !books) return;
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
      const pSec = index + fracS, fracG = (gi + fracS) / gSecs, pGroup = s.gidx + fracG, pBook = bi + (gb + fracG) / Math.max(1, bookGroups.length);
      const nPh = s.verses.map((x) => phrasesOf(x.text).length), nW = s.verses.map((x) => wordsOf(x.text).length);
      const cum = (arr, k) => arr.slice(0, k).reduce((a, b) => a + b, 0);
      const ph = cum(nPh, vi) + Math.min(nPh[vi] - 1, Math.floor(fracV * nPh[vi])), w = cum(nW, vi) + Math.min(nW[vi] - 1, Math.floor(fracV * nW[vi]));
      // the right lanes are local to the section; the previous section's tail is prepended for continuity (see lanesFor)
      const prev = sections[index - 1], lead = prev ? [prev.verses.length, prev.verses.reduce((a, x) => a + phrasesOf(x.text).length, 0), prev.verses.reduce((a, x) => a + wordsOf(x.text).length, 0)] : [0, 0, 0];
      const pV = lead[0] + vi + fracV, pPh = lead[1] + cum(nPh, vi) + fracV * nPh[vi], pW = lead[2] + cum(nW, vi) + fracV * nW[vi];
      model.current = { index, vi, left: [pSec, pGroup, pBook], right: [pV, pPh, pW] };
      setNode((old) => (old && old.index === index && old.vi === vi && old.ph === ph && old.w === w ? old : { index, vi, ph, w }));
      applyTurn();
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(compute); };
    scrollRef.current.onScrollDials = schedule;
    schedule();
    return () => { scrollRef.current.onScrollDials = null; cancelAnimationFrame(raf); };
  }, [sections, books]); // eslint-disable-line react-hooks/exhaustive-deps

  // the lanes are windows of the continuous sequences; progress is translated into each window
  const lanesFor = (node) => {
    const s = sections[node.index];
    const bi = Math.max(0, (books ?? []).findIndex((b) => b.id === s.bookId));
    const win = windowOf(sections, node.index);
    const left = [
      { ...win, items: win.items.map(sectionName), sep: "  ·  " },
      { ...windowOf(groups.map((x) => x.name), s.gidx), sep: "  ·  " },
      { ...windowOf((books ?? []).map((b) => b.name), bi), sep: "  ·  " },
    ];
    // previous and next sections' items around this section's, so the lanes run on across section boundaries
    const around = (sec) => sec ? sec.verses : [];
    const vs = [...around(sections[node.index - 1]), ...s.verses, ...around(sections[node.index + 1])], lead = around(sections[node.index - 1]).length;
    const phrases = vs.flatMap((x) => phrasesOf(x.text)), words = vs.flatMap((x) => wordsOf(x.text));
    const leadPh = around(sections[node.index - 1]).reduce((a, x) => a + phrasesOf(x.text).length, 0), leadW = around(sections[node.index - 1]).reduce((a, x) => a + wordsOf(x.text).length, 0);
    const right = [
      { ...windowOf(vs.map((x) => x.verse), lead + node.vi), sep: "   " },
      { ...windowOf(phrases, leadPh + node.ph), sep: "  ·  " },
      { ...windowOf(words, leadW + node.w), sep: "  " },
    ];
    return { left, right };
  };
  const lanes = useRef(null);
  if (node) lanes.current = lanesFor(node);
  const applyTurn = () => {
    const m = model.current, L = lanes.current; if (!m || !L) return;
    leftApi.current?.turn(L.left.map((ln, i) => m.left[i] - ln.base));
    rightApi.current?.turn(L.right.map((ln, i) => m.right[i] - ln.base));
  };
  useLayoutEffect(() => { applyTurn(); });

  if (!node || hidden || !lanes.current) return null;
  return (
    <>
      <Dial side="left" lanes={lanes.current.left} api={leftApi} />
      {showRight && <Dial side="right" lanes={lanes.current.right} api={rightApi} />}
    </>
  );
}
