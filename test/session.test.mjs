// The board and Roam side by side: which page a board opens on, when it closes, and who gets the keys.
import test from "node:test";
import assert from "node:assert/strict";
import { board, fakeClock, fakeRoam, loadExt, memoryBackend } from "./helpers.mjs";

const OPEN = "Blackboard: Open board for this page";
const PROP = "workbench-layout";
const saved = (uid) => ({ [PROP]: JSON.stringify({ v: 1, cards: [{ id: "c_" + uid, uid, x: 0, y: 0, w: 360 }], sections: [], edges: [] }) });

// An element that knows what it is inside: `in` is a list of the selectors around it.
const el = (tagName, { root = false, in: around = [], editable = false } = {}) => ({
  tagName, root, isContentEditable: editable, classList: { contains: () => false }, blurs: 0,
  closest(sel) { return sel.split(",").some((s) => around.includes(s.trim())) ? this : null; },
  blur() { this.blurs++; this.onblur && this.onblur(); },
});
const SIDE = { in: ["#right-sidebar"] };

// A page target whose listeners' errors reach the test, where Node would only log them.
function pageTarget() {
  const target = new EventTarget(), add = target.addEventListener;
  target.addEventListener = (type, fn, opts) => add.call(target, type, (e) => {
    try { fn(e); } catch (x) { e.error = x; }
  }, opts);
  return target;
}

// The extension loaded and listening, on two pages that each have a board, with the main window on Lamps.
// Time moves only by t.clock.advance.
function start() {
  const roam = fakeRoam([
    { uid: "lamps", title: "Lamps", children: [
      { uid: "lampsWb", string: "{{workbench}}", props: saved("oil") },
      { uid: "oil", string: "Oil", children: [{ uid: "wick", string: "Wick" }] },
      { uid: "glass", string: "Glass" },
    ] },
    { uid: "boats", title: "Boats", children: [{ uid: "boatsWb", string: "{{workbench}}", props: saved("keel") }, { uid: "keel", string: "Keel" }] },
    { uid: "other", title: "Other" },
  ]);
  const clock = fakeClock(), history = memoryBackend();
  const body = el("BODY");
  const document = Object.assign(pageTarget(), { body, activeElement: body, getElementById: () => ({ remove() {} }) });
  body.classList = { add() {}, remove() {} };
  const window = pageTarget(), logs = [];
  const ext = loadExt({ roam, globals: { ...clock.globals, window, document, console: { ...console, warn: (...a) => logs.push(a) } } });
  const t = { ext, roam, clock, document, window, history, logs, went: [], body };
  t.root = { contains: (x) => !!x && !!x.root, remove() {}, classList: { add() {}, remove() {} } };
  const { makeHistory } = ext.fn, nothing = {};
  for (const n of ["applyTheme", "applyTextSize", "applyFont", "applyView", "renderAll", "renderSelTools", "refreshSelClasses", "fit", "offerPlaceAll", "placeFmtBar"]) nothing[n] = () => {};
  ext.toasts = [];
  t.stubs = () => ext.stub({
    ...nothing, themeIsDark: () => false, defaultFont: () => "sans", makeHistory: () => makeHistory(history),
    toast: (msg) => { ext.toasts.push(msg); },
    notice: (msg) => { ext.toasts.push(msg); return { remove() {} }; },
    buildDom: () => { ext.B.dock = "docked"; ext.B.els = { root: t.root, seltools: {} }; },
  });
  t.stubs();
  const { mainWindow } = roam.api.ui;
  for (const name of ["openPage", "openBlock"]) {
    const go = mainWindow[name];
    mainWindow[name] = (a) => { t.went.push((a.page || a.block).uid); return go(a); };
  }
  ext.fn.onload();

  // An event as the page would send it; `at` is what it happened on.
  t.send = (to, type, at, props = {}) => {
    const e = new Event(type, { cancelable: true });
    e.stops = 0;
    e.stopPropagation = () => { e.stops++; };
    for (const [k, value] of Object.entries({ target: at, ...props })) Object.defineProperty(e, k, { value });
    to.dispatchEvent(e);
    if (e.error) throw e.error;
    return e;
  };
  t.press = (at) => t.send(document, "pointerdown", at);
  t.key = (key, mods = {}, at = document.activeElement) => t.send(window, "keydown", at, { key, code: "", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods });
  t.paste = (text) => t.send(window, "paste", document.activeElement, { clipboardData: { files: [], getData: () => text } });
  t.focus = (at) => { document.activeElement = at; t.send(document, "focusin", at); };
  t.checkLeft = async () => { const done = ext.fn.checkLeft(); await clock.advance(400); return done; };
  t.navigate = (uid) => { roam.mainUid = uid; t.send(window, "hashchange", window); };
  return t;
}
const untouched = (e) => !e.defaultPrevented && !e.stops;

