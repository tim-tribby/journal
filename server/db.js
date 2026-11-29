import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, "..", "data");
mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(join(dataDir, "journal.db"));

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    mood TEXT,
    tags TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
`);

const rowToEntry = (row) => row && { ...row, tags: JSON.parse(row.tags) };

const stmts = {
  list: db.prepare(`SELECT * FROM entries ORDER BY created_at DESC`),
  search: db.prepare(
    `SELECT * FROM entries WHERE title LIKE ? OR body LIKE ? OR tags LIKE ? ORDER BY created_at DESC`
  ),
  get: db.prepare(`SELECT * FROM entries WHERE id = ?`),
  insert: db.prepare(
    `INSERT INTO entries (title, body, mood, tags) VALUES (?, ?, ?, ?) RETURNING *`
  ),
  update: db.prepare(
    `UPDATE entries SET title = ?, body = ?, mood = ?, tags = ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE id = ? RETURNING *`
  ),
  remove: db.prepare(`DELETE FROM entries WHERE id = ?`),
  stats: db.prepare(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN body = '' THEN 0 ELSE LENGTH(body) - LENGTH(REPLACE(body, ' ', '')) + 1 END), 0) AS words,
            COUNT(DISTINCT date(created_at)) AS days
     FROM entries`
  ),
};

export const listEntries = (q) =>
  (q ? stmts.search.all(`%${q}%`, `%${q}%`, `%${q}%`) : stmts.list.all()).map(rowToEntry);
export const getEntry = (id) => rowToEntry(stmts.get.get(id));
export const createEntry = ({ title, body, mood, tags }) =>
  rowToEntry(stmts.insert.get(title, body, mood ?? null, JSON.stringify(tags)));
export const updateEntry = (id, { title, body, mood, tags }) =>
  rowToEntry(stmts.update.get(title, body, mood ?? null, JSON.stringify(tags), id));
export const deleteEntry = (id) => stmts.remove.run(id).changes > 0;
export const getStats = () => stmts.stats.get();
