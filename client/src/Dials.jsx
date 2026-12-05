import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { verseAtY, viewH } from "./interaction/dom.js";

// A quarter dial in the bottom-right corner, a map of where the passage being
// read ("the current node": the text at 45% of the viewport height) sits:
//                chapters · groups · books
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


// `lanes`: [{ items, cur, sep }] with `cur` the index (within items) of the item being read.
// `api.current.turn(progress)`: progress[i] = cur + fraction read; slides each lane along its path (no React work).
// The text is positioned by its start offset along the path (negative offsets are fine: glyphs before the path's
// start are simply not drawn), so the item being read always sits on the marker whatever the window holds.
// Lengths are measured with a canvas in the same font: glyphs that fall off a path measure wrong on the path
// itself, and hidden SVG text measures unreliably across browsers.
//
// Shape. The dial opens into a strip across the bottom of the screen (tap it) and closes again (pull its top edge
// down). One number `t` runs from 0 (dial) to 1 (strip); every curve is a circle tangent to its strip line at the
// right edge, with radius r / (1 − t)²: at t = 0 that is the ring around the corner, as t grows the ring flattens
// and its left end sweeps out to the left edge, and at t = 1 it is the line. Nothing is a special case: the lanes,
// the band edges, the disc and the marker are all drawn from the same formula, so a drag can hold any `t`.
const laneR = (i) => (BANDS[i][0] + BANDS[i][1]) / 2 - SIZES[i] * 0.36;
const DROP = BANDS[2][0];                                     // the strip has no hub: the inner band edge comes down to the bottom
const RHO_MAX = 40000;                                        // past this the arc is a line to the eye (sag under 1px across a phone)
const PRESS = 0.06;                                           // how much the dial shrinks under the finger
const PULL = 170;                                             // finger travel that closes the strip completely
const ZOOM_PX = 150, ZOOM_MAX = 2.6;                          // finger travel per unit of strip zoom, and the largest strip
const GAP = 10;                                               // extra room between items per unit of zoom (they read as buttons once the strip is enlarged)
const SPREAD = 0.35;                                          // extra height per row per unit of zoom (so a drag along one row is clearly on that row)
const TAP_SLOP = 10;
let ctx = null;
const measurer = (family, size) => { ctx ??= document.createElement("canvas").getContext("2d"); ctx.font = `${size}px ${family}`; return (str) => ctx.measureText(str).width; };
const easeOut = (x) => 1 - Math.pow(1 - x, 3);

