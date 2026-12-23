// Cards in Roam's sidebar: one window that is reused, and the user's own windows left alone.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeClock, fakeRoam, loadExt, board } from "./helpers.mjs";

const NOT_HERE = "The sidebar isn't available here. Use Open in Roam.";
const PAGES = [
  { uid: "page", title: "Lamps", children: [
    { uid: "wb", string: "{{workbench}}" },
    { uid: "oil", string: "Oil", children: [{ uid: "wick", string: "Wick" }] },
    { uid: "glass", string: "Glass" },
    { uid: "flame", string: "Flame" },
    { uid: "smoke", string: "Smoke" },
  ] },
  { uid: "boats", title: "Boats", children: [{ uid: "keel", string: "Keel" }] },
];
const at = (id, uid, x) => ({ id, uid, x, y: 100, w: 360, h: 100 });
const CARDS = [at("A", "oil", 0), at("B", "glass", 400), at("C", "flame", 2000), at("D", "smoke", 0), at("P", "boats", 0), { id: "N", note: true, text: "Hm", x: 0, y: 400, w: 260 }];

// An element in Roam's sidebar, or on the board with `root`.
const el = (tagName, { root = false, id = "" } = {}) => ({
  tagName, id, root, isContentEditable: false, classList: { contains: () => false }, blurs: 0,
  closest(sel) { return !root && sel.split(",").includes("#right-sidebar") ? this : null; },
  blur() { this.blurs++; this.onblur && this.onblur(); },
});

// A docked board with six cards. `calls` lists what was asked of Roam's sidebar; `slow` delays it.
function start({ clock = null, dock = "docked", slow = 0 } = {}) {
  const roam = fakeRoam(PAGES), side = roam.api.ui.rightSidebar, calls = [];
  const t = { roam, side, calls, clock, edits: [], moves: [], docks: [] };
  const body = { classList: { add() {}, remove() {} } };
  t.document = {
    body, activeElement: body, removeEventListener() {},
    querySelector: (sel) => (sel === "#right-sidebar" ? { getBoundingClientRect: () => ({ left: 900, width: roam.sidebar.open ? 400 : 0 }) } : null),
  };
  const window = Object.assign(new EventTarget(), { innerWidth: 1300 });
  t.logs = [];
  t.ext = loadExt({ roam, globals: { ...(clock ? clock.globals : {}), window, document: t.document, console: { ...console, warn: (...a) => t.logs.push(a) } } });
  t.open = () => {
    board(t.ext, { cards: structuredClone(CARDS) });
    Object.assign(t.ext.B, { dock, keys: "board", drag: null });
    t.ext.B.els.root = { contains: (x) => !!x && !!x.root, remove() {}, classList: { remove() {}, contains: () => false } };
    return t.ext.B;
  };
  t.open();
  t.ext.stub({
    placeBoard() {}, drawGuides() {}, whenSettled: async () => {},
    mountBoard: (mode) => { t.docks.push(mode); t.ext.B.dock = mode; },
    animateTo: async (v) => { t.moves.push(v); },
    enterEdit: (id) => { t.edits.push(id); }, caretTarget: () => ({}),
  });
  for (const name of Object.keys(side)) {
    if (name === "getWindows") continue;
    const run = side[name];
    side[name] = async (a) => {
      calls.push([name, a && a.window["block-uid"]]);
      if (slow) await new Promise((r) => (clock ? clock.globals : globalThis).setTimeout(r, slow));
      await run(a);
      if (t.after) await t.after(name);
    };
  }
  // What the user does in the sidebar.
  t.user = (name, uid, type = "block") => {
    t.ext.fn.onPress({ target: el("DIV") }); // it starts with a press there
    if (t.ext.B) t.ext.B.keys = "board";
    return side[name]({ window: { type, "block-uid": uid } });
  };
  t.key = (key, target = t.document.activeElement) => {
    const e = { key, code: "", target, prevented: false, preventDefault() { e.prevented = true; }, stopPropagation() {} };
    t.ext.fn.onKeyDown(e);
    return e;
  };
  // A press and release on a card, as onPointerDown leaves it.
  t.click = (id) => {
    const { B, fn } = t.ext, editOnClick = B.sel.size === 1 && B.sel.has(id);
    fn.onPress({ target: el("DIV", { root: true }) });
    fn.select([id]);
    B.drag = { mode: "move", grab: id, moved: false, editOnClick, items: [] };
    fn.onPointerUp({ type: "pointerup", shiftKey: false, clientX: 0, clientY: 0 });
    return t.idle();
  };
  t.o = (id) => { t.ext.fn.select([id]); t.key("o"); return t.idle(); };
  t.idle = () => (clock ? clock.advance(2000) : new Promise((r) => setTimeout(r, 20)));
  t.windows = () => side.getWindows().map((w) => (w["block-uid"] || w["page-uid"]) + (w["pinned?"] ? "*" : ""));
  t.close = async () => { await t.ext.fn.closeBoard(); await t.idle(); };
  return t;
}

