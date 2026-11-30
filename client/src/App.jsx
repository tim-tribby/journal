import { useEffect, useMemo, useRef, useState } from "react";
import { fetchGospels } from "./api.js";
import { Icon, iconFor } from "./icons.jsx";
import Trackpad from "./Trackpad.jsx";

// Flatten books -> chapters -> headed sections into one list.
function flatten(books) {
  const out = [];
  for (const b of books) {
    b.chapters.forEach((c, ci) => {
      let cur = null;
      c.verses.forEach((v, vi) => {
        if (v.heading || !cur) {
          cur = {
            key: `${b.id}-${c.chapter}-${v.verse}`,
            bookId: b.id, bookName: b.name, chapter: c.chapter,
            firstOfBook: ci === 0 && vi === 0, firstOfChapter: vi === 0,
            heading: v.heading ?? null, verses: [],
          };
          out.push(cur);
        }
        cur.verses.push(v);
      });
    });
  }
  return out;
}

export default function App() {
  const [books, setBooks] = useState(null);
  const [error, setError] = useState("");
  const sections = useMemo(() => (books ? flatten(books) : []), [books]);
  const mainRef = useRef(null);
  const scrollRef = useRef({ y: 0, scrollTo: null });

  useEffect(() => {
    fetchGospels().then(setBooks).catch((e) => setError(e.message));
  }, []);

  // #hash deep links (e.g. #luke or #john-3)
  useEffect(() => {
    if (!books || !window.location.hash) return;
    const el = document.getElementById(window.location.hash.slice(1));
    const main = mainRef.current;
    if (el && main && scrollRef.current.scrollTo) {
      const y = el.getBoundingClientRect().top - main.getBoundingClientRect().top - 24;
      scrollRef.current.scrollTo(y);
    }
  }, [books]);

  // Reload when a new build is deployed and the app returns to the foreground.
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

  if (error) return <p className="status">{error}</p>;
  if (!books) return <p className="status">Loading…</p>;

  return (
    <>
      <div className="statusbar-shield" aria-hidden="true" />
      <main ref={mainRef}>
        {sections.map((s) => (
          <section
            key={s.key}
            className="section"
            id={s.firstOfChapter ? `${s.bookId}-${s.chapter}` : undefined}
          >
            {s.firstOfBook && <h1 id={s.bookId}>{s.bookName}</h1>}
            {s.firstOfChapter && <h2>{s.chapter}</h2>}
            {s.heading && <h3><Icon name={iconFor(s.heading)} />{s.heading}</h3>}
            <p>
              {s.verses.map((v) => (
                <span key={v.verse} className="verse">
                  <sup>{v.verse}</sup>{v.text}{" "}
                </span>
              ))}
            </p>
          </section>
        ))}
      </main>
      <Trackpad mainRef={mainRef} scrollRef={scrollRef} />
    </>
  );
}
