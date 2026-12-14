import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
// All 66 books of the KJV, in canonical order (server/data/Books.json).
const BOOKS = JSON.parse(readFileSync(join(__dirname, "data", "Books.json"), "utf8"));
const headings = JSON.parse(readFileSync(join(__dirname, "data", "headings.json"), "utf8"));
const idOf = (name) => name.toLowerCase().replace(/\s+/g, "");
const notes = JSON.parse(readFileSync(join(__dirname, "data", "notes.json"), "utf8"));
const groupsData = JSON.parse(readFileSync(join(__dirname, "data", "groups.json"), "utf8"));
const divisions = JSON.parse(readFileSync(join(__dirname, "data", "divisions.json"), "utf8"));
const divisionOf = (bookId) => divisions.find((d) => d.books.includes(bookId));
const parseStart = (v) => { const [c, vs] = String(v).split(":"); return { chapter: Number(c), verse: Number(vs ?? 1) }; };
// The shelves of the library, in order: the Bible first, then the other collections (server/data/library/<id>.json,
// each a list of divisions with their books; a book's chapters may carry a title). Every book carries its shelf.
const BIBLE = { id: "bible", name: "The Bible", icon: "book" };
const SHELVES = ["books", "wikipedia", "recipes", "journal"];

const bible = BOOKS.map((name) => {
  const raw = JSON.parse(readFileSync(join(__dirname, "data", "kjv", `${name.replace(/\s+/g, "")}.json`), "utf8"));
  return {
    id: idOf(name),
    name,
    library: { ...BIBLE, first: idOf(name) === "genesis" },
    groups: (groupsData[idOf(name)] ?? []).map(([gname, start]) => ({ name: gname, ...parseStart(start) })),
    division: (() => { const d = divisionOf(idOf(name)); return d ? { name: d.name, icon: d.icon, first: d.books[0] === idOf(name), library: BIBLE.id } : null; })(),
    testament: (() => { const d = divisionOf(idOf(name)); return d?.testament ? { name: d.testament } : null; })(),   // the Bible's two parts, a level over its divisions
    chapters: raw.chapters.map((c) => ({
      chapter: Number(c.chapter),
      verses: c.verses.map((v) => {
        const heading = headings[idOf(name)]?.[`${c.chapter}:${v.verse}`];
        return heading
          ? { verse: Number(v.verse), text: v.text, heading }
          : { verse: Number(v.verse), text: v.text };
      }),
    })),
  };
});

const loadShelves = () => SHELVES.flatMap((id) => {
  const lib = JSON.parse(readFileSync(join(__dirname, "data", "library", `${id}.json`), "utf8"));
  return lib.divisions.flatMap((d, di) => d.books.map((b, bi) => ({
    id: b.id,
    name: b.name,
    author: b.author,
    source: b.source,
    library: { id: lib.id, name: lib.name, icon: lib.icon, first: di === 0 && bi === 0 },
    groups: b.groups ?? [],
    division: { name: d.name, icon: d.icon, first: bi === 0, library: lib.id },
    chapters: b.chapters.map((c) => ({ chapter: Number(c.chapter), title: c.title, ...(c.image ? { image: c.image } : {}), ...(c.facts ? { facts: c.facts } : {}), ...(c.dish ? { dish: c.dish } : {}), verses: c.verses.map((v) => ({ verse: Number(v.verse), text: v.text, ...(v.heading ? { heading: v.heading } : {}), ...(v.items ? { items: v.items } : {}), ...(v.steps ? { steps: v.steps } : {}), ...(v.lead ? { lead: true } : {}) })) })),   // a chapter's picture (a recipe's dish) and a verse's items (its ingredients, as a list) come along
  })));
});
let shelves = loadShelves();
export const gospels = [...bible, ...shelves];
export const libraries = [BIBLE, ...SHELVES.map((id) => { const b = shelves.find((x) => x.library.id === id); return { id, name: b.library.name, icon: b.library.icon }; })];
// The shelves' files change (a journal entry is written): read them again and rebuild the list and the index in place
export function reloadShelves() {
  shelves = loadShelves();
  gospels.length = 0; gospels.push(...bible, ...shelves);
  buildIndex();
}