// ---- opening

test("O opens a block card as a block window at the top, and a page card as the page", async () => {
  const t = start();
  await t.user("addWindow", "wick");
  await t.o("A");
  assert.deepEqual(t.windows(), ["oil", "wick"]);
  assert.equal(t.side.getWindows()[0].type, "block");
  assert.equal(t.ext.B.keys, "board");
  await t.o("P");
  assert.deepEqual(t.windows(), ["boats", "wick"]);
  assert.equal(t.side.getWindows()[0].type, "outline");
  assert.deepEqual(t.roam.writes, []);
});

test("O on a second card reuses the window", async () => {
  const t = start();
  await t.o("A");
  await t.o("B");
  assert.deepEqual(t.windows(), ["glass"]);
  assert.equal(t.ext.B.cardWin.uid, "glass");
  assert.equal(t.ext.fn.cardWinFollows(), true);
});

test("O on a note, on several cards or on none does nothing", async () => {
  const t = start();
  await t.o("N");
  t.ext.fn.select(["A", "B"]);
  t.key("o");
  t.ext.fn.clearSel();
  t.key("o");
  await t.ext.fn.showCard("N", { open: true });
  await t.idle();
  assert.deepEqual(t.calls, []);
});

test("a card whose block is gone says so and leaves the sidebar alone", async () => {
  const t = start();
  await t.roam.api.data.block.delete({ block: { uid: "oil" } });
  await t.o("A");
  assert.deepEqual(t.calls, []);
  assert.deepEqual(t.ext.toasts, ["That block no longer exists"]);
});

// ---- following clicks

test("a click opens nothing without a card window, and still edits the selected card", async () => {
  const t = start();
  await t.click("A");
  assert.deepEqual([t.calls, t.edits], [[], []]);
  await t.click("A");
  assert.deepEqual([t.calls, t.edits], [[], ["A"]]);
});

test("while the card window is open a click shows that card, and a click on it again edits it", async () => {
  const t = start();
  await t.o("A");
  await t.click("B");
  assert.deepEqual([t.windows(), t.edits], [["glass"], []]);
  await t.click("B");
  assert.deepEqual([t.windows(), t.edits], [["glass"], ["B"]]);
  await t.click("N");
  assert.deepEqual(t.windows(), ["glass"]);
});

test("a pinned card window is the user's: clicks change nothing, and the next O adds one beside it", async () => {
  const t = start();
  await t.o("A");
  await t.user("pinWindow", "oil");
  await t.click("B");
  assert.deepEqual(t.windows(), ["oil*"]);
  await t.o("B");
  assert.deepEqual(t.windows(), ["glass", "oil*"]);
  await t.click("C");
  assert.deepEqual(t.windows(), ["flame", "oil*"]);
  await t.close();
  assert.deepEqual(t.windows(), ["oil*"]);
});

test("after the card window is closed, clicks leave the sidebar alone until the next O", async () => {
  const t = start();
  await t.o("A");
  await t.user("removeWindow", "oil");
  await t.click("B");
  assert.deepEqual(t.windows(), []);
  await t.o("B");
  assert.deepEqual(t.windows(), ["glass"]);
});

