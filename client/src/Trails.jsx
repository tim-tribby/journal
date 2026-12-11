import { TRAIL_STYLES, Trail } from "./Trail.jsx";

// The trail's designs, opened from the settings: every design drawn with the
// same two sample paths, one short and one long, a row of names along the top
// to choose by; the chosen one is what the page uses.
const SHORT = [{ key: "lib", label: "Bible" }, { key: "div", label: "Law" }, { key: "book", label: "Genesis" }, { key: "ch", label: "1" }];
const LONG = [{ key: "lib", label: "Recipes" }, { key: "div", label: "Sweets" }, { key: "book", label: "Chocolate Cake" }, { key: "group", label: "Ganache and Glazes" }, { key: "ch", label: "12" }];

export default function Trails({ style = "pills", onStyle, onClose }) {
  return (
    <div className="chests trails" role="dialog" aria-label="Trail designs" onPointerDown={(e) => e.stopPropagation()}>
      <div className="chests-bar">
        <span className="chests-title">Trail designs</span>
        <button type="button" className="chests-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="chests-styles" role="radiogroup" aria-label="Design">
        {TRAIL_STYLES.map((s) => (
          <button type="button" key={s.id} role="radio" aria-checked={style === s.id} className={`chests-style ${style === s.id ? "on" : ""}`} title={s.hint} onClick={() => onStyle?.(s.id)}>{s.name}</button>
        ))}
      </div>
      <div className="trails-list">
        {TRAIL_STYLES.map((s) => (
          <section key={s.id} className={`trails-item ${style === s.id ? "on" : ""}`} onClick={() => onStyle?.(s.id)}>
            <div className="trails-head"><b>{s.name}</b><small>{s.hint}</small></div>
            <div className="trails-stage"><Trail nodes={SHORT} design={s.id} className="demo" /></div>
            <div className="trails-stage"><Trail nodes={LONG} design={s.id} className="demo" /></div>
          </section>
        ))}
      </div>
    </div>
  );
}
