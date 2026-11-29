import express from "express";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  listEntries, getEntry, createEntry, updateEntry, deleteEntry, getStats,
} from "./db.js";
import { listBooks, getChapter, searchGospels } from "./gospels.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5180;
const HOST = process.env.HOST || "0.0.0.0";

const app = express();
app.use(express.json({ limit: "1mb" }));

const MOODS = new Set(["great", "good", "okay", "low", "rough"]);

function validate(payload) {
  const title = String(payload.title ?? "").trim();
  const body = String(payload.body ?? "");
  const mood = payload.mood == null || payload.mood === "" ? null : String(payload.mood);
  const tags = Array.isArray(payload.tags)
    ? [...new Set(payload.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))]
    : [];
  if (!title) return { error: "Title is required." };
  if (title.length > 200) return { error: "Title must be 200 characters or fewer." };
  if (mood && !MOODS.has(mood)) return { error: "Invalid mood." };
  return { value: { title, body, mood, tags } };
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/stats", (_req, res) => res.json(getStats()));

app.get("/api/entries", (req, res) => {
  res.json(listEntries(typeof req.query.q === "string" ? req.query.q.trim() : ""));
});

app.get("/api/entries/:id", (req, res) => {
  const entry = getEntry(Number(req.params.id));
  if (!entry) return res.status(404).json({ error: "Entry not found." });
  res.json(entry);
});

app.post("/api/entries", (req, res) => {
  const { error, value } = validate(req.body ?? {});
  if (error) return res.status(400).json({ error });
  res.status(201).json(createEntry(value));
});

app.put("/api/entries/:id", (req, res) => {
  const { error, value } = validate(req.body ?? {});
  if (error) return res.status(400).json({ error });
  const entry = updateEntry(Number(req.params.id), value);
  if (!entry) return res.status(404).json({ error: "Entry not found." });
  res.json(entry);
});

app.delete("/api/entries/:id", (req, res) => {
  if (!deleteEntry(Number(req.params.id))) return res.status(404).json({ error: "Entry not found." });
  res.status(204).end();
});

app.get("/api/gospels", (_req, res) => res.json(listBooks()));

app.get("/api/gospels/search", (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (q.length < 2) return res.status(400).json({ error: "Search needs at least 2 characters." });
  res.json(searchGospels(q));
});

app.get("/api/gospels/:book/:chapter", (req, res) => {
  const chapter = getChapter(req.params.book, req.params.chapter);
  if (!chapter) return res.status(404).json({ error: "Chapter not found." });
  res.json(chapter);
});

// In production, serve the built client and fall back to index.html for client routing.
const dist = join(__dirname, "..", "dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(dist, "index.html")));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error." });
});

app.listen(PORT, HOST, () => {
  console.log(`journal server listening on http://${HOST}:${PORT}`);
});