// ---- opening

test("opening a board from another page goes to its page first, and the board stays open", async () => {
  const t = start();
  t.roam.mainUid = "other";
  let at;
  const { openBoard } = t.ext.fn;
  t.ext.stub({ openBoard: (...a) => { at = t.roam.mainUid; return openBoard(...a); } });
  await t.ext.fn.openBoardFor("oil"); // the button's block, say in the sidebar
  assert.deepEqual(t.went, ["lamps"]);
  assert.equal(at, "lamps");
  t.send(t.window, "hashchange", t.window); // the address change arrives late
  await t.checkLeft();
  assert.equal(t.ext.B.pageUid, "lamps");
  assert.deepEqual(t.roam.writes, []);
});

test("address changes on the way to the board's page don't close anything", async () => {
  const t = start();
  await t.ext.fn.openBoardFor("lamps");
  const { mainWindow } = t.roam.api.ui, { openPage } = mainWindow, seen = [];
  mainWindow.openPage = async (a) => { await openPage(a); await t.ext.fn.checkLeft(); seen.push(t.ext.B && t.ext.B.pageUid); };
  await t.ext.fn.openBoardFor("boats");
  assert.deepEqual(seen, ["lamps"]);
  assert.equal(t.ext.B.pageUid, "boats");
});

test("a board waits until Roam says it is on the page", async () => {
  const t = start();
  t.roam.mainUid = "other";
  t.roam.api.ui.mainWindow.openPage = async () => {}; // done, but the page follows later
  t.ext.fn.openBoardFor("lamps");
  await t.clock.advance(200);
  assert.equal(t.ext.B, null);
  t.roam.mainUid = "lamps";
  await t.clock.advance(1000);
  assert.equal(t.ext.B.pageUid, "lamps");
});

const FAILED = ["Roam didn't go to the board's page, so the board wasn't opened."];
const never = () => new Promise(() => {});

test("a board doesn't open over another page if Roam won't go to its own, and says so", async () => {
  for (const openPage of [async () => { throw new Error("no"); }, async () => {}, never]) {
    const t = start(), { mainWindow } = t.roam.api.ui, real = mainWindow.openPage;
    t.roam.mainUid = "other";
    mainWindow.openPage = openPage;
    t.ext.fn.openBoardFor("lamps");
    await t.clock.advance(5000);
    assert.equal(t.ext.B, null);
    assert.deepEqual(t.ext.toasts, FAILED);
    // The failed trip is over: a board opened now closes when its page is left.
    mainWindow.openPage = real;
    t.ext.fn.openBoardFor("lamps");
    await t.clock.advance(1000);
    assert.equal(t.ext.B.pageUid, "lamps");
    t.navigate("other");
    await t.clock.advance(1000);
    assert.equal(t.ext.B, null);
  }
});

test("a board still opens if Roam won't say where it is", async () => {
  const no = async () => { throw new Error("no"); };
  for (const [uid, view] of [[no, no], [async () => null, async () => null]]) {
    const t = start();
    Object.assign(t.roam.api.ui.mainWindow, { openPage: never, getOpenPageOrBlockUid: uid, getOpenView: view });
    t.ext.fn.openBoardFor("lamps");
    await t.clock.advance(5000);
    assert.equal(t.ext.B.pageUid, "lamps");
    assert.deepEqual(t.ext.toasts, []);
  }
});

test("going elsewhere during a trip ends it: the open board closes, nothing opens, and nothing is said", async () => {
  for (const uid of ["other", null]) { // null: daily notes
    const t = start();
    t.ext.fn.openBoardFor("lamps");
    await t.clock.advance(1000);
    t.roam.api.ui.mainWindow.openPage = async () => {}; // slow, and the user goes elsewhere first
    t.ext.fn.openBoardFor("boats");
    await t.clock.advance(100);
    t.navigate(uid);
    await t.clock.advance(800);
    assert.equal(t.ext.B, null);
    await t.clock.advance(5000);
    assert.equal(t.ext.B, null);
    assert.deepEqual(t.ext.toasts, []);
  }
});

test("going elsewhere while openPage hangs isn't reported as Roam's failure", async () => {
  const t = start();
  t.roam.mainUid = "other";
  t.roam.api.ui.mainWindow.openPage = never;
  t.ext.fn.openBoardFor("lamps");
  await t.clock.advance(100);
  t.navigate("boats");
  await t.clock.advance(5000);
  assert.equal(t.ext.B, null);
  assert.deepEqual(t.ext.toasts, []);
});

