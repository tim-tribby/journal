import express from "express";
import compression from "compression";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gospels, getVerse, findWord, parallels, passageParallels, notesFor, reloadShelves } from "./gospels.js";
import { addEntry } from "./journal.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5180;
const HOST = process.env.HOST || "0.0.0.0";
const dist = join(__dirname, "..", "dist");

// Version = the hashed JS bundle name, which changes on every build.
function currentVersion() {
  try {
    return readdirSync(join(dist, "assets")).find((f) => f.endsWith(".js")) ?? String(Date.now());
  } catch {
    return String(Date.now());
  }
}
const VERSION = currentVersion();

const app = express();
app.use(compression());
app.use(express.json({ limit: "1mb" }));

const noStore = (res) => res.set("Cache-Control", "no-store");

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/version", (_req, res) => { noStore(res); res.json({ version: VERSION }); });
app.get("/api/books", (_req, res) => { noStore(res); res.json(gospels); });
app.get("/api/gospels", (_req, res) => { noStore(res); res.json(gospels); }); // legacy alias

// ---- interaction endpoints --------------------------------------------------
app.get("/api/find", (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) return res.status(400).json({ error: "q is required" });
  res.json(findWord(q));
});
app.get("/api/verse/:ref", (req, res) => {
  const v = getVerse(req.params.ref);
  if (!v) return res.status(404).json({ error: "Verse not found." });
  res.json(v);
});
app.get("/api/parallels/:ref", (req, res) => {
  const p = parallels(req.params.ref);
  if (!p) return res.status(404).json({ error: "Verse not found." });
  res.json(p);
});
app.get("/api/parallels", (req, res) => {
  const refs = String(req.query.refs ?? "").split(",").filter(Boolean);
  if (!refs.length) return res.status(400).json({ error: "refs is required" });
  res.json({ refs, matches: passageParallels(refs) });
});
app.get("/api/notes/:ref", (req, res) => res.json({ ref: req.params.ref, notes: notesFor(req.params.ref) }));

// ---- writing: a new journal entry, into the month's book of the year's notebook ----
app.post("/api/journal", (req, res) => {
  const { text, title, month, monthId, year } = req.body ?? {};
  if (typeof text !== "string" || !text.trim()) return res.status(400).json({ error: "text is required" });
  if (![title, month, monthId].every((x) => typeof x === "string" && x) || !/^journal\d{6}$/.test(monthId) || !Number.isInteger(year)) return res.status(400).json({ error: "title, month, monthId (journalYYYYMM) and year are required" });
  try {
    const where = addEntry({ text, title, month, monthId, year });
    reloadShelves();
    noStore(res); res.json({ ...where, books: gospels.filter((b) => b.library.id === "journal") });   // the journal's books as they now stand, so the page patches them in without fetching the whole library
  } catch (e) { res.status(500).json({ error: String(e.message ?? e) }); }
});

app.use("/library/files", express.static(join(__dirname, "data", "library", "files"), { maxAge: "7d" }));   // the shelves' pictures (a recipe's dish)
if (existsSync(dist)) {
  // Hashed assets can be cached forever; index.html must never be cached.
  app.use("/assets", express.static(join(dist, "assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(dist, { index: false, setHeaders: noStore }));
  app.get(/^(?!\/api).*/, (_req, res) => { noStore(res); res.sendFile(join(dist, "index.html")); });
}

app.listen(PORT, HOST, () => {
  console.log(`gospels server listening on http://${HOST}:${PORT} (version ${VERSION})`);
});
