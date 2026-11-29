import express from "express";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gospels } from "./gospels.js";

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

const noStore = (res) => res.set("Cache-Control", "no-store");

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/version", (_req, res) => { noStore(res); res.json({ version: VERSION }); });
app.get("/api/gospels", (_req, res) => { noStore(res); res.json(gospels); });

if (existsSync(dist)) {
  // Hashed assets can be cached forever; index.html must never be cached.
  app.use("/assets", express.static(join(dist, "assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(dist, { index: false, setHeaders: noStore }));
  app.get(/^(?!\/api).*/, (_req, res) => { noStore(res); res.sendFile(join(dist, "index.html")); });
}

app.listen(PORT, HOST, () => {
  console.log(`gospels server listening on http://${HOST}:${PORT} (version ${VERSION})`);
});
