# Journal

A small full-stack personal journal.

- **Frontend:** React 18 + Vite
- **Backend:** Express 4 with SQLite via Node's built-in `node:sqlite` (no native deps)
- **Data:** stored in `data/journal.db` (git-ignored)

## Features

- Create, edit, delete and search entries
- Optional mood and tags per entry; click a tag to filter
- Entries grouped by day with running stats (entries, days, words)
- Light and dark themes follow the system setting

## Requirements

Node 22.13+ (uses `node:sqlite`).

## Development

```bash
npm install
npm run dev
```

Vite serves the client on http://localhost:5181 and proxies `/api` to the Express server on port 5180.

## Production

```bash
npm run build
npm start          # serves API + built client on http://0.0.0.0:5180
```

Set `PORT` or `HOST` to override.

## API

| Method | Path                | Description                   |
| ------ | ------------------- | ----------------------------- |
| GET    | `/api/entries?q=`   | List entries (optional search)|
| POST   | `/api/entries`      | Create `{title, body, mood, tags[]}` |
| GET    | `/api/entries/:id`  | Fetch one entry               |
| PUT    | `/api/entries/:id`  | Update an entry               |
| DELETE | `/api/entries/:id`  | Delete an entry               |
| GET    | `/api/stats`        | Totals                        |
| GET    | `/api/health`       | Liveness check                |
