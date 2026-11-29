import { useEffect, useMemo, useRef, useState } from "react";
import { gospels } from "./api.js";
import { Link } from "./App.jsx";

// URL shape: /gospels            -> overview
//            /gospels/john/3     -> chapter
//            /gospels/john/3#16  -> chapter with verse highlighted
//            /gospels/search?q=  -> search
function parse(path) {
  const [, , book, chapter] = path.split(/[?#]/)[0].split("/");
  if (book === "search") return { view: "search" };
  if (book && chapter) return { view: "chapter", book, chapter: Number(chapter) };
  if (book) return { view: "book", book };
  return { view: "home" };
}

export default function Gospels({ path, navigate }) {
  const [books, setBooks] = useState([]);
  const [error, setError] = useState("");
  const route = useMemo(() => parse(path), [path]);

  useEffect(() => {
    gospels.books().then(setBooks).catch((e) => setError(e.message));
  }, []);

  const bookMeta = (id) => books.find((b) => b.id === id);

  return (
    <section className="gospels">
      <header className="masthead">
        <div>
          <h1>The Gospels</h1>
          <p className="tagline">Matthew, Mark, Luke &amp; John · King James Version</p>
        </div>
        <SearchBox navigate={navigate} />
      </header>

      <div className="book-tabs" role="tablist">
        {books.map((b) => (
          <Link
            key={b.id}
            to={`/gospels/${b.id}`}
            navigate={navigate}
            role="tab"
            aria-selected={route.book === b.id}
            className={`book-tab ${route.book === b.id ? "active" : ""}`}
          >
            {b.name}
            <small>{b.chapters} ch</small>
          </Link>
        ))}
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {route.view === "home" && <Home books={books} navigate={navigate} />}
      {route.view === "book" && bookMeta(route.book) && (
        <ChapterGrid book={bookMeta(route.book)} navigate={navigate} />
      )}
      {route.view === "chapter" && (
        <Chapter book={route.book} chapter={route.chapter} navigate={navigate} />
      )}
      {route.view === "search" && <SearchResults navigate={navigate} />}
    </section>
  );
}

function Home({ books, navigate }) {
  const blurbs = {
    matthew: "Written for a Jewish audience; Jesus as the promised Messiah and teacher. Contains the Sermon on the Mount.",
    mark: "The shortest and most fast-paced account; Jesus as the suffering servant, moving urgently toward the cross.",
    luke: "A careful, orderly narrative by a physician; Jesus as the compassionate Savior of all people. Rich in parables.",
    john: "A reflective, theological portrait; Jesus as the eternal Word made flesh. Built around seven signs and the 'I am' sayings.",
  };
  return (
    <div className="book-cards">
      {books.map((b) => (
        <Link key={b.id} to={`/gospels/${b.id}/1`} navigate={navigate} className="book-card">
          <h2>{b.name}</h2>
          <p>{blurbs[b.id]}</p>
          <small>{b.chapters} chapters · {b.verses.toLocaleString()} verses</small>
        </Link>
      ))}
    </div>
  );
}

function ChapterGrid({ book, navigate }) {
  return (
    <div>
      <h2 className="section-title">{book.name}</h2>
      <div className="chapter-grid">
        {Array.from({ length: book.chapters }, (_, i) => i + 1).map((n) => (
          <Link key={n} to={`/gospels/${book.id}/${n}`} navigate={navigate} className="chapter-cell">{n}</Link>
        ))}
      </div>
    </div>
  );
}

function Chapter({ book, chapter, navigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const highlight = Number(window.location.hash.slice(1)) || null;
  const highlightRef = useRef(null);

  useEffect(() => {
    setData(null);
    gospels.chapter(book, chapter).then(setData).catch((e) => setError(e.message));
  }, [book, chapter]);

  useEffect(() => {
    if (data && highlightRef.current) {
      highlightRef.current.scrollIntoView({ block: "center" });
    } else if (data) {
      window.scrollTo({ top: 0 });
    }
  }, [data]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (e.key === "ArrowLeft" && chapter > 1) navigate(`/gospels/${book}/${chapter - 1}`);
      if (e.key === "ArrowRight" && data && chapter < data.chapters) navigate(`/gospels/${book}/${chapter + 1}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [book, chapter, data, navigate]);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p className="empty">Loading…</p>;

  const prev = chapter > 1 ? `/gospels/${book}/${chapter - 1}` : null;
  const next = chapter < data.chapters ? `/gospels/${book}/${chapter + 1}` : null;

  const pager = (
    <div className="pager">
      {prev ? <Link to={prev} navigate={navigate}>← Chapter {chapter - 1}</Link> : <span />}
      <Link to={`/gospels/${book}`} navigate={navigate} className="muted">All chapters</Link>
      {next ? <Link to={next} navigate={navigate}>Chapter {chapter + 1} →</Link> : <span />}
    </div>
  );

  return (
    <article className="chapter">
      <h2 className="chapter-title">
        <span className="chapter-book">{data.book}</span>
        <span className="chapter-num">{chapter}</span>
      </h2>
      {pager}
      <div className="verses">
        {data.verses.map((v) => (
          <p
            key={v.verse}
            id={`v${v.verse}`}
            ref={v.verse === highlight ? highlightRef : null}
            className={`verse ${v.verse === highlight ? "highlight" : ""}`}
          >
            <sup>{v.verse}</sup>{v.text}
          </p>
        ))}
      </div>
      {pager}
      <p className="hint">Tip: use ← and → to move between chapters.</p>
    </article>
  );
}

function SearchBox({ navigate }) {
  const params = new URLSearchParams(window.location.search);
  const [q, setQ] = useState(params.get("q") ?? "");
  return (
    <form
      className="gospel-search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim().length >= 2) navigate(`/gospels/search?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <input
        type="search"
        placeholder="Search the Gospels"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search the Gospels"
      />
    </form>
  );
}

function SearchResults({ navigate }) {
  const q = new URLSearchParams(window.location.search).get("q") ?? "";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setData(null);
    setError("");
    if (q.trim().length < 2) return;
    gospels.search(q).then(setData).catch((e) => setError(e.message));
  }, [q]);

  const mark = (text) => {
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return text;
    return (
      <>
        {text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}
      </>
    );
  };

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p className="empty">Searching…</p>;

  return (
    <div className="results">
      <h2 className="section-title">
        {data.total}{data.truncated ? "+" : ""} {data.total === 1 ? "verse" : "verses"} for “{q}”
      </h2>
      {data.results.length === 0 && <p className="empty">No verses match.</p>}
      {data.results.map((r) => (
        <Link
          key={`${r.bookId}-${r.chapter}-${r.verse}`}
          to={`/gospels/${r.bookId}/${r.chapter}#${r.verse}`}
          navigate={navigate}
          className="result"
        >
          <span className="ref">{r.book} {r.chapter}:{r.verse}</span>
          <span className="result-text">{mark(r.text)}</span>
        </Link>
      ))}
    </div>
  );
}
