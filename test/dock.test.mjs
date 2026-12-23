// Where the board sits: in Roam's main area, over the whole window, or on its own when Roam's
// page isn't what the board expects.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeRoam, fakeClock, loadExt, board } from "./helpers.mjs";

const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
const WINDOW = rect(0, 0, 1500, 940);

test("the board fills the main area below the top bar", () => {
  const { dockBox } = loadExt({ roam: fakeRoam([{ uid: "p", title: "P" }]) }).fn;
  const bar = rect(0, 0, 1500, 45);
  assert.deepEqual(dockBox(WINDOW, bar, WINDOW), { left: 0, top: 45, width: 1500, height: 895 });
  // Sidebar open: the parent still spans the window.
  assert.deepEqual(dockBox(rect(0, 0, 900, 940), rect(0, 0, 900, 45), WINDOW), { left: 0, top: 45, width: 900, height: 895 });
  // Left sidebar pinned.
  assert.deepEqual(dockBox(rect(232, 0, 1500, 940), bar, WINDOW), { left: 232, top: 45, width: 1268, height: 895 });
  assert.deepEqual(dockBox(WINDOW, null, WINDOW), { left: 0, top: 0, width: 1500, height: 940 });
});

test("the box is relative to the parent, and starts at the main area when that is lower than the top bar", () => {
  const { dockBox } = loadExt({ roam: fakeRoam([{ uid: "p", title: "P" }]) }).fn;
  assert.deepEqual(dockBox(rect(232, 80, 900, 940), rect(232, 30, 900, 75), rect(200, 30, 1500, 940)), { left: 32, top: 50, width: 668, height: 860 });
});

// Just enough of a page to mount the board on. `page.main` and `page.bar` can be moved or set to null.
function page(clock) {
  const el = (box) => ({
    style: {}, isConnected: true, clientLeft: 0, clientTop: 0, scrollLeft: 0, scrollTop: 0,
    classes: new Set(),
    classList: { toggle(name, on) { on ? this.owner.add(name) : this.owner.delete(name); } },
    append(child) { child.parent = this; child.isConnected = true; },
    getBoundingClientRect: () => box(),
  });
  const p = { main: rect(0, 0, 1500, 940), bar: rect(0, 0, 1500, 45), warnings: [] };
  const body = el(() => WINDOW), host = el(() => p.main), area = el(() => p.main), bar = el(() => p.bar);
  const root = el(() => {
    if (root.parent !== host) return WINDOW;
    const [l, t, w, h] = ["left", "top", "width", "height"].map((k) => parseFloat(root.style[k]));
    return rect(l, t, l + w, t + h);
  });
  root.classList.owner = root.classes;
  root.offsetParent = body;
  root.querySelector = () => null;
  const roam = fakeRoam([{ uid: "page", title: "Lamps", children: [{ uid: "wb", string: "{{workbench}}" }, ...["a", "b", "c"].map((uid) => ({ uid, string: "Oil " + uid }))] }]);
  const document = {
    body, documentElement: body,
    querySelector: (sel) => ({ ".roam-main": p.main && host, ".roam-body-main": p.main && area, ".rm-topbar": p.bar && bar })[sel] || null,
  };
  const ext = loadExt({ roam, globals: {
    ...(clock ? clock.globals : {}),
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: (fn) => (clock ? clock.globals.setTimeout : setTimeout)(() => fn(performance.now()), 0),
    console: { ...console, warn: (msg) => p.warnings.push(msg) },
    document,
  } });
  board(ext, { cards: [{ id: "c1", uid: "a", x: 0, y: 0, w: 360 }] });
  p.edits = 0;
  ext.stub({ applyView() {}, closeFontMenu() {}, exitEdit() { p.edits++; } });
  Object.assign(ext.B.els, { root, dockBtn: {} });
  return Object.assign(p, { ext, roam, document, root, host, body, choice: () => ext.fn.savedDock() });
}

test("docked by default, and the choice is kept", () => {
  const { ext, root, host, body, choice } = page();
  assert.equal(choice(), "docked");
  ext.fn.setDock("docked");
  assert.equal(ext.B.dock, "docked");
  assert.equal(root.parent, host);
  assert.equal(ext.B.els.dockBtn.title, "Full screen");

  ext.fn.setDock("full");
  assert.equal(ext.B.dock, "full");
  assert.equal(root.parent, body);
  assert.equal(root.style.width, "");
  assert.equal(ext.B.els.dockBtn.title, "Dock beside Roam's sidebar");
  assert.equal(choice(), "full");
});

