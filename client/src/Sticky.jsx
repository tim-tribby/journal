import { useEffect, useLayoutEffect, useRef } from "react";

// Sticky headings for a transform-scrolled page. Six levels stack under the
// status bar: library (the shelf), division (the group of books), book (h1), group label, chapter (h2), section (h3). For each
// level, the last heading that has scrolled up to its slot is pinned there
// (a clone at the same size and x), and the next heading of the same or a
// higher level pushes it up and out. Nothing is duplicated: the pinned
// backdrop covers the originals beneath it.

const LEVELS = [
  { sel: ".library-label", cls: "sticky-library" },
  { sel: ".division-label", cls: "sticky-division" },
  { sel: "h1", cls: "sticky-h1" },
  { sel: ".group-label", cls: "sticky-group" },
  { sel: "h2", cls: "sticky-h2" },
  { sel: "h3", cls: "sticky-h3" },
];
const KEYS = ["library", "division", "h1", "group", "h2", "h3"];
const GAP = 6, PAD_TOP = 8, PAD_BOTTOM = 8;
const KEEP_KEY = "gospels.stickyKeep", CUT_STEP = 28;   // the stack can be shrunk: only the last `keep` levels of SHRINK_ORDER show, a drag of CUT_STEP px per line
const SHRINK_ORDER = [0, 1, 2, 4, 3, 5];                  // what goes first as it shrinks: the shelf, division, book, the chapter number, then the group name; the section name is last (in the by-chapter layout, with no sections, the group name is)
const RANK = LEVELS.map((_, L) => SHRINK_ORDER.indexOf(L));
const GRAB = 48;                                      // with everything hidden, a drag down from the top this deep brings the lines back

