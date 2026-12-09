import { useState } from "react";

// A blank page to write a journal entry on: the whole screen, the cursor at the top (the caller focuses the area in the tap
// that opens this, so the keyboard comes up with it). Done writes it to the journal; Cancel drops it.
export default function Write({ areaRef, title, onClose, onSave }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async () => {
    if (!text.trim()) return onClose();
    setBusy(true); setError(null);
    try { await onSave(text); } catch (e) { setError(String(e.message ?? e)); setBusy(false); }
  };
  return (
    <div className="write" onPointerDown={(e) => e.stopPropagation()}>
      <div className="write-bar">
        <button type="button" className="write-cancel" onClick={onClose}>Cancel</button>
        <span className="write-title">{title}</span>
        <button type="button" className="write-done" disabled={busy} onClick={save}>{busy ? "Saving…" : "Done"}</button>
      </div>
      {error && <div className="write-error">{error}</div>}
      <textarea ref={areaRef} className="write-area" value={text} onChange={(e) => setText(e.target.value)} aria-label="New journal entry"
        autoCapitalize="sentences" autoCorrect="on" spellCheck="true" />
    </div>
  );
}