// The press on × or the pin comes before Roam acts on it, and after it the user uses only the keyboard.
const sideClick = async (t, name, uid) => {
  t.ext.fn.onPress({ target: el("BUTTON") });
  t.ext.fn.onAnyClick();
  t.clock.globals.setTimeout(() => t.side[name]({ window: { type: "block", "block-uid": uid } }), 15);
  await t.clock.advance(400);
};
const byKeyboard = (t, name, uid) => t.side[name]({ window: { type: "block", "block-uid": uid } });

test("a window the user closes and opens again from the keyboard is theirs", async () => {
  for (const then of [(t) => t.click("B"), (t) => t.o("B"), () => {}]) {
    const t = start({ clock: fakeClock() });
    await t.o("A");
    await sideClick(t, "removeWindow", "oil");
    await byKeyboard(t, "addWindow", "oil");
    await then(t);
    await t.close();
    assert.deepEqual(t.windows(), ["oil"]);
  }
});

test("a window the user pins and then unpins is theirs", async () => {
  const t = start({ clock: fakeClock() });
  await t.o("A");
  await sideClick(t, "pinWindow", "oil");
  await byKeyboard(t, "unpinWindow", "oil");
  await t.click("B");
  await t.close();
  assert.deepEqual(t.windows(), ["oil"]);
});

test("a press, a key or the cursor in Roam's search is enough to notice that the card window went", async () => {
  const search = { ...el("INPUT"), closest: (sel) => (sel.includes(".rm-topbar") ? {} : null) };
  for (const sign of [(t) => t.ext.fn.onPress({ target: search }), (t) => t.key("x", search), (t) => t.ext.fn.onFocusIn({ target: search }), (t) => t.ext.fn.onFocusIn({ target: el("BUTTON") })]) {
    const t = start({ clock: fakeClock() });
    await t.o("A");
    await byKeyboard(t, "removeWindow", "oil"); // no click at all
    sign(t);
    await byKeyboard(t, "addWindow", "oil");
    await t.close();
    assert.deepEqual(t.windows(), ["oil"]);
  }
});

test("a click shows a card that was asked for but isn't open any more", async () => {
  const t = start();
  await t.user("addWindow", "glass");
  await t.o("A");
  await t.click("B"); // the user's own window
  await t.user("removeWindow", "glass");
  await t.click("B");
  assert.deepEqual([t.windows(), t.edits], [["glass"], []]);
  await t.click("B");
  assert.deepEqual(t.edits, ["B"]);

  const { addWindow } = t.side;
  t.side.addWindow = async () => { throw new Error("no"); };
  await t.click("C");
  assert.deepEqual(t.windows(), ["glass"]);
  t.side.addWindow = addWindow;
  await t.click("C");
  assert.deepEqual([t.windows(), t.edits], [["flame"], ["B"]]);
});

test("a second window the user opens on the same block is never taken for ours", async () => {
  const t = start();
  const { addWindow } = t.side;
  await t.o("A");
  // His goes below ours. Roam's calls name a window by type and uid, so ours can't be closed safely.
  t.side.addWindow = ({ window }) => addWindow({ window: { ...window, order: 1 } });
  await t.user("addWindow", "oil");
  t.side.addWindow = addWindow;
  await t.o("B");
  await t.close();
  assert.deepEqual(t.windows(), ["oil", "oil"]);
});

test("a card open in another window is expanded, not added, and that window stays", async () => {
  const t = start();
  await t.user("addWindow", "glass");
  await t.user("collapseWindow", "glass");
  await t.o("B");
  assert.deepEqual(t.windows(), ["glass"]);
  assert.equal(t.side.getWindows()[0]["collapsed?"], false);
  await t.o("A");
  await t.click("B");
  assert.deepEqual(t.windows(), ["oil", "glass"]);
  await t.close();
  assert.deepEqual(t.windows(), ["glass"]);
});

test("a sidebar the user has hidden isn't opened again by a click", async () => {
  const t = start();
  await t.o("A");
  await t.side.close();
  await t.click("B");
  assert.equal(t.roam.sidebar.open, false);
  await t.click("B");
  assert.deepEqual(t.edits, ["B"]);
  await t.o("B");
  assert.equal(t.roam.sidebar.open, true);
  assert.deepEqual(t.windows(), ["glass"]);
});

