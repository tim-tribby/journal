import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { viewH, verseText, rangeFromOffsets } from "./interaction/dom.js";

// Leftward-drag "breakout" of one section (Scroll on body mode).
// Three static layouts are rendered once (verse lines, phrase rows, word
// tokens). Every stage change is a *move*: pieces of real text travel from
// their place in one layout to their place in the next, and the layouts
// themselves are only shown at rest. Nothing reflows under the finger.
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

// phrases of a verse with their offsets: [{ text, start, end }]
function phrasesOf(text) {
  const out = []; const re = /[^.;:!?,]+[.;:!?,]*\s*/g; let m;
  while ((m = re.exec(text))) {
    const raw = m[0]; const lead = raw.length - raw.trimStart().length; const t = raw.trim();
    if (t) out.push({ text: t, start: m.index + lead, end: m.index + lead + t.length });
  }
  return out.length ? out : [{ text, start: 0, end: text.length }];
}
// words of a phrase with offsets within the phrase
function wordsOf(ph) {
  const out = []; const re = /\S+/g; let m;
  while ((m = re.exec(ph))) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

// The paragraph's text as line fragments per verse, by character offsets.
export function lineFragments(pEl) {
  const out = [];
  [...pEl.querySelectorAll(".verse")].forEach((v, vi) => {
    const text = verseText(v), n = text.length;
    if (!n) return;
    const box = (i) => { const r = rangeFromOffsets(v, i, Math.min(n, i + 1)).getClientRects(); return r.length ? r[r.length - 1] : null; };
    let start = 0;
    while (start < n) {
      while (start < n && /\s/.test(text[start])) start++;
      if (start >= n) break;
      const b0 = box(start); if (!b0) break;
      let lo = start, hi = n - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; const bm = box(mid); if (bm && Math.abs(bm.top - b0.top) < 3) lo = mid; else hi = mid - 1; }
      const end = lo + 1;
      const rr = rangeFromOffsets(v, start, end).getBoundingClientRect();
      const frag = text.slice(start, end);
      if (frag.trim()) out.push({ vi, text: frag, start, end: start + frag.replace(/\s+$/, "").length, left: rr.left, top: rr.top, width: rr.width, height: rr.height });
      start = end;
    }
  });
  return out;
}

// Text nodes of a lines-row (one per fragment, trailing whitespace trimmed).
const lineNodes = (textEl) => { const out = []; const w = document.createTreeWalker(textEl, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) out.push(n); return out; };
// Glyph rect of verse offsets [a,b) restricted to one line node (reliable: no <br> crossing).
function rectInNode(node, nodeStart, a, b) {
  const s = Math.max(0, a - nodeStart), e = Math.min(node.data.length, b - nodeStart);
  if (e <= s) return null;
  const r = document.createRange(); r.setStart(node, s); r.setEnd(node, e);
  const rs = [...r.getClientRects()].filter((x) => x.width > 0.5);
  if (!rs.length) return null;
  const left = Math.min(...rs.map((x) => x.left)), right = Math.max(...rs.map((x) => x.right));
  return { left, width: right - left, height: rs[0].height, text: node.data.slice(s, e) };
}
const lineRects = (range) => {
  const out = [];
  for (const r of range.getClientRects()) {
    if (r.width < 1) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.top - r.top) < 3) { const right = Math.max(last.left + last.width, r.left + r.width); last.left = Math.min(last.left, r.left); last.width = right - last.left; }
    else out.push({ left: r.left, top: r.top, width: r.width, height: r.height });
  }
  return out;
};
const textAt = (range) => range.toString();