test("cards hold still on screen when the board's corner moves", () => {
  const p = page(), { ext } = p;
  ext.B.view = { x: 100, y: 200, s: 0.5 };
  ext.fn.mountBoard("docked");
  assert.deepEqual(ext.B.view, { x: 100, y: 200, s: 0.5 }); // the first placing moves nothing
  p.main = rect(232, 0, 1500, 940); // left sidebar pinned
  ext.fn.placeBoard();
  assert.deepEqual(ext.B.view, { x: -132, y: 200, s: 0.5 });
  p.main = rect(232, 0, 900, 940); // right sidebar opened
  ext.fn.placeBoard();
  assert.deepEqual(ext.B.view, { x: -132, y: 200, s: 0.5 });
  ext.fn.setDock("full");
  assert.deepEqual(ext.B.view, { x: 100, y: 245, s: 0.5 });
});

test("switching modes ends an edit; asking for the mode it is in does nothing", () => {
  const p = page();
  p.ext.fn.mountBoard("docked");
  const before = p.edits;
  p.ext.fn.setDock("docked");
  assert.equal(p.edits, before);
  p.ext.fn.setDock("full");
  assert.equal(p.edits, before + 1);
});

test("without Roam's main area the board covers the window, says why once, and keeps the choice", () => {
  const p = page(), { ext, root, body } = p;
  p.main = null;
  ext.fn.mountBoard("docked");
  assert.equal(ext.B.dock, "fallback");
  assert.equal(root.parent, body);
  assert.equal(root.classes.has("wb-docked"), false);
  assert.equal(p.warnings.length, 1);
  assert.match(p.warnings[0], /^\[blackboard\] docking unavailable: /);
  assert.equal(p.choice(), "docked");

  p.main = rect(0, 0, 1500, 940); // it is back, and the button is pressed
  ext.fn.setDock("docked");
  assert.equal(ext.B.dock, "docked");
});

test("a board that Roam removes comes back over the whole window", () => {
  const p = page(), { ext, root, body } = p;
  ext.fn.mountBoard("docked");
  root.isConnected = false;
  const did = [];
  root.querySelector = (sel) => (sel === ".wb-editing textarea" ? { focus: () => did.push("focus") } : null);
  ext.stub({ exitEdit: () => did.push("exit") });
  ext.fn.placeBoard();
  ext.fn.placeBoard();
  assert.deepEqual(did, ["focus", "exit"]); // a cursor that was in a card goes back first, so ending the edit saves
  assert.equal(ext.B.dock, "fallback");
  assert.equal(root.parent, body);
  assert.equal(p.warnings.length, 1);
});

test("whenSettled waits for 150ms without a change, and at most a second", async () => {
  const clock = fakeClock(), p = page(clock), { ext } = p;
  const settle = () => { const s = { done: false }; ext.fn.whenSettled().then(() => { s.done = true; }); return s; };
  ext.fn.mountBoard("docked");

  const still = settle();
  await clock.advance(120);
  assert.equal(still.done, false);
  await clock.advance(80);
  assert.equal(still.done, true);

  const moving = settle();
  for (let i = 1; i <= 5; i++) { p.main = rect(0, 0, 1500 - 80 * i, 940); await clock.advance(80); }
  assert.equal(moving.done, false);
  await clock.advance(220);
  assert.equal(moving.done, true);
  assert.equal(p.root.style.width, "1100px");

  const endless = settle();
  for (let i = 1; i <= 11; i++) { p.main = rect(0, 0, 1000 + i, 940); await clock.advance(100); }
  assert.equal(endless.done, true);
});

// ---- the board moves under a drag

