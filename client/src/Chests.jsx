import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, iconFor, bookIcon } from "./icons.jsx";
import { Shape, bucketOf } from "./Places.jsx";

// Four chests, opened from the settings: one for the last hour, the day, the
// week and everything older, each headed by its shape (the same marks as the
// places rail and the clock). A chest holds a grid of icons, one per chapter
// read or arrived at in that span: the icon of the chapter's first heading
// (or the book's own), nothing else, to remember by or to click through.
// Touching an icon lights it and names it; a tap goes there and closes the chests.
// A row of styles along the top tries the view in several designs (settings → chestsStyle).

const BUCKETS = [["hour", "The hour"], ["day", "Today"], ["week", "This week"], ["month", "Older"]];
export const CHEST_STYLES = [
  { id: "cards", name: "Cards", hint: "Four dark cards, two by two." },
  { id: "drawers", name: "Drawers", hint: "Four drawers stacked, a row of icons in each." },
  { id: "rings", name: "Rings", hint: "Icons around a ring, the shape at its heart." },
  { id: "chests", name: "Chests", hint: "Wooden chests with lids, the shape as the lock plate." },
  { id: "mosaic", name: "Mosaic", hint: "Coloured tiles in a run, headed by the shapes only." },
  { id: "columns", name: "Columns", hint: "Four columns like the places rail, the shape at the foot." },
  { id: "paper", name: "Paper", hint: "Cream paper and ink." },
  { id: "pinned", name: "Pinned", hint: "Rounded rectangles in one column, the shape pinned at the top centre of each." },
];
const TILE = ["#857866", "#6b7e78", "#86707a", "#6d7585", "#a8b5a0", "#788590", "#8e8577", "#7b7489", "#6e8177", "#8a7a6d"];
const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

export default function Chests({ places, sections, style = "cards", onStyle, onGo, onClose }) {
  const [now] = useState(Date.now());
  const [active, setActive] = useState(null);
  const hide = useRef(0);
  useEffect(() => () => clearTimeout(hide.current), []);
  // the chapters' icons: the first heading of each chapter, from the sections
  const iconOf = useMemo(() => {
    const m = new Map();
    for (const s of sections) { const k = `${s.bookId}-${s.chapter}`; if (!m.has(k)) m.set(k, s.heading ? iconFor(s.heading) : s.groupName && s.firstOfGroup ? iconFor(s.groupName) : bookIcon(s.bookId)); }
    return m;
  }, [sections]);
  // every place once, newest first, in its chest
  const chests = useMemo(() => {
    const seen = new Set(), all = [];
    for (const p of [...places].sort((a, b) => b.at - a.at)) { const k = `${p.bookId}-${p.chapter}`; if (seen.has(k) || !iconOf.has(k)) continue; seen.add(k); all.push({ ...p, key: k, icon: iconOf.get(k), tile: TILE[hash(p.bookId) % TILE.length] }); }
    return BUCKETS.map(([b, name]) => ({ b, name, items: all.filter((p) => bucketOf(p.at, now) === b) }));
  }, [places, iconOf, now]);
  const press = (k) => { clearTimeout(hide.current); setActive(k); };
  const lift = () => { hide.current = setTimeout(() => setActive(null), 1200); };
  const ring = style === "rings";
  const radius = (n) => Math.max(75, Math.round((n * 44) / (2 * Math.PI)));   // a ring widens with its count so the icons keep clear of each other
  const wide = ring && chests.some((c) => radius(c.items.length) > 80);     // rings too wide for two abreast go one under another
  return (
    <div className={`chests style-${style} ${wide ? "wide" : ""}`} role="dialog" aria-label="Chests" onPointerDown={(e) => e.stopPropagation()}>
      <div className="chests-bar">
        <span className="chests-title">Chests</span>
        <button type="button" className="chests-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="chests-styles" role="radiogroup" aria-label="Style">
        {CHEST_STYLES.map((s) => (
          <button type="button" key={s.id} role="radio" aria-checked={style === s.id} className={`chests-style ${style === s.id ? "on" : ""}`} title={s.hint} onClick={() => onStyle?.(s.id)}>{s.name}</button>
        ))}
      </div>
      <div className="chests-grid">
        {chests.map(({ b, name, items }) => {
          const lit = items.find((p) => p.key === active);
          const n = items.length;
          return (
            <section key={b} className={`chest ${b}`} aria-label={name}>
              <div className="chest-head"><Shape bucket={b} /><span className="chest-name">{lit ? `${lit.bookName} ${lit.chapter}` : name}</span><i>{n || ""}</i></div>
              <div className="chest-icons" style={ring ? { "--r": `${radius(n)}px` } : undefined}>
                {items.map((p, i) => (
                  <button type="button" key={p.key} className={`chest-icon ${active === p.key ? "lit" : ""}`} aria-label={`${p.bookName} ${p.chapter}`}
                    style={ring ? { "--a": `${(360 * i) / Math.max(n, 1)}deg` } : { "--tile": p.tile }}
                    onPointerDown={() => press(p.key)} onPointerUp={lift} onPointerCancel={lift} onClick={() => onGo?.(p)}>
                    <Icon name={p.icon} />
                  </button>
                ))}
                {!n && <span className="chest-empty">Nothing here yet</span>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
