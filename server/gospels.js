import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BOOKS = ["Matthew", "Mark", "Luke", "John"];
const headings = JSON.parse(readFileSync(join(__dirname, "data", "headings.json"), "utf8"));

export const gospels = BOOKS.map((name) => {
  const raw = JSON.parse(readFileSync(join(__dirname, "data", "gospels", `${name}.json`), "utf8"));
  return {
    id: name.toLowerCase(),
    name,
    chapters: raw.chapters.map((c) => ({
      chapter: Number(c.chapter),
      verses: c.verses.map((v) => {
        const heading = headings[name.toLowerCase()]?.[`${c.chapter}:${v.verse}`];
        return heading
          ? { verse: Number(v.verse), text: v.text, heading }
          : { verse: Number(v.verse), text: v.text };
      }),
    })),
  };
});