// A docked board with cards A, B and C (blocks a, b and c) side by side: 200 wide, 100 apart, at zoom 1.
// `p.under` is what the pointer is over when it isn't a card.
function dragging() {
  const p = page(), { ext } = p, { fn } = ext;
  const el = () => {
    const classes = new Set();
    return { classes, style: {}, classList: { add: (...n) => n.forEach((x) => classes.add(x)), remove: (...n) => n.forEach((x) => classes.delete(x)) } };
  };
  board(ext, { cards: ["a", "b", "c"].map((uid, i) => ({ id: uid.toUpperCase(), uid, x: 300 * i, y: 0, w: 200 })) });
  const BOARD = { closest: () => null }, temp = { style: {} };
  p.under = BOARD;
  p.document.elementFromPoint = () => p.under;
  p.root.contains = (x) => x === BOARD;
  p.root.querySelectorAll = () => [];
  p.root.classList.contains = (n) => p.root.classes.has(n);
  p.root.classList.add = (n) => p.root.classes.add(n);
  p.root.classList.remove = (...n) => n.forEach((x) => p.root.classes.delete(x));
  Object.assign(ext.B.els, { root: p.root, dockBtn: {}, viewport: { getBoundingClientRect: () => p.root.getBoundingClientRect() }, edgesSvg: { querySelector: () => temp } });
  for (const c of ext.B.layout.cards) ext.B.cardEls.set(c.id, el());
  p.edgeScroll = fn.edgeScroll;
  ext.stub({ exitEdit() {}, renderEdges() {}, scheduleEdges() {}, edgeScroll() {} });
  fn.mountBoard("docked");
  ext.B.view = { x: 0, y: 0, s: 1 };
  p.roam.writes.length = 0;
  p.cls = (id) => [...ext.B.cardEls.get(id).classes];
  p.ev = (type, x, y, more) => ({ type, button: 0, detail: 1, pointerId: 1, clientX: x, clientY: y, altKey: true, target: {}, ...more });
  p.press = (hit, x, y, more) => { ext.stub({ hitInfo: () => hit }); fn.onPointerDown(p.ev("pointerdown", x, y, more)); };
  p.move = (x, y) => fn.onPointerMove(p.ev("pointermove", x, y));
  p.release = (x, y) => fn.onPointerUp(p.ev("pointerup", x, y));
  p.at = (id) => { const c = fn.cardById(id); return [c.x, c.y]; };
  return p;
}
const DWELL = 600; // a little longer than combining takes

test("a card move that is under way when Roam removes the board is kept, as one step", async () => {
  const p = dragging(), { ext } = p;
  p.press({ kind: "card", id: "A" }, 20, 60);
  p.move(40, 460);
  assert.deepEqual(p.cls("A"), ["wb-dragging"]);
  p.root.isConnected = false;
  ext.fn.placeBoard();
  assert.equal(ext.B.dock, "fallback");
  assert.equal(ext.B.drag, null);
  assert.deepEqual(p.cls("A"), []);
  assert.equal(ext.B.cardEls.get("A").style.pointerEvents, "");
  assert.deepEqual(p.at("A"), [20, 400]);
  assert.equal(ext.B.dirty, true);
  await ext.fn.undo();
  assert.deepEqual(p.at("A"), [0, 0]);
  assert.equal(ext.B.undo.length, 0);
  clearTimeout(ext.B.saveTimer);
});

test("closing the board in the middle of a card move keeps the move, as a saved step", async () => {
  const p = dragging(), { ext, roam } = p, open = ext.B;
  p.document.removeEventListener = () => {};
  p.body.classList = { remove() {} };
  p.root.remove = () => {};
  p.press({ kind: "card", id: "A" }, 20, 60);
  p.move(40, 460);
  await ext.fn.closeBoard();
  assert.equal(ext.B, null);
  assert.equal(open.drag, null);
  assert.equal(open.undo.length, 1);
  const [a] = JSON.parse(roam.block("wb").props["workbench-layout"]).cards;
  assert.deepEqual([a.x, a.y], [20, 400]);
});

test("a drag stops scrolling the board once Roam has taken it off the page", async (t) => {
  const p = dragging(), { ext } = p, frames = () => new Promise((r) => setTimeout(r, 60));
  ext.stub({ edgeScroll: p.edgeScroll });
  t.after(() => { ext.B.drag = null; });
  p.press({ kind: "card", id: "A" }, 20, 60);
  p.move(5, 460); // at the left edge
  await frames();
  assert.ok(ext.B.view.x > 0);
  p.root.isConnected = false;
  const { x } = ext.B.view;
  await frames();
  assert.equal(ext.B.view.x, x);
});

test("the board changing places cancels a combine: the card moves, its block doesn't", async () => {
  const p = dragging(), { ext, roam } = p;
  p.press({ kind: "card", id: "A" }, 20, 60);
  p.move(320, 70);
  await new Promise((r) => setTimeout(r, DWELL));
  assert.deepEqual(p.cls("B"), ["wb-combine"]);
  ext.fn.setDock("full");
  assert.equal(ext.B.drag, null);
  assert.deepEqual(p.cls("B"), []);
  assert.deepEqual(p.at("A"), [300, 10]);
  assert.equal(ext.B.undo.length, 1);
  assert.deepEqual(roam.writes, []);
  clearTimeout(ext.B.saveTimer);
});

