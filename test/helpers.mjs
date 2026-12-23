// What the tests share. The mock page imports this file too, so nothing here may need Node at load.
export { fakeRoam } from "./fake-roam.mjs";

const LAST_LINE = "export default { onload, onunload };";

export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

// Where layout history would go, in memory. `entries` maps an id to its entry.
export function memoryBackend() {
  const entries = new Map();
  return {
    entries,
    all: async (board) => [...entries.values()].filter((e) => e.board === board),
    put: async (e) => { entries.set(e.id, e); },
    del: async (id) => { entries.delete(id); },
    swap: async (e, id) => { entries.delete(id); entries.set(e.id, e); },
  };
}

// A clock that moves only when told to. Pass `globals` to loadExt; setting `time` moves the
// time of day without running timers.
export function fakeClock() {
  const timers = new Map();
  let made = 0, elapsed = 0;
  const clock = {
    time: Date.UTC(2026, 0, 5, 9),
    globals: {
      setTimeout: (fn, ms = 0) => { timers.set(++made, { fn, at: elapsed + ms }); return made; },
      clearTimeout: (id) => { timers.delete(id); },
      Date: class extends Date { static now() { return clock.time; } },
    },
    // Runs the timers due in the next `ms`, in order, letting promises settle around each.
    async advance(ms) {
      const end = elapsed + ms;
      const to = (at) => { clock.time += at - elapsed; elapsed = at; };
      for (;;) {
        await new Promise((r) => setImmediate(r));
        const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!next) return to(end);
        timers.delete(next[0]);
        to(Math.max(elapsed, next[1].at));
        next[1].fn();
      }
    },
  };
  return clock;
}

// Evaluates extension.js as shipped, with only its export line swapped for a way in.
//   ext.fn.name(...)      calls a top-level function
//   ext.stub({ name })    replaces top-level functions, for the extension's own calls too
//   ext.B                 the open board session (get and set)
// `globals` adds or replaces what the file sees as globals: document, setTimeout, Date, console…
export function loadExt({ roam, globals = {} }) {
  // Not an import: the mock page loads this module in a browser.
  const { readFileSync } = process.getBuiltinModule("node:fs");
  const src = readFileSync(new URL("../extension.js", import.meta.url), "utf8").trimEnd();
  if (!src.endsWith("\n" + LAST_LINE)) throw new Error("extension.js must end with: " + LAST_LINE);

  const names = [...src.matchAll(/^(?:async )?function (\w+)|^const (\w+) = (?:async )?(?:\([^)]*\)|\w+) =>/gm)].map((m) => m[1] || m[2]);
  const way = `return {
    get B() { return B; }, set B(v) { B = v; },
    fn: { ${names.map((n) => `get ${n}() { return ${n}; }`).join(", ")} },
    set: { ${names.map((n) => `${n}: (v) => { ${n} = v; }`).join(", ")} },
  };`;

  const scope = {
    window: new EventTarget(),
    localStorage: memoryStorage(),
    navigator: { platform: "MacIntel" }, // key names in messages follow it
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    document: { activeElement: null }, // undo looks where the cursor is
    ...globals,
  };
  scope.window.roamAlphaAPI ??= roam.api;
  const inside = new Function(...Object.keys(scope), `"use strict"; ${src.slice(0, -LAST_LINE.length)}\n${way}\n//# sourceURL=extension.js`)(...Object.values(scope));

  return {
    roam,
    fn: inside.fn,
    toasts: [],
    get B() { return inside.B; },
    set B(v) { inside.B = v; },
    // Functions written as `const name = () =>` can be called but not replaced.
    stub(impls) {
      for (const [name, impl] of Object.entries(impls)) {
        if (!inside.set[name]) throw new Error("extension.js has no top-level function " + name);
        inside.set[name](impl);
      }
    },
  };
}

// Opens a board session without a page to draw on: the layout is saved on the page's
// {{workbench}} block and read back, as openBoard does, and drawing is stubbed out.
// What toast() would say collects in ext.toasts. Layout history goes to `history`, a backend.
export function board(ext, { cards, sections = [], edges = [], pageUid = "page", history = memoryBackend() }) {
  const { roam, fn } = ext;
  const layoutUid = fn.findLayoutBlock(pageUid);
  if (!layoutUid) throw new Error(`board(): the page "${pageUid}" needs a { string: "{{workbench}}" } block`);
  const props = { "workbench-layout": JSON.stringify({ v: 1, cards, sections, edges }) };
  roam.api.data.block.update({ block: { uid: layoutUid, props } });
  roam.writes.pop(); // setup, not something the extension wrote
  const store = fn.makeStore(layoutUid);

  ext.toasts = [];
  ext.stub({
    applyView() {}, renderAll() {}, renderSelTools() {}, refreshSelClasses() {}, placeFmtBar() {},
    toast: (msg) => { ext.toasts.push(msg); },
  });
  const rect = { left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 };
  ext.B = {
    pageUid,
    pageTitle: roam.block(pageUid).title,
    layoutUid,
    store,
    history: fn.makeHistory(history),
    layout: store.read(),
    view: { x: 0, y: 0, s: 1 },
    content: new Map(),
    heights: new Map(),
    cardEls: new Map(),
    secEls: new Map(),
    sel: new Set(),
    selEdge: null,
    editing: null,
    newCards: new Set(),
    watches: new Map(),
    undo: [],
    redo: [],
    drag: null,
    space: false,
    dark: false,
    fs: 1,
    font: "sans",
    els: { viewport: { getBoundingClientRect: () => rect }, seltools: {} },
  };
  fn.refreshAllContent();
  return ext.B;
}

// Waits until something is so. For what takes seconds of real time, which a busy machine stretches.
export async function until(so, ms = 30000) {
  const end = Date.now() + ms;
  while (!so()) {
    if (Date.now() > end) throw new Error("it never came to: " + so);
    await new Promise((r) => setTimeout(r, 10));
  }
}
