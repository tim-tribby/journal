import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fetchGospels } from "./api.js";
import { Icon, iconFor } from "./icons.jsx";
import Trackpad from "./Trackpad.jsx";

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

// Horizontal swipe on a verse to dismiss the rest of its section. Disabled for
// now; flip this to true to bring it back. Horizontal gestures are reserved.
const SWIPE_DISMISS_ENABLED = false;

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
  const mainRef = useRef(null);
  const scrollRef = useRef({ y: 0, scrollTo: null });
  const paraEl = useRef(null);   // paragraph of the section being gestured
  const drag = useRef(null);

  useEffect(() => {
    fetchGospels().then(setBooks).catch((e) => setError(e.message));
  }, []);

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

  // ---- gesture handling -------------------------------------------------
  //
  // The paragraph is never re-laid-out during a swipe. The dismissed verses
  // are inline spans that we offset with `position: relative; left` and fade
  // with opacity (both layout-neutral), and the paragraph's height is clipped
  // to collapse the space they occupied.

  const progress = (dx, mode) => Math.min(1, Math.max(0, (mode === "hide" ? dx : -dx) / TRAVEL));

  // Once the gesture render has committed, measure what we need before paint.
  useLayoutEffect(() => {
    const d = drag.current;
    const para = paraEl.current;
    if (!gesture || !d || !para) return;
    const tailSpans = para.querySelectorAll(".tail-verse");
    // Measure the exact height the paragraph will have once the tail is gone
    // by hiding the tail spans for one synchronous layout (before paint).
    const fullH = para.getBoundingClientRect().height;
    for (const el of tailSpans) el.style.display = "none";
    const keepH = para.getBoundingClientRect().height;
    for (const el of tailSpans) el.style.display = "";
    const pRect = { height: fullH };
    d.fullH = pRect.height;
    d.keepH = keepH;
    d.tailH = pRect.height - keepH;
    // Starting pose: hide starts fully present, restore starts fully dismissed.
    setTransforms(d.mode === "hide" ? 0 : 0, false);
  }, [gesture]); // eslint-disable-line react-hooks/exhaustive-deps

  const setTransforms = (dx, animate) => {
    const d = drag.current;
    const para = paraEl.current;
    if (!d || !para) return;
    const next = sectionEls.current[d.index + 1];
    const t = animate ? `${DURATION}ms ease-out` : "none";
    const p = progress(dx, d.mode);
    const q = d.mode === "hide" ? p : 1 - p;       // 0 present .. 1 dismissed
    const FADE_END = 0.55;
    const fade = Math.min(1, q / FADE_END);
    const collapse = Math.max(0, (q - FADE_END) / (1 - FADE_END));
    for (const span of para.querySelectorAll(".tail-verse")) {
      span.style.transition = animate ? `left ${t}, opacity ${t}` : "none";
      span.style.left = `${fade * SHIFT}px`;
      span.style.opacity = String(1 - fade);
    }
    para.style.transition = animate ? `height ${t}` : "none";
    para.style.height = `${d.fullH - d.tailH * collapse}px`;
    if (next) {
      next.style.transition = animate ? `transform ${t}, opacity ${t}` : "none";
      next.style.transform = `translateX(${(collapse - 1) * SHIFT}px)`;
      next.style.opacity = String(0.3 + 0.7 * collapse);
    }
  };

  const clearTransforms = (index) => {
    const para = paraEl.current;
    const next = sectionEls.current[index + 1];
    if (para) {
      para.style.transition = ""; para.style.height = "";
      for (const span of para.querySelectorAll(".tail-verse")) {
        span.style.transition = ""; span.style.left = ""; span.style.opacity = "";
      }
    }
    if (next) { next.style.transition = ""; next.style.transform = ""; next.style.opacity = ""; }
  };

  const onPointerDown = (e) => {
    if (!SWIPE_DISMISS_ENABLED) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (drag.current || gesture) return;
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
    drag.current = { pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, armed: false, dead: false, mode, index: target, cut, fullH: 0, keepH: 0, tailH: 0 };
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
      return;
    }
    if (!d.fullH) return; // layout effect has not measured yet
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
    drag.current = d; // keep for setTransforms during the settle animation
    setTransforms(commit ? (d.mode === "hide" ? TRAVEL : -TRAVEL) : 0, true);
    setTimeout(() => {
      clearTransforms(index);
      drag.current = null;
      if (commit) {
        setHidden((h) => {
          const n = { ...h };
          if (d.mode === "hide") n[index] = Math.min(d.cut, h[index] ?? Infinity);
          else delete n[index];
          return n;
        });
      }
      setGesture(null);
    }, DURATION);
  };

  if (error) return <p className="status">{error}</p>;
  if (!books) return <p className="status">Loading…</p>;

  return (
    <>
    <div className="statusbar-shield" aria-hidden="true" />
    <main
      ref={mainRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
    >
      {sections.map((s, i) => {
        const g = gesture && gesture.index === i ? gesture : null;
        const hiddenFrom = hidden[i];
        // During a gesture render every verse; otherwise drop hidden ones.
        const cut = g ? g.cut : (hiddenFrom ?? s.verses.length);
        const verses = g ? s.verses : s.verses.slice(0, cut);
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
            {(verses.length > 0 || hiddenFrom === 0) && (
              <p ref={g ? paraEl : null} className={g ? "gesturing" : ""}>
                {verses.map((v, k) => (
                  <span
                    key={v.verse}
                    className={`verse ${g && k >= cut ? "tail-verse" : ""} ${g?.mode === "restore" && k >= cut ? "tail-start-hidden" : ""}`}
                    data-offset={k}
                  >
                    <sup>{v.verse}</sup>{v.text}{" "}
                  </span>
                ))}
              </p>
            )}
          </section>
        );
      })}
    </main>
    <Trackpad mainRef={mainRef} scrollRef={scrollRef} />
    </>
  );
}