// ---- several at once

test("cards asked for faster than the sidebar responds leave one window, the last", async () => {
  for (const [head, added] of [[0, ["smoke"]], [10, ["oil", "smoke"]]]) { // all at once, or with the first under way
    const t = start({ clock: fakeClock(), slow: 100 }), { showCard } = t.ext.fn;
    const all = [showCard("A", { open: true })];
    if (head) await t.clock.advance(head);
    for (const id of ["B", "C", "D"]) all.push(showCard(id, { open: false }));
    await t.idle();
    await Promise.all(all);
    assert.deepEqual(t.windows(), ["smoke"]);
    assert.deepEqual(t.calls.filter(([name]) => name === "addWindow").map(([, uid]) => uid), added);
    assert.equal(t.ext.B.cardWin.uid, "smoke");
  }
});

test("an O still waiting isn't lost to a click after it", async () => {
  const t = start({ clock: fakeClock(), slow: 100 }), { openInSidebar, showCard } = t.ext.fn;
  openInSidebar("wick");
  showCard("A", { open: true });
  showCard("B", { open: false });
  await t.idle();
  assert.deepEqual(t.windows(), ["glass", "wick"]);
});

test("a list Roam updates late is waited for", async () => {
  const t = start({ clock: fakeClock() }), { getWindows } = t.side;
  let shown = getWindows();
  t.side.getWindows = () => shown;
  t.after = () => { t.clock.globals.setTimeout(() => { shown = getWindows(); }, 60); };
  for (const id of ["A", "B", "A"]) { t.ext.fn.showCard(id, { open: true }); await t.clock.advance(100); } // each while the last is under way
  await t.idle();
  assert.deepEqual(getWindows().map((w) => w["block-uid"]), ["oil"]);
  assert.equal(t.ext.fn.cardWinFollows(), true);
});

test("a call Roam refuses is logged, and the next one still works", async () => {
  const t = start(), { addWindow } = t.side;
  t.side.addWindow = async () => { throw new Error("no"); };
  await t.o("A");
  assert.equal(t.logs.length, 1);
  t.side.addWindow = addWindow;
  await t.o("B");
  assert.deepEqual(t.windows(), ["glass"]);
});

test("a call that never settles holds up the next one only for a while", async () => {
  for (const stuck of ["open", "addWindow", "removeWindow", "expandWindow"]) {
    const t = start({ clock: fakeClock() }), run = t.side[stuck];
    await t.user("addWindow", "wick");
    await t.user("collapseWindow", "wick");
    await t.o("A");
    t.side[stuck] = () => new Promise(() => {});
    if (stuck === "expandWindow") t.ext.fn.openInSidebar("wick");
    else t.o("B");
    await t.clock.advance(8000);
    t.side[stuck] = run;
    await t.o("C");
    assert.equal(t.windows()[0], "flame", stuck);
    assert.equal(t.ext.fn.cardWinFollows(), true, stuck);
    assert.ok(t.logs.length, stuck);
  }
});

test("asking again for a card whose window went unnoticed opens it once, and it follows", async () => {
  const t = start();
  await t.o("A");
  await byKeyboard(t, "removeWindow", "oil");
  await t.ext.fn.showCard("A", { open: true });
  assert.deepEqual(t.windows(), ["oil"]);
  assert.equal(t.ext.fn.cardWinFollows(), true);
});

test("if a new window never appears, the card window stays as it is", async () => {
  const t = start({ clock: fakeClock() });
  await t.o("A");
  t.side.addWindow = async () => {};
  await t.o("B");
  assert.deepEqual(t.windows(), ["oil"]);
  assert.equal(t.ext.fn.cardWinFollows(), true);
});