test("another page seen only in passing doesn't end a trip", async () => {
  const t = start();
  t.roam.mainUid = "other";
  t.roam.api.ui.mainWindow.openPage = async () => {};
  t.ext.fn.openBoardFor("lamps");
  await t.clock.advance(100);
  t.navigate("boats");
  await t.clock.advance(200);
  t.navigate("lamps");
  await t.clock.advance(1000);
  assert.equal(t.ext.B.pageUid, "lamps");
});

test("a slow trip to one board doesn't leave a second one open over the first one's page", async () => {
  const t = start(), { mainWindow } = t.roam.api.ui, { openPage } = mainWindow;
  let land;
  mainWindow.openPage = ({ page }) => (page.uid === "boats" ? new Promise((done) => { land = () => { t.navigate("boats"); done(); }; }) : openPage({ page }));
  t.ext.fn.openBoardFor("boats");
  await t.clock.advance(100);
  t.ext.fn.openBoardFor("lamps"); // Roam still says Lamps
  await t.clock.advance(1000);
  assert.equal(t.ext.B.pageUid, "lamps");
  assert.deepEqual(t.went, ["lamps"]); // sent there all the same, to come after Boats
  land();
  await t.clock.advance(1000);
  assert.equal(t.ext.B, null);
});

test("opening on the board's own page doesn't navigate", async () => {
  const t = start();
  await t.roam.commands.get(OPEN)();
  assert.deepEqual(t.went, []);
  assert.equal(t.ext.B.pageUid, "lamps");
});

test("opening while zoomed into a block goes to the page", async () => {
  const t = start();
  t.roam.mainUid = "wick";
  await t.roam.commands.get(OPEN)();
  assert.deepEqual(t.went, ["lamps"]);
  assert.equal(t.ext.B.pageUid, "lamps");
});

test("a second board replaces the first, saving it", async () => {
  const t = start();
  await t.ext.fn.openBoardFor("lamps");
  t.ext.B.layout.cards[0].x = 70;
  t.ext.fn.scheduleSave();
  await t.ext.fn.openBoardFor("boats");
  assert.equal(t.ext.B.pageUid, "boats");
  assert.equal(JSON.parse(t.roam.block("lampsWb").props[PROP]).cards[0].x, 70);
  assert.equal(t.roam.mainUid, "boats");
});

test("of two boards asked for at once, the last one opens", async () => {
  const t = start();
  t.roam.mainUid = "other";
  await Promise.all([t.ext.fn.openBoardFor("lamps"), t.ext.fn.openBoardFor("boats")]);
  assert.equal(t.ext.B.pageUid, "boats");
  assert.equal(t.roam.mainUid, "boats");
});

test("going elsewhere while a board is opening closes it", async () => {
  const t = start();
  const { openBoard } = t.ext.fn;
  t.ext.stub({ openBoard: async (...a) => { t.navigate("other"); return openBoard(...a); } });
  t.ext.fn.openBoardFor("lamps");
  await t.clock.advance(1000);
  assert.equal(t.ext.B, null);
});

// ---- leaving

test("going to another page, or into a block, saves and closes the board", async () => {
  for (const uid of ["other", "oil"]) {
    const t = start();
    t.ext.fn.openBoardFor("lamps");
    await t.clock.advance(1000);
    t.ext.B.layout.cards[0].x = 70;
    t.ext.fn.scheduleSave();
    t.navigate(uid);
    await t.clock.advance(1000);
    assert.equal(t.ext.B, null, uid);
    assert.equal(JSON.parse(t.roam.block("lampsWb").props[PROP]).cards[0].x, 70);
  }
});

test("daily notes count as leaving, with no uid or with the top page's", async () => {
  for (const uid of [null, "lamps"]) {
    const t = start();
    await t.ext.fn.openBoardFor("lamps");
    t.roam.mainUid = uid;
    t.roam.api.ui.mainWindow.getOpenView = async () => ({ type: "log", uids: ["lamps", "boats"] });
    await t.checkLeft();
    assert.equal(t.ext.B, null);
  }
});

test("an address change on the board's own page, or an answer that can't be read, leaves it open", async () => {
  const t = start(), { mainWindow } = t.roam.api.ui;
  await t.ext.fn.openBoardFor("lamps");
  await t.checkLeft();
  assert.equal(t.ext.B.pageUid, "lamps");
  const no = async () => { throw new Error("no"); };
  for (const [uid, view] of [[async () => null, async () => null], [async () => "", undefined], [no, no], [async () => "lamps", no]]) {
    mainWindow.getOpenPageOrBlockUid = uid;
    mainWindow.getOpenView = view;
    await t.checkLeft();
    assert.equal(t.ext.B.pageUid, "lamps");
  }
});

