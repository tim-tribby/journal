import express from "express";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gospels } from "./gospels.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5180;
const HOST = process.env.HOST || "0.0.0.0";

const app = express();

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/gospels", (_req, res) => {
  res.set("Cache-Control", "public, max-age=86400");
  res.json(gospels);
});

const dist = join(__dirname, "..", "dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(dist, "index.html")));
}

app.listen(PORT, HOST, () => {
  console.log(`gospels server listening on http://${HOST}:${PORT}`);
});
