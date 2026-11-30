import { forwardRef, useImperativeHandle, useRef, useState } from "react";

// Everything "drawn": live ink, the halo around the focused thing, and marks.
// Lives inside <main> so it moves with the text.

const R = 6;
function roundedPath(r) {
  const x = r.left - 3, y = r.top - 1, w = r.width + 6, h = r.height + 2, rr = Math.min(R, h / 2);
  return `M${x + rr},${y} h${w - 2 * rr} a${rr},${rr} 0 0 1 ${rr},${rr} v${h - 2 * rr} a${rr},${rr} 0 0 1 -${rr},${rr} h-${w - 2 * rr} a${rr},${rr} 0 0 1 -${rr},-${rr} v-${h - 2 * rr} a${rr},${rr} 0 0 1 ${rr},-${rr} z`;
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
      {focusRects.map((r, i) => (
        <path key={`${focusKey}-${i}`} className="halo" d={roundedPath(r)} pathLength="1"
          style={{ animationDelay: `${i * 120}ms` }} filter="url(#glow)" />
      ))}
      {flashes.map((f) =>
        f.rects.map((r, i) => <path key={`${f.id}-${i}`} className="flash" d={roundedPath(r)} pathLength="1" />)
      )}
      <path ref={inkRef} className={`ink ${inkState}`} filter="url(#glow)" />
    </svg>
  );
});

export default Overlay;
