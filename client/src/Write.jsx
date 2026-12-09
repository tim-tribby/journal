import { useRef, useState } from "react";

// A blank page to write a journal entry on: the whole screen, the entry's heading as the document draws it (its number and
// its day), the cursor at the top (the caller focuses the area in the tap that opens this, so the keyboard comes up with
// it). There are no buttons: putting the keyboard away ends the entry, and it is written to the journal if anything was.
export default function Write({ areaRef, title, number, onClose, onSave }) {
  const [text, setText] = useState("");
  const [error, setError] = useState(null);
  const done = useRef(false);
  const finish = async () => {
    if (done.current) return; done.current = true;
    if (!text.trim()) return onClose();
    try { await onSave(text); } catch (e) { done.current = false; setError(String(e.message ?? e)); areaRef.current?.focus(); }
  };
  return (
    <div className="write" onPointerDown={(e) => e.stopPropagation()}>
      <div className="section write-head"><div className="group-label titled"><span className="chapter-num">{number}</span>{title}</div></div>
      {error && <div className="write-error">{error}</div>}
      <textarea ref={areaRef} className="write-area" value={text} onChange={(e) => setText(e.target.value)} onBlur={finish} aria-label="New journal entry"
        autoCapitalize="sentences" autoCorrect="on" spellCheck="true" />
    </div>
  );
}
