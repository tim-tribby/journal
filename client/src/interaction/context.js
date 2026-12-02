// Categorise the words around a pressed word so a few of them can stay
// visible, colour-coded, while everything else is dimmed.
//   same      other occurrences of the same word family
//   theology  a curated lexicon of theological terms
//   name      proper names (capitalised, not sentence-initial)
//   action    KJV verb forms (-eth, -est, -ed, -ing, and common irregulars)
//   phrase    the clause the pressed word sits in (between punctuation)

const THEOLOGY = new Set(`god lord spirit ghost christ jesus messiah saviour savior father son faith believe believeth grace mercy
sin sins sinner sinners covenant holy holiness righteous righteousness kingdom law commandment commandments love charity light
life death glory blessed bless blessing born again redeem redeemed redemption save saved salvation judge judgment judgement
sacrifice offering blood altar pray prayer prayed heaven heavens earth soul flesh truth word gospel repent repentance baptize
baptized baptism forgive forgiveness eternal everlasting resurrection cross temple priest prophet angel angels wisdom
sabbath peace hope joy worship praise glorify amen hallelujah alleluia creation created lamb shepherd bread wine disciple
disciples apostle apostles church elect chosen promise promised inherit inheritance curse cursed holy spirit`.split(/\s+/));

const IRREGULAR_VERBS = new Set(`said saith say spake speak went go come came cometh begat bare brought bring took take gave give
made make saw see sent send knew know heard hear arose rose stood stand sat sit fell fall slew smote smite dwelt dwell wrought
sought seek found find kept keep taught teach built build led lead fled flee drew draw ate eat drank drink began begin
answered answering called called wept weep`.split(/\s+/));

export const CATEGORIES = [
  { id: "same", label: "Same word", color: "#ffe9b8" },
  { id: "theology", label: "Theology", color: "#c9a8ff" },
  { id: "name", label: "Names", color: "#8fc7ff" },
  { id: "action", label: "Action", color: "#9ad8a8" },
  { id: "phrase", label: "Phrase", color: "#9aa0a1" },
];

export const stem = (w) => w.toLowerCase().replace(/['’]s$/, "").replace(/(eth|est|ing|ed|es|s)$/, (m, g, off) => (off >= 3 ? "" : m));

export function clauseBounds(text, start, end) {
  const stops = /[.;:!?]/;
  let a = start, b = end;
  while (a > 0 && !stops.test(text[a - 1])) a--;
  while (b < text.length && !stops.test(text[b])) b++;
  return [a, b];
}

// words: [{start,end,word}] for one verse; pressed: {start,end,word} or null
// (null when the verse is not the pressed one). Returns a category per word
// index (or null).
// `pressed` = { word, start, end } with start/end only meaningful when `inVerse`.
export function categorise(text, words, pressed, inVerse) {
  const target = pressed ? stem(pressed.word) : null;
  const [ca, cb] = inVerse ? clauseBounds(text, pressed.start, pressed.end) : [-1, -1];
  return words.map((w) => {
    if (inVerse && w.start === pressed.start) return null;          // the pressed word itself is drawn separately
    const lower = w.word.toLowerCase();
    if (target && stem(w.word) === target) return "same";
    if (THEOLOGY.has(lower)) return "theology";
    const sentenceStart = w.start === 0 || /[.!?]\s*$/.test(text.slice(Math.max(0, w.start - 3), w.start));
    if (/^[A-Z]/.test(w.word) && !sentenceStart && !["LORD", "GOD"].includes(w.word) && lower !== "i") return "name";
    if (IRREGULAR_VERBS.has(lower) || (/(eth|est|ed|ing)$/.test(lower) && lower.length > 4)) return "action";
    if (w.start >= ca && w.end <= cb) return "phrase";
    return null;
  });
}
