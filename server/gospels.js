import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BOOKS = ["Matthew", "Mark", "Luke", "John"];

const books = new Map(
  BOOKS.map((name) => {
    const raw = JSON.parse(readFileSync(join(__dirname, "data", "gospels", `${name}.json`), "utf8"));
    const chapters = raw.chapters.map((c) => ({
      chapter: Number(c.chapter),
      verses: c.verses.map((v) => ({ verse: Number(v.verse), text: v.text })),
    }));
    return [name.toLowerCase(), { name, chapters }];
  })
);

export const listBooks = () =>
  [...books.values()].map((b) => ({
    id: b.name.toLowerCase(),
    name: b.name,
    chapters: b.chapters.length,
    verses: b.chapters.reduce((n, c) => n + c.verses.length, 0),
  }));

export function getChapter(bookId, chapterNum) {
  const book = books.get(String(bookId).toLowerCase());
  if (!book) return null;
  const chapter = book.chapters.find((c) => c.chapter === Number(chapterNum));
  if (!chapter) return null;
  return { book: book.name, bookId: book.name.toLowerCase(), chapters: book.chapters.length, ...chapter };
}

export function searchGospels(q, limit = 100) {
  const needle = q.toLowerCase();
  const results = [];
  for (const book of books.values()) {
    for (const c of book.chapters) {
      for (const v of c.verses) {
        if (v.text.toLowerCase().includes(needle)) {
          results.push({ book: book.name, bookId: book.name.toLowerCase(), chapter: c.chapter, verse: v.verse, text: v.text });
          if (results.length >= limit) return { total: results.length, truncated: true, results };
        }
      }
    }
  }
  return { total: results.length, truncated: false, results };
}
