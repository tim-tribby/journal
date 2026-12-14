import { useEffect, useState } from "react";

// A very small gear in the bottom-right corner; tapping it opens a little
// sheet of toggles. Settings persist in localStorage under "gospels.settings".

const KEY = "gospels.settings";
const DEFAULTS = { byChapter: false, bodyScroll: false, skipCards: false, peekFromTop: false, bookLayout: "flow", verseNumbers: false, dialLock: false, bottomView: "buttons", keysGroups: false, keysStepped: false, tapsToKeypad: false, peekKeepBand: true, chestsStyle: "cards", tabDesign: "underline" };

export const TAB_DESIGNS = [   // the tabs of the chapters last gone to along the bottom of the open dial strip (Clock.jsx): their looks
  { id: "underline", name: "Icons", hint: "Each chapter's icon with its name under, on a line along the edge: thin under the rest, thick under the current." },
  { id: "shoulders", name: "Blocks", hint: "A block each with rounded shoulders, its foot on the strip's edge; the current one lit." },
  { id: "pills", name: "Pills", hint: "A pill about each icon: the current one filled, the rest outlined; the names under." },
  { id: "folders", name: "Folders", hint: "File-folder tabs with sloping sides, the current one in front and brighter." },
];

export const BOTTOM_VIEWS = [
  { id: "buttons", name: "Buttons", hint: "Rows of buttons: chapter digits, sections, books, divisions and the shelves of the library. The lit ones are where you are." },
  { id: "dial", name: "Dial", hint: "A quarter dial in the corner that opens into a strip (with Scroll on body)." },
  { id: "none", name: "Hidden", hint: "Nothing along the bottom." },
];

export const BOOK_LAYOUTS = [
  { id: "flow", name: "Flowing names", hint: "Names wrap under each division." },
  { id: "columns", name: "Three columns", hint: "Left, centre and right aligned columns." },
  { id: "shelf", name: "Bookshelf", hint: "Spines, taller for longer books." },
  { id: "abbr", name: "Abbreviations", hint: "Gen · Exo · Lev … the whole Bible in one screen." },
  { id: "index", name: "Index", hint: "Two tight columns, like a table of contents." },
];

export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { ...DEFAULTS }; }
}

