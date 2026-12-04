import { useEffect, useState } from "react";
import { verseAtY, viewH } from "./interaction/dom.js";

// Two quarter dials in the bottom corners, a map of what each swipe reveals
// for the passage being read ("the current node": the section at 45% of the
// viewport height).
//   bottom-left  (swipe left → right, the peek): its ancestors
//                group · book · division
//   bottom-right (swipe right → left, the breakout): its descendants
//                verses (numbered text) · phrases · words
// Each level is written along an arc. The closest relative sits on the outer
// edge of the dial and the furthest toward the centre. Text that does not fit
// an arc is cut off at the arc's end.

export const DIAL_R = 168;
const BANDS = [[134, DIAL_R], [100, 134], [66, 100]];          // outer → inner
const SIZES = [11.5, 11, 10.5];
const COLORS = ["#e2e2e2", "#b9bebf", "#8f9596"];

const phrasesOf = (text) => (text.match(/[^.;:!?,]+[.;:!?,]*/g) ?? [text]).map((t) => t.trim()).filter(Boolean);

// arcs run clockwise so the glyphs face outward from the corner
const arcLeft = (r) => `M 0 ${DIAL_R - r} A ${r} ${r} 0 0 1 ${r} ${DIAL_R}`;                 // corner (0, R): top → right
const arcRight = (r) => `M ${DIAL_R - r} ${DIAL_R} A ${r} ${r} 0 0 1 ${DIAL_R} ${DIAL_R - r}`; // corner (R, R): left → top

function Dial({ side, levels, labels }) {
  const arc = side === "left" ? arcLeft : arcRight;
  const cx = side === "left" ? 0 : DIAL_R, cy = DIAL_R;
  const id = `dial-${side}`;
  return (
    <svg className={`dial dial-${side}`} width={DIAL_R} height={DIAL_R} viewBox={`0 0 ${DIAL_R} ${DIAL_R}`} aria-hidden="true">
      <defs>
        {BANDS.map(([a, b], i) => <path key={i} id={`${id}-p${i}`} d={arc((a + b) / 2 - SIZES[i] * 0.36)} />)}
      </defs>
      <circle cx={cx} cy={cy} r={DIAL_R} className="dial-disc" />
      {BANDS.map(([a], i) => <path key={i} d={arc(a)} className="dial-ring" />)}
      <path d={arc(DIAL_R - 0.5)} className="dial-rim" />
      {levels.map((text, i) => (
        <text key={i} className="dial-text" fontSize={SIZES[i]} fill={COLORS[i]}>
          <textPath href={`#${id}-p${i}`} startOffset="6">{labels?.[i] ? <tspan className="dial-label">{labels[i]} </tspan> : null}{Array.isArray(text) ? text.map((t, k) => t.num != null ? <tspan key={k}><tspan className="dial-vnum">{t.num}</tspan>{t.text} </tspan> : t) : text}</textPath>
        </text>
      ))}
    </svg>
  );
}

// `showRight`: the breakout (right → left) exists only in "Scroll on body" mode, and the trackpad sits in that corner otherwise.
export default function Dials({ sections, groups, mainRef, scrollRef, hidden = false, showRight = true }) {
  const [index, setIndex] = useState(null);
  useEffect(() => {
    let raf = 0;
    const compute = () => {
      raf = 0;
      const m = mainRef.current; if (!m) return;
      const v = verseAtY(m, viewH() * 0.45);
      const i = Number(v?.closest(".section")?.dataset.index);
      if (Number.isInteger(i)) setIndex((old) => (old === i ? old : i));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(compute); };
    scrollRef.current.onScrollDials = schedule;
    schedule();
    return () => { scrollRef.current.onScrollDials = null; cancelAnimationFrame(raf); };
  }, [sections]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = index != null ? sections[index] : null;
  if (!s || hidden) return null;
  const g = groups[s.gidx];
  const ancestors = [g?.name ?? s.groupName ?? "", s.bookName, g?.division?.name ?? "Other"];
  const verses = s.verses.map((v) => ({ num: v.verse, text: v.text }));   // the verses themselves, each led by its number
  const phrases = s.verses.flatMap((v) => phrasesOf(v.text)).join("  ·  ");
  const words = s.verses.map((v) => v.text).join(" ").split(/\s+/).join(" ");
  return (
    <>
      <Dial side="left" levels={ancestors} />
      {showRight && <Dial side="right" levels={[verses, phrases, words]} />}
    </>
  );
}
