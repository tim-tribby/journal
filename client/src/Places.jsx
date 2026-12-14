import { useEffect, useRef, useState } from "react";

// A rail of places down the right edge: every chapter arrived at through the
// 12-key pad, newest at the top, like tabs, in four lists by how long ago it
// was entered. Each list is headed by its shape, a solid rounded square with a
// mark cut out: a circle for the hour, a dot in the top-left corner for the day, a bar
// for the week, and a rounded square for everything older. Touch a
// place to go there; drag along the rail and each place goes as the finger
// enters it.

const KEY = "gospels.places";
const MAX = 16;                                              // the strip shows this many at most (four per bucket)
// a few sample places from earlier days, weeks and months are added once, so every bucket's shape can be seen before the rail has that much history
const SAMPLED = "gospels.places.sampled";
const SAMPLES = (now) => [
  { bookId: "psalms", bookName: "Psalms", chapter: 23, at: now - 5 * 3600e3 },
  { bookId: "john", bookName: "John", chapter: 3, at: now - 9 * 3600e3 },
  { bookId: "genesis", bookName: "Genesis", chapter: 1, at: now - 2 * 86400e3 },
  { bookId: "isaiah", bookName: "Isaiah", chapter: 53, at: now - 4 * 86400e3 },
  { bookId: "romans", bookName: "Romans", chapter: 8, at: now - 12 * 86400e3 },
  { bookId: "revelation", bookName: "Revelation", chapter: 21, at: now - 40 * 86400e3 },
];
export const loadPlaces = () => {
  let places = []; try { places = JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch {}
  try {
    if (!localStorage.getItem(SAMPLED)) {
      const now = Date.now();
      places = [...places, ...SAMPLES(now).filter((x) => !places.some((p) => p.bookId === x.bookId && p.chapter === x.chapter))].sort((a, b) => b.at - a.at);
      localStorage.setItem(SAMPLED, "1"); localStorage.setItem(KEY, JSON.stringify(places));
    }
  } catch {}
  return places;
};
const MINUTES = "gospels.minutes.v2";                         // one line per clock minute: the longest rest (a scroll position) begun within it
export const loadMinutes = () => {   // one line per chapter: of any duplicates saved by older builds, the newest stays
  try { const seen = new Set(); return JSON.parse(localStorage.getItem(MINUTES) ?? "[]").sort((a, c) => c.at - a.at).filter((m) => { const k = `${m.bookId}:${m.chapter}`; if (seen.has(k)) return false; seen.add(k); return true; }); } catch { return []; }
};
export const saveMinutes = (m) => { try { localStorage.setItem(MINUTES, JSON.stringify(m)); } catch {} };
const EVENTS = "gospels.events";                              // every arrival, with the reading time that followed it
// a few sample hours are logged once, so the clock's hour lines can be seen before a day's reading has filled them in:
// each hour has a chapter that took most of it and one that took less
const EVENTS_SAMPLED = "gospels.events.sampled";
const M = 60e3;
const EVENT_SAMPLES = (now) => { const h0 = Math.floor(now / 3600e3) * 3600e3, at = (hoursAgo, minute) => h0 - hoursAgo * 3600e3 + minute * M; return [
  { bookId: "psalms", bookName: "Psalms", chapter: 23, at: at(1, 40), dur: 14 * M }, { bookId: "psalms", bookName: "Psalms", chapter: 91, at: at(1, 55), dur: 3 * M },
  { bookId: "john", bookName: "John", chapter: 3, at: at(2, 20), dur: 22 * M }, { bookId: "john", bookName: "John", chapter: 1, at: at(2, 50), dur: 6 * M },
  { bookId: "genesis", bookName: "Genesis", chapter: 1, at: at(3, 30), dur: 9 * M }, { bookId: "genesis", bookName: "Genesis", chapter: 2, at: at(3, 45), dur: 4 * M },
  { bookId: "isaiah", bookName: "Isaiah", chapter: 53, at: at(5, 35), dur: 11 * M },
  { bookId: "romans", bookName: "Romans", chapter: 8, at: at(6, 15), dur: 17 * M }, { bookId: "romans", bookName: "Romans", chapter: 12, at: at(6, 40), dur: 5 * M },
  { bookId: "matthew", bookName: "Matthew", chapter: 5, at: at(8, 25), dur: 25 * M },
  { bookId: "revelation", bookName: "Revelation", chapter: 21, at: at(10, 45), dur: 8 * M },
]; };
export const loadEvents = () => {
  let events = []; try { events = JSON.parse(localStorage.getItem(EVENTS) ?? "[]"); } catch {}
  try {
    if (!localStorage.getItem(EVENTS_SAMPLED)) {
      events = [...events, ...EVENT_SAMPLES(Date.now())].sort((a, b) => b.at - a.at);
      localStorage.setItem(EVENTS_SAMPLED, "1"); localStorage.setItem(EVENTS, JSON.stringify(events));
    }
  } catch {}
  return events;
};
export const saveEvents = (e) => { try { localStorage.setItem(EVENTS, JSON.stringify(e)); } catch {} };
export const savePlaces = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} };
// the same chapter again moves to the top with a fresh time
export const withPlace = (places, place) => [{ ...place, at: Date.now() }, ...places.filter((p) => !(p.bookId === place.bookId && p.chapter === place.chapter))].slice(0, 40);

