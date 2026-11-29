import { useEffect, useMemo, useRef, useState } from "react";
import { fetchGospels } from "./api.js";
import { Icon, iconFor } from "./icons.jsx";

// Flatten books -> chapters -> headed sections into one list so that "the next
// section" is simply index + 1, even across chapter and book boundaries.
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

const ARM = 12;          // px of horizontal motion before a swipe is recognised
const TRAVEL = 120;      // px of finger movement for the gesture to reach 100%
const SHIFT = 40;        // px the content actually slides; the rest is fade
const COMMIT = 0.6;      // progress needed on release to complete
const DURATION = 220;    // ms for the settle animation

export default function App() {
  const [books, setBooks] = useState(null);
  const [error, setError] = useState("");
  // hidden[index] = verse offset from which the section's verses are hidden
  const [hidden, setHidden] = useState({});
  // live gesture needing a render: { index, cut, mode: "hide" | "restore" }
  const [gesture, setGesture] = useState(null);

  const sections = useMemo(() => (books ? flatten(books) : []), [books]);
  const sectionEls = useRef([]);
  const tailEl = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    fetchGospels().then(setBooks).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (books && window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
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

  // ---- gesture handling -------------------------------------------------

  // Map finger distance to 0..1 progress, then to a small slide plus a fade.
  const progress = (dx, mode) => Math.min(1, Math.max(0, (mode === "hide" ? dx : -dx) / TRAVEL));

  const setTransforms = (dx, animate) => {
    const d = drag.current;
    if (!d) return;
    const tail = tailEl.current;
    const next = sectionEls.current[d.index + 1];
    const tailH = d.tailH;
    const t = animate ? `transform ${DURATION}ms ease-out, opacity ${DURATION}ms ease-out, height ${DURATION}ms ease-out` : "none";
    const p = progress(dx, d.mode);
    // q = how "gone" the tail is: 0 fully present, 1 fully dismissed.
    const q = d.mode === "hide" ? p : 1 - p;
    // Phase 1 (q 0 -> FADE_END): tail slides a little and fades out.
    // Phase 2 (FADE_END -> 1): tail's space collapses; next section slides in.
    const FADE_END = 0.55;
    const fade = Math.min(1, q / FADE_END);
    const collapse = Math.max(0, (q - FADE_END) / (1 - FADE_END));
    if (tail) {
      tail.style.transition = t;
      tail.style.transform = `translateX(${fade * SHIFT}px)`;
      tail.style.opacity = String(1 - fade);
      tail.style.height = `${tailH * (1 - collapse)}px`;
    }
    if (next) {
      next.style.transition = t;
      next.style.transform = `translateX(${(collapse - 1) * SHIFT}px)`;
      next.style.opacity = String(0.3 + 0.7 * collapse);
    }
  };

  const clearTransforms = (index) => {
    const tail = tailEl.current;
    const next = sectionEls.current[index + 1];
    for (const el of [tail, next]) {
      if (!el) continue;
      el.style.transition = ""; el.style.transform = ""; el.style.opacity = ""; el.style.height = "";
    }
  };

  const onPointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const sectionEl = e.target.closest("[data-index]");
    if (!sectionEl) return;
    const index = Number(sectionEl.dataset.index);
    const verseEl = e.target.closest(".verse");
    const headingEl = e.target.closest(".section-head");
    let mode = null, cut = null, target = index;
    if (verseEl) {
      mode = "hide"; cut = Number(verseEl.dataset.offset);
    } else if (headingEl && hidden[index - 1] != null) {
      mode = "restore"; target = index - 1; cut = hidden[index - 1];
    }
    if (mode === null) return;
    drag.current = { pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, armed: false, dead: false, mode, index: target, cut, tailH: 0 };
  };

  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.dead || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.armed) {
      if (Math.abs(dy) > ARM && Math.abs(dy) > Math.abs(dx)) { d.dead = true; return; }
      const wantDir = d.mode === "hide" ? dx > ARM : dx < -ARM;
      if (!wantDir) return;
      d.armed = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setGesture({ index: d.index, cut: d.cut, mode: d.mode });
      return; // transforms start on the next move, once the tail exists
    }
    if (!d.tailH && tailEl.current) d.tailH = tailEl.current.scrollHeight;
    setTransforms(dx, false);
  };

  const finish = (e) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (!d.armed) return;
    const dx = e.clientX - d.x0;
    const commit = progress(dx, d.mode) >= COMMIT;
    const index = d.index;
    if (commit) {
      setTransforms(d.mode === "hide" ? TRAVEL : -TRAVEL, true);
      setTimeout(() => {
        clearTransforms(index);
        setHidden((h) => {
          const n = { ...h };
          if (d.mode === "hide") n[index] = Math.min(d.cut, h[index] ?? Infinity);
          else delete n[index];
          return n;
        });
        setGesture(null);
      }, DURATION);
    } else {
      setTransforms(0, true);
      setTimeout(() => { clearTransforms(index); setGesture(null); }, DURATION);
    }
  };

  if (error) return <p className="status">{error}</p>;
  if (!books) return <p className="status">Loading…</p>;

  return (
    <main
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
    >
      {sections.map((s, i) => {
        const g = gesture && gesture.index === i ? gesture : null;
        const hiddenFrom = hidden[i];
        // Where the paragraph splits into head and tail for this render.
        let cut = s.verses.length;
        let showTail = false;
        if (g?.mode === "hide") { cut = g.cut; showTail = true; }
        else if (g?.mode === "restore") { cut = g.cut; showTail = true; }
        else if (hiddenFrom != null) { cut = hiddenFrom; showTail = false; }
        const head = s.verses.slice(0, cut);
        const tail = s.verses.slice(cut);
        return (
          <section
            key={s.key}
            data-index={i}
            ref={(el) => (sectionEls.current[i] = el)}
            className={`section ${hiddenFrom != null && !g ? "trimmed" : ""}`}
            id={s.firstOfChapter ? `${s.bookId}-${s.chapter}` : undefined}
          >
            <div className="section-head">
              {s.firstOfBook && <h1 id={s.bookId}>{s.bookName}</h1>}
              {s.firstOfChapter && <h2>{s.chapter}</h2>}
              {s.heading && <h3><Icon name={iconFor(s.heading)} />{s.heading}</h3>}
            </div>
            {head.length > 0 && (
              <p>
                {head.map((v, k) => (
                  <span key={v.verse} className="verse" data-offset={k}>
                    <sup>{v.verse}</sup>{v.text}{" "}
                  </span>
                ))}
              </p>
            )}
            {showTail && tail.length > 0 && (
              <p className={`tail ${g?.mode === "restore" ? "tail-restoring" : ""}`} ref={tailEl}>
                {tail.map((v, k) => (
                  <span key={v.verse} className="verse" data-offset={cut + k}>
                    <sup>{v.verse}</sup>{v.text}{" "}
                  </span>
                ))}
              </p>
            )}
          </section>
        );
      })}
    </main>
  );
}
