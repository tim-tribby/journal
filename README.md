# The Gospels

A single-page reader for Matthew, Mark, Luke and John (King James Version), all four books back to back on a black page.

- **Frontend:** React + Vite
- **Backend:** Express serving the text from bundled JSON (`server/data/gospels`)

```bash
npm install
npm run build
npm start   # http://0.0.0.0:5180
```

`npm run dev` runs Vite on 5181 with the API proxied to 5180.