// Module-level so React keeps the column DOM across Breakout re-renders (an inline component type would remount it,
// detaching the rows measured in phase 1).
function Rows({ kind, colRef, section, byVerse, textLeft, textWidth, onPickVerse }) {
  return (
    <div className={`bk-col ${kind}`} ref={colRef} style={{ left: textLeft, width: textWidth }}>
      {section.heading && <div className="bk-head">{section.heading}</div>}
      {section.verses.map((v, vi) => (
        <div key={v.verse} className="bk-verse" style={{ marginTop: vi ? 22 : 0 }} onClick={() => onPickVerse(v.ref)}>
          <span className="bk-num">{v.verse}</span>
          <span className="bk-text">
            {kind === "lines"
              ? byVerse[vi].map((f, li) => <span key={li}>{li ? <br /> : null}{f.text.replace(/\s+$/, "")}</span>)
              : phrasesOf(v.text).map((ph, pi) => (
                <span key={pi} className={`bk-phrase row ${pi ? "later" : ""}`}>
                  {kind === "tokens" ? wordsOf(ph.text).map((wd, wi) => <span key={wi} className="bk-tok">{wd.text}</span>) : ph.text}
                </span>
              ))}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function Breakout({ brk, model, section, api, onExit, onScrollBy, onDragX, onDragXEnd, onPickVerse }) {
  const { textLeft, textWidth, paraTop, anchorX, anchorY, stackBottom = 0 } = brk;
  const stageRef = useRef(null), bgRef = useRef(null), origRef = useRef(null), piecesRef = useRef(null);
  const linesRef = useRef(null), phrasesRef = useRef(null), tokensRef = useRef(null);
  const drag = useRef(null);
  // the column's top is chosen so the line under the finger does not move vertically (set in phase 1)
  const colTopRef = useRef(Math.max(paraTop, stackBottom + 12));
  const anchorRef = useRef({ x: anchorX, y: anchorY });   // the finger: the text under it keeps its screen y through every stage
  const geom = useRef(null);
  const [full, setFull] = useState(false);          // phase 2: phrase + token layouts (not needed for the first frames)
  useEffect(() => { const id = requestAnimationFrame(() => setFull(true)); return () => cancelAnimationFrame(id); }, []);
  const frags = model.frags ?? [];
  const byVerse = section.verses.map((_, vi) => frags.filter((f) => f.vi === vi));

  // ---- phase 1: measure the lines layout (stage 0→1) ----
  useLayoutEffect(() => {
    const lines = linesRef.current, orig = origRef.current;
    if (!lines || !orig) return;
    const cs = getComputedStyle(lines.querySelector(".bk-text") || lines);
    const lineH = parseFloat(cs.lineHeight) || 30;
    // origin fragments (stage 0→1)
    orig.replaceChildren(...frags.map((f) => { const s = document.createElement("span"); s.className = "bk-frag"; s.textContent = f.text; s.style.cssText = `left:${f.left}px;top:${f.top}px;height:${f.height}px;line-height:${f.height}px`; return s; }));
    const rowsL = [...lines.querySelectorAll(".bk-verse")].map((el) => ({ el, top: el.offsetTop, textLeft: el.querySelector(".bk-text").offsetLeft }));
    // verse numbers shown in the document travel too (from the paragraph to the row margin)
    // measure everything first, then append: a write between reads forces a layout per verse
    const numPieces = [];
    if (model.pEl) {
      const numsL0 = [...lines.querySelectorAll(".bk-num")];
      const offL0 = lines.getBoundingClientRect().top;
      const glyph = (el) => { const tn = el.firstChild; if (!tn || tn.nodeType !== 3) return el.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(tn); return rg.getBoundingClientRect(); };
      const measured = [];
      [...model.pEl.querySelectorAll(".verse")].forEach((v, vi) => {
        const sup = v.querySelector(":scope > sup"); const to = numsL0[vi]; if (!sup || !to) return;
        measured.push({ text: sup.textContent, r: glyph(sup), tr: glyph(to) });   // glyph boxes, not element boxes
      });
      for (const { text, r, tr } of measured) {
        const sp = document.createElement("span"); sp.className = "bk-frag bk-fragnum"; sp.textContent = text;
        sp.style.cssText = `left:${r.left}px;top:${r.top}px`;
        numPieces.push({ el: sp, from: { left: r.left, top: r.top }, to: { left: tr.left, topRel: tr.top - offL0 } });
      }
      orig.append(...numPieces.map((n) => n.el));
    }
    // glyph-box offset within a line
    let baseOff = 0; { const tn = lines.querySelector(".bk-text")?.firstChild?.firstChild; if (tn?.nodeType === 3) { const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, 1); baseOff = r.getBoundingClientRect().top - lines.querySelector(".bk-text").getBoundingClientRect().top; } }
    // anchor: the fragment under the finger keeps its screen y when it becomes a row line
    const anchorY0 = anchorRef.current.y;
    if (anchorY0 != null && frags.length) {
      let best = null, bestD = Infinity, lineNo = [];
      frags.forEach((f) => {
        const j = (lineNo[f.vi] = (lineNo[f.vi] ?? -1) + 1);
        const dy = anchorY0 < f.top ? f.top - anchorY0 : anchorY0 > f.top + f.height ? anchorY0 - f.top - f.height : 0;
        if (dy < bestD && rowsL[f.vi]) { bestD = dy; best = { f, j }; }
      });
      if (best) colTopRef.current = best.f.top - (rowsL[best.f.vi].top + baseOff + best.j * lineH);
    }
    geom.current = { rowsL, lineH, baseOff, A: [], B: [], N: [], nA: 0, numPieces, offP: null, offT: null, lastT12: 0, lastT23: 0 };
    update();
    if (model.pEl) model.pEl.style.visibility = "hidden";   // same paint as the overlay: no gap. visibility, not opacity: opacity makes a stacking context and re-prepaints the whole document (~20ms)
  }, [model]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- phase 2: measure phrase + token layouts (stages 1→2, 2→3) ----
  useLayoutEffect(() => {
    const lines = linesRef.current, phrases = phrasesRef.current, tokens = tokensRef.current, pl = piecesRef.current, g = geom.current;
    if (!full || !lines || !phrases || !tokens || !pl || !g) return;
    const { rowsL, lineH, baseOff } = g;
    for (const c of [lines, phrases, tokens]) c.style.display = "";   // resting layouts may be display:none mid-move; measure them laid out (update() below restores)
    const A = [], B = [];
    const colOff = (col) => col.getBoundingClientRect().top;        // the columns are translated to colTop; measure in their own frame
    const offL = colOff(lines), offP = colOff(phrases), offT = colOff(tokens);
    section.verses.forEach((v, vi) => {
      const rowL = rowsL[vi]?.el; if (!rowL) return;
      const textL = rowL.querySelector(".bk-text");
      const phEls = [...phrases.querySelectorAll(".bk-verse")][vi]?.querySelectorAll(".bk-phrase") ?? [];
      const tkRows = [...tokens.querySelectorAll(".bk-verse")][vi]?.querySelectorAll(".bk-phrase") ?? [];
      phrasesOf(v.text).forEach((ph, pi) => {
        const phEl = phEls[pi]; if (!phEl) return;
        const toRects = lineRects((() => { const r = document.createRange(); r.selectNodeContents(phEl); return r; })());
        if (!toRects.length) return;
        // one piece per line the phrase touches, measured within that line's own node
        const nodes = lineNodes(textL);
        let j = 0;
        byVerse[vi].forEach((f, li) => {
          const node = nodes[li]; if (!node) return;
          const a = Math.max(ph.start, f.start), b = Math.min(ph.end, f.start + node.data.length);
          if (b <= a) return;
          const rr = rectInNode(node, f.start, a, b); if (!rr || !rr.text.trim()) return;
          const fromTop = rowsL[vi].top + baseOff + li * lineH;                       // line top in the column's frame
          // destination: where this exact text sits inside the phrase row
          const tn = phEl.firstChild; let toRect = null;
          if (tn && tn.nodeType === 3) {
            const pa = Math.max(0, a - ph.start), pb = Math.min(tn.length, pa + rr.text.length);
            const r = document.createRange(); r.setStart(tn, pa); r.setEnd(tn, pb);
            const rs = [...r.getClientRects()].filter((x) => x.width > 0.5); if (rs.length) toRect = rs[0];
          }
          const to = toRect ?? toRects[Math.min(j, toRects.length - 1)];
          A.push({ text: rr.text, w: rr.width, from: { left: rr.left, top: fromTop, h: rr.height }, to: { left: to.left, top: to.top - offP } });
          j++;
        });
        // pieces B: words, phrase row → tokens
        const tkEls = tkRows[pi]?.querySelectorAll(".bk-tok") ?? [];
        const tn = phEl.firstChild;
        wordsOf(ph.text).forEach((wd, wi) => {
          const tk = tkEls[wi]; if (!tk || !tn || tn.nodeType !== 3) return;
          const r = document.createRange(); r.setStart(tn, Math.min(tn.length, wd.start)); r.setEnd(tn, Math.min(tn.length, wd.end));
          const fr = r.getBoundingClientRect(); const tr = (() => { const rr = document.createRange(); rr.selectNodeContents(tk); return rr.getBoundingClientRect(); })();
          B.push({ text: wd.text, w: fr.width, from: { left: fr.left, top: fr.top - offP, h: fr.height }, to: { left: tr.left, top: tr.top - offT } });
        });
      });
    });
    const mk = (p) => { const s = document.createElement("span"); s.className = "bk-piece"; s.textContent = p.text; s.style.cssText = `left:${p.from.left}px;top:0px;height:${p.from.h}px;line-height:${p.from.h}px`; return s; };
    pl.replaceChildren(...A.map(mk), ...B.map(mk));
    // numbers travel too: from lines-row to phrase-row to token-row
    const numsL = [...lines.querySelectorAll(".bk-num")], numsP = [...phrases.querySelectorAll(".bk-num")], numsT = [...tokens.querySelectorAll(".bk-num")];
    const N = numsL.map((el, i) => ({ text: el.textContent, l: el.getBoundingClientRect().top - offL, p: numsP[i]?.getBoundingClientRect().top - offP, t: numsT[i]?.getBoundingClientRect().top - offT, left: el.getBoundingClientRect().left }));
    const numLayer = document.createElement("div"); numLayer.className = "bk-numlayer";
    numLayer.replaceChildren(...N.map((n) => { const s = document.createElement("span"); s.className = "bk-num bk-numpiece"; s.textContent = n.text; s.style.cssText = `left:${n.left}px;top:0px`; return s; }));
    pl.appendChild(numLayer);
    geom.current = { ...g, A, B, N, nA: A.length };
    update();
  }, [full, model]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the imperative frame ----
  const update = () => {
    const g = geom.current; if (!g) return;
    const d = model.d, scroll = model.scroll || 0, vw = window.innerWidth, s = bStageOf(d, vw);
    const t01 = clamp01(s), t12 = clamp01(s - 1), t23 = clamp01(s - 2);
    const bg = bgRef.current, orig = origRef.current, pl = piecesRef.current, L = linesRef.current, P = phrasesRef.current, T = tokensRef.current;
    const colTop = colTopRef.current;
    bg.style.opacity = String(t01);
    const ready = g.N.length > 0 || g.A.length > 0;      // phase 2 measured
    const inMove01 = t01 < 1, inMove12 = ready && t01 >= 1 && t12 > 0 && t12 < 1, inMove23 = ready && t12 >= 1 && t23 > 0 && t23 < 1;
    // per-stage column offsets, chosen as a move begins so the piece under the finger does not move vertically.
    // a move entered from its resting side may re-anchor (the destination layout is not on screen yet); re-entered from
    // the far side it keeps the offset the resting layout is already shown at
    const { x: ax, y: ay } = anchorRef.current;
    // the piece under the finger: first by line (vertical distance outside the piece), then by horizontal distance
    const pick = (list, fromTop) => {
      let best = null, bd = Infinity;
      for (const p of list) {
        const top = fromTop(p), h = p.from.h || 0, w = p.w || 0;
        const dy = ay < top ? top - ay : ay > top + h ? ay - top - h : 0;
        const dx = ax == null ? 0 : ax < p.from.left ? p.from.left - ax : ax > p.from.left + w ? ax - p.from.left - w : 0;
        const dd = dy * 1000 + dx; if (dd < bd) { bd = dd; best = p; }
      }
      return best;
    };
    if (inMove12 && (g.offP == null || g.lastT12 <= 0)) {
      const p = ay == null ? null : pick(g.A, (p) => colTop + scroll + p.from.top);
      g.offP = p ? p.from.top - p.to.top : 0;
    }
    if (inMove23 && (g.offT == null || g.lastT23 <= 0)) {
      const offP = g.offP ?? 0;
      const p = ay == null ? null : pick(g.B, (p) => colTop + offP + scroll + p.from.top);
      g.offT = p ? p.from.top + offP - p.to.top : 0;
    }
    g.lastT12 = t12; g.lastT23 = t23;
    const offP = g.offP ?? 0, offT = g.offT ?? 0;
    L.style.transform = `translateY(${colTop + scroll}px)`;
    if (P) P.style.transform = `translateY(${colTop + offP + scroll}px)`;
    if (T) T.style.transform = `translateY(${colTop + offT + scroll}px)`;
    orig.style.transform = `translateY(${scroll}px)`; pl.style.transform = `translateY(${colTop + scroll}px)`;
    // resting layouts are display:none unless shown (no layers / paint for columns nobody sees)
    L.style.display = (t01 >= 1 && (t12 <= 0 || !ready)) ? "" : "none";
    if (P) P.style.display = (ready && t12 >= 1 && t23 <= 0) ? "" : "none";
    if (T) T.style.display = (ready && t23 >= 1) ? "" : "none";
    orig.style.display = inMove01 ? "" : "none";
    pl.style.display = (inMove12 || inMove23) ? "" : "none";
    L.style.setProperty("--t01", t01.toFixed(3));
    if (inMove01) {
      const nodes = orig.children, lineNo = [];
      frags.forEach((f, i) => {
        const r = g.rowsL[f.vi]; if (!r) return;
        const j = (lineNo[f.vi] = (lineNo[f.vi] ?? -1) + 1);
        const rx = textLeft + r.textLeft, ry = colTop + r.top + g.baseOff + j * g.lineH;
        nodes[i].style.transform = `translate(${(rx - f.left) * t01}px, ${(ry - f.top) * t01}px)`;
      });
      for (const np of g.numPieces) np.el.style.transform = `translate(${(np.to.left - np.from.left) * t01}px, ${(colTop + np.to.topRel - np.from.top) * t01}px)`;
    }
    // when the document shows numbers they never fade: they arrive by moving
    L.classList.toggle("has-nums", g.numPieces.length > 0);
    if (inMove12 || inMove23) {
      const t = inMove12 ? t12 : t23, list = inMove12 ? g.A : g.B, base = inMove12 ? 0 : g.nA;
      const fromOff = inMove12 ? 0 : offP, toOff = inMove12 ? offP : offT;   // pieces live in the lines column's frame
      const nodes = pl.children;
      for (let i = 0; i < g.A.length + g.B.length; i++) nodes[i].style.display = (i >= base && i < base + list.length) ? "" : "none";
      list.forEach((p, i) => { const n = nodes[base + i]; const f = p.from.top + fromOff, to = p.to.top + toOff; n.style.transform = `translate(${(p.to.left - p.from.left) * t}px, ${f + (to - f) * t}px)`; });
      const nums = pl.querySelector(".bk-numlayer").children;
      g.N.forEach((nn, i) => { const from = (inMove12 ? nn.l : nn.p) + fromOff, to = (inMove12 ? nn.p : nn.t) + toOff; nums[i].style.transform = `translateY(${from + (to - from) * t}px)`; });
    }
  };
  if (api) api.current = { update, pointer: (pt) => { if (pt) anchorRef.current = { x: pt.x, y: pt.y }; } };

  // ---- pointer handling after release ----
  const onPointerDown = (e) => {
    if (!brk.released) return;
    anchorRef.current = { x: e.clientX, y: e.clientY };
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, axis: null, v: 0, t: e.timeStamp };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const dr = drag.current; if (!dr || dr.id !== e.pointerId) return;
    const dxT = e.clientX - dr.x0, dyT = e.clientY - dr.y0;
    if (!dr.axis) { if (Math.hypot(dxT, dyT) < 6) return; dr.axis = Math.abs(dxT) > Math.abs(dyT) ? "x" : "y"; }
    const ddx = e.clientX - dr.x, ddy = e.clientY - dr.y;
    if (dr.axis === "y") { const dt = Math.max(1, e.timeStamp - dr.t); dr.v = 0.6 * dr.v + 0.4 * (ddy / dt); dr.t = e.timeStamp; onScrollBy(ddy); }
    else { anchorRef.current = { x: e.clientX, y: e.clientY }; onDragX(ddx); }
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

  const rowProps = { section, byVerse, textLeft, textWidth, onPickVerse };
  return (
    <div className={`breakout ${brk.released ? "scrollable" : ""} ${section.library !== "bible" ? "no-nums" : ""}`} ref={stageRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      <div className="bk-bg" ref={bgRef} />
      <div className="bk-origins" ref={origRef} />
      <Rows kind="lines" colRef={linesRef} {...rowProps} />
      {full && <Rows kind="phrases" colRef={phrasesRef} {...rowProps} />}
      {full && <Rows kind="tokens" colRef={tokensRef} {...rowProps} />}
      <div className="bk-pieces" ref={piecesRef} />
    </div>
  );
}