test("the board closes when Roam changes its address before its page", async () => {
  const t = start();
  t.ext.fn.openBoardFor("lamps");
  await t.clock.advance(1000);
  t.navigate("lamps");
  await t.clock.advance(100);
  t.roam.mainUid = "other";
  await t.clock.advance(1000);
  assert.equal(t.ext.B, null);
});

// ---- who gets the keys

const withSelection = async (t) => {
  await t.ext.fn.openBoardFor("lamps");
  t.ext.B.sel.add("c_oil");
  return t.ext.fn.snap();
};

test("with the keys in Roam, keys and pastes there leave the board alone", async () => {
  const t = start(), before = await withSelection(t);
  for (const sel of ["#right-sidebar", ".rm-topbar", ".roam-sidebar-container"]) {
    t.ext.B.keys = "board";
    t.press(el("DIV", { in: [sel] }));
    assert.equal(t.ext.B.keys, "roam", sel);
  }
  for (const e of [t.key("Backspace"), t.key("z", { metaKey: true }), t.key("n"), t.key("Meta"), t.paste("Some text")]) assert.ok(untouched(e), e.key || e.type);
  assert.equal(t.ext.fn.snap(), before);
  assert.deepEqual(t.roam.writes, []);
  assert.deepEqual(t.ext.toasts, []); // ⌘Z didn't even look for something to undo
});

test("the command still opens a board while Roam has the keys, and the new board has them", async () => {
  const t = start();
  await withSelection(t);
  const button = el("BUTTON", SIDE);
  t.press(button);
  t.document.activeElement = button;
  await t.roam.commands.get(OPEN)();
  assert.equal(t.ext.B.keys, "board");
  assert.equal(button.blurs, 1); // or Enter would press it again
});

test("a press on the board brings the keys back, and carries on to what it hit", async () => {
  const t = start();
  await withSelection(t);
  t.press(el("DIV", SIDE));
  assert.ok(untouched(t.press(el("DIV", { root: true }))));
  assert.equal(t.ext.B.keys, "board");
  assert.ok(t.key("Backspace").defaultPrevented);
  assert.equal(t.ext.B.layout.cards.length, 0);
});

test("a popup that is neither Roam's chrome nor the board leaves the keys where they are", async () => {
  const t = start();
  await withSelection(t);
  for (const keys of ["board", "roam"]) {
    t.ext.B.keys = keys;
    t.press(el("DIV", { in: [".bp3-portal"] }));
    assert.equal(t.ext.B.keys, keys);
  }
});

test("pressing in Roam's chrome ends a card edit; a popup doesn't", async () => {
  const t = start();
  await withSelection(t);
  let edits = 0;
  t.ext.stub({ exitEdit: () => { edits++; } });
  t.press(el("DIV", { in: [".bp3-portal"] }));
  assert.equal(edits, 0);
  t.press(el("DIV", SIDE));
  assert.equal(edits, 1);
});

test("a card edit still on its way doesn't start once Roam is pressed", async () => {
  const t = start();
  await withSelection(t);
  Object.assign(t.ext.B.els, { viewport: { getBoundingClientRect: () => ({ width: 1200, height: 800 }) } });
  t.ext.B.cardEls.set("c_oil", {});
  t.ext.fn.cardById("c_oil").y = 5000;
  t.ext.stub({ select() {}, animateTo: async () => { t.press(el("DIV", SIDE)); } }); // the card is brought into view first
  await t.ext.fn.enterEdit("c_oil");
  assert.equal(t.ext.B.editing, null);
});

test("a new card is cleared away, block and all, if Roam is pressed before its edit starts", async () => {
  for (const note of [false, true]) {
    const t = start();
    await withSelection(t);
    const viewport = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }) };
    Object.assign(t.ext.B.els, { viewport });
    let drawn = 0;
    t.ext.stub({
      select() {}, animateTo: async () => { t.press(el("DIV", SIDE)); },
      renderAll: () => { drawn++; for (const c of t.ext.B.layout.cards) t.ext.B.cardEls.set(c.id, {}); },
    });
    await (note ? t.ext.fn.newNoteAt(5000, 5000) : t.ext.fn.newCardAt(5000, 5000));
    await new Promise((r) => setImmediate(r));
    assert.equal(t.ext.B.keys, "roam");
    // The press may be putting the cursor in the card's window, and Roam does that a moment later.
    if (!note) assert.equal(t.ext.B.layout.cards.length, 2);
    await t.clock.advance(200);
    assert.deepEqual(t.ext.B.layout.cards.map((c) => c.id), ["c_oil"]);
    assert.equal(t.ext.B.newCards.size, 0);
    assert.equal(drawn, note ? 2 : 3);
    assert.deepEqual(t.roam.block("lamps").children, ["lampsWb", "oil", "glass"]);
  }
});

