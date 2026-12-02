import { useEffect, useState } from "react";

// Facts about a pressed word, shown beneath it while the page is dimmed.
const refLabel = (r) => `${r.book} ${r.chapter}:${r.verse}`;

export default function SpotInfo({ spot, sectionsByRef, onJump, anchorLeft = 0, legend = [] }) {
  const [find, setFind] = useState(null);
  const [notes, setNotes] = useState(null);
  const [parallels, setParallels] = useState(null);
  useEffect(() => {
    let live = true;
    setFind(null); setNotes(null); setParallels(null);
    fetch(`/api/find?q=${encodeURIComponent(spot.word)}`).then((r) => r.json()).then((d) => live && setFind(d)).catch(() => {});
    fetch(`/api/notes/${spot.ref}`).then((r) => r.json()).then((d) => live && setNotes(d.notes)).catch(() => {});
    fetch(`/api/parallels/${spot.ref}`).then((r) => r.json()).then((d) => live && setParallels(d.matches)).catch(() => {});
    return () => { live = false; };
  }, [spot.ref, spot.word]);

  const meta = sectionsByRef(spot.ref);
  const others = (find?.hits ?? []).filter((h) => h.ref !== spot.ref).slice(0, 4);
  const books = Object.entries(find?.byBook ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 6);

  return (
    <div className="spot" style={{ left: anchorLeft + spot.anchor.left, top: spot.anchor.top, width: spot.anchor.width }}>
      <div className="spot-word">{spot.word}</div>
      {meta && <div className="spot-ref">{meta.bookName} {meta.chapter}:{spot.verse}{meta.heading ? ` · ${meta.heading}` : ""}</div>}
      {legend.length > 0 && (
        <div className="spot-legend">
          {legend.map((c) => <span key={c.id} style={{ "--c": c.color }}><i />{c.label}</span>)}
        </div>
      )}
      {find && (
        <div className="spot-block">
          <div className="spot-label">{find.total} {find.total === 1 ? "verse" : "verses"} in the Bible</div>
          <div className="spot-books">{books.map(([b, n]) => <span key={b}><b>{b}</b> {n}</span>)}</div>
        </div>
      )}
      {others.length > 0 && (
        <div className="spot-block">
          <div className="spot-label">Also</div>
          {others.map((h) => (
            <button type="button" key={h.ref} className="spot-item" onClick={() => onJump(h.ref)}>
              <b>{refLabel(h)}</b><i>{h.text}</i>
            </button>
          ))}
        </div>
      )}
      {parallels && parallels.length > 0 && (
        <div className="spot-block">
          <div className="spot-label">Parallels to this verse</div>
          {parallels.slice(0, 3).map((m) => (
            <button type="button" key={m.ref} className="spot-item" onClick={() => onJump(m.ref)}>
              <b>{refLabel(m)}</b><i>{m.text}</i>
            </button>
          ))}
        </div>
      )}
      {notes && notes.length > 0 && (
        <div className="spot-block">
          <div className="spot-label">Notes</div>
          {notes.map((n, i) => <div key={i} className="spot-note">{n.text}</div>)}
        </div>
      )}
    </div>
  );
}