// ---- flat index for search and parallels ----------------------------------

const STOP = new Set(("a an and the of to in that he him his unto for it is was be they them not with as which " +
  "but have had shall said saith thou thee thy ye you your i me my we us our this these those there their " +
  "are were been by from on upon into at all any also so then when who whom what if or no nor one out up " +
  "do did done hath has do doth go went come came say unto art am were will would should may might can " +
  "him her she its let yea verily even now how because therefore").split(" "));

const tokenize = (text) => text.toLowerCase().replace(/[^a-z' ]+/g, " ").split(/\s+/).filter(Boolean);

export const verses = [];
const byRef = new Map();
const df = new Map();   // document frequency: so rare shared words count for more
function buildIndex() {
  verses.length = 0; byRef.clear(); df.clear();
  for (const b of gospels) {
    for (const c of b.chapters) {
      for (const v of c.verses) {
        const words = tokenize(v.text);
        verses.push({
          ref: `${b.id}-${c.chapter}-${v.verse}`,
          bookId: b.id, book: b.name, chapter: c.chapter, verse: v.verse, text: v.text,
          words,
          sig: new Set(words.filter((w) => !STOP.has(w) && w.length > 2)),
        });
      }
    }
  }
  for (const v of verses) byRef.set(v.ref, v);
  for (const v of verses) for (const w of v.sig) df.set(w, (df.get(w) ?? 0) + 1);
}
buildIndex();
const idf = (w) => Math.log(verses.length / (df.get(w) ?? 1));

export function getVerse(ref) {
  const v = byRef.get(ref);
  return v && { ref: v.ref, bookId: v.bookId, book: v.book, chapter: v.chapter, verse: v.verse, text: v.text };
}

// Whole-word occurrences of a word (or short phrase) across all four Gospels.
export function findWord(q, limit = 300) {
  const needle = tokenize(q).join(" ");
  if (!needle) return { query: q, total: 0, byBook: {}, hits: [] };
  const re = new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
  const hits = []; const byBook = {}; let total = 0;
  for (const v of verses) {
    if (!re.test(v.text)) continue;
    total++; byBook[v.book] = (byBook[v.book] ?? 0) + 1;
    if (hits.length < limit) hits.push({ ref: v.ref, book: v.book, chapter: v.chapter, verse: v.verse, text: v.text });
  }
  return { query: needle, total, byBook, hits };
}

// Verses in the *other* Gospels that most resemble this one (shared rare words).
export function parallels(ref, limit = 4) {
  const v = byRef.get(ref);
  if (!v) return null;
  const scored = [];
  for (const o of verses) {
    if (o.bookId === v.bookId) continue;
    let s = 0;
    for (const w of v.sig) if (o.sig.has(w)) s += idf(w);
    if (s > 0) scored.push({ s: s / Math.sqrt(1 + Math.abs(o.sig.size - v.sig.size)), o });
  }
  scored.sort((a, b) => b.s - a.s);
  const top = scored.slice(0, limit).filter((x) => x.s >= 2.5);
  return {
    ref: v.ref,
    matches: top.map(({ s, o }) => ({ ref: o.ref, book: o.book, chapter: o.chapter, verse: o.verse, text: o.text, score: Math.round(s * 10) / 10 })),
  };
}

// Parallels for a whole passage: union of per-verse parallels, grouped by book.
export function passageParallels(refs, limit = 6) {
  const agg = new Map();
  for (const r of refs) {
    const p = parallels(r, 3);
    if (!p) continue;
    for (const m of p.matches) {
      const cur = agg.get(m.ref);
      if (cur) cur.score += m.score; else agg.set(m.ref, { ...m });
    }
  }
  return [...agg.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

export function notesFor(ref) {
  const [bookId, ch, vs] = ref.split("-");
  const out = [];
  const exact = notes[`${bookId} ${ch}:${vs}`];
  if (exact) out.push(...exact.map((n) => ({ ...n, scope: "verse" })));
  const chapter = notes[`${bookId} ${ch}`];
  if (chapter) out.push(...chapter.map((n) => ({ ...n, scope: "chapter" })));
  return out;
}