test("the board changing places cancels pulling a line out and drawing a line", () => {
  const p = dragging(), { ext, roam } = p, layout = structuredClone(ext.B.layout), gone = [];
  const el = (name) => ({ remove: () => gone.push(name), style: {} });
  ext.B.drag = { mode: "pull", from: "A", uid: "b", moved: true, ghost: el("ghost"), mark: el("mark"), li: { classList: { remove: (n) => gone.push(n) } } };
  ext.fn.setDock("full");
  assert.equal(ext.B.drag, null);
  assert.deepEqual(gone, ["ghost", "mark", "wb-pulling"]);

  ext.B.drag = { mode: "connect", from: "A", moved: true };
  ext.fn.setDock("docked");
  assert.equal(ext.B.drag, null);
  assert.deepEqual(ext.B.layout, layout);
  assert.equal(ext.B.undo.length, 0);
  assert.deepEqual(roam.writes, []);
});

test("a press that hasn't moved is just dropped when the board changes places", () => {
  const p = dragging(), { ext } = p, opened = [];
  ext.stub({ enterEdit: (id) => opened.push(id), caretTarget: () => ({}) });
  ext.fn.select(["A", "B"]);
  p.press({ kind: "card", id: "A" }, 20, 60);
  ext.fn.setDock("full");
  assert.deepEqual([...ext.B.sel], ["A", "B"]);
  ext.fn.select(["A"]);
  p.press({ kind: "card", id: "A" }, 20, 60); // a click here would start editing
  ext.fn.setDock("docked");
  assert.equal(ext.B.drag, null);
  assert.deepEqual(opened, []);
  assert.equal(ext.B.undo.length, 0);
});

test("after the board's corner moves mid-drag, the card under the pointer is the one to combine with", async () => {
  const p = dragging(), { ext } = p;
  p.press({ kind: "card", id: "A" }, 20, 60);
  p.move(250, 70); // between B and A's old place
  p.main = rect(232, 0, 1500, 940); // left sidebar pinned
  ext.fn.placeBoard();
  p.move(650, 70); // still over C on screen
  assert.equal(ext.B.drag.dwell && ext.B.drag.dwell.id, "C");
  clearTimeout(ext.B.drag.dwell.timer);
});

test("cards don't jump when the board's corner moves while panning", () => {
  const p = dragging(), { ext } = p, onScreen = () => p.root.getBoundingClientRect().left + ext.B.view.x;
  p.press({ kind: "canvas" }, 500, 500, { button: 1 });
  p.move(510, 500);
  const was = onScreen();
  p.main = rect(232, 0, 1500, 940);
  ext.fn.placeBoard();
  assert.equal(onScreen(), was);
  p.move(511, 500);
  assert.equal(onScreen(), was + 1);
});

test("a card isn't combined with one hidden under Roam's sidebar", async () => {
  const p = dragging(), { ext, roam } = p;
  p.main = rect(0, 0, 500, 940); // the sidebar covers C, and B's right edge ends at it
  ext.fn.placeBoard();
  p.press({ kind: "card", id: "A" }, 20, 60);
  p.move(650, 70);
  assert.equal(ext.B.drag.dwell || null, null);
  // Over a card when last seen, but let go on something of Roam's that covers it.
  p.move(420, 70);
  await new Promise((r) => setTimeout(r, DWELL));
  assert.deepEqual(p.cls("B"), ["wb-combine"]);
  p.under = { closest: () => null };
  await p.release(420, 70);
  assert.deepEqual(roam.writes, []);
  assert.deepEqual(p.cls("B"), []);
  assert.deepEqual(p.at("A"), [400, 10]);
  assert.equal(ext.B.undo.length, 1);
  clearTimeout(ext.B.saveTimer);
});

test("a line let go outside the window makes no card", async () => {
  const p = dragging(), { ext } = p, made = [];
  ext.stub({ newCardAt: async (...a) => { made.push(a); }, connectTarget: () => null, linePath: () => ({ d: "" }), edgePath: () => ({ d: "" }) });
  ext.B.els.edgesSvg.querySelector = () => ({ style: {}, setAttribute() {} });
  for (const [under, cards] of [[null, 0], [{ closest: () => null }, 0], [p.under, 1]]) {
    p.press({ kind: "handle", id: "A", side: "e" }, 200, 100);
    p.move(260, 300);
    p.under = under;
    await p.release(260, 300);
    assert.equal(made.length, cards);
  }
});

