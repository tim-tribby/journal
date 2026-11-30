// What can be done with a focused thing. Each action becomes a hint chip.
// Glyphs are keys into icons.jsx.

export function actionsFor(focus) {
  if (!focus) return [];
  switch (focus.kind) {
    case "word":
      return [
        { id: "find", glyph: "eye", label: `Find “${focus.text}”` },
        { id: "highlight", glyph: "lamp", label: "Mark" },
        { id: "parallels", glyph: "people", label: "Parallels" },
        { id: "notes", glyph: "book", label: "Notes" },
      ];
    case "words":
      return [
        { id: "highlight", glyph: "lamp", label: "Mark" },
        { id: "find", glyph: "eye", label: "Find phrase" },
        { id: "copy", glyph: "scroll", label: "Copy" },
        { id: "parallels", glyph: "people", label: "Parallels" },
      ];
    case "verse":
      return [
        { id: "parallels", glyph: "people", label: "Parallels" },
        { id: "notes", glyph: "book", label: "Notes" },
        { id: "highlight", glyph: "lamp", label: "Mark verse" },
        { id: "copy", glyph: "scroll", label: "Copy" },
      ];
    case "mark":
      return [
        { id: "erase", glyph: "eraser", label: focus.count > 1 ? `Erase ${focus.count} marks` : "Erase mark" },
      ];
    case "section":
      return [
        { id: "parallels", glyph: "people", label: "Parallels" },
        { id: "notes", glyph: "book", label: "Notes" },
        { id: "nav", glyph: "door", label: "Go to…" },
        { id: "copy", glyph: "scroll", label: "Copy passage" },
      ];
    default:
      return [];
  }
}