test("a new card window is watched while the last one is still closing", async () => {
  const t = start({ clock: fakeClock() }), { removeWindow } = t.side;
  await t.o("A");
  t.side.removeWindow = async (a) => { await new Promise((r) => t.clock.globals.setTimeout(r, 1000)); return removeWindow(a); };
  const asked = t.ext.fn.showCard("B", { open: true });
  await t.clock.advance(100);
  t.side.removeWindow = removeWindow;
  await byKeyboard(t, "removeWindow", "glass");
  t.key("x", el("INPUT"));
  await byKeyboard(t, "addWindow", "glass");
  await t.idle();
  await asked;
  await t.close();
  assert.deepEqual(t.windows(), ["glass"]);
});

test("a window Roam never answered for isn't taken for the board's own", async () => {
  const t = start({ clock: fakeClock() });
  for (const name of ["open", "addWindow", "removeWindow"]) { const run = t.side[name]; t.side[name] = (a) => { run(a); return new Promise(() => {}); }; }
  for (const id of ["A", "B"]) { t.o(id); await t.clock.advance(8000); }
  assert.deepEqual(t.windows(), ["glass", "oil"]); // the user may have opened them meanwhile
  assert.equal(t.ext.fn.cardWinFollows(), false);
  await t.close();
  assert.deepEqual(t.windows(), ["glass", "oil"]);
});

test("a window the user opened while Roam wasn't answering stays theirs", async () => {
  const t = start({ clock: fakeClock() });
  const add = t.side.addWindow;
  t.side.addWindow = () => new Promise(() => {});
  t.o("A");
  await t.clock.advance(1000);
  t.side.addWindow = add;
  t.user("addWindow", "oil");
  await t.clock.advance(8000);
  assert.equal(t.ext.fn.cardWinFollows(), false);
  await t.o("B"); // takes no window's place
  assert.deepEqual(t.windows(), ["glass", "oil"]);
});

// ---- closing the board

test("if Roam's windows can't be read when the board closes, the sidebar is left alone", async () => {
  const t = start(), { getWindows } = t.side;
  await t.o("A");
  await t.user("addWindow", "wick");
  t.calls.length = 0;
  t.side.getWindows = () => { throw new Error("no"); };
  await t.close();
  t.side.getWindows = getWindows;
  assert.deepEqual(t.calls, []);
  assert.deepEqual(t.windows(), ["wick", "oil"]);
  assert.equal(t.roam.sidebar.open, true);
  assert.ok(t.logs.length);
});

test("nor is anything opened, and the card window is still ours afterward", async () => {
  const t = start(), { getWindows } = t.side;
  await t.o("A");
  t.side.getWindows = () => { throw new Error("no"); };
  await t.click("B");
  await t.o("B");
  t.side.getWindows = getWindows;
  assert.deepEqual(t.windows(), ["oil"]);
  await t.o("B");
  assert.deepEqual(t.windows(), ["glass"]);
});

test("closing the board takes its window along and leaves the user's, and the sidebar stays open", async () => {
  const t = start();
  await t.user("addWindow", "wick");
  await t.o("A");
  await t.close();
  assert.deepEqual(t.windows(), ["wick"]);
  assert.equal(t.roam.sidebar.open, true);
});

test("an empty sidebar closes with the board only if Blackboard opened it", async () => {
  const ours = start();
  await ours.o("A");
  await ours.close();
  assert.equal(ours.roam.sidebar.open, false);

  const other = start();
  await other.side.open();
  await other.o("A");
  await other.close();
  assert.deepEqual(other.windows(), []);
  assert.equal(other.roam.sidebar.open, true);
});

test("a window with the cursor in it stays when the board closes", async () => {
  for (const [idOf, left] of [
    [(ours) => `block-input-${ours}-wick`, ["oil", "keel"]],
    [(ours, other) => `block-input-${other}-keel`, ["keel"]],
    [() => "", ["oil", "keel"]], // somewhere in the sidebar, but it can't be told where
  ]) {
    const t = start();
    await t.user("addWindow", "keel");
    await t.o("A");
    const [ours, other] = t.side.getWindows().map((w) => w["window-id"]);
    t.document.activeElement = el("TEXTAREA", { id: idOf(ours, other) });
    await t.close();
    assert.deepEqual(t.windows(), left);
  }
});

