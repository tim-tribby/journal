import { useEffect, useState } from "react";
import { fetchGospels } from "./api.js";

function splitSections(verses) {
  const sections = [];
  for (const v of verses) {
    if (v.heading || sections.length === 0) sections.push({ heading: v.heading, verses: [] });
    sections[sections.length - 1].verses.push(v);
  }
  return sections;
}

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
      <main>
        {books.map((b) => (
          <section key={b.id} id={b.id} className="book">
            <h1>{b.name}</h1>
            {b.chapters.map((c) => (
              <div key={c.chapter} id={`${b.id}-${c.chapter}`} className="chapter">
                <h2>{c.chapter}</h2>
                {splitSections(c.verses).map((sec, i) => (
                  <div key={i} className="section">
                    {sec.heading && <h3>{sec.heading}</h3>}
                    <p>
                      {sec.verses.map((v) => (
                        <span key={v.verse} className="verse">
                          <sup>{v.verse}</sup>{v.text}{" "}
                        </span>
                      ))}
                    </p>
                  </div>
                ))}
              </div>
            ))}
          </section>
        ))}
      </main>
    </>
  );
}