export default function Sticky({ mainRef, scrollRef, measureKey, hidden }) {
  const rootRef = useRef(null);
  const slotRefs = useRef([]);
  const model = useRef({ levels: [], current: LEVELS.map(() => null), mainLeft: 0, stuck: 0, stuckL: [], fullBottom: 0 });
  const keep = useRef((() => { try { const v = localStorage.getItem(KEEP_KEY); return v == null ? LEVELS.length : Math.max(0, Math.min(LEVELS.length, Number(v) || 0)); } catch { return LEVELS.length; } })());

  // Measure every heading's document position once per layout.
  const measure = () => {
    const main = mainRef.current; if (!main) return;
    const mr = main.getBoundingClientRect();
    const y0 = scrollRef.current.y || 0;
    model.current.mainLeft = mr.left;
    model.current.levels = LEVELS.map(({ sel }) => {
      const items = [];
      for (const el of main.querySelectorAll(`.section > ${sel}`)) {
        const r = el.getBoundingClientRect();
        items.push({ el, top: r.top - mr.top, height: r.height, left: r.left - mr.left });
      }
      return items;
    });
    void y0;
    // publish slot tops so jumps can land a heading exactly in its slot
    const root = rootRef.current;
    const safeTop = root ? parseFloat(getComputedStyle(root).getPropertyValue("--sat")) || 0 : 0;
    const slots = {}; let t = safeTop + PAD_TOP;
    KEYS.forEach((k, i) => { const h = model.current.levels[i][0]?.height ?? 0; slots[k] = t; if (h) t += h + GAP; });
    scrollRef.current.stickySlots = slots;
    update();
  };

  // Index of the last item whose top <= y (binary search).
  const lastAtOrAbove = (items, y) => {
    let lo = 0, hi = items.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (items[mid].top <= y + 0.5) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans;
  };
  // Document top of the next heading (same or higher level) after `top`.
  const nextPushTop = (level, top) => {
    let best = Infinity;
    for (let L = 0; L <= level; L++) {
      const items = model.current.levels[L];
      let lo = 0, hi = items.length - 1, ans = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (items[mid].top > top) { ans = mid; hi = mid - 1; } else lo = mid + 1; }
      if (ans >= 0) best = Math.min(best, items[ans].top);
    }
    return best;
  };

  const update = () => {
    const root = rootRef.current; if (!root) return;
    if (!model.current.levels.length) { root.classList.add("empty"); return; }
    const y = scrollRef.current.y || 0;
    const safeTop = parseFloat(getComputedStyle(root).getPropertyValue("--sat")) || 0;
    let slotTop = safeTop + PAD_TOP, fullTop = slotTop;
    let anyStuck = false, bottom = 0, rank = 0;
    const pinned = {};
    // the last `keep` levels of the shrink order show: with keep = 1 only the section name (or, with no sections, the group name), whatever else is pinned
    const firstShown = LEVELS.length - keep.current, stuckL = [];
    for (let L = 0; L < LEVELS.length; L++) {
      const items = model.current.levels[L];
      const slot = slotRefs.current[L];
      const idx = lastAtOrAbove(items, y + slotTop);
      const cur = idx >= 0 ? items[idx] : null;
      const natural = cur ? cur.top - y : Infinity;      // viewport top if left in flow
      const stuck = !!cur && natural < slotTop;
      const h = cur ? cur.height : 0;
      // a heading pushed clean out of its slot by a higher heading (a chapter that starts with no section heading, say) pins nothing and keeps no room
      const push = stuck ? nextPushTop(L, cur.top) - y : Infinity;      // viewport top of the pusher
      const yClone = Math.min(slotTop, push - h);
      if (stuck && yClone + h > slotTop) {
        if (model.current.current[L] !== cur.el) {
          model.current.current[L] = cur.el;
          const clone = cur.el.cloneNode(true);
          clone.removeAttribute("id");
          const wrap = document.createElement("div");
          wrap.className = "section sticky-clone";
          wrap.style.left = `${model.current.mainLeft + cur.left}px`;
          wrap.appendChild(clone);
          slot.replaceChildren(wrap);
        }
        fullTop += h + GAP;
        rank++; stuckL.push(L);
        if (RANK[L] < firstShown) { slot.style.visibility = "hidden"; slot.style.height = "0px"; continue; }   // shrunk away
        slot.style.top = `${slotTop}px`;
        slot.style.height = `${h}px`;
        slot.style.visibility = "visible";
        slot.firstChild.style.transform = `translateY(${yClone - slotTop}px)`;
        pinned[KEYS[L]] = { el: cur.el, top: slotTop, height: h, left: cur.left, index: Number(cur.el.closest(".section")?.dataset.index) };
        anyStuck = true; bottom = Math.max(bottom, slotTop + h);
        slotTop += h + GAP;
      } else {
        model.current.current[L] = null;
        slot.style.visibility = "hidden";
        slot.style.height = "0px";
        if (slot.firstChild) slot.replaceChildren();
      }
    }
    root.style.setProperty("--stack-bottom", `${anyStuck ? bottom + PAD_BOTTOM : 0}px`);
    root.classList.toggle("empty", !anyStuck);
    model.current.stuck = rank; model.current.stuckL = stuckL; model.current.fullBottom = rank ? fullTop - GAP + PAD_BOTTOM : 0;
    // publish the pinned state (used by taps on the lines and the "peek from the top" setting): only the lines showing
    scrollRef.current.pinned = anyStuck ? { ...pinned, bottom: bottom + PAD_BOTTOM } : null;
  };
  // shrinking: a vertical drag begun on the stack (or, with it all hidden, in the band under the status bar) hides a line per CUT_STEP px up, and shows one per CUT_STEP px down
  const shrink = useRef(null);
  const safeTopOf = () => parseFloat(getComputedStyle(rootRef.current).getPropertyValue("--sat")) || 0;
  const shown = (k) => model.current.stuckL.filter((L) => RANK[L] >= LEVELS.length - k).length;   // how many pinned lines a keep of k would show here
  scrollRef.current.stickyShrink = {
    begin: (pt) => {
      const m = model.current; if (!m.stuck) return false;
      const reach = Math.max(scrollRef.current.pinned?.bottom ?? 0, Math.min(m.fullBottom, safeTopOf() + GRAB));
      if (pt.y > reach) return false;
      shrink.current = { keep0: keep.current }; return true;
    },
    move: (dy) => {
      const d = shrink.current; if (!d) return;
      // each CUT_STEP px is one line: step the kept levels past any level that has nothing pinned here, so every step shows a change
      let next = d.keep0, steps = Math.round(dy / CUT_STEP);                                              // down shows more, up fewer
      for (; steps < 0 && next > 0; steps++) { const was = shown(next); do next--; while (next > 0 && shown(next) === was); }
      for (; steps > 0 && next < LEVELS.length; steps--) { const was = shown(next); do next++; while (next < LEVELS.length && shown(next) === was); }
      if (shown(next) === model.current.stuck) next = LEVELS.length;                                       // all of them here means all of them anywhere
      if (next !== keep.current) { keep.current = next; update(); }
    },
    end: () => { shrink.current = null; try { localStorage.setItem(KEEP_KEY, String(keep.current)); } catch {} },
    reset: () => { keep.current = LEVELS.length; update(); try { localStorage.removeItem(KEEP_KEY); } catch {} },   // from the settings: every line again
  };
  useLayoutEffect(() => { measure(); }, [measureKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // React rewrites className on re-render; keep the imperative state in sync
  // whenever the layer is shown again (e.g. after a peek).
  useLayoutEffect(() => { if (!hidden) update(); }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let raf = 0;
    const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
    scrollRef.current.onScroll = schedule;
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(() => measure());
    return () => { scrollRef.current.onScroll = null; window.removeEventListener("resize", onResize); cancelAnimationFrame(raf); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={rootRef} className={`sticky ${hidden ? "hidden" : ""}`} aria-hidden="true">
      <div className="sticky-backdrop" />
      {LEVELS.map((l, i) => <div key={l.sel} ref={(el) => (slotRefs.current[i] = el)} className={`sticky-slot ${l.cls}`} />)}
    </div>
  );
}