// ---- new cards left empty

// A new card on Lamps with its editor open. `ta` is the text box: { uid, value, saves }, where
// `saves` is what Roam stores 60ms after the cursor leaves. Without `ta` the box is already gone.
async function newCard(t, ta) {
  await withSelection(t);
  const { enterEdit } = t.ext.fn;
  t.ext.stub({ enterEdit() {} });
  await t.ext.fn.newCardAt(0, 0);
  const { B } = t.ext, c = B.layout.cards.at(-1);
  const save = (uid, string) => t.clock.globals.setTimeout(() => t.roam.block(uid) && t.roam.api.data.block.update({ block: { uid, string } }), 60);
  const box = ta && Object.assign(el("TEXTAREA", { root: true }), { id: "block-input-x-" + (ta.uid || c.uid), value: ta.value, onblur: () => ta.saves != null && save(ta.uid || c.uid, ta.saves) });
  const host = { querySelector: () => n.box || null, querySelectorAll: () => (n.box ? [n.box] : []), innerHTML: "" };
  B.cardEls.set(c.id, { querySelector: () => host, classList: { add() {}, remove() {} }, firstElementChild: {} });
  B.editing = c.id;
  // The same block's text box in the card window. Leaving it stores what was typed.
  const copy = Object.assign(el("TEXTAREA", SIDE), { id: "block-input-y-" + c.uid, onblur() { t.document.activeElement = t.body; save(c.uid, "A thought"); } });
  // Opens the card for editing from far off, so the board zooms in first.
  const reopen = (animateTo) => {
    B.els.viewport = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }) };
    B.view.x = 9000;
    t.ext.stub({ enterEdit, select() {}, updateScrollFade() {}, animateTo });
    return enterEdit(c.id);
  };
  const n = { c, box, copy, save, reopen, there: () => [!!t.roam.block(c.uid), JSON.parse(t.roam.block("lampsWb").props[PROP]).cards.some((x) => x.id === c.id)] };
  return n;
}

test("leaving by a sidebar link just after making a card leaves no empty card or block", async () => {
  for (const pressed of [true, false]) {
    const t = start(), n = await newCard(t, { value: " " });
    if (pressed) t.press(el("A", SIDE)); // ends the edit
    t.ext.fn.closeBoard();
    await t.clock.advance(1000);
    assert.deepEqual(n.there(), [false, false]);
  }
});

test("text typed in a new card but not saved yet is kept when the board closes", async () => {
  const t = start(), n = await newCard(t, { value: "A thought", saves: "A thought" });
  t.press(el("A", SIDE));
  t.ext.fn.closeBoard();
  await t.clock.advance(1000);
  assert.deepEqual(n.there(), [true, true]);
  assert.equal(t.roam.block(n.c.uid).string, "A thought");
});

test("a new card isn't taken for empty when its text box is gone, or is a line under it", async () => {
  for (const line of [false, true]) {
    const t = start(), n = await newCard(t, line ? { uid: "wick", value: "" } : null);
    n.save(n.c.uid, "A thought"); // on its way: Escape has just removed the box, or the cursor has moved down
    t.ext.fn.exitEdit();
    assert.deepEqual(n.there()[0], true);
    t.ext.fn.closeBoard();
    await t.clock.advance(1000);
    assert.deepEqual(n.there(), [true, true]);
    assert.equal(t.roam.block(n.c.uid).string, "A thought");
  }
});

test("a new card emptied again waits for Roam to save that, then goes", async () => {
  const t = start(), n = await newCard(t, { value: "", saves: "" });
  await t.roam.api.data.block.update({ block: { uid: n.c.uid, string: "Typed first" } });
  t.ext.fn.exitEdit();
  assert.equal(n.there()[0], true);
  await t.clock.advance(1000);
  assert.deepEqual(n.there(), [false, false]);
});

test("a new card with a hidden {{workbench}} line under it is not empty", async () => {
  const t = start(), n = await newCard(t, { value: "" });
  await t.roam.api.data.block.create({ location: { "parent-uid": n.c.uid, order: 0 }, block: { uid: "nested", string: "{{workbench}}" } });
  t.ext.fn.exitEdit();
  await t.clock.advance(1000);
  assert.deepEqual(n.there(), [true, true]);
  assert.ok(t.roam.block("nested"));
});

