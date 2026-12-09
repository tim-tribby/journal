import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, iconFor, bookIcon } from "./icons.jsx";
import { Shape, bucketOf } from "./Places.jsx";

// Four chests, opened from the settings: one for the last hour, the day, the
// week and everything older, each headed by its shape (the same marks as the
// places rail and the clock). A chest holds a grid of icons, one per chapter
// read or arrived at in that span: the icon of the chapter's first heading
// (or the book's own), nothing else, to remember by or to click through.
// Touching an icon lights it and names it; a tap goes there and closes the chests.

const BUCKETS = [["hour", "The hour"], ["day", "Today"], ["week", "This week"], ["month", "Older"]];

export default function Chests({ places, sections, onGo, onClose }) {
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
    for (const p of [...places].sort((a, b) => b.at - a.at)) { const k = `${p.bookId}-${p.chapter}`; if (seen.has(k) || !iconOf.has(k)) continue; seen.add(k); all.push({ ...p, key: k, icon: iconOf.get(k) }); }
    return BUCKETS.map(([b, name]) => ({ b, name, items: all.filter((p) => bucketOf(p.at, now) === b) }));
  }, [places, iconOf, now]);
  const press = (k) => { clearTimeout(hide.current); setActive(k); };
  const lift = () => { hide.current = setTimeout(() => setActive(null), 1200); };
  return (
    <div className="chests" role="dialog" aria-label="Chests" onPointerDown={(e) => e.stopPropagation()}>
      <div className="chests-bar">
        <span className="chests-title">Chests</span>
        <button type="button" className="chests-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="chests-grid">
        {chests.map(({ b, name, items }) => {
          const lit = items.find((p) => p.key === active);
          return (
            <section key={b} className={`chest ${b}`} aria-label={name}>
              <div className="chest-head"><Shape bucket={b} /><span className="chest-name">{lit ? `${lit.bookName} ${lit.chapter}` : name}</span><i>{items.length || ""}</i></div>
              <div className="chest-icons">
                {items.map((p) => (
                  <button type="button" key={p.key} className={`chest-icon ${active === p.key ? "lit" : ""}`} aria-label={`${p.bookName} ${p.chapter}`}
                    onPointerDown={() => press(p.key)} onPointerUp={lift} onPointerCancel={lift} onClick={() => onGo?.(p)}>
                    <Icon name={p.icon} />
                  </button>
                ))}
                {!items.length && <span className="chest-empty">Nothing here yet</span>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