test("a board closed while its card is opening leaves nothing behind, and the next board is untouched", async () => {
  for (const wait of [0, 50, 150, 250, 350, 450]) { // while opening, adding A, adding C, removing A
    const t = start({ clock: fakeClock(), slow: 100 });
    t.ext.fn.showCard("A", { open: true });
    await t.clock.advance(1);
    t.ext.fn.showCard("C", { open: false });
    await t.clock.advance(wait);
    t.moves.length = 0;
    if (wait < 100) t.after = (name) => assert.notEqual(name, "addWindow"); // the sidebar was still opening
    t.ext.fn.closeBoard();
    await t.clock.advance(0);
    const next = t.open();
    await t.idle();
    assert.deepEqual(t.windows(), [], `closed after ${wait}ms`);
    assert.equal(t.roam.sidebar.open, false);
    assert.equal(next.cardWin, undefined);
    assert.deepEqual([t.moves, next.sel.size, t.ext.toasts, t.logs], [[], 0, [], []]);
  }
});

// ---- where the board sits

test("from full screen, O docks the board first; a click doesn't", async () => {
  const t = start({ dock: "full" });
  await t.click("B");
  assert.deepEqual(t.docks, []);
  await t.o("A");
  assert.deepEqual(t.docks, ["docked"]);
  assert.equal(t.ext.fn.savedDock(), "docked");
  assert.deepEqual(t.windows(), ["oil"]);
});

test("in fallback, O adds nothing and says why", async () => {
  const t = start({ dock: "fallback" });
  await t.o("A");
  assert.equal(await t.ext.fn.openInSidebar("oil"), false);
  assert.deepEqual(t.calls, []);
  assert.deepEqual(t.ext.toasts, [NOT_HERE, NOT_HERE]);
});

test("openInSidebar opens a window that is the user's, even where it finds the card window", async () => {
  const t = start(), { openInSidebar } = t.ext.fn;
  assert.equal(await openInSidebar("boats"), true);
  assert.equal(t.side.getWindows()[0].type, "outline");
  assert.equal(await openInSidebar("nowhere"), false);
  await t.o("A");
  assert.equal(await openInSidebar("oil"), true);
  await t.o("B");
  await t.close();
  assert.deepEqual(t.windows(), ["oil", "boats"]);
});

// ---- bringing the card into view

test("panIntoView moves the least it can", () => {
  const { panIntoView } = start().ext.fn, vr = { width: 1000, height: 800 }, view = { x: 0, y: 0, s: 1 };
  assert.deepEqual(panIntoView({ x: 100, y: 100, w: 360, h: 200 }, vr, view), { dx: 0, dy: 0 });
  assert.deepEqual(panIntoView({ x: 5, y: 0, w: 360, h: 800 }, vr, view), { dx: 0, dy: 0 });
  assert.deepEqual(panIntoView({ x: 720, y: 100, w: 360, h: 200 }, vr, view), { dx: -104, dy: 0 });
  assert.deepEqual(panIntoView({ x: -50, y: 700, w: 360, h: 200 }, vr, view), { dx: 74, dy: -124 });
  assert.deepEqual(panIntoView({ x: 300, y: 200, w: 1200, h: 900 }, vr, view), { dx: -276, dy: -176 });
  assert.deepEqual(panIntoView({ x: 100, y: -300, w: 360, h: 2000 }, vr, view), { dx: 0, dy: 324 });
  assert.deepEqual(panIntoView({ x: 1440, y: 200, w: 720, h: 400 }, vr, { x: 0, y: 0, s: 0.5 }), { dx: -104, dy: 0 });
});

test("the card is brought into view once the sidebar has settled, at the same zoom", async () => {
  const t = start();
  const order = [];
  t.ext.stub({ whenSettled: async () => { order.push(t.windows()); } });
  t.ext.B.view = { x: 10, y: 0, s: 0.5 };
  await t.o("C"); // 1010 to 1190 on screen, in a board 1200 wide
  assert.deepEqual(t.moves, []);
  t.ext.B.view = { x: 90, y: 0, s: 0.5 };
  await t.o("C");
  assert.deepEqual(order, [["flame"], ["flame"]]);
  assert.deepEqual(t.moves, [{ x: -4, y: 0, s: 0.5 }]);
  t.ext.B.view = { x: 90, y: 0, s: 0.5 };
  t.ext.B.editing = "C";
  await t.ext.fn.showCard("C", { open: true });
  assert.equal(t.moves.length, 1);
});

