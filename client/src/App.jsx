import { useEffect, useState } from "react";
import { fetchGospels } from "./api.js";
import { Icon, iconFor } from "./icons.jsx";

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

  // Home-screen apps on iOS keep the page alive indefinitely. Whenever the app
  // comes back to the foreground, compare the server's build version with the
  // one we loaded and reload if it changed.
  useEffect(() => {
    let known = null;
    const check = async () => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { version } = await res.json();
        if (known === null) known = version;
        else if (version !== known) window.location.reload();
      } catch {}
    };
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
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
                    {sec.heading && <h3><Icon name={iconFor(sec.heading)} />{sec.heading}</h3>}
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
