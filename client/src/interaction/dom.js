// Geometry and hit-testing helpers. The text is plain DOM; words are located
// with caret-from-point and Ranges, so nothing needs a span until it is touched.

const WORD = /[A-Za-z'’]/;

export function caretAt(x, y) {
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  const r = document.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

const inSkipped = (node) => {
  const el = node.nodeType === 3 ? node.parentElement : node;
  return !!el.closest("sup, .hole");
};

// Text nodes that make up a verse's words, in order (verse number and any
// inline hole are skipped).
export function verseTextNodes(verseEl) {
  const out = [];
  const walker = document.createTreeWalker(verseEl, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (inSkipped(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  let n;
  while ((n = walker.nextNode())) out.push(n);
  return out;
}

export function verseText(verseEl) {
  return verseTextNodes(verseEl).map((n) => n.data).join("");
}

// Map (node, offset) inside a verse to a verse-global character offset.
export function globalOffset(verseEl, node, offset) {
  let acc = 0;
  for (const t of verseTextNodes(verseEl)) {
    if (t === node) return acc + offset;
    acc += t.data.length;
  }
  return null;
}

export function rangeFromOffsets(verseEl, start, end) {
  const nodes = verseTextNodes(verseEl);
  const range = document.createRange();
  let acc = 0, setStart = false;
  for (const t of nodes) {
    const len = t.data.length;
    if (!setStart && start <= acc + len) { range.setStart(t, Math.max(0, start - acc)); setStart = true; }
    if (setStart && end <= acc + len) { range.setEnd(t, Math.max(0, end - acc)); return range; }
    acc += len;
  }
  if (nodes.length) range.setEnd(nodes.at(-1), nodes.at(-1).data.length);
  return range;
}

export function relRects(range, mainEl) {
  const m = mainEl.getBoundingClientRect();
  const rects = [];
  for (const r of range.getClientRects()) {
    if (r.width < 1 || r.height < 1) continue;
    const rel = { left: r.left - m.left, top: r.top - m.top, width: r.width, height: r.height };
    const last = rects.at(-1);
    if (last && Math.abs(last.top - rel.top) < 2) {
      const right = Math.max(last.left + last.width, rel.left + rel.width);
      last.left = Math.min(last.left, rel.left); last.width = right - last.left;
    } else rects.push(rel);
  }
  return rects;
}

export function elRects(el, mainEl) {
  const r = document.createRange(); r.selectNodeContents(el);
  return relRects(r, mainEl);
}

// The word under a client point, if any.
export function wordAt(x, y) {
  const c = caretAt(x, y);
  if (!c || c.node.nodeType !== 3 || inSkipped(c.node)) return null;
  const verseEl = c.node.parentElement.closest(".verse");
  if (!verseEl) return null;
  const text = verseText(verseEl);
  let i = globalOffset(verseEl, c.node, c.offset);
  if (i == null) return null;
  if (!WORD.test(text[i] ?? "") && WORD.test(text[i - 1] ?? "")) i--;
  if (!WORD.test(text[i] ?? "")) return null;
  let s = i, e = i;
  while (s > 0 && WORD.test(text[s - 1])) s--;
  while (e < text.length && WORD.test(text[e])) e++;
  return { verseEl, ref: verseEl.dataset.ref, start: s, end: e, word: text.slice(s, e), text };
}

// Offset of the end of the line that contains `offset` within a verse.
export function lineEndOffset(verseEl, offset) {
  const text = verseText(verseEl);
  const topOf = (k) => {
    const r = rangeFromOffsets(verseEl, k, k + 1).getClientRects()[0];
    return r ? r.top : null;
  };
  const base = topOf(Math.max(0, offset - 1));
  if (base == null) return text.length;
  let k = offset;
  while (k < text.length) {
    const t = topOf(k);
    if (t != null && t > base + 2) break;
    k++;
  }
  // back up over the trailing space so the hole opens after the last word
  while (k > offset && /\s/.test(text[k - 1])) k--;
  return k;
}

// All words of a verse as [{start,end,word}].
export function wordsOf(text) {
  const out = []; const re = /[A-Za-z'’]+/g; let m;
  while ((m = re.exec(text))) out.push({ start: m.index, end: m.index + m[0].length, word: m[0] });
  return out;
}

// Point-in-polygon (ray casting).
export function inPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    const hit = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

// Verses whose boxes intersect a client-space bbox.
export function versesInBox(mainEl, box) {
  const out = [];
  for (const sec of mainEl.querySelectorAll(".section")) {
    const r = sec.getBoundingClientRect();
    if (r.bottom < box.top || r.top > box.bottom) continue;
    for (const v of sec.querySelectorAll(".verse")) {
      const vr = v.getBoundingClientRect();
      if (vr.bottom < box.top || vr.top > box.bottom) continue;
      out.push(v);
    }
  }
  return out;
}

// Words (across verses) whose centre lies inside a drawn polygon.
export function wordsInPolygon(mainEl, poly) {
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y);
  const box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  const hits = [];
  for (const verseEl of versesInBox(mainEl, box)) {
    const text = verseText(verseEl);
    for (const w of wordsOf(text)) {
      const r = rangeFromOffsets(verseEl, w.start, w.end).getBoundingClientRect();
      if (!r.width) continue;
      const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      if (c.x < box.left || c.x > box.right || c.y < box.top || c.y > box.bottom) continue;
      if (inPolygon(c, poly)) hits.push({ verseEl, ref: verseEl.dataset.ref, ...w });
    }
  }
  return hits;
}

// The section/verse under a given y along the text column. Falls back to the
// nearest section when y lands in a gap (between sections, around headings).
export function verseAtY(mainEl, y) {
  const m = mainEl.getBoundingClientRect();
  const probeX = Math.min(window.innerWidth - 60, m.left + 120);
  for (const dx of [0, 40, 80, -40]) {
    const el = document.elementFromPoint(probeX + dx, y);
    if (el && !mainEl.contains(el)) continue;   // something over the page (the peek's cards carry verses of their own): measure the page itself below
    const v = el?.closest?.(".verse");
    if (v) return v;
    const sec = el?.closest?.(".section");
    if (sec) return sec.querySelector(".verse");
  }
  let best = null, bestD = Infinity;
  for (const sec of mainEl.querySelectorAll(".section")) {
    const r = sec.getBoundingClientRect();
    if (r.bottom < -2000 || r.top > window.innerHeight + 2000) continue;
    const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
    if (d < bestD) { bestD = d; best = sec; }
    if (d === 0) break;
  }
  return best ? best.querySelector(".verse") : null;
}

// Height of the page area. On some iOS standalone launches window.innerHeight
// is short by the status bar; App sizes <body> to the real screen, so prefer it.
export function viewH() {
  return document.body?.clientHeight || window.innerHeight;
}
