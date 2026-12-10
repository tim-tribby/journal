import { useSyncExternalStore } from "react";

// Where the dial's top edge is (up from the bottom of the screen) and how far open its strip is, published by the clock
// as it animates, for the buttons and the keypad card that sit above it. A small store rather than custom properties on
// the root: a property set on the root each frame has the whole document's style recalculated each frame
let state = { top: 154, open: 0 };
const subs = new Set();
export const setDial = (top, open) => {
  if (state.top === top && state.open === open) return;
  state = { top, open };
  for (const f of subs) f();
};
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
const get = () => state;
export const useDial = () => useSyncExternalStore(subscribe, get, get);
// the custom properties for an element that sits by the dial
export const dialVars = (d) => ({ "--dial-top": `${d.top.toFixed(1)}px`, "--dial-open": d.open.toFixed(3) });
