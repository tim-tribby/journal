import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FILE = join(__dirname, "data", "library", "journal.json");

// Write a new entry into the journal shelf: the year's notebook (a division), the month's book, a new dated chapter at
// its end, a verse per paragraph. The notebook and the book are made if they are not there yet.
// Returns where it went: { bookId, chapter }.
export function addEntry({ text, title, month, monthId, year }) {
  const paragraphs = String(text).replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  if (!paragraphs.length) throw new Error("Nothing to write.");
  const lib = JSON.parse(readFileSync(FILE, "utf8"));
  const notebook = `Notebook ${year}`;
  let div = lib.divisions.find((d) => d.name === notebook);
  if (!div) { div = { name: notebook, icon: lib.divisions[0]?.icon ?? "pen", books: [] }; lib.divisions.push(div); }
  let book = div.books.find((b) => b.id === monthId);
  if (!book) { book = { id: monthId, name: month, chapters: [] }; div.books.push(book); }
  const chapter = book.chapters.length + 1;
  book.chapters.push({ chapter, title, verses: paragraphs.map((t, i) => ({ verse: i + 1, text: t })) });
  writeFileSync(FILE, JSON.stringify(lib, null, 2) + "\n");
  return { bookId: book.id, chapter };
}
