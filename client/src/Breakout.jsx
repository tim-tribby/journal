import { useLayoutEffect, useRef } from "react";
import { viewH, verseText, rangeFromOffsets } from "./interaction/dom.js";

// Leftward-drag "breakout" of one section (Scroll on body mode).
//   0→1 the paragraph's actual text lines (exact fragments) travel to verse
//       rows and cross-dissolve into them; numbers fade in
//   1→2 each verse spreads into phrase rows
//   2→3 each phrase spreads into word tokens
// React renders the structure; every continuous value during a drag is
// written straight to the DOM by update() (no re-render per move).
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
const tokensOf = (ph) => ph.split(/\s+/).filter(Boolean);

// The paragraph's text as line fragments per verse: [{ vi, text, left, top, width, height }].
// Lines are found by character offsets (binary search on each glyph's top),
// which behaves the same in every browser; caret-from-point does not.
export function lineFragments(pEl) {
  const out = [];
  [...pEl.querySelectorAll(".verse")].forEach((v, vi) => {
    const text = verseText(v), n = text.length;
    if (!n) return;
    const box = (i) => { const r = rangeFromOffsets(v, i, Math.min(n, i + 1)).getClientRects(); return r.length ? r[r.length - 1] : null; };
    let start = 0;
    while (start < n) {
      // skip leading whitespace at a wrap point so each fragment starts on a glyph
      while (start < n && /\s/.test(text[start])) start++;
      if (start >= n) break;
      const b0 = box(start); if (!b0) break;
      const top0 = b0.top;
      // largest i in [start, n-1] whose glyph is still on this line
      let lo = start, hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        const bm = box(mid);
        if (bm && Math.abs(bm.top - top0) < 3) lo = mid; else hi = mid - 1;
      }
      const end = lo + 1;
      const rr = rangeFromOffsets(v, start, end).getBoundingClientRect();
      const frag = text.slice(start, end);
      if (frag.trim()) out.push({ vi, text: frag, left: rr.left, top: rr.top, width: rr.width, height: rr.height });
      start = end;
    }
  });
  return out;
}

function linesFor(frags, vi) { return frags.filter((f) => f.vi === vi).map((f) => f.text.replace(/\s+$/, "")); }

export default function Breakout({ brk, model, section, api, onExit, onScrollBy, onDragX, onDragXEnd, onPickVerse }) {
  const { textLeft, textWidth, paraTop, stackBottom = 0, phraseBlock, tokenBlock } = brk;
  const stageRef = useRef(null), colRef = useRef(null), bgRef = useRef(null), origRef = useRef(null);
  const drag = useRef(null);
  const colTop = Math.max(paraTop, stackBottom + 12);

  // Build origin fragments once, and measure rows once per structure change.
  const geom = useRef({ frags: [], rows: [], lineH: 0, baseOff: 0 });
  useLayoutEffect(() => {
    const layer = origRef.current; if (!layer) return;
    const frags = model.frags ?? [];
    layer.replaceChildren(...frags.map((f) => {
      const s = document.createElement("span");
      s.className = "bk-frag"; s.textContent = f.text;
      s.style.cssText = `left:${f.left}px;top:${f.top}px;height:${f.height}px;line-height:${f.height}px`;
      return s;
    }));
    geom.current.frags = frags;
    // line pitch and the glyph box offset within a line of the row text
    const probe = colRef.current?.querySelector(".bk-text");
    if (probe) {
      const cs = getComputedStyle(probe);
      geom.current.lineH = parseFloat(cs.lineHeight) || 33;
      const r = document.createRange(); const tn = probe.firstChild?.firstChild;
      if (tn && tn.nodeType === 3) { r.setStart(tn, 0); r.setEnd(tn, Math.min(1, tn.length)); const gb = r.getBoundingClientRect(); geom.current.baseOff = gb.top - probe.getBoundingClientRect().top; }
    }
  }, [model]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const col = colRef.current; if (!col) return;
    geom.current.rows = [...col.querySelectorAll(".bk-verse")].map((el) => ({ el, top: el.offsetTop, textLeft: el.querySelector(".bk-text").offsetLeft }));
    update();
  }); // after every structural render

  // ---- the imperative frame: everything that follows the finger ----
  const update = () => {
    const d = model.d, scroll = model.scroll || 0;
    const vw = window.innerWidth, s = bStageOf(d, vw);
    const t01 = clamp01(s), t12 = ease(s - 1), t23 = ease(s - 2), k = 1 - t01;   // the move tracks the finger linearly
    const col = colRef.current, bg = bgRef.current, layer = origRef.current;
    if (!col || !bg || !layer) return;
    bg.style.opacity = String(t01);
    col.style.transform = `translateY(${colTop + scroll}px)`;
    col.style.setProperty("--t12", t12.toFixed(3)); col.style.setProperty("--t23", t23.toFixed(3));
    col.style.setProperty("--t01", t01.toFixed(3));
    layer.style.transform = `translateY(${scroll}px)`;
    layer.style.display = k > 0 ? "" : "none";
    const { frags, rows, lineH, baseOff } = geom.current;
    // Stage 0→1: the moving fragments ARE the text; the rows (built from the
    // same lines) appear only when the move completes, on identical pixels.
    rows.forEach((r) => { r.el.style.opacity = k > 0 ? "0" : "1"; });
    if (k > 0) {
      const nodes = layer.children;
      const lineNo = [];
      frags.forEach((f, i) => {
        const r = rows[f.vi]; if (!r) return;
        const j = (lineNo[f.vi] = (lineNo[f.vi] ?? -1) + 1);
        const rx = textLeft + r.textLeft, ry = colTop + r.top + baseOff + j * lineH;   // glyph-box target in the row
        const n = nodes[i]; if (!n) return;
        n.style.transform = `translate(${(rx - f.left) * t01}px, ${(ry - f.top) * t01}px)`;
      });
    }
  };
  if (api) api.current = { update };

  // ---- pointer handling after release: horizontal adjusts the stage, vertical scrolls ----
  const onPointerDown = (e) => {
    if (!brk.released) return;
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

  return (
    <div className={`breakout ${brk.released ? "scrollable" : ""}`} ref={stageRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      <div className="bk-bg" ref={bgRef} />
      <div className="bk-origins" ref={origRef} />
      <div className="bk-col" ref={colRef} style={{ left: textLeft, width: textWidth }}>
        {section.heading && <div className="bk-head">{section.heading}</div>}
        {section.verses.map((v, vi) => (
          <div key={v.verse} className="bk-verse" style={{ marginTop: vi ? 22 : 0 }} onClick={() => onPickVerse(v.ref)}>
            <span className="bk-num">{v.verse}</span>
            <span className="bk-text">
              {!phraseBlock
                ? linesFor(model.frags ?? [], vi).map((ln, li) => <span key={li}>{li ? <br /> : null}{ln}</span>)
                : phrasesOf(v.text).map((ph, pi) => (
                  <span key={pi} className={`bk-phrase row ${pi ? "later" : ""}`}>
                    {tokenBlock ? tokensOf(ph).map((tk, ti) => <span key={ti} className="bk-tok">{tk}</span>) : ph}
                  </span>
                ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
