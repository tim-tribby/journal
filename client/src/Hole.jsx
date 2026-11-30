import { useEffect, useState } from "react";
import { Icon } from "./icons.jsx";

// A panel that opens in a cut between two lines of text.

const refLabel = (r) => `${r.book} ${r.chapter}:${r.verse}`;

async function load(panel) {
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`Request failed (${r.status})`); return r.json(); };
  switch (panel.type) {
    case "find": return get(`/api/find?q=${encodeURIComponent(panel.query)}`);
    case "parallels":
      return panel.refs.length === 1 ? get(`/api/parallels/${panel.refs[0]}`) : get(`/api/parallels?refs=${panel.refs.join(",")}`);
    case "notes": {
      const all = await Promise.all(panel.refs.map((r) => get(`/api/notes/${r}`)));
      return { notes: all.flatMap((a) => a.notes.map((n) => ({ ...n, ref: a.ref }))) };
    }
    default: return {};
  }
}

export default function Hole({ panel, onJump, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let live = true;
    setData(null); setError(""); setShowAll(false);
    load(panel).then((d) => live && setData(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [panel]);

  const title = {
    find: `“${panel.query}”`,
    parallels: "Parallels",
    notes: "Notes",
  }[panel.type];

  return (
    <span className="hole" onPointerDown={(e) => e.stopPropagation()}>
      <span className="hole-head">
        <Icon name={panel.type === "find" ? "eye" : panel.type === "notes" ? "book" : "people"} />
        <span className="hole-title">{title}</span>
        {panel.subtitle && <span className="hole-sub">{panel.subtitle}</span>}
        <button className="hole-close" onClick={onClose} aria-label="Close">×</button>
      </span>

      {error && <span className="hole-empty">{error}</span>}
      {!data && !error && <span className="hole-empty">…</span>}

      {data && panel.type === "find" && (
        <>
          <span className="hole-stats">
            {data.total} {data.total === 1 ? "verse" : "verses"}
            {Object.entries(data.byBook).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([b, n]) => <em key={b}>{b} {n}</em>)}
            {Object.keys(data.byBook).length > 8 && <em>+{Object.keys(data.byBook).length - 8} books</em>}
          </span>
          <span className="hole-list">
            {(showAll ? data.hits : data.hits.slice(0, 8)).map((h) => (
              <button key={h.ref} className="hole-item" onClick={() => onJump(h.ref)}>
                <b>{refLabel(h)}</b>
                <i>{h.text}</i>
              </button>
            ))}
          </span>
          {!showAll && data.hits.length > 8 && (
            <button className="hole-more" onClick={() => setShowAll(true)}>Show all {data.hits.length}</button>
          )}
        </>
      )}

      {data && panel.type === "parallels" && (
        <span className="hole-list">
          {data.matches.length === 0 && <span className="hole-empty">Nothing close in the other Gospels.</span>}
          {data.matches.map((m) => (
            <button key={m.ref} className="hole-item" onClick={() => onJump(m.ref)}>
              <b>{refLabel(m)}</b>
              <i>{m.text}</i>
            </button>
          ))}
        </span>
      )}

      {data && panel.type === "notes" && (
        <span className="hole-list">
          {data.notes.length === 0 && (
            <span className="hole-empty">No notes here yet. Notes live in <code>server/data/notes.json</code>.</span>
          )}
          {data.notes.map((n, i) => (
            <span key={i} className="hole-note">
              <b>{n.source}{n.scope === "chapter" ? " · chapter" : ""}</b>
              <i>{n.text}</i>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
