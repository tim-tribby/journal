// Minimal 16px line icons. Each entry: [regex over heading text, svg path(s)].
const P = {
  cross: "M12 3v18M6 9h12",
  sunrise: "M4 18h16M12 10V6M7 13l-1.5-1.5M17 13l1.5-1.5M8 18a4 4 0 0 1 8 0",
  seed: "M12 20c-5 0-8-4-8-8 0-2 1-5 4-6 3 2 4 5 4 9M12 20c5 0 8-4 8-8 0-2-1-5-4-6-3 2-4 5-4 9M12 20v-6",
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  hands: "M12 4v8M8 7l4 5 4-5M8 20v-6a4 4 0 0 1 8 0v6",
  wave: "M3 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0",
  bread: "M5 11a7 5 0 0 1 14 0v7H5zM9 11v7M15 11v7",
  cup: "M7 4h10l-1 9a4 4 0 0 1-8 0zM12 17v3M9 20h6",
  scroll: "M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 9h8M8 13h8",
  star: "M12 3l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9L6.7 19.5l1.1-6L3.4 9.3l6-.8z",
  lamp: "M9 3h6l1 7H8zM12 10v4M8 18h8M10 21h4",
  crown: "M4 17h16l1-9-5 4-4-6-4 6-5-4zM4 20h16",
  door: "M6 3h12v18H6zM14 12h.01",
  tree: "M12 21v-5M7 16h10l-3-4h2l-4-5-4 5h2z",
  coin: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v8M9.5 10.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4",
  sheep: "M7 10a3 3 0 0 1 5-2 3 3 0 0 1 5 2 3 3 0 0 1 0 6H7a3 3 0 0 1 0-6zM9 16v4M15 16v4",
  people: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM2 20a6 6 0 0 1 12 0M14 20a4 4 0 0 1 8 0",
  eye: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  dove: "M4 14c3 1 6 0 8-3 1-2 3-4 6-4l2 2-2 1c0 3-2 6-5 7l-4 4-1-4-4-3z",
  water: "M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z",
  temple: "M3 20h18M5 20V10M9 20V10M15 20V10M19 20V10M3 10h18L12 4z",
  sword: "M14 4l6 6-9 9-3 1-3-3 1-3zM5 19l-2 2M11 7l6 6",
  tomb: "M5 21V10a7 7 0 0 1 14 0v11zM9 21v-5h6v5",
  baby: "M12 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM6 22v-5a6 6 0 0 1 12 0v5",
  speech: "M4 5h16v10H9l-5 4z",
  mountain: "M3 20l6-11 4 6 2-3 6 8z",
  question: "M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.4-1.5 2.4M12 18h.01",
  home: "M4 11l8-7 8 7v9H4zM10 20v-6h4v6",
  fish: "M3 12c3-4 7-6 11-6 3 3 3 9 0 12-4 0-8-2-11-6zM14 6l6 6-6 6M8 11h.01",
  book: "M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zM4 20V5M8 7h7",
  eraser: "M14 4l6 6-9 9H7l-3-3zM8 11l5 5M9 20h11",
};

const RULES = [
  [/crucif|cross|pierced|delivered to be crucified|delivered to pilate/i, "cross"],
  [/resurrection|appears|ascension|emmaus|risen/i, "sunrise"],
  [/buried|tomb|guard at the tomb|death of jesus|death of lazarus|death of john|kill/i, "tomb"],
  [/birth|genealogy|boy jesus|children|infant|baby|born again/i, "baby"],
  [/wise men|star|magnif|angels|shepherds and the angels/i, "star"],
  [/baptis|living water|water|wedding at cana|woman of samaria/i, "water"],
  [/holy spirit|dove|word became flesh/i, "dove"],
  [/sower|seed|mustard|weeds|vine|fig tree|tree|fruit|harvest|vineyard|tenants|barren/i, "seed"],
  [/sheep|shepherd|lost|prodigal/i, "sheep"],
  [/coin|talents|minas|taxes|treasure|rich|money|offering|manager|dishonest|pearl|debt|laborers/i, "coin"],
  [/feeds|bread|supper|passover|banquet|feast|salt/i, "bread"],
  [/fish|first disciples|calls|net|seven disciples/i, "fish"],
  [/storm|walks on|water|sea|boat/i, "wave"],
  [/pray|gethsemane|mount of olives|high priestly|lord's prayer|ask, seek/i, "hands"],
  [/heal|leper|blind|deaf|paralytic|withered|raises|restored|lazarus|sick|demon|unclean spirit|disabling/i, "heart"],
  [/temple|synagogue|pool/i, "temple"],
  [/lamp|light|salt and light|lamp under/i, "lamp"],
  [/king|kingdom|crown|triumphal|son of man|christ|messiah|whose son|lord of the sabbath|chosen servant/i, "crown"],
  [/narrow|door|gate|knock|house on the rock|build/i, "door"],
  [/sword|betray|arrest|denies|denial|plot|mocked|woe|judgment|hypocri|accuser|persecution|wars/i, "sword"],
  [/transfiguration|mountain|sermon on the mount|beatitudes/i, "mountain"],
  [/widow|mother|brothers|martha|mary|peter|thomas|zacchaeus|nathanael|philip|matthew|levi|centurion|apostles|twelve|seventy|disciples|greeks|greatest|servants|people|crowd|multitude|women/i, "people"],
  [/see|eye|blindness|watch|signs|sign of jonah|knows|witness|investigate/i, "eye"],
  [/question|who |why|can this|what defiles|demand|ask|challenged|about|\?/i, "question"],
  [/parable|teach|commandment|law|golden rule|oaths|divorce|anger|lust|retaliation|love your|do not|anxious|fasting|giving|judging|rewards|fear|ready|repent|cost|discipleship|follow|way, and the truth|bread of life|good shepherd|true vine|i am/i, "scroll"],
  [/cup|thirst/i, "cup"],
  [/nazareth|home|return|flight|egypt|village/i, "home"],
  [/dedication|purpose of this book|testimony|words|prophecy|scripture/i, "book"],
];

export function iconFor(heading) {
  for (const [re, key] of RULES) if (re.test(heading)) return key;
  return "speech";
}

export function Icon({ name }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? P.speech} />
    </svg>
  );
}