// ---- who has the keys

test("a cursor Roam puts in the opened card is taken back at once", async () => {
  const t = start(), ta = el("TEXTAREA");
  ta.onblur = () => { t.document.activeElement = t.document.body; };
  t.after = (name) => { if (name === "addWindow") { t.document.activeElement = ta; t.ext.fn.onFocusIn({ target: ta }); } };
  await t.o("A");
  assert.equal(ta.blurs, 1);
  assert.equal(t.ext.B.keys, "board");
  t.ext.fn.onFocusIn({ target: ta }); // later, it is the user's doing
  assert.equal(t.ext.B.keys, "roam");
});

test("if the user presses in the sidebar while a card is opening, the keys are theirs", async () => {
  const t = start(), ta = el("TEXTAREA");
  t.after = (name) => {
    if (name !== "addWindow") return;
    t.ext.fn.onPress({ target: ta });
    t.document.activeElement = ta;
    t.ext.fn.onFocusIn({ target: ta });
  };
  await t.o("A");
  assert.equal(ta.blurs, 0);
  assert.equal(t.ext.B.keys, "roam");
});

// The user types in the card window; Roam saves it 100ms after the cursor leaves.
async function typing(t, uid, string) {
  const ta = el("TEXTAREA", { id: `block-input-${t.side.getWindows()[0]["window-id"]}-${uid}` });
  ta.onblur = () => {
    t.document.activeElement = t.document.body;
    t.clock.globals.setTimeout(() => t.roam.api.data.block.update({ block: { uid, string } }), 100);
  };
  t.ext.fn.onPress({ target: ta });
  t.document.activeElement = ta;
  t.ext.fn.onFocusIn({ target: ta });
  return ta;
}

test("undo right after typing in the card window sees the new text and keeps the block", async () => {
  const t = start({ clock: fakeClock() }), { fn } = t.ext;
  await t.o("B");
  fn.pushRoamUndo(fn.snap(), [{ del: true, uid: "glass" }]); // as if a paste had made it
  await typing(t, "glass", "Glass, and a long thought");
  fn.onPress({ target: el("DIV", { root: true }) });
  t.ext.B.sel.clear();
  fn.onKeyDown({ key: "z", metaKey: true, target: t.document.activeElement, preventDefault() {}, stopPropagation() {} });
  await t.idle();
  assert.equal(t.roam.block("glass").string, "Glass, and a long thought");
  assert.deepEqual(t.ext.toasts, ["Those blocks have changed since, so this can't be undone."]);
});

test("text just typed in the card window is saved before the window goes", async () => {
  for (const leave of [(t) => t.click("B"), (t) => { t.ext.fn.onPress({ target: el("DIV", { root: true }) }); return t.close(); }]) {
    const t = start({ clock: fakeClock() });
    await t.o("A");
    const seen = [], { removeWindow } = t.side;
    t.side.removeWindow = (a) => { seen.push(t.roam.block("oil").string); return removeWindow(a); };
    await typing(t, "oil", "Oil, pressed twice");
    await leave(t);
    assert.deepEqual(seen, ["Oil, pressed twice"]);
  }
});

test("text just typed in the card window is saved before leaving for another page takes it along", async () => {
  const t = start({ clock: fakeClock() });
  await t.o("A");
  const seen = [], { removeWindow } = t.side;
  t.side.removeWindow = (a) => { seen.push(t.roam.block("oil").string); return removeWindow(a); };
  const ta = await typing(t, "oil", "Oil, pressed twice");
  t.ext.fn.onPress({ target: { ...el("A"), closest: (sel) => (sel.includes(".roam-sidebar-container") ? {} : null) } });
  ta.blur(); // the cursor leaves with the press
  await t.close();
  assert.deepEqual(seen, ["Oil, pressed twice"]);
  assert.deepEqual(t.windows(), []);
});
