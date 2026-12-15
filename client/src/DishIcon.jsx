// A recipe's icon, drawn like an app on a phone's home screen: a rounded square in a bright gradient with the dish on it,
// shaded and glossy. The same shapes draw a quiet version for the page, in lines of the text's colour (mono), so the two can
// cross-fade into each other: `p` is how far the colour has come in (0 = the line drawing, 1 = the full icon).
import { useId } from "react";
// each dish: its ground's two colours and its shapes. A shape is [tag, attrs, mono]: mono "line" draws its outline in the
// text colour, "dot" fills it in the text colour (small details), "skip" leaves it out of the line drawing (shading, gloss)
const DISHES = {
  loaf: { bg: ["#f6b26b", "#d9653b"], shapes: [
    ["rect", { x: 9, y: 42, width: 42, height: 7, rx: 3.5, fill: "#8b5a2b" }, "line"],
    ["path", { d: "M11 40c0-11 8.5-20 19-20s19 9 19 20c0 2-1.5 3-3.5 3h-31c-2 0-3.5-1-3.5-3z", fill: "#b4692c" }, "line"],
    ["path", { d: "M15 34c1.5-7 7.5-11 15-11", fill: "none", stroke: "#e9a967", strokeWidth: 3, strokeLinecap: "round", opacity: 0.7 }, "skip"],
    ["path", { d: "M22 27c4 3 6 8 6 14M30 25c1 5 4 10 9 13", fill: "none", stroke: "#f6d9a6", strokeWidth: 2.6, strokeLinecap: "round" }, "line"],
    ["circle", { cx: 37, cy: 30, r: 1.1, fill: "#fff3dc" }, "dot"], ["circle", { cx: 19, cy: 36, r: 1.1, fill: "#fff3dc" }, "dot"], ["circle", { cx: 41, cy: 36, r: 0.9, fill: "#fff3dc" }, "dot"],
  ] },
  flatbread: { bg: ["#ffd86b", "#e8a21f"], shapes: [
    ["ellipse", { cx: 30, cy: 43, rx: 21, ry: 6.5, fill: "#c98b45" }, "line"],
    ["ellipse", { cx: 30, cy: 37, rx: 21, ry: 6.5, fill: "#e8bd7c" }, "line"],
    ["ellipse", { cx: 30, cy: 31, rx: 21, ry: 6.5, fill: "#f6dcaa" }, "line"],
    ["circle", { cx: 22, cy: 30, r: 2, fill: "#b77a3a" }, "dot"], ["circle", { cx: 33, cy: 28.5, r: 1.6, fill: "#b77a3a" }, "dot"], ["circle", { cx: 38, cy: 32.5, r: 2.2, fill: "#b77a3a" }, "dot"], ["circle", { cx: 28, cy: 33.5, r: 1.3, fill: "#b77a3a" }, "dot"],
    ["path", { d: "M14 30c4-3 10-4.5 16-4.5", fill: "none", stroke: "#fff6e0", strokeWidth: 2, strokeLinecap: "round", opacity: 0.8 }, "skip"],
  ] },
  sodabread: { bg: ["#8fd694", "#3f9a5a"], shapes: [
    ["path", { d: "M10 43c0-12 9-22 20-22s20 10 20 22z", fill: "#a8743f" }, "line"],
    ["path", { d: "M14 37c2-7 8-12 16-12", fill: "none", stroke: "#cf9a5c", strokeWidth: 3, strokeLinecap: "round", opacity: 0.8 }, "skip"],
    ["path", { d: "M30 22v21M14 33h32", fill: "none", stroke: "#5e3a1c", strokeWidth: 3, strokeLinecap: "round" }, "line"],
    ["rect", { x: 8, y: 43, width: 44, height: 5, rx: 2.5, fill: "#2f6e3f" }, "line"],
    ["ellipse", { cx: 21, cy: 29, rx: 1.6, ry: 0.9, fill: "#f5e6c4", transform: "rotate(-30 21 29)" }, "dot"], ["ellipse", { cx: 38, cy: 28, rx: 1.6, ry: 0.9, fill: "#f5e6c4", transform: "rotate(25 38 28)" }, "dot"], ["ellipse", { cx: 37, cy: 39, rx: 1.6, ry: 0.9, fill: "#f5e6c4" }, "dot"], ["ellipse", { cx: 22, cy: 39, rx: 1.6, ry: 0.9, fill: "#f5e6c4", transform: "rotate(15 22 39)" }, "dot"],
  ] },
  vegsoup: { bg: ["#5fd0d4", "#23899a"], shapes: [
    ["path", { d: "M17 11c-2 3 2 4 0 7M25 9c-2 3 2 4 0 7", fill: "none", stroke: "#ffffff", strokeWidth: 2, strokeLinecap: "round", opacity: 0.85 }, "line"],
    ["path", { d: "M8 30h44c0 11-9.5 19-22 19S8 41 8 30z", fill: "#f4f3ee" }, "line"],
    ["path", { d: "M8 30h44c0 3-1 6-2.5 8.5H10.5C9 36 8 33 8 30z", fill: "#dcdbd3", opacity: 0.6 }, "skip"],
    ["ellipse", { cx: 30, cy: 30, rx: 22, ry: 5, fill: "#e8823f" }, "line"],
    ["rect", { x: 19, y: 27.5, width: 4, height: 3, rx: 1, fill: "#f6b33b" }, "dot"], ["circle", { cx: 33, cy: 29.5, r: 1.8, fill: "#6abf4b" }, "dot"], ["rect", { x: 38, y: 28, width: 3.5, height: 3, rx: 1, fill: "#f6b33b" }, "dot"], ["circle", { cx: 27, cy: 31.5, r: 1.5, fill: "#c0392b" }, "dot"],
  ] },
  lentilsoup: { bg: ["#ff8a73", "#c63d3a"], shapes: [
    ["path", { d: "M8 30h44c0 11-9.5 19-22 19S8 41 8 30z", fill: "#2f3a40" }, "line"],
    ["path", { d: "M12 36c4 7 10 10 18 10", fill: "none", stroke: "#4c5a62", strokeWidth: 2.5, strokeLinecap: "round" }, "skip"],
    ["ellipse", { cx: 30, cy: 30, rx: 22, ry: 5, fill: "#f2a24a" }, "line"],
    ["path", { d: "M26 29c2-3 6-3 8 0-2 2-6 2-8 0z", fill: "#4caf50" }, "dot"],
    ["path", { d: "M38 13a8 8 0 0 1 8 8h-8z", fill: "#ffe066", stroke: "#f2c200", strokeWidth: 1 }, "line"],
  ] },
  stew: { bg: ["#b08968", "#6b4a33"], shapes: [
    ["rect", { x: 5, y: 26, width: 6, height: 4, rx: 2, fill: "#1f2a30" }, "line"], ["rect", { x: 49, y: 26, width: 6, height: 4, rx: 2, fill: "#1f2a30" }, "line"],
    ["path", { d: "M10 24h40v16c0 5-4 9-9 9H19c-5 0-9-4-9-9z", fill: "#34444e" }, "line"],
    ["path", { d: "M13 28v11c0 3 2 6 5 6", fill: "none", stroke: "#4f626d", strokeWidth: 2.5, strokeLinecap: "round" }, "skip"],
    ["ellipse", { cx: 30, cy: 24, rx: 20, ry: 4.5, fill: "#c9a46b" }, "line"],
    ["path", { d: "M19 23a4 3 0 0 1 8 0z", fill: "#7a5236" }, "dot"], ["path", { d: "M31 25a4.5 3 0 0 1 9 0z", fill: "#7a5236" }, "dot"], ["circle", { cx: 28, cy: 25, r: 1.2, fill: "#e67e22" }, "dot"],
    ["path", { d: "M24 16c-2-3 2-4 0-7M33 16c-2-3 2-4 0-7", fill: "none", stroke: "#ffffff", strokeWidth: 2, strokeLinecap: "round", opacity: 0.8 }, "line"],
  ] },
  honeycake: { bg: ["#ffc65c", "#e8821e"], shapes: [
    ["rect", { x: 7, y: 45, width: 46, height: 4, rx: 2, fill: "#ffffff", opacity: 0.85 }, "line"],
    ["path", { d: "M12 26h36v19H12z", fill: "#7d4220" }, "line"],
    ["path", { d: "M12 34h36", fill: "none", stroke: "#f2c069", strokeWidth: 2.2 }, "line"],
    ["path", { d: "M12 24c0-2 1-3 3-3h30c2 0 3 1 3 3v3c-2 0-2 4-4.5 4s-2-3-4.5-3-2 6-4.5 6-2-6-4.5-6-2 4-4.5 4-2-4-4.5-4-2 2-4.5 2-3-2-3-2z", fill: "#ffd34d" }, "line"],
    ["path", { d: "M16 23h12", fill: "none", stroke: "#fff6c7", strokeWidth: 2, strokeLinecap: "round" }, "skip"],
  ] },
  bakedapple: { bg: ["#ff9aa2", "#d9485f"], shapes: [
    ["ellipse", { cx: 30, cy: 47, rx: 21, ry: 4, fill: "#fdf0e0" }, "line"],
    ["path", { d: "M30 20c-4-3-14-3-16 8-2 9 5 18 11 18 2 0 3-1 5-1s3 1 5 1c6 0 13-9 11-18-2-11-12-11-16-8z", fill: "#d1342f" }, "line"],
    ["path", { d: "M19 27c1-4 4-6 7-6", fill: "none", stroke: "#ff8a80", strokeWidth: 2.6, strokeLinecap: "round" }, "skip"],
    ["path", { d: "M15 33c5 2 10 2 15 2s10 0 15-2", fill: "none", stroke: "#f7d98f", strokeWidth: 2.4, strokeLinecap: "round" }, "line"],
    ["path", { d: "M30 20c0-4 1-6 3-8", fill: "none", stroke: "#5d3a1a", strokeWidth: 2.4, strokeLinecap: "round" }, "line"],
    ["path", { d: "M33 14c4-3 8-2 9 0-3 3-7 3-9 0z", fill: "#5cb85c" }, "line"],
  ] },
  biscuits: { bg: ["#8cc0ff", "#3d6fd1"], shapes: [
    ["ellipse", { cx: 30, cy: 44, rx: 18, ry: 5, fill: "#a86b32" }, "line"],
    ["ellipse", { cx: 30, cy: 39, rx: 18, ry: 5, fill: "#c98a48" }, "line"],
    ["ellipse", { cx: 30, cy: 33, rx: 18, ry: 5.5, fill: "#e2ad66" }, "line"],
    ["path", { d: "M12 33v6M48 33v6", fill: "none", stroke: "#b77a3a", strokeWidth: 0.1 }, "skip"],
    ["circle", { cx: 23, cy: 32, r: 1.4, fill: "#6d3f1d" }, "dot"], ["circle", { cx: 31, cy: 30.5, r: 1.2, fill: "#6d3f1d" }, "dot"], ["circle", { cx: 37, cy: 34, r: 1.5, fill: "#6d3f1d" }, "dot"], ["circle", { cx: 28, cy: 35, r: 1, fill: "#6d3f1d" }, "dot"],
    ["path", { d: "M16 31c3-2.5 8-3.5 13-3.5", fill: "none", stroke: "#f7d7a4", strokeWidth: 1.8, strokeLinecap: "round" }, "skip"],
    ["path", { d: "M40 12l2 4 4 1-4 1-2 4-2-4-4-1 4-1z", fill: "#ffffff", opacity: 0.9 }, "line"],
  ] },
};
export const hasDish = (id) => !!DISHES[id];

