import { useEffect, useState } from "react";
import { fetchGospels } from "./api.js";

export default function App() {
  const [books, setBooks] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchGospels().then(setBooks).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (books && window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    }
  }, [books]);

  if (error) return <p className="status">{error}</p>;
  if (!books) return <p className="status">Loading…</p>;

  return (
    <>
      <nav className="bar">
        {books.map((b) => (
          <a key={b.id} href={`#${b.id}`}>{b.name}</a>
        ))}
      </nav>
      <main>
        {books.map((b) => (
          <section key={b.id} id={b.id} className="book">
            <h1>{b.name}</h1>
            {b.chapters.map((c) => (
              <div key={c.chapter} id={`${b.id}-${c.chapter}`} className="chapter">
                <h2>{c.chapter}</h2>
                <p>
                  {c.verses.map((v) => (
                    <span key={v.verse} className="verse">
                      <sup>{v.verse}</sup>{v.text}{" "}
                    </span>
                  ))}
                </p>
              </div>
            ))}
          </section>
        ))}
      </main>
    </>
  );
}