for (const typedIn of ["the card", "its card window", "its card window, then left for elsewhere in Roam"])
  test("text Roam is still saving is kept when the card is opened again and the board closes: typed in " + typedIn, async () => {
    const t = start(), n = await newCard(t, { value: "A thought", saves: "A thought" });
    if (typedIn === "the card") t.ext.fn.exitEdit();
    else t.ext.B.editing = null;
    if (typedIn === "its card window") {
      t.focus(n.copy);
      t.press(el("DIV", { root: true }));
    }
    n.reopen(never);
    if (typedIn.endsWith("Roam")) {
      t.focus(n.copy);
      n.copy.blur();
      t.send(t.document, "focusout", n.copy);
    }
    assert.equal(t.ext.B.entering, n.c.id);
    await t.clock.advance(40);
    t.ext.fn.closeBoard();
    await t.clock.advance(1000);
    assert.deepEqual(n.there(), [true, true]);
    assert.equal(t.roam.block(n.c.uid).string, "A thought");
  });

test("a new card isn't deleted under a cursor put in its card window while the board zooms in", async () => {
  const t = start(), n = await newCard(t);
  t.ext.B.editing = null;
  await n.reopen(async () => t.focus(n.copy));
  await t.clock.advance(1000);
  assert.deepEqual(n.there(), [true, true]);
});

test("a press on its card window doesn't delete a blank new card before the cursor gets there", async () => {
  const t = start(), n = await newCard(t, { value: "" });
  t.press(el("DIV", SIDE));
  t.focus(n.copy);
  await t.clock.advance(1000);
  assert.deepEqual(n.there(), [true, true]);
});

test("a new card isn't deleted under a cursor put in its card window just after it was cleared", async () => {
  const t = start(), n = await newCard(t, { value: "", saves: "" });
  await t.roam.api.data.block.update({ block: { uid: n.c.uid, string: "Typed first" } });
  t.focus(n.copy);
  await t.clock.advance(1000);
  assert.deepEqual(n.there(), [true, true]);
});

test("a new card opened again just after it was cleared isn't deleted before its text box appears", async () => {
  for (const animateTo of [async () => {}, never]) {
    const t = start(), n = await newCard(t, { value: "", saves: "" });
    await t.roam.api.data.block.update({ block: { uid: n.c.uid, string: "Typed first" } });
    t.ext.fn.exitEdit();
    await t.clock.advance(70);
    n.box = null;
    n.reopen(animateTo);
    await t.clock.advance(500);
    assert.deepEqual([!!t.roam.block(n.c.uid), t.ext.B.layout.cards.includes(n.c)], [true, true]);
  }
});

for (const typedIn of ["the card", "the card, its text box gone by the end", "its card window"])
  test("clearing a card that has had text keeps its block, which references may point to: typed in " + typedIn, async () => {
    const t = start(), n = await newCard(t, { value: "A thought", saves: "A thought" }), { box } = n;
    if (typedIn !== "the card") n.save(n.c.uid, "A thought");
    if (typedIn.endsWith("end")) n.box = null;
    if (typedIn === "its card window") t.ext.B.editing = null;
    t.ext.fn.exitEdit();
    await t.clock.advance(1000);
    await n.reopen(async () => {});
    assert.equal(t.ext.B.editing, n.c.id);
    n.box = Object.assign(box, { value: "", onblur: () => n.save(n.c.uid, "") });
    t.ext.fn.exitEdit();
    await t.clock.advance(1000);
    assert.deepEqual(n.there(), [true, true]);
    assert.equal(t.roam.block(n.c.uid).string, "");
  });

test("closing while a new card is still being brought into view leaves nothing behind", async () => {
  // [a note?, what has the cursor, does the card stay]
  for (const [note, at, stays] of [[false, null, false], [true, null, false], [false, el("TEXTAREA", SIDE), true], [true, el("TEXTAREA", SIDE), false]]) {
    const t = start();
    await withSelection(t);
    Object.assign(t.ext.B.els, { viewport: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }) } });
    t.ext.stub({ select() {}, animateTo: never });
    await (note ? t.ext.fn.newNoteAt(5000, 5000) : t.ext.fn.newCardAt(5000, 5000));
    const { id, uid } = t.ext.B.layout.cards.at(-1);
    assert.equal(t.ext.B.entering, id);
    if (at) t.document.activeElement = at;
    t.ext.fn.closeBoard();
    await t.clock.advance(1000);
    assert.equal(JSON.parse(t.roam.block("lampsWb").props[PROP]).cards.some((c) => c.id === id), stays);
    if (!note) assert.equal(!!t.roam.block(uid), stays);
  }
});

