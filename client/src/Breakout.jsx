import { useLayoutEffect, useRef, useState } from "react";
import { viewH } from "./interaction/dom.js";

// Leftward-drag "breakout" of one section (Scroll on body mode). Driven by a
// continuous stage value s:
//   0→1 the paragraph spreads into verse rows (numbers appear)
//   1→2 each verse spreads into phrase rows (split at punctuation)
//   2→3 each phrase spreads into word tokens
export const B_STAGES = (vw) => [0, Math.round(vw * 0.38), Math.round(vw * 0.68), Math.round(vw * 0.98)];
export function bStageOf(d, vw) {
  const B = B_STAGES(vw);
  for (let k = 0; k < 3; k++) if (d < B[k + 1]) return k + Math.max(0, d - B[k]) / (B[k + 1] - B[k]);
  return 3 + Math.min(0.4, (d - B[3]) / 300);
}
export function bNearest(d, vw) {
  const B = B_STAGES(vw); let best = 0;
  for (let k = 0; k < B.length; k++) if (Math.abs(d - B[k]) < Math.abs(d - B[best])) best = k;
  return best;
}

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t) => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const phrasesOf = (text) => (text.match(/[^.;:!?,]+[.;:!?,]*\s*/g) ?? [text]).map((p) => p.trim()).filter(Boolean);
const tokensOf = (ph) => ph.split(/(\s+)/).filter((t) => t.length);

export default function Breakout({ brk, section, onExit, onScrollBy, onDragX, onDragXEnd, onPickVerse }) {
  const { d, released, scroll = 0, textLeft, textWidth, paraTop, stackBottom = 0, origins = [] } = brk;
  const vw = window.innerWidth, vh = viewH();
  const s = bStageOf(d, vw);
  const t01 = ease(s), t12 = ease(s - 1), t23 = ease(s - 2);
  const stageRef = useRef(null);
  const drag = useRef(null);
  const [lit, setLit] = useState(null);

  // Stage 0→1 is a true move: each verse row is laid out at its final place
  // and translated back to where its text sits in the paragraph, then eased
  // to zero as the drag progresses. Row positions are measured once.
  const colRef = useRef(null);
  const [rowPos, setRowPos] = useState([]);
  const colTop = Math.max(paraTop, stackBottom + 12);
  useLayoutEffect(() => {
    const col = colRef.current; if (!col) return;
    setRowPos([...col.querySelectorAll(".bk-verse")].map((el) => ({ top: el.offsetTop, textLeft: el.querySelector(".bk-text").offsetLeft })));
  }, [section]);
  const rowShift = (vi) => {
    const o = origins[vi], r = rowPos[vi];
    if (!o || !r || s >= 1) return null;
    const k = 1 - ease(s);
    return `translate(${(o.left - (textLeft + r.textLeft)) * k}px, ${(o.top - (colTop + r.top)) * k}px)`;
  };

  // pointer handling after release: horizontal adjusts the stage, vertical scrolls
  const onPointerDown = (e) => {
    if (!released) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, axis: null, v: 0, t: e.timeStamp };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const dr = drag.current; if (!dr || dr.id !== e.pointerId) return;
    const dxT = e.clientX - dr.x0, dyT = e.clientY - dr.y0;
    if (!dr.axis) { if (Math.hypot(dxT, dyT) < 6) return; dr.axis = Math.abs(dxT) > Math.abs(dyT) ? "x" : "y"; }
    const ddx = e.clientX - dr.x, ddy = e.clientY - dr.y;
    if (dr.axis === "y") { const dt = Math.max(1, e.timeStamp - dr.t); dr.v = 0.6 * dr.v + 0.4 * (ddy / dt); dr.t = e.timeStamp; onScrollBy(ddy); }
    else onDragX(ddx);
    dr.x = e.clientX; dr.y = e.clientY;
  };
  const onPointerUp = (e) => {
    const dr = drag.current; if (!dr || dr.id !== e.pointerId) return; drag.current = null;
    if (!dr.axis) return;
    stageRef.current.dataset.dragged = String(performance.now() + 400);
    if (dr.axis === "x") { onDragXEnd(); return; }
    let v = Math.max(-2, Math.min(2, dr.v)), last = performance.now();
    const step = (t) => { const dt = t - last; last = t; onScrollBy(v * dt); v *= Math.pow(0.94, dt / 16.7); if (Math.abs(v) > 0.03) requestAnimationFrame(step); };
    if (Math.abs(v) > 0.1) requestAnimationFrame(step);
  };
  const onClick = (e) => {
    if (performance.now() < Number(stageRef.current.dataset.dragged || 0)) { e.stopPropagation(); e.preventDefault(); return; }
    if (!e.target.closest(".bk-verse")) onExit();
  };

  // layout values that follow the drag
  const verseGap = 22;                           // between verse rows (fixed; the move carries the spread)
  const phraseGap = 10 * t12, phraseIndent = 18 * t12;
  const tokPad = 5 * t23, tokGap = 3 * t23, tokBg = 0.06 * t23;
  const phraseBlock = s > 1.02;                  // phrases become rows once stage 1 is passed
  const tokenBlock = s > 2.02;

  return (
    <div className={`breakout ${released ? "scrollable" : ""}`} ref={stageRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      <div className="bk-bg" style={{ opacity: t01 }} />
      <div className="bk-col" ref={colRef} style={{ left: textLeft, width: textWidth, transform: `translateY(${colTop + scroll}px)` }}>
        {section.heading && <div className="bk-head" style={{ opacity: t01 }}>{section.heading}</div>}
        {section.verses.map((v, vi) => (
          <div key={v.verse} className={`bk-verse ${lit === v.ref ? "lit" : ""}`} style={{ marginTop: vi ? verseGap : 0, transform: rowShift(vi) ?? undefined }}
            onClick={() => onPickVerse(v.ref)} onPointerEnter={() => setLit(v.ref)}>
            <span className="bk-num" style={{ opacity: Math.min(1, t01 * 2) }}>{v.verse}</span>
            <span className="bk-text">
              {phrasesOf(v.text).map((ph, pi) => (
                <span key={pi} className={`bk-phrase ${phraseBlock ? "row" : ""}`}
                  style={phraseBlock ? { marginTop: pi ? phraseGap : 0, paddingLeft: pi ? phraseIndent : 0, borderLeftColor: `rgba(255,233,184,${0.35 * t12})` } : undefined}>
                  {tokenBlock
                    ? tokensOf(ph).map((tk, ti) => /\s+/.test(tk) ? null : (
                        <span key={ti} className="bk-tok" style={{ padding: `0 ${tokPad}px`, margin: `${tokGap}px ${tokGap}px ${tokGap}px 0`, background: `rgba(255,255,255,${tokBg})` }}>{tk}</span>
                      ))
                    : ph}
                  {!phraseBlock && pi < phrasesOf(v.text).length - 1 ? " " : null}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
