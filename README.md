# Bible

A single-page reader for the whole King James Bible, all 66 books back to back
on one continuous page, with section headings throughout: hand-written for
the four Gospels, and from the public-domain Berean Standard Bible for the
other 62 books (`server/data/headings.json`, about 3,000 in all). Each heading
gets a small icon chosen by keyword (`client/src/icons.jsx`).

- **Frontend:** React + Vite
- **Backend:** Express serving the text from bundled JSON (`server/data/kjv`,
  one file per book, order from `server/data/Books.json`), gzip-compressed

```bash
npm install
npm run build
npm start   # http://0.0.0.0:5180
```

`npm run dev` runs Vite on 5181 with the API proxied to 5180.

## Interaction layer

Everything on the page is tappable; vertical scrolling lives only on the
trackpad (bottom right), so every other touch is free to mean something.
Tapping the trackpad always returns the page to normal.

| Touch | What lights up | Hints offered |
| --- | --- | --- |
| Tap a word | halo around the word, neighbours brighten | Find occurrences, Mark, Parallels, Notes |
| Tap a verse number | halo around the verse | Parallels, Notes, Mark verse, Copy |
| Tap a section heading or the right edge | halo around the passage | Parallels, Notes, Go to…, Copy passage |
| Tap a book/chapter heading or the left edge | navigation rail (books + chapters) | |
| Draw a line through words | words are marked (again to unmark) | |
| Draw a circle around words | halo around the selection | Mark, Find phrase, Copy, Parallels |

Hints are chips; tap one or drag it a short way to commit. Find/Parallels/Notes
open a "hole" cut into the text just below the line, with tappable results.

### Architecture (client/src)

- `interaction/dom.js` — hit-testing without per-word DOM: caret-from-point,
  verse-relative character offsets, Ranges → rects, lasso/strike word lookup.
- `interaction/useGestures.js` — classifies a pointer path into tap / strike /
  lasso; streams the ink path while drawing.
- `interaction/actions.js` — which hint chips a focus kind offers. Add actions
  here, handle them in `commit()` in `App.jsx`.
- `Overlay.jsx` — SVG layer inside `<main>`: live ink, animated halo, marks, flashes.
- `Hints.jsx`, `Hole.jsx`, `NavRail.jsx` — the three surfaces that reveal.
- `App.jsx` — focus/hole/nav state. A verse is plain text until it is focused;
  only then is it split into word spans (same layout, no reflow).

Debug: `window.__gospels` exposes the geometry helpers and a `log` of recent
gestures (`window.__gospels.verbose = true` to echo to the console).

### Data

- `GET /api/books` — all books, chapters, verses (and Gospel headings).
- `GET /api/find?q=word` — whole-word occurrences with per-book counts.
- `GET /api/parallels/:ref` and `/api/parallels?refs=a,b` — verses in other
  books sharing rare words (IDF-weighted overlap).
- `GET /api/notes/:ref` — notes from `server/data/notes.json`
  (keys `"book ch:verse"` or `"book ch"`).

Marks persist in `localStorage` under `gospels.marks`.

### Left-edge drag: peek

Drag in from the left edge. The few lines around your finger stay frozen while
the rest of the page slides away; the previous and next sections slide in
above and below (name + two lines). Keep dragging and everything moves right
while the book list slides in, centred on the current book. Moving your finger
up and down while dragging highlights a section name or a book. Release, then
drag vertically to scroll the list, and tap a name to go there, or tap anywhere
else (or the trackpad) to return. Implementation: `Peek.jsx`
clones the on-screen sections into three clipped layers so nothing reflows.