test("a new card whose board closes while its block is being made is dropped, and the block with it", async () => {
  for (const [next, text] of [[null, ""], ["boats", ""], [null, "Written on the page"]]) {
    const t = start(), { block } = t.roam.api.data, { create } = block;
    await withSelection(t);
    let uid;
    block.create = async (a) => {
      uid = a.block.uid;
      await create(a);
      await new Promise((r) => t.clock.globals.setTimeout(r, 200));
    };
    const made = t.ext.fn.newCardAt(0, 0);
    next ? t.ext.fn.openBoardFor(next) : t.ext.fn.closeBoard();
    await t.clock.advance(100);
    if (text) await block.update({ block: { uid, string: text } });
    await t.clock.advance(1000);
    await made;
    assert.equal(!!t.roam.block(uid), !!text);
    assert.deepEqual(t.ext.B && t.ext.B.layout.cards.map((c) => c.id), next && ["c_keel"]);
  }
});

test("a board field keeps no cursor once Roam is pressed", async () => {
  const t = start(), rename = el("DIV", { root: true, editable: true });
  await withSelection(t);
  t.document.activeElement = rename;
  t.press(el("DIV", SIDE));
  assert.equal(rename.blurs, 1);
});

test("the cursor landing in Roam's text without a press takes the keys too", async () => {
  const t = start(), before = await withSelection(t);
  t.focus(el("BUTTON", SIDE)); // a popover closing puts focus back on its button
  assert.equal(t.ext.B.keys, "board");
  t.focus(el("TEXTAREA", SIDE));
  assert.equal(t.ext.B.keys, "roam");
  assert.ok(untouched(t.key("Backspace")));
  t.document.activeElement = t.body; // Escape: the block is selected and nothing has the cursor
  assert.ok(untouched(t.key("Backspace")));
  assert.equal(t.ext.fn.snap(), before);
});

test("Tab onto anything in Roam's chrome gives Roam the keys; focus given back to a button doesn't", async () => {
  const t = start(), before = await withSelection(t), button = el("BUTTON", SIDE);
  t.key("Tab");
  t.focus(button);
  assert.equal(t.ext.B.keys, "roam");
  assert.ok(untouched(t.key("Backspace")));
  assert.equal(t.ext.fn.snap(), before);

  t.press(el("DIV", { root: true }));
  t.key("Tab");
  t.send(t.window, "keyup", t.body, { key: "Tab", code: "Tab", metaKey: false });
  t.focus(button); // a menu closed
  assert.equal(t.ext.B.keys, "board");
  t.key("Tab");
  t.key("Escape");
  t.focus(button);
  assert.equal(t.ext.B.keys, "board");
});

test("Escape out of Roam's search gives the keys back if the board was pressed last", async () => {
  const BAR = { in: [".rm-topbar"] };
  // [what happens before the search, what has the cursor after Escape, who has the keys then]
  const cases = [
    [() => {}, null, "board"],
    [() => {}, el("TEXTAREA", SIDE), "roam"],
    [(t) => t.press(el("DIV", SIDE)), null, "roam"], // say a sidebar block is selected
    [(t) => t.press(el("INPUT", BAR)), null, "roam"],
  ];
  for (const [first, after, keys] of cases) {
    const t = start();
    await withSelection(t);
    first(t);
    t.focus(el("INPUT", BAR));
    assert.equal(t.ext.B.keys, "roam");
    t.key("Escape");
    t.document.activeElement = after || t.body;
    await t.clock.advance(200);
    assert.equal(t.ext.B.keys, keys);
  }
  const t = start();
  await withSelection(t);
  t.focus(el("TEXTAREA", SIDE));
  t.key("Escape"); // the block stays selected in the sidebar
  t.document.activeElement = t.body;
  await t.clock.advance(200);
  assert.equal(t.ext.B.keys, "roam");
});

// The ⌘K palette on a page that can only make elements. Returns its search field.
async function palette(t) {
  await withSelection(t);
  let input;
  const node = (tag) => ({ ...el(tag.toUpperCase(), { root: true }), value: "", style: {}, children: [], on: {}, append() {}, remove() {}, setAttribute() {}, addEventListener(type, fn) { this.on[type] = fn; }, focus() { t.document.activeElement = this; } });
  t.document.createElement = (tag) => { const n = node(tag); if (tag === "input") input = n; return n; };
  t.root.append = () => {};
  t.ext.stub({ unplacedHere: () => [] });
  t.ext.fn.openPalette();
  return input;
}