export default function Settings({ settings, onChange, onResetSticky, onChests }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(settings)); }, [settings]);

  const toggle = (k) => onChange({ ...settings, [k]: !settings[k] });
  const set = (k, v) => onChange({ ...settings, [k]: v });

  return (
    <>
      {open && <div className="settings-scrim" onClick={() => setOpen(false)} />}
      <button type="button" className={`settings-gear ${open ? "open" : ""}`} aria-label="Settings" aria-expanded={open}
        onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      </button>
      {open && (
        <div className="settings-sheet" role="dialog" aria-label="Settings">
          <div className="settings-title">Settings</div>
          <div className="settings-row">
            <span>
              <b>Chests</b>
              <small>Four chests of icons, one per chapter you have read: the hour, the day, the week and older. Tap one to go there.</small>
            </span>
            <button type="button" className="settings-btn" onClick={() => { setOpen(false); onChests?.(); }}>Open</button>
          </div>
          <label className="settings-row">
            <span>
              <b>By chapter</b>
              <small>{settings.byChapter ? "Chapters are the unit: chapter numbers, no section names." : "Sections are the unit: headed passages with icons, no chapter labels."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.byChapter} className={`switch ${settings.byChapter ? "on" : ""}`}
              onClick={() => toggle("byChapter")}>
              <i />
            </button>
          </label>
          <label className="settings-row">
            <span>
              <b>Keep the passage</b>
              <small>{settings.peekKeepBand ? "The lines around your finger stay through the section and book views of the peek." : "The lines around your finger fold away as the section view arrives."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.peekKeepBand} className={`switch ${settings.peekKeepBand ? "on" : ""}`}
              onClick={() => toggle("peekKeepBand")}>
              <i />
            </button>
          </label>
          <label className="settings-row">
            <span>
              <b>Verse numbers</b>
              <small>{settings.verseNumbers ? "Small numbers mark each verse in the text." : "Verses run together as prose."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.verseNumbers} className={`switch ${settings.verseNumbers ? "on" : ""}`}
              onClick={() => toggle("verseNumbers")}>
              <i />
            </button>
          </label>
          <label className="settings-row">
            <span>
              <b>Scroll on body</b>
              <small>{settings.bodyScroll ? "Drag the text to scroll; drag right anywhere to peek. Taps and ink are off." : "The trackpad scrolls; the text is for tapping and drawing."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.bodyScroll} className={`switch ${settings.bodyScroll ? "on" : ""}`}
              onClick={() => toggle("bodyScroll")}>
              <i />
            </button>
          </label>
          <label className="settings-row">
            <span>
              <b>Bottom view</b>
              <small>{BOTTOM_VIEWS.find((l) => l.id === settings.bottomView)?.hint}</small>
            </span>
            <select className="select" value={settings.bottomView} onChange={(e) => set("bottomView", e.target.value)}>
              {BOTTOM_VIEWS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          {settings.bottomView === "buttons" && <label className="settings-row">
            <span>
              <b>Taps open the keypad</b>
              <small>{settings.tapsToKeypad ? "A tap on a heading, the left edge or Go to… opens the keypad at that book." : "Headings open the tiles; the left edge and Go to… open the rail."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.tapsToKeypad} className={`switch ${settings.tapsToKeypad ? "on" : ""}`}
              onClick={() => toggle("tapsToKeypad")}>
              <i />
            </button>
          </label>}
          {settings.bottomView === "buttons" && <label className="settings-row">
            <span>
              <b>One level at a time</b>
              <small>{settings.keysStepped ? "A 12-key pad: pick a shelf, a division, then a book, then type the chapter." : "Every level at once: a row of keys for each."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.keysStepped} className={`switch ${settings.keysStepped ? "on" : ""}`}
              onClick={() => toggle("keysStepped")}>
              <i />
            </button>
          </label>}
          {settings.bottomView === "buttons" && settings.keysStepped && <label className="settings-row">
            <span>
              <b>Recent tabs</b>
              <small>{TAB_DESIGNS.find((l) => l.id === settings.tabDesign)?.hint}</small>
            </span>
            <select className="select" value={settings.tabDesign} onChange={(e) => set("tabDesign", e.target.value)}>
              {TAB_DESIGNS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>}
          {settings.bottomView === "buttons" && <label className="settings-row">
            <span>
              <b>Section groups on the keypad</b>
              <small>{settings.keysGroups ? "A row of the current book's groups, between the books and the chapter digits." : "No groups row: books and chapter digits only."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.keysGroups} className={`switch ${settings.keysGroups ? "on" : ""}`}
              onClick={() => toggle("keysGroups")}>
              <i />
            </button>
          </label>}
          {settings.bottomView === "dial" && <label className="settings-row">
            <span>
              <b>Dial lanes in step</b>
              <small>{settings.dialLock ? "Chapters and group names share one scale and move together." : "Each dial lane moves at its own pace."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.dialLock} className={`switch ${settings.dialLock ? "on" : ""}`}
              onClick={() => toggle("dialLock")}>
              <i />
            </button>
          </label>}
          <label className="settings-row">
            <span>
              <b>Skip the tiles</b>
              <small>{settings.skipCards ? "The first drag goes straight to the icon grid." : "The first drag shows the neighbouring tiles, the second the books."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.skipCards} className={`switch ${settings.skipCards ? "on" : ""}`}
              onClick={() => toggle("skipCards")}>
              <i />
            </button>
          </label>
          <label className="settings-row">
            <span>
              <b>Swipe from the top</b>
              <small>{settings.peekFromTop ? "Drag right anywhere: the swipe starts from the pinned headings and carries them through the stages." : "Drag from the left edge: the swipe starts from the lines under your finger."}</small>
            </span>
            <button type="button" role="switch" aria-checked={settings.peekFromTop} className={`switch ${settings.peekFromTop ? "on" : ""}`}
              onClick={() => toggle("peekFromTop")}>
              <i />
            </button>
          </label>
          <label className="settings-row">
            <span>
              <b>Books layout</b>
              <small>{BOOK_LAYOUTS.find((l) => l.id === settings.bookLayout)?.hint}</small>
            </span>
            <select className="select" value={settings.bookLayout} onChange={(e) => set("bookLayout", e.target.value)}>
              {BOOK_LAYOUTS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <div className="settings-row">
            <span>
              <b>Pinned headings</b>
              <small>The stack at the top shrinks under a drag up. This shows every line again.</small>
            </span>
            <button type="button" className="settings-btn" onClick={() => onResetSticky?.()}>Reset</button>
          </div>
        </div>
      )}
    </>
  );
}
