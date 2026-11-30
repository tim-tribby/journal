// Fans out from the left edge: the four books, and the chapters of the
// current one. Tapping anything jumps there.

export default function NavRail({ books, currentBook, currentChapter, onPick, onPickBook, onClose }) {
  const book = books.find((b) => b.id === currentBook) ?? books[0];
  return (
    <div className="navrail" onPointerDown={(e) => e.stopPropagation()}>
      <div className="navrail-books">
        {books.map((b, i) => (
          <button key={b.id} className={`navrail-book ${b.id === book.id ? "current" : ""}`}
            style={{ animationDelay: `${i * 60}ms` }} onClick={() => onPickBook(b.id)}>
            {b.name}
          </button>
        ))}
      </div>
      <div className="navrail-chapters">
        {book.chapters.map((c, i) => (
          <button key={c.chapter} className={`navrail-ch ${c.chapter === currentChapter && book.id === currentBook ? "current" : ""}`}
            style={{ animationDelay: `${120 + i * 18}ms` }} onClick={() => onPick(book.id, c.chapter)}>
            {c.chapter}
          </button>
        ))}
      </div>
      <button className="navrail-close" onClick={onClose} aria-label="Close">×</button>
    </div>
  );
}
