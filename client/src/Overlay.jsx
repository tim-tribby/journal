import { forwardRef, useImperativeHandle, useRef, useState } from "react";

// Everything "drawn": live ink, the halo around the focused thing, and marks.
// Lives inside <main> so it moves with the text.

const PAD_X = 4, PAD_Y = 1, R = 7;

// One continuous outline around a stack of line rects (like a text selection),
// with rounded corners. Lines are stretched to meet each other vertically so
// the shape has no gaps between lines.
function outlinePath(rects) {
  if (!rects.length) return "";
  const rs = [...rects].sort((a, b) => a.top - b.top).map((r) => ({
    left: r.left - PAD_X, right: r.left + r.width + PAD_X, top: r.top - PAD_Y, bottom: r.top + r.height + PAD_Y,
  }));
  const n = rs.length;
  const topOf = (i) => (i === 0 ? rs[i].top : (rs[i - 1].bottom + rs[i].top) / 2);
  const botOf = (i) => (i === n - 1 ? rs[i].bottom : (rs[i].bottom + rs[i + 1].top) / 2);
  const pts = [];
  for (let i = 0; i < n; i++) { pts.push([rs[i].right, topOf(i)], [rs[i].right, botOf(i)]); }   // down the right side
  for (let i = n - 1; i >= 0; i--) { pts.push([rs[i].left, botOf(i)], [rs[i].left, topOf(i)]); } // up the left side
  // drop consecutive duplicates / collinear points
  const clean = [];
  for (const q of pts) { const l = clean[clean.length - 1]; if (!l || Math.abs(l[0] - q[0]) > 0.5 || Math.abs(l[1] - q[1]) > 0.5) clean.push(q); }
  const simple = clean.filter((q, i) => {
    const a = clean[(i + clean.length - 1) % clean.length], b = clean[(i + 1) % clean.length];
    return !((Math.abs(a[0] - q[0]) < 0.5 && Math.abs(b[0] - q[0]) < 0.5) || (Math.abs(a[1] - q[1]) < 0.5 && Math.abs(b[1] - q[1]) < 0.5));
  });
  return roundedPolygon(simple, R);
}

function roundedPolygon(pts, radius) {
  const n = pts.length;
  if (n < 3) return "";
  let d = "";
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const v1 = [p0[0] - p1[0], p0[1] - p1[1]], v2 = [p2[0] - p1[0], p2[1] - p1[1]];
    const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const a = [p1[0] + (v1[0] / l1) * r, p1[1] + (v1[1] / l1) * r];
    const b = [p1[0] + (v2[0] / l2) * r, p1[1] + (v2[1] / l2) * r];
    d += (i === 0 ? `M${a[0].toFixed(1)},${a[1].toFixed(1)}` : `L${a[0].toFixed(1)},${a[1].toFixed(1)}`);
    d += ` Q${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)} `;
  }
  return d + "Z";
}

const Overlay = forwardRef(function Overlay({ focusRects = [], focusKey, marks = [], flashes = [] }, ref) {
  const inkRef = useRef(null);
  const [inkState, setInkState] = useState("idle"); // idle | drawing | fading

  useImperativeHandle(ref, () => ({
    ink(points, mainRect) {
      const d = points.map((p, i) => `${i ? "L" : "M"}${(p.x - mainRect.left).toFixed(1)},${(p.y - mainRect.top).toFixed(1)}`).join(" ");
      if (inkRef.current) inkRef.current.setAttribute("d", d);
      setInkState("drawing");
    },
    endInk(kind) {
      if (kind === "tap" || kind === "none") { inkRef.current?.setAttribute("d", ""); setInkState("idle"); return; }
      setInkState("fading");
      setTimeout(() => { inkRef.current?.setAttribute("d", ""); setInkState("idle"); }, 700);
    },
  }));

  return (
    <svg className="overlay" aria-hidden="true">
      <defs>
        <filter id="glow" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      {marks.map((m) =>
        m.rects.map((r, i) => (
          <rect key={`${m.id}-${i}`} className={`mark mark-${m.kind} ${m.fresh ? "fresh" : ""}`}
            x={r.left - 2} y={r.top + r.height * 0.12} width={r.width + 4} height={r.height * 0.8} rx="3"
            style={{ animationDelay: `${i * 90}ms` }} />
        ))
      )}
      {focusRects.length > 0 && (
        <path key={focusKey} className="halo" d={outlinePath(focusRects)} pathLength="1" />
      )}
      {flashes.map((f) => (
        <path key={f.id} className="flash" d={outlinePath(f.rects)} pathLength="1" />
      ))}
      <path ref={inkRef} className={`ink ${inkState}`} filter="url(#glow)" />
    </svg>
  );
});

export default Overlay;