const Shapes = ({ shapes, mono }) => shapes.map(([Tag, a, how], i) => {
  if (!mono) return <Tag key={i} {...a} />;
  if (how === "skip") return null;
  const { fill, stroke, strokeWidth, opacity, ...rest } = a;
  return how === "dot"
    ? <Tag key={i} {...rest} fill="currentColor" />
    : <Tag key={i} {...rest} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />;
});

// the coloured icon as an SVG group on a 60-unit square, for drawing inside another SVG (the strip's tabs) as well as in its own
export function DishGlyph({ id }) {
  const dish = DISHES[id], g = `dish-g-${useId().replace(/:/g, "")}`;
  if (!dish) return null;
  return (
    <g>
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={dish.bg[0]} /><stop offset="1" stopColor={dish.bg[1]} /></linearGradient>
        <linearGradient id={`${g}-gl`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.35" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <rect x="0" y="0" width="60" height="60" rx="14" fill={`url(#${g})`} />
      <Shapes shapes={dish.shapes} />
      <rect x="0" y="0" width="60" height="30" rx="14" fill={`url(#${g}-gl)`} />
      <rect x="0.5" y="0.5" width="59" height="59" rx="13.5" fill="none" stroke="#fff" strokeOpacity="0.25" />
    </g>
  );
}

// p: 0 shows the line drawing, 1 the coloured icon, between them a cross-fade (the colour scaling up a touch as it comes)
export function DishIcon({ id, p = 1, size = 28, className = "" }) {
  const dish = DISHES[id]; if (!dish) return null;
  const colour = p > 0, line = p < 1;
  return (
    <span className={`dish-icon ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      {line && (
        <svg viewBox="0 0 60 60" width={size} height={size} style={{ opacity: 1 - p }}>
          <rect x="1.5" y="1.5" width="57" height="57" rx="14" fill="none" stroke="currentColor" strokeWidth="1.8" opacity="0.55" />
          <Shapes shapes={dish.shapes} mono />
        </svg>
      )}
      {colour && (
        <svg viewBox="0 0 60 60" width={size} height={size} style={{ opacity: p, transform: p < 1 ? `scale(${0.86 + 0.14 * p})` : undefined }}>
          <DishGlyph id={id} />
        </svg>
      )}
    </span>
  );
}
