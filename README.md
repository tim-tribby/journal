# Bible

A single-page reader for the whole King James Bible, all 66 books back to back
on one continuous page, with section headings throughout: hand-written for
the four Gospels, and from the public-domain Berean Standard Bible for the
other 62 books (`server/data/headings.json`, about 3,000 in all). Each heading
gets a small icon chosen by keyword (`client/src/icons.jsx`).

After the Bible come the other shelves of the library, on the same page
(`server/data/library/<shelf>.json`, loaded in the order in `server/gospels.js`):
a few public-domain books from Project Gutenberg, some Wikipedia articles
(CC BY-SA), a small recipe collection and a sample reader's journal. Every
shelf is divisions of books, as the Bible is; a book's chapters may carry a
title (an article's section, a story's chapter, a recipe, a day), which is
shown as the chapter's group label. The shelf is the level above the
division everywhere: a label in the text, a line in the pinned stack, the
first level of the keypad, a row of the button keypad and a heading over the
tiles of the book view. The Gutenberg and Wikipedia files are built by a
script from the sources; the recipes and journal are written by hand.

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

Home Screen note: the status bar is solid (`apple-mobile-web-app-status-bar-style`
= default, coloured by `theme-color`) so the web view fills to the bottom edge.
iOS reads these tags when the icon is added, so re-add after changing them.

### Sticky headings

The page's own headings pin at the top as they reach it: book, group label,
chapter and section stack under the status bar at their natural size, and the
next heading of the same or a higher level pushes the pinned one out. Because
scrolling is transform-driven, `Sticky.jsx` emulates this: it measures every
heading once per layout, and each frame pins a clone of the current one over
an opaque backdrop (so nothing shows twice). Jumps land the target's lowest
heading exactly in its slot.

### Breakout (Scroll on body mode, drag left)

With Scroll on body on, dragging right-to-left breaks the section under your
finger out in stages as you drag: the paragraph spreads into verse rows with
their numbers, then each verse into phrase rows (split at punctuation), then
each phrase into word tokens. Release snaps to a stage; drag right to collapse
a stage; drag vertically to scroll; tap a verse row to go there. `Breakout.jsx`.

### Press a word (trackpad mode)

Press and hold a word: on touch-down the page dims to just that word and its
parent headings, and a panel beneath it shows the word, its reference, how
many verses use it (by book), a few other places it appears, parallels to the
verse, and any notes. Drag within half a second and the press cancels and the
stroke becomes an ordinary ink gesture. Release keeps the panel; tap the
trackpad to return. A few neighbouring words stay visible above the panel,
colour-coded: the same word family (gold), theological terms (violet), names
(blue), action words (green) and the phrase around the pressed word (grey);
see `interaction/context.js`.

### Settings: by section or by chapter

The gear in the bottom-right opens a sheet with one switch, **By chapter**.
Off (default): the unit of navigation is the headed section, with icons. On:
each chapter is one unit; the page drops section headings, and the peek shows
chapter numbers in place of icons and names. The switch persists in
`localStorage` (`gospels.settings`) and keeps your place when toggled.

**Scroll on body** (second switch): vertical drags on the text scroll the page
(same engine as the trackpad), and a rightward drag anywhere starts the peek.
Taps, ink gestures and highlights are off while it is on; the trackpad still works.

**Skip the tiles** (third switch): the first drag goes straight from the page
to the icon grid, leaving out the neighbouring-tiles stage.

**Swipe from the top** (fourth switch): the peek anchors on the pinned
headings instead of the lines under your finger. The pinned section is the
current one, the band is its text under the stack, the pinned book and group
labels stay in place through the first two stages, and the group label travels
to its row in the division view.

**Books layout** (dropdown): how the division view lays out the 66 books,
each within one to two screens: Flowing names, Three columns (left / centre /
right aligned), Bookshelf (spines sized by length), Abbreviations (one
screen), Index (two tight columns).

**Headings are live:** tap a chapter or section heading (on the page or
pinned at the top), or start a rightward drag on one, and the swipe opens at
that section and goes straight to the icon grid, skipping the tiles for that
gesture only. A book name goes straight to the division view (all the books).

### Left-edge drag: peek

Drag in from the left edge. The few lines around your finger stay frozen while
the rest of the page slides away. Keep dragging (or, after release, drag right
again on the view) to move through the stages; drag left to go back:

1. neighbouring sections slide in as cards: name plus two lines of text
2. the cards leave to the right and the band collapses while a grid of icons
   arrives from the left: the current section stays as the only named row,
   its group's icons above and below it under the **group** name, and the
   other groups stacked beyond (`server/data/groups.json`, e.g. "Creation",
   "Abraham"; books without entries group by chapter)
3. the icons dissolve and the other groups leave to the right; the current
   book's name and group rows remain, and division tiles arrive from the left
   (Pentateuch, Historical Books, Prophets, Gospels, Letters…;
   `server/data/divisions.json`), each with an icon and its books as chips

Moving the finger vertically while dragging highlights the item under it.
After release, drag up/down to scroll the list, and tap a name, icon or book
to go there; the view plays the gesture in reverse as the page arrives.
Implementation: `Peek.jsx` interpolates item positions between the stage
layouts, so each item morphs continuously.