// the curve for dial-radius `r` at shape `t` (W: width; R: height; sc: press scale; spread: extra row height in the
// strip, as a fraction): tangent to y = R − s at x = W
function curve(r, t, W, R, sc, spread = 0) {
  const s = (r - DROP * t) * sc * (1 + spread * t), y = R - s;
  const rho = t >= 1 ? Infinity : Math.min(RHO_MAX, s / ((1 - t) * (1 - t)));
  const cx = W, cy = y + rho;
  const P = (a) => (rho === Infinity ? [W + a, y] : [cx + rho * Math.sin(a / rho), cy - rho * Math.cos(a / rho)]);   // point at arc length a clockwise from the tangent point
  // a path running clockwise from arc length −L0 to +L1 (L0 + L1 < the circumference)
  const path = (L0, L1) => {
    if (rho === Infinity) return `M ${W - L0} ${y} L ${W + L1} ${y}`;
    const [x0, y0] = P(-L0), [xm, ym] = P((L1 - L0) / 2), [x1, y1] = P(L1);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${rho.toFixed(2)} ${rho.toFixed(2)} 0 0 1 ${xm.toFixed(2)} ${ym.toFixed(2)} A ${rho.toFixed(2)} ${rho.toFixed(2)} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  return { s, y, rho, P, path, circ: rho === Infinity ? Infinity : 2 * Math.PI * rho };
}

function Dial({ lanes, api, shape, onSeek, onFling, onTap, onLit }) {
  const svgRef = useRef(null), tpRefs = useRef([]), pathRefs = useRef([]), ringRefs = useRef([]);
  const discRef = useRef(null), rimRef = useRef(null), markerRef = useRef(null), stripHitRef = useRef(null), rowHitRefs = useRef([]), rootRef = useRef(null);
  const geom = useRef([]);                                    // per lane: { starts: [arc length to each item], lens, seps }
  const itemRefs = useRef([]);                                // per lane: the items' tspans (the extra gap goes on them as dx)
  const gap = useRef(0);                                      // extra arc length before every item after the first (before scaling)
  const laneArc = useRef([]);                                 // per lane: { L0, d }: path start and marker, as arc lengths before the tangent point
  const last = useRef(null);
  const size = useRef({ W: DIAL_R, R: DIAL_R });
  const drag = useRef(null);

  const axis = useRef(null);                                  // the shared scale of the lanes that move together (see buildAxis)
  const pad = (i) => ((geom.current[i]?.seps[0] ?? 0) + gap.current) / 2;   // the item boundary sits in the middle of the space before the item

  const turn = (progress) => {
    last.current = progress;
    lanes.forEach((ln, i) => {
      const tp = tpRefs.current[i], m = geom.current[i], arc = laneArc.current[i]; if (!tp || !m || !arc) return;
      const p = progress[i] ?? ln.cur;
      tp.setAttribute("startOffset", (arc.L0 - arc.d - arcOf(i, p)).toFixed(2));
    });
  };

  // Lanes marked `axis` share one scale: every item is placed by its position in the verse run, through one
  // function X(pos) common to those lanes, so they all move at the same speed as the page scrolls. X is piecewise
  // linear between the items' starts; its slope on each stretch is raised just enough that every item of every such
  // lane has room for its text (so the chapters get spread out under a long group name, and a group name gets
  // room after it when its chapters need more).
  const buildAxis = () => {
    const G = gap.current, idx = lanes.map((ln, i) => (ln.axis && geom.current[i] ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) { axis.current = null; return; }
    const B = [...new Set(idx.flatMap((i) => [...lanes[i].pos, lanes[i].end]))].sort((x, y) => x - y);
    const n = B.length - 1; if (n < 1) { axis.current = null; return; }
    const L = B.slice(0, n).map((x, j) => B[j + 1] - x), d = L.map(() => 0.5);
    const cons = idx.flatMap((i) => lanes[i].pos.map((s0, k) => {
      const e = lanes[i].pos[k + 1] ?? lanes[i].end, js = [];
      for (let j = 0; j < n; j++) if (B[j] >= s0 && B[j + 1] <= e) js.push(j);
      return { js, need: geom.current[i].lens[k] + (geom.current[i].seps[k] ?? geom.current[i].seps[0] ?? 0) + G };
    }));
    for (let pass = 0; pass < 40; pass++) {
      let changed = false;
      for (const c of cons) {
        if (!c.js.length) continue;
        const sum = c.js.reduce((a, j) => a + d[j] * L[j], 0);
        if (sum < c.need - 0.01) { const f = c.need / sum; for (const j of c.js) d[j] *= f; changed = true; }
      }
      if (!changed) break;
    }
    const cum = [0]; for (let j = 0; j < n; j++) cum.push(cum[j] + d[j] * L[j]);
    const X = (pos) => { if (pos <= B[0]) return cum[0] + d[0] * (pos - B[0]); let j = 0; while (j < n - 1 && B[j + 1] <= pos) j++; return cum[j] + d[j] * (pos - B[j]); };
    const inv = (a) => { let j = 0; while (j < n - 1 && cum[j + 1] <= a) j++; return Math.max(B[0], Math.min(B[n], B[j] + (a - cum[j]) / d[j])); };
    const origin = {}; idx.forEach((i) => { origin[i] = X(lanes[i].pos[0]); });
    axis.current = { X, inv, origin };
    // the items' places along their text (dx takes up whatever room the axis gave beyond the text itself)
    idx.forEach((i) => { const m = geom.current[i]; m.starts = lanes[i].pos.map((ps) => X(ps) - origin[i]); });
  };

  // the reading point's arc length (from the text's start) for lane i at progress p, and the inverse (clamped)
  // p is a verse position on an axis lane, and item index + fraction on the others
  const segs = (i) => {
    const m = geom.current[i], G = gap.current, n = m?.starts.length ?? 0, out = [];
    for (let k = 0; k < n; k++) {
      const pos = m.starts[k] + G * k, sepW = (m.seps[k] ?? m.seps[k - 1] ?? 0) + G;
      out.push({ from: pos - ((m.seps[k - 1] ?? sepW - G) + G) / 2, to: pos + (m.lens[k] ?? 0) + sepW / 2 });
    }
    return out;
  };
  const arcOf = (i, p) => {
    if (lanes[i]?.axis) { const A = axis.current; return A ? A.X(p) - A.origin[i] - pad(i) : 0; }
    const S = segs(i); if (!S.length) return 0; const k = Math.max(0, Math.min(S.length - 1, Math.floor(p))); return S[k].from + (p - k) * (S[k].to - S[k].from);
  };
  const progressAt = (i, arc) => {
    if (lanes[i]?.axis) { const A = axis.current; return A ? A.inv(arc + A.origin[i] + pad(i)) : 0; }
    const S = segs(i); if (!S.length) return 0;
    if (arc <= S[0].from) return 0;
    for (let k = 0; k < S.length; k++) if (arc <= S[k].to) return k + (arc - S[k].from) / (S[k].to - S[k].from);
    return S.length - 1 + 0.999;
  };

  // draw every curve for the current shape, then put the text back on the marker
  const layout = () => {
    const { W, R } = size.current, { t, press, zoom } = shape.current;
    const sc = 1 - PRESS * press * (1 - t), xm = W / 2, sp = SPREAD * (zoom - 1);
    const curveAt = (r) => curve(r, t, W, R, sc, sp);
    // the strip's zoom scales the whole drawing about the marker's foot; it fades out as the strip bends into the dial
    const k = 1 + (zoom - 1) * t, Hs = R * k;
    gap.current = GAP * (zoom - 1) * t;
    buildAxis();
    itemRefs.current.forEach((row, i) => row.forEach((el, j) => {
      if (!el || !j) return;
      const m = geom.current[i];
      const dx = lanes[i]?.axis && m ? m.starts[j] - (m.starts[j - 1] + m.lens[j - 1] + (m.seps[j - 1] ?? 0)) : gap.current;
      el.setAttribute("dx", Math.max(0, dx).toFixed(2));
    }));
    svgRef.current?.style.setProperty("--sep-opacity", String(Math.max(0, 1 - (zoom - 1) * t * 1.6)));   // the dots fade as the gaps open
    if (svgRef.current) { svgRef.current.setAttribute("height", Hs.toFixed(2)); svgRef.current.setAttribute("viewBox", `0 0 ${W} ${Hs.toFixed(2)}`); }
    rootRef.current?.setAttribute("transform", `translate(${xm} ${Hs.toFixed(3)}) scale(${k.toFixed(4)}) translate(${-xm} ${-R})`);
    const marker = (c) => (1 - t) * (Math.PI / 4) * c.s + t * (W - xm);        // arc length from the tangent point back to the marker
    lanes.forEach((_, i) => {
      const c = curveAt(laneR(i)), d = marker(c);
      const L1 = Math.min(W - xm + 600, c.circ * 0.4), L0 = Math.min(d + 1400, c.circ * 0.98 - L1);
      pathRefs.current[i]?.setAttribute("d", c.path(L0, L1));
      laneArc.current[i] = { L0, d };
    });
    BANDS.forEach(([a], i) => { const c = curveAt(a); ringRefs.current[i]?.setAttribute("d", c.path(Math.min(W + 50, c.circ * 0.45), 1)); });
    const rim = curveAt(DIAL_R - 0.5);
    rimRef.current?.setAttribute("d", rim.path(Math.min(W + 50, rim.circ * 0.45), 1));
    // the disc: under the outer curve, down to the bottom, out to the left edge
    const disc = curveAt(DIAL_R);
    const reach = disc.rho === Infinity ? W + 2 : Math.min(disc.rho * Math.acos(Math.max(-1, 1 - disc.s / disc.rho)), disc.rho * Math.asin(Math.min(1, (W + 2) / disc.rho)));
    const [x0, y0] = disc.P(-reach);
    discRef.current?.setAttribute("d", `${disc.path(reach, 0)} L ${W + 2} ${disc.y} L ${W + 2} ${R + 2} L ${x0.toFixed(2)} ${R + 2} Z`);
    markerRef.current?.setAttribute("points", [BANDS[2][0], BANDS[1][0], BANDS[0][0], DIAL_R].map((r) => { const c = curveAt(r); return c.P(-marker(c)).map((v) => v.toFixed(2)).join(","); }).join(" "));
    const row0 = curveAt(BANDS[0][0]);
    stripHitRef.current?.setAttribute("y", (disc.y - 18).toFixed(2)); stripHitRef.current?.setAttribute("height", (row0.y - disc.y + 18).toFixed(2));
    [1, 2].forEach((i) => { const el = rowHitRefs.current[i]; if (!el) return; const a = curveAt(BANDS[i][1]).y, b = curveAt(BANDS[i][0]).y; el.setAttribute("y", a.toFixed(2)); el.setAttribute("height", (b - a).toFixed(2)); });
    // only the shape's own handle takes touches (the rest of the screen scrolls the page as usual); a drag keeps its capture
    if (!drag.current) {
      if (discRef.current) discRef.current.style.pointerEvents = t < 0.5 ? "auto" : "none";
      if (stripHitRef.current) stripHitRef.current.style.pointerEvents = t > 0.5 ? "auto" : "none";
      [1, 2].forEach((i) => { const el = rowHitRefs.current[i]; if (el) el.style.pointerEvents = t >= 1 ? "auto" : "none"; });
    }
    if (svgRef.current) svgRef.current.dataset.t = t.toFixed(3);
    if (last.current) turn(last.current);
  };
  if (api) api.current = { turn };

  useLayoutEffect(() => {
    const family = svgRef.current ? getComputedStyle(svgRef.current).fontFamily : "serif";
    geom.current = lanes.map((ln, i) => {
      const w = measurer(family, SIZES[i]);
      const starts = [], lens = [], seps = []; let arc = 0;
      ln.items.forEach((it, k) => {
        const str = String(it);
        const L = w(str), S = w(ln.sep);
        starts.push(arc); lens.push(L); seps.push(S);
        arc += L + (k < ln.items.length - 1 ? S : 0);
      });
      return { starts, lens, seps };
    });
    layout();
  });   // the parent applies the turn right after (its layout effect runs after this one)

  // the svg spans the screen's width; its coordinates are pixels
  useLayoutEffect(() => {
    const svg = svgRef.current; if (!svg) return;
    const fit = () => { const W = Math.max(DIAL_R, svg.clientWidth || svg.parentElement?.clientWidth || window.innerWidth); size.current = { W, R: DIAL_R }; layout(); };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- shape animation and gestures ----
  const anim = useRef(0);
  const animate = (to, ms) => {
    cancelAnimationFrame(anim.current);
    const from = { ...shape.current }, t0 = performance.now();
    const step = (now) => {
      const x = Math.min(1, (now - t0) / ms), e = easeOut(x);
      shape.current = { ...from, t: from.t + (to.t - from.t) * e, press: from.press + (to.press - from.press) * e };
      layout();
      if (x < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(anim.current), []);
  const down = (e, kind, row = 0) => {
    e.preventDefault();
    cancelAnimationFrame(anim.current);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { kind, row, id: e.pointerId, x: e.clientX, y: e.clientY, t0: shape.current.t, z0: shape.current.zoom, moved: false, vy: 0, ly: e.clientY, lt: performance.now(), lx: e.clientX, vx: 0, ratio: 0 };
    if (kind === "dial") animate({ t: shape.current.t, press: 1 }, 120);
    if (kind === "strip" && row === 0 && shape.current.t >= 1) onLit?.(true);
  };
  const move = (e) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return;
    const dy = e.clientY - g.y, dx = e.clientX - g.x, now = performance.now();
    const stepX = e.clientX - g.lx;
    if (now > g.lt) { g.vy = 0.6 * g.vy + 0.4 * ((e.clientY - g.ly) / (now - g.lt)); g.vx = 0.6 * g.vx + 0.4 * (stepX / (now - g.lt)); g.ly = e.clientY; g.lt = now; }
    g.lx = e.clientX;
    if (!g.moved && Math.hypot(dx, dy) > TAP_SLOP) {
      g.moved = true;
      if (g.kind === "dial") animate({ t: shape.current.t, press: 0 }, 150);
      // on a strip row a sideways drag scrolls that row (and the page with it); up or down resizes the strip
      if (g.kind === "strip" && shape.current.t >= 1 && Math.abs(dx) > Math.abs(dy) && onSeek) { const r = g.row; g.kind = "lane"; g.P = (lanes[r]?.axis ? 0 : lanes[r]?.base ?? 0) + (last.current?.[r] ?? lanes[r]?.cur ?? 0); return; }
    }
    if (g.kind === "lane") {                                   // the text follows the finger: the reading point moves the other way along the lane
      const r = g.row, k = 1 + (shape.current.zoom - 1) * shape.current.t, base = lanes[r]?.axis ? 0 : lanes[r]?.base ?? 0;
      const local = progressAt(r, arcOf(r, g.P - base) - stepX / k);
      g.P = base + local;
      const moved = onSeek(r, g.P);
      if (stepX) g.ratio = 0.5 * g.ratio + 0.5 * Math.abs(moved / (stepX / k));
      return;
    }
    if (g.kind === "strip") {                                  // the top edge follows the finger: up grows the strip, down shrinks it and then bends it back into the dial
      cancelAnimationFrame(anim.current);
      const budget = (g.z0 - 1) * ZOOM_PX;                     // travel that brings the zoom back to 1 before the bend begins
      if (dy <= budget) shape.current = { t: g.t0, press: 0, zoom: Math.min(ZOOM_MAX, g.z0 - dy / ZOOM_PX) };
      else shape.current = { t: clamp01(g.t0 - (dy - budget) / PULL), press: 0, zoom: 1 };
      layout();
    }
  };
  const up = (e, cancelled) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    if (g.row === 0 && g.kind !== "dial") onLit?.(false);
    if (g.kind === "dial") {
      if (!g.moved && !cancelled) animate({ t: 1, press: 0 }, 420); else animate({ t: shape.current.t, press: 0 }, 150);
    } else if (g.kind === "strip" && !g.moved && !cancelled && shape.current.t >= 1 && onTap) {
      // a tap on an item: which item sits under the finger along the row's text
      const r = g.row, m = geom.current[r], tp = tpRefs.current[r], arc = laneArc.current[r], { W } = size.current;
      if (m && tp && arc) {
        const k = shape.current.zoom, xm = W / 2, left = svgRef.current?.getBoundingClientRect().left ?? 0;
        const xb = xm + (e.clientX - left - xm) / k;                                     // in the unscaled drawing
        const a = (arc.L0 - (W - xb)) - parseFloat(tp.getAttribute("startOffset") || "0");   // arc length along the text
        const G = lanes[r]?.axis ? 0 : gap.current; let hit = -1, best = Infinity;
        m.starts.forEach((st, j) => { const s0 = st + G * j, s1 = s0 + m.lens[j]; const dd = a < s0 ? s0 - a : a > s1 ? a - s1 : 0; if (dd < best) { best = dd; hit = j; } });
        if (hit >= 0 && best < 24) onTap(r, lanes[r]?.axis ? lanes[r].pos[hit] : (lanes[r]?.base ?? 0) + hit);
      }
    } else if (g.kind === "lane") {
      // coast on, in page pixels, unless the finger had stopped before lifting
      if (!cancelled && onFling && performance.now() - g.lt < 80) { const k = 1 + (shape.current.zoom - 1) * shape.current.t; onFling(-(g.vx / k) * g.ratio); }
    } else {
      const t = shape.current.t, closing = !cancelled && (t < 0.5 || (g.vy > 0.4 && t < 0.92));
      animate({ t: closing ? 0 : 1, press: 0 }, 160 + 260 * Math.abs((closing ? 0 : 1) - t));
    }
  };
  const handlers = (kind, row = 0) => ({ onPointerDown: (e) => down(e, kind, row), onPointerMove: move, onPointerUp: (e) => up(e, false), onPointerCancel: (e) => up(e, true) });

  const spans = (ln, i) => { itemRefs.current[i] = []; return ln.items.map((it, k) => (
    <tspan key={k}>
      <tspan ref={(el) => { itemRefs.current[i][k] = el; }} className={k === ln.cur ? "cur" : undefined}>{String(it)}</tspan>
      {k < ln.items.length - 1 && <tspan className="sep">{ln.sep}</tspan>}
    </tspan>
  )); };
  const id = "dial";
  return (
    <svg ref={svgRef} className="dial" height={DIAL_R} viewBox={`0 0 ${DIAL_R} ${DIAL_R}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>{BANDS.map((_, i) => <path key={i} id={`${id}-p${i}`} ref={(el) => { pathRefs.current[i] = el; }} />)}</defs>
      <g ref={rootRef}>
      <path ref={discRef} className="dial-disc" {...handlers("dial")} />
      {BANDS.map((_, i) => <path key={i} ref={(el) => { ringRefs.current[i] = el; }} className="dial-ring" />)}
      <path ref={rimRef} className="dial-rim" />
      <polyline ref={markerRef} className="dial-marker" fill="none" />
      {lanes.map((ln, i) => (
        <text key={i} className="dial-text" fontSize={SIZES[i]} fill={COLORS[i]}>
          <textPath ref={(el) => { tpRefs.current[i] = el; }} href={`#${id}-p${i}`}>{spans(ln, i)}</textPath>
        </text>
      ))}
      <rect ref={stripHitRef} className="dial-strip-hit" x="-2000" width="6000" height="48" {...handlers("strip", 0)} />
      {[1, 2].map((i) => <rect key={i} ref={(el) => { rowHitRefs.current[i] = el; }} className="dial-strip-hit" x="-2000" width="6000" height="34" {...handlers("strip", i)} />)}
      </g>
    </svg>
  );
}

// a window of a sequence around index k: { items, cur (k within the window), base (absolute index of items[0]) }
const windowOf = (all, k) => { const base = Math.max(0, k - WIN_BEFORE); return { items: all.slice(base, Math.min(all.length, k + WIN_AFTER + 1)), cur: k - base, base }; };
// The whole Bible as one run of verses, with the starts of its chapters, headed passages and divisions
// (book groups) as positions in that run, so those lanes are continuous whatever the section mode.
function buildAtlas(books) {
  const at = new Map(), refs = [];                 // "book-chapter-verse" ↔ position in the run
  const chapters = [], passages = [], divisions = [];
  let n = 0;
  for (const b of books) {
    const dname = b.division?.name ?? "Other", last = divisions[divisions.length - 1];
    if (!last || last.name !== dname) divisions.push({ name: dname, start: n, books: [b.id] }); else last.books.push(b.id);
    for (const c of b.chapters) {
      chapters.push({ name: String(c.chapter), start: n });
      c.verses.forEach((v, vi) => {
        if (v.heading || (passages.length === 0) || (c === b.chapters[0] && vi === 0)) passages.push({ name: v.heading ?? `${b.name} ${c.chapter}`, start: n });
        refs.push(`${b.id}-${c.chapter}-${v.verse}`); at.set(`${b.id}-${c.chapter}-${v.verse}`, n++);
      });
    }
  }
  return { at, refs, chapters, passages, divisions, total: n };
}
// index of the last run whose start ≤ pos, and the position's fraction of that run
const locate = (runs, pos, total) => {
  let lo = 0, hi = runs.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (runs[mid].start <= pos) lo = mid; else hi = mid - 1; }
  const start = runs[lo].start, end = runs[lo + 1]?.start ?? total;
  return [lo, (pos - start) / Math.max(1, end - start)];
};

// `showRight`: the breakout (right → left) exists only in "Scroll on body" mode, and the trackpad sits in that corner otherwise.
// `lockLanes`: the chapter and group lanes share one scale and move together (off: each lane moves at its own pace)
export default function Dials({ sections, groups, books, mainRef, scrollRef, hidden = false, showRight = true, lockLanes = false }) {
  const lock = useRef(lockLanes); lock.current = lockLanes;
  const [node, setNode] = useState(null);         // { index, vi, ch }: the section, verse and chapter being read (changes re-render the lanes)
  const rightApi = useRef(null);
  const shape = useRef({ t: 0, press: 0, zoom: 1 }); // t: 0 = dial in the corner, 1 = strip across the bottom; zoom: the strip's size (kept while the dial is hidden)
  const model = useRef(null);                     // derived lists for the current node, used per frame
  const litOn = useRef(false), litFading = useRef(false), litRefresh = useRef(null);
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
      // the chapter lane reads its place from the verse run: the verse being read plus the fraction read of it
      const pos = atlas.at.get(s.verses[vi].ref) ?? 0;
      const [ch, fracCh] = locate(atlas.chapters, pos + fracV, atlas.total);
      const posV = pos + fracV;                                 // locked: the chapter and group lanes share one scale, in verses
      model.current = { index, vi, right: lock.current ? [posV, posV, pBook] : [ch + fracCh, pGroup, pBook] };
      setNode((old) => (old && old.index === index && old.ch === ch ? old : { index, vi, ch }));
      applyTurn();
      if (litOn.current) litRefresh.current?.();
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
    const gStart = (g) => (g ? atlas.at.get(sections[g.start].verses[0].ref) ?? atlas.total : atlas.total);
    const wc = windowOf(atlas.chapters.map((c) => c.name), node.ch), wg = windowOf(groups.map((x) => x.name), s.gidx);
    const right = lockLanes ? [
      { ...wc, sep: " ", axis: true, pos: atlas.chapters.slice(wc.base, wc.base + wc.items.length).map((c) => c.start), end: atlas.chapters[wc.base + wc.items.length]?.start ?? atlas.total },
      { ...wg, sep: "\u2009·\u2009", axis: true, pos: groups.slice(wg.base, wg.base + wg.items.length).map(gStart), end: gStart(groups[wg.base + wg.items.length]) },
      { ...windowOf((books ?? []).map((b) => b.name), bi), sep: "\u2009·\u2009" },
    ] : [
      { ...wc, sep: " " },
      { ...wg, sep: "\u2009·\u2009" },
      { ...windowOf((books ?? []).map((b) => b.name), bi), sep: "\u2009·\u2009" },
    ];
    return { right };
  };
  const lanes = useRef(null);
  if (node && atlas) lanes.current = lanesFor(node);
  // scroll the page so that lane `i`'s progress P (item index + fraction) is at the reading point; returns the pixels moved
  const glide = useRef(0);
  const scrollSo = (yAtRef) => {
    const before = scrollRef.current.y, target = before + yAtRef - viewH() * 0.45;
    if (!animated.current) { scrollRef.current.scrollTo(target); return scrollRef.current.y - before; }
    // a tap glides there
    cancelAnimationFrame(glide.current); scrollRef.current.stop?.();
    const t0 = performance.now(), ms = 420;
    const step = (now) => { const x = Math.min(1, (now - t0) / ms); scrollRef.current.scrollTo(before + (target - before) * easeOut(x)); if (x < 1) glide.current = requestAnimationFrame(step); };
    glide.current = requestAnimationFrame(step);
    return target - before;
  };
  const animated = useRef(false);
  // the chapter and verse numbers in the text light up while the chapter row is held, and fade back a moment after.
  // Only the sections on screen are lit (the class goes on them, not on the page: there are tens of thousands of
  // verse numbers, and starting a transition on every one of them freezes the page); the set follows the scroll.
  const litTimer = useRef(0), litSet = useRef(new Set());
  const refreshLit = () => {
    const m = mainRef.current; if (!m || !litOn.current) return;
    const vh = viewH(), lo = -vh * 0.5, hi = vh * 1.5, want = new Set();
    const mid = verseAtY(m, vh * 0.45)?.closest(".section"); if (!mid) return;
    const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > lo && r.top < hi; };
    for (let el = mid; el && (el === mid || inView(el)); el = el.previousElementSibling) if (el.classList.contains("section")) want.add(el);
    for (let el = mid.nextElementSibling; el && inView(el); el = el.nextElementSibling) if (el.classList.contains("section")) want.add(el);
    for (const el of litSet.current) if (!want.has(el)) el.classList.remove("lit-chapters");
    for (const el of want) el.classList.add("lit-chapters");
    litSet.current = want;
  };
  // after release the light stays on while the page is still moving (a glide to a tapped chapter, a fling), following
  // it to wherever it lands, and goes out half a second after the last movement
  const litOff = () => { for (const el of litSet.current) el.classList.remove("lit-chapters"); litSet.current = new Set(); litOn.current = false; litFading.current = false; };
  const armOff = () => { clearTimeout(litTimer.current); litTimer.current = setTimeout(litOff, 500); };
  const lit = (on) => {
    clearTimeout(litTimer.current);
    litOn.current = true;
    if (on) { litFading.current = false; refreshLit(); } else { litFading.current = true; armOff(); }
  };
  litRefresh.current = () => { refreshLit(); if (litFading.current) armOff(); };
  const tap = (lane, index) => { animated.current = true; try { seek(lane, index); } finally { animated.current = false; } };   // the start of the item
  const seekSection = (index, fracS) => {                      // the inverse of compute's fracS
    const el = mainRef.current?.querySelector(`.section[data-index="${index}"]`); if (!el) return 0;
    const r = el.getBoundingClientRect(); return scrollSo(r.top + clamp01(fracS) * r.height);
  };
  const seekGroup = (P) => {
    const gi = Math.max(0, Math.min(groups.length - 1, Math.floor(P))), g = groups[gi], n = g.end - g.start + 1, u = (P - gi) * n;
    return seekSection(g.start + Math.min(n - 1, Math.floor(u)), u - Math.floor(u));
  };
  const seek = (lane, P) => {                                  // P: item index + fraction; a verse position for the chapter and group lanes when locked
    if (!scrollRef.current.scrollTo) return 0;
    if (lane === 1 && !lock.current) return seekGroup(P);
    if (lane === 2) {
      const bi = Math.max(0, Math.min(books.length - 1, Math.floor(P))), bg = groups.map((g, i) => [g, i]).filter(([g]) => g.bookId === books[bi].id);
      if (!bg.length) return 0;
      const u = (P - bi) * bg.length, j = Math.min(bg.length - 1, Math.floor(u));
      return seekGroup(bg[j][1] + (u - Math.floor(u)));
    }
    const A = atlas; if (!A) return 0;
    let posP = P;
    if (!lock.current) { const ch = Math.max(0, Math.min(A.chapters.length - 1, Math.floor(P))), start = A.chapters[ch].start, end = A.chapters[ch + 1]?.start ?? A.total; posP = start + (P - ch) * (end - start); }
    const pos = Math.max(0, Math.min(A.total - 0.001, posP)), vi = Math.floor(pos), fv = pos - vi;
    const el = document.getElementById(`v-${A.refs[vi]}`); if (!el) return 0;
    const top = el.getClientRects()[0]?.top ?? el.getBoundingClientRect().top;
    const nextEl = document.getElementById(`v-${A.refs[vi + 1]}`), sameSection = nextEl && nextEl.closest(".section") === el.closest(".section");
    const next = sameSection ? (nextEl.getClientRects()[0]?.top ?? top) : el.closest(".section").getBoundingClientRect().bottom;
    return scrollSo(top + fv * (next - top));
  };
  const fling = (v) => { if (Number.isFinite(v)) scrollRef.current.fling?.(v); };
  const applyTurn = () => {
    const m = model.current, L = lanes.current; if (!m || !L) return;
    rightApi.current?.turn(L.right.map((ln, i) => m.right[i] - (ln.axis ? 0 : ln.base)));
  };
  useLayoutEffect(() => { applyTurn(); });

  if (!node || hidden || !lanes.current || !atlas) return null;
  return showRight ? <Dial lanes={lanes.current.right} api={rightApi} shape={shape} onSeek={seek} onFling={fling} onTap={tap} onLit={lit} /> : null;
}