test("the palette doesn't pull the cursor back once Roam has the keys", async () => {
  const t = start(), input = await palette(t);
  await t.clock.advance(70);
  assert.equal(t.document.activeElement, input);
  const side = el("TEXTAREA", SIDE);
  t.press(side);
  t.focus(side);
  await t.clock.advance(500);
  assert.equal(t.document.activeElement, side);
});

test("a palette search still waiting when the board closes does nothing", async () => {
  const t = start(), input = await palette(t);
  input.on.input();
  t.ext.fn.closeBoard();
  await t.clock.advance(500);
  assert.equal(t.ext.B, null);
});

test("closing keeps a section name still being typed", async () => {
  const t = start();
  await t.ext.fn.openBoardFor("lamps");
  t.ext.B.layout.sections.push({ id: "s1", title: "Old", x: 0, y: 0, w: 500, h: 500 });
  const on = {}, label = Object.assign(el("DIV", { root: true }), { setAttribute() {}, addEventListener: (k, fn) => { on[k] = fn; }, removeEventListener() {}, focus() { t.document.activeElement = label; }, onblur: () => on.blur() });
  t.ext.B.secEls.set("s1", { querySelector: () => label });
  t.document.createRange = () => ({ selectNodeContents() {} });
  t.window.getSelection = () => ({ removeAllRanges() {}, addRange() {} });
  t.ext.fn.renameSection("s1");
  label.textContent = "New";
  t.ext.fn.closeBoard();
  await t.clock.advance(1000);
  assert.equal(JSON.parse(t.roam.block("lampsWb").props[PROP]).sections[0].title, "New");
});

test("text typed in one of Roam's dialogs is never the board's", async () => {
  const t = start(), before = await withSelection(t);
  t.focus(el("INPUT", { in: [".bp3-overlay"] }));
  assert.equal(t.ext.fn.boardHasKeys(t.document.activeElement), false);
  assert.ok(untouched(t.key("Backspace")));
  assert.ok(untouched(t.paste("Some text")));
  assert.equal(t.ext.fn.snap(), before);
});

test("in full screen and fallback the board keeps the keys", async () => {
  const t = start();
  for (const dock of ["full", "fallback"]) {
    await withSelection(t);
    t.ext.B.dock = dock;
    t.press(el("DIV", SIDE));
    assert.notEqual(t.ext.B.keys, "roam");
    t.ext.B.keys = "roam"; // docking failed after Roam was given them
    assert.ok(t.key("Backspace").defaultPrevented, dock);
    assert.equal(t.ext.B.layout.cards.length, 0);
    await t.ext.fn.closeBoard();
    t.roam.api.data.block.update({ block: { uid: "lampsWb", props: saved("oil") } });
  }
});

test("undo sees what was typed in the sidebar just before the press on the board", async () => {
  const t = start();
  board(t.ext, { cards: [{ id: "c1", uid: "oil", x: 0, y: 0, w: 360 }, { id: "c2", uid: "glass", x: 500, y: 0, w: 360 }], pageUid: "lamps" });
  t.stubs();
  Object.assign(t.ext.B, { dock: "docked", keys: "board" });
  t.ext.B.els.root = t.root;
  const { ext, roam } = t;
  ext.fn.pushRoamUndo(ext.fn.snap(), [{ del: true, uid: "glass" }]); // as if a paste had made it

  const ta = el("TEXTAREA", SIDE);
  // Roam saves a little after the cursor leaves.
  ta.onblur = () => { t.document.activeElement = t.body; t.clock.globals.setTimeout(() => roam.api.data.block.update({ block: { uid: "glass", string: "Glass, and a long thought" } }), 100); };
  t.press(ta);
  t.focus(ta);
  t.press(el("DIV", { root: true }));
  assert.equal(ta.blurs, 1);
  assert.ok(t.key("z", { metaKey: true }).defaultPrevented);
  await t.clock.advance(1000);
  assert.equal(roam.block("glass").string, "Glass, and a long thought");
  assert.deepEqual(ext.toasts, ["Those blocks have changed since, so this can't be undone."]);
});

test("a click anywhere in the page leads to a look at the card window", async () => {
  const t = start({ clocked: true }), { rightSidebar } = t.roam.api.ui, window = { type: "block", "block-uid": "oil" };
  await t.ext.fn.openBoardFor("lamps");
  await rightSidebar.addWindow({ window });
  t.ext.B.cardWin = { uid: "oil", type: "block" };
  t.send(t.document, "click", el("BUTTON", SIDE)); // ×
  await rightSidebar.removeWindow({ window });
  await t.clock.advance(400);
  assert.equal(t.ext.B.cardWin, null);
});