const H = 3600e3, D = 24 * H, W = 7 * D;
export const bucketOf = (at, now) => { const age = now - at; return age < H ? "hour" : age < D ? "day" : age < W ? "week" : "month"; };

// solid shapes: a filled rounded square with the bucket's mark cut out of it
export function Shape({ bucket }) {
  return (
    <svg viewBox="0 0 26 26" width="26" height="26" fill="currentColor" aria-hidden="true">
      {bucket === "hour" || bucket === "second" ? <circle cx="13" cy="13" r="11" /> : <rect x="2" y="2" width="22" height="22" rx="7" />}
      <g fill="var(--shape-bg, #2b3031)">
        {bucket === "second" && <circle cx="13" cy="13" r="3.4" />}   {/* the second (the recents pad's nearest tab): the circle with a dot at its heart */}
        {/* the marks keep the same 4px from the square's edges: the dot top-left, the bar top-left-right, the square all round */}
        {bucket === "day" && <circle cx="9.4" cy="9.4" r="3.4" />}
        {bucket === "week" && <rect x="6" y="6" width="14" height="7" rx="3.5" />}
        {bucket === "month" && <rect x="6" y="6" width="14" height="14" rx="4.5" />}
      </g>
    </svg>
  );
}
const abbr = (name) => { const m = name.match(/^(\d\s)?(\S+)/); return `${m?.[1] ?? ""}${(m?.[2] ?? name).slice(0, 3)}`; };

export default function Places({ places, onGo, hidden = false }) {
  const [now, setNow] = useState(Date.now());
  const [active, setActive] = useState(null);                // key of the place under the finger (its name shows beside it)
  const touch = useRef(null), hide = useRef(0);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60e3); return () => clearInterval(t); }, []);
  const shown = places.slice(0, MAX);
  const keyOf = (p) => `${p.bookId}-${p.chapter}`;
  const under = (x, y) => document.elementsFromPoint(x, y).find((el) => el.classList?.contains("place"))?.dataset.key ?? null;
  const enter = (k) => {
    const g = touch.current; if (!k || !g || g.last === k) return;
    g.last = k; setActive(k);
    const p = shown.find((x) => keyOf(x) === k); if (p) onGo?.(p);
  };
  const down = (e) => { e.stopPropagation(); e.preventDefault(); clearTimeout(hide.current); e.currentTarget.setPointerCapture?.(e.pointerId); touch.current = { id: e.pointerId, last: null }; enter(under(e.clientX, e.clientY)); };
  const move = (e) => { if (touch.current?.id === e.pointerId) enter(under(e.clientX, e.clientY)); };
  const up = (e) => { if (touch.current?.id !== e.pointerId) return; touch.current = null; hide.current = setTimeout(() => setActive(null), 900); };
  if (hidden) return null;
  const lists = ["hour", "day", "week", "month"].map((b) => ({ b, items: shown.filter((p) => bucketOf(p.at, now) === b).slice(0, 4) }));
  return (
    <div className="places" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {lists.map(({ b, items }) => (
        <div key={b} className={`places-list ${b}`}>
          {items.map((p) => { const k = keyOf(p); return (
            <div key={k} data-key={k} className={`place ${active === k ? "active" : ""}`}>
              <span className="place-name">{p.bookName} {p.chapter}</span>
              <span className="place-chip">{abbr(p.bookName)} {p.chapter}</span>
            </div>
          ); })}
          <div className="places-head" aria-label={b}><Shape bucket={b} /></div>
        </div>
      ))}
    </div>
  );
}