// ---- test/live/load.js, which must never let the working copy write to a real graph

async function loadLive(window, source) {
  const script = readFileSync(new URL("live/load.js", import.meta.url), "utf8");
  const fetch = async () => ({ ok: true, text: async () => source + "\nexport default { onload, onunload };\n" });
  const run = new Function("window", "fetch", "console", "return " + script.slice(script.indexOf("(async")));
  globalThis.window = window; // where the compiled extension looks for it, as in a tab
  try { return await run(window, fetch, { info() {} }); } finally { delete globalThis.window; }
}
const COPY = `function onload() { window.__workbench = { closeBoard() {}, api: window.roamAlphaAPI }; }
function onunload() { delete window.__workbench; }`;

test("the live loader unloads the installed copy, then drops and lists every write", async () => {
  const roam = fakeRoam([{ uid: "page", title: "Lamps", children: [{ uid: "a", string: "Oil" }] }]);
  const captured = roam.api, order = [];
  const window = {
    roamAlphaAPI: roam.api,
    __workbench: { async closeBoard() { await roam.api.data.block.update({ block: { uid: "a", string: "Saved" } }); order.push("closed"); } },
    __workbenchExt: { onunload() { order.push("unloaded"); delete window.__workbench; } },
  };
  await loadLive(window, COPY);
  assert.deepEqual(order, ["closed", "unloaded"]);
  assert.equal(roam.block("a").string, "Saved"); // the installed copy's own last save went through

  roam.writes.length = 0;
  await captured.data.block.update({ block: { uid: "a", string: "No" } });
  await window.__workbench.api.data.block.delete({ block: { uid: "a" } });
  await captured.data.page.create({ page: { title: "New" } });
  await captured.file.upload({ file: { name: "x.png" } });
  assert.deepEqual(roam.writes, []);
  assert.equal(roam.block("a").string, "Saved");
  assert.deepEqual(window.__blocked.map((b) => b.call), ["data.block.update", "data.block.delete", "data.page.create", "file.upload"]);

  await loadLive(window, COPY); // a second load in the same tab
  await captured.data.block.update({ block: { uid: "a", string: "No" } });
  assert.equal(window.__blocked.length, 5);
  assert.deepEqual(roam.writes, []);
});

test("the live loader loads nothing if a write can't be blocked or another copy stays", async () => {
  const frozen = fakeRoam([{ uid: "page", title: "Lamps" }]);
  Object.freeze(frozen.api.data.block);
  const window = { roamAlphaAPI: frozen.api };
  await assert.rejects(loadLive(window, COPY), /Couldn't block data\.block\./);
  assert.equal(window.__workbench, undefined);

  const other = { closeBoard() {} };
  const busy = { roamAlphaAPI: fakeRoam([{ uid: "page", title: "Lamps" }]).api, __workbench: other };
  await assert.rejects(loadLive(busy, COPY), /Another copy/);
  assert.equal(busy.__workbench, other);
});

test("the live loader blocks methods that Roam's objects inherit", async () => {
  const roam = fakeRoam([{ uid: "page", title: "Lamps", children: [{ uid: "a", string: "Oil" }] }]), { data } = roam.api;
  Object.seal(data.block);
  for (const key of ["block", "page"]) data[key] = Object.create(Object.create(data[key]));
  const captured = data.block, window = { roamAlphaAPI: roam.api };
  await loadLive(window, COPY);
  await captured.update({ block: { uid: "a", string: "No" } });
  await window.roamAlphaAPI.data.page.create({ page: { title: "New" } });
  assert.deepEqual(roam.writes, []);
  assert.deepEqual(window.__blocked.map((b) => b.call), ["data.block.update", "data.page.create"]);
});

test("the live loader loads nothing if a write is still reachable, or missing where expected", async () => {
  const roam = fakeRoam([{ uid: "page", title: "Lamps" }]), { block } = roam.api.data;
  Object.defineProperty(roam.api.data, "block", { get: () => ({ ...block }) }); // a new object each time
  const window = { roamAlphaAPI: roam.api };
  await assert.rejects(loadLive(window, COPY), /data\.block\.create isn't blocked/);
  assert.equal(window.__workbench, undefined);

  const other = fakeRoam([{ uid: "page", title: "Lamps" }]);
  delete other.api.file.upload;
  const without = { roamAlphaAPI: other.api };
  await assert.rejects(loadLive(without, COPY), /file\.upload isn't blocked/);
  assert.equal(without.__workbench, undefined);
});
