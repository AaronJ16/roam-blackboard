// Comments kept off the board, the card toolbar, the empty board, and touch.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";

const PROP = "workbench-layout";
const card = (id, uid, x, y, more) => ({ id, uid, x, y, w: 360, ...more });
const NOTE = { id: "n1", note: true, text: "A note", x: 100, y: 600, w: 260 };
const layout = (cards, sections = []) => ({ [PROP]: JSON.stringify({ v: 1, cards, sections, edges: [] }) });
// As Roam keeps them: date, who, the block, what was said.
const comments = (uid) => ({ uid, string: "[[roam/comments]]", children: [{ uid: uid + "-d", string: "[[May 1st, 2026]]", children: [{ uid: uid + "-w", string: "[[Ann]]", children: [{ uid: uid + "-b", string: "((harbor))", children: [{ uid: uid + "-t", string: "Said about the harbor" }] }] }] }] });
const TOWN = () => [
  { uid: "town", title: "Town", children: [
    { uid: "wb", string: "{{blackboard}}", props: layout([card("c1", "harbor", 100, 300), card("c2", "port", 700, 300), NOTE], [{ id: "s1", title: "Shore", x: 60, y: 200, w: 440, h: 300 }]) },
    { uid: "harbor", string: "The harbor", children: [{ uid: "tide", string: "High tide" }] },
    { uid: "market", string: "The market", children: [] },
    comments("tc"),
  ] },
  { uid: "port", title: "Port", children: [{ uid: "ships", string: "Ships" }, comments("pc")] },
  { uid: "field", title: "Field", children: [{ uid: "fwb", string: "{{blackboard}}", props: layout([]) }, { uid: "wheat", string: "Wheat", children: [] }, { uid: "barley", string: "Barley", children: [] }, comments("fc")] },
  { uid: "bare", title: "Bare", children: [{ uid: "bwb", string: "{{blackboard}}", props: layout([]) }] },
];

async function open(page = "town") {
  const t = realBoard(TOWN()), { fn } = t.ext;
  t.roam.mainUid = page;
  fn.onload();
  fn.openBoardFor(page);
  await t.clock.advance(1500);
  t.ext.B.view = { x: 0, y: 0, s: 1 };
  fn.applyView();
  t.root = () => t.ext.B.els.root;
  t.pick = async (...ids) => { fn.select(ids); fn.renderSelTools(); await t.clock.advance(50); };
  t.tools = () => t.ext.B.els.seltools.querySelectorAll("button").map((b) => b.textContent || b.getAttribute("title"));
  t.menu = () => t.root().querySelector(".wb-toolmenu");
  t.items = () => t.menu()?.querySelectorAll("button").map((b) => b.textContent || b.getAttribute("title"));
  return t;
}

// ---- comments

test("a page card leaves its comments out of its text, and out of what it mentions", async () => {
  const t = await open(), ct = t.ext.B.content.get("port");
  assert.match(ct.bodyHtml, /Ships/);
  assert.doesNotMatch(ct.bodyHtml, /comments|Ann|Said about/);
  assert.deepEqual(ct.kids.map((k) => k[":block/uid"]), ["ships"]);
  assert.deepEqual([...ct.refs.keys()], []);
  assert.ok(ct.uids.has("pc-t")); // still part of the page
});

test("Place all, its count and ⌘K leave comments alone", async () => {
  const t = await open(), { fn } = t.ext;
  assert.deepEqual(fn.unplacedHere().map((x) => x.uid), ["market"]);
  assert.ok(!fn.searchGraph("roam/comments").some((x) => x.kind === "block" && x.text === "[[roam/comments]]"));
  assert.ok(fn.searchGraph("Said about").some((x) => x.uid === "tc-t")); // what was said can be found
  fn.placeAllHere();
  await t.clock.advance(1500);
  assert.ok(t.ext.B.layout.cards.some((c) => c.uid === "market"));
  assert.ok(!t.ext.B.layout.cards.some((c) => c.uid === "tc"));
});

test("a card made from the comments themselves still shows them", async () => {
  const t = await open();
  t.ext.fn.refreshContent("tc");
  assert.match(t.ext.B.content.get("tc").bodyHtml, /Said about the harbor/);
});

test("Split on a page card leaves the comments in place", async () => {
  const t = await open();
  t.ext.fn.splitCard("c2");
  await t.clock.advance(2500);
  assert.ok(t.ext.B.layout.cards.some((c) => c.uid === "ships"));
  assert.ok(!t.ext.B.layout.cards.some((c) => c.uid === "pc"));
});

test("comments on a card aren't references to it, but what is said in one can refer to another", async () => {
  const t = await open(), { fn } = t.ext;
  assert.deepEqual([fn.refCounts(["harbor"]).size, fn.refsTo("harbor").items.length], [0, 0]);
  await t.roam.api.data.block.update({ block: { uid: "tc-t", string: "Compare ((harbor)) and ((ships))" } });
  assert.deepEqual([[...fn.refCounts(["harbor", "ships"])], fn.refsTo("harbor").items.map((x) => x.uid), fn.refsTo("ships").items.map((x) => x.uid)], [[["harbor", 1], ["ships", 1]], ["tc-t"], ["tc-t"]]);
  await t.roam.api.data.block.create({ location: { "parent-uid": "market", order: 0 }, block: { uid: "bareref", string: "((harbor))" } });
  assert.equal(fn.refCounts(["harbor"]).get("harbor"), 2); // one a person put somewhere still counts
});

// ---- the card toolbar

test("each kind of selection has a short toolbar", async () => {
  const t = await open();
  await t.pick("c1");
  assert.deepEqual(t.tools(), ["Color", "Edit", "Open", "Split", "More"]);
  await t.pick("n1");
  assert.deepEqual(t.tools(), ["Color", "Edit", "Make block", "More"]);
  await t.pick("c1", "c2");
  assert.deepEqual(t.tools(), ["Color", "Section", "Arrange", "Remove"]);
  await t.pick("s1");
  assert.deepEqual(t.tools(), ["Color", "Rename", "Remove"]);
  await t.pick("s1", "c1");
  assert.deepEqual(t.tools(), ["Color", "Remove"]);
});

test("More holds the rest, with their keys, and Auto height only when there is one to drop", async () => {
  const t = await open(), more = () => t.press("More", t.root());
  await t.pick("c1");
  more();
  assert.deepEqual(t.items(), ["Wrap in a sectionS", "Make a to-do⌘Enter", "Open in Roam", "Remove from board⌫"]);
  more(); // again closes it
  assert.equal(t.menu(), null);
  t.ext.fn.mutate(() => { t.ext.fn.cardById("c1").h = 400; });
  more();
  assert.deepEqual(t.items(), ["Wrap in a sectionS", "Make a to-do⌘Enter", "Auto height", "Open in Roam", "Remove from board⌫"]);
  t.press("Auto height", t.menu());
  assert.deepEqual([t.ext.fn.cardById("c1").h, t.menu()], [undefined, null]);
  await t.pick("n1");
  more();
  assert.deepEqual(t.items(), ["Wrap in a sectionS", "Remove from board⌫"]);
  t.press("Remove from board⌫", t.menu());
  assert.deepEqual([t.ext.fn.cardById("n1"), t.menu()], [undefined, null]);
});

test("the color button shows the color and opens the choices", async () => {
  const t = await open(), { fn } = t.ext;
  const shown = () => t.ext.B.els.seltools.querySelector(".wb-colorbtn .wb-dot").style.background, pal = fn.cardPalette();
  await t.pick("c1", "c2");
  assert.equal(shown(), pal.none);
  t.press("Color", t.root());
  assert.deepEqual(t.items(), Object.keys(pal));
  const name = Object.keys(pal).find((k) => k !== "none");
  t.press(name, t.menu());
  assert.deepEqual([fn.cardById("c1").color, fn.cardById("c2").color, shown(), t.menu()], [name, name, pal[name], null]);
  t.press("Color", t.root());
  t.press("none", t.menu());
  assert.equal(fn.cardById("c1").color, undefined);
  await t.pick("s1");
  t.press("Color", t.root());
  const sec = Object.keys(fn.sectionPalette()).at(-1);
  t.press(sec, t.menu());
  assert.deepEqual([fn.secById("s1").color, shown()], [sec, fn.sectionPalette()[sec].label]);
});

test("the menu goes with its toolbar, and Escape closes it first", async () => {
  const t = await open(), { fn } = t.ext, more = () => t.press("More", t.root());
  await t.pick("c1");
  more();
  t.page.key("Escape");
  assert.deepEqual([t.menu(), t.ext.B.sel.size], [null, 1]);
  more();
  t.page.key("Delete");
  await t.clock.advance(100);
  assert.deepEqual([t.menu(), fn.cardById("c1")], [null, undefined]);
  await t.pick("c2");
  more();
  await t.pick("n1");
  assert.equal(t.menu(), null);
  more();
  t.ext.B.view = { x: -4000, y: 0, s: 1 }; // out of sight
  fn.applyView();
  assert.equal(t.menu(), null);
});

// ---- an empty board

const guide = (t) => { const g = t.root().querySelector(".wb-empty"); return g && g.style.display !== "none" ? g : null; };
const buttons = (t) => guide(t).querySelectorAll("button").map((b) => b.textContent);

test("an empty board says how to start, in place of the prompt", async () => {
  const t = await open("field");
  assert.deepEqual(buttons(t), ["Place this page's 2 blocks", "New card", "Add a page or block"]);
  assert.deepEqual(t.toasts(), []);
  t.press("Place this page's 2 blocks", t.root());
  await t.clock.advance(1500);
  assert.deepEqual([t.ext.B.layout.cards.map((c) => c.uid), guide(t)], [["wheat", "barley"], null]);
  t.page.key("z", { metaKey: true });
  await t.clock.advance(1000);
  assert.ok(guide(t));
});

test("with nothing on the page either, it offers a new card or one from elsewhere", async () => {
  const t = await open("bare");
  assert.deepEqual(buttons(t), ["New card", "Add a page or block"]);
  t.press("Add a page or block", t.root());
  await t.clock.advance(300);
  assert.ok(t.ext.B.palette);
  t.ext.B.palette.close();
  t.press("New card", guide(t));
  await t.clock.advance(1500);
  assert.deepEqual([t.ext.B.layout.cards.length, guide(t)], [1, null]);
});

test("a board with something on it, or one that couldn't be read, has no guide", async () => {
  assert.equal(guide(await open("town")), null);
  const tree = TOWN();
  tree[2].children[0].props = { [PROP]: "{broken" };
  const t = realBoard(tree);
  t.roam.mainUid = "field";
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("field");
  await t.clock.advance(1500);
  assert.ok(t.ext.B.store.corrupt);
  assert.equal(t.ext.B.els.root.querySelector(".wb-empty").style.display, "none");
});

// ---- touch

function fingers(t) {
  const vp = () => t.ext.B.els.viewport, on = new Map();
  const send = (type, id, at, x, y) => t.page.send(at, type, { pointerType: "touch", pointerId: id, isPrimary: id === 1, detail: 0, clientX: x, clientY: y });
  return {
    down(id, x, y, at = vp()) { on.set(id, at); t.page.under = at; send("pointerdown", id, at, x, y); },
    move(id, x, y) { send("pointermove", id, on.get(id), x, y); },
    up(id, x, y) { send("pointerup", id, on.get(id), x, y); },
    async tap(x, y, at) { this.down(1, x, y, at); this.up(1, x, y); await t.clock.advance(20); },
  };
}
const viewOf = (t) => { const { x, y, s } = t.ext.B.view; return [Math.round(x), Math.round(y), +s.toFixed(3)]; };
const el = (t, id) => t.ext.B.cardEls.get(id).querySelector(".wb-title");

test("one finger pans, over canvas, a section and a card that isn't selected", async () => {
  const t = await open(), f = fingers(t), before = t.ext.fn.snap();
  let x = 0;
  for (const at of [undefined, t.ext.B.secEls.get("s1"), el(t, "c1")]) {
    f.down(1, 400, 400, at); f.move(1, 420, 400); f.move(1, 450, 430); f.up(1, 450, 430);
    x += 1;
    assert.deepEqual(viewOf(t), [50 * x, 30 * x, 1]);
  }
  assert.deepEqual([t.ext.fn.snap(), t.ext.B.undo.length, t.ext.B.sel.size], [before, 0, 0]);
});

test("a tap selects a card, a drag then moves it, and a tap on the canvas lets go", async () => {
  const t = await open(), f = fingers(t);
  await f.tap(200, 320, el(t, "c1"));
  assert.deepEqual([...t.ext.B.sel], ["c1"]);
  await t.clock.advance(1000);
  f.down(1, 200, 320, el(t, "c1")); f.move(1, 260, 720); f.move(1, 300, 820); f.up(1, 300, 820);
  await t.clock.advance(1000);
  const c = t.ext.fn.cardById("c1");
  assert.ok(Math.abs(c.x - 200) <= 8 && Math.abs(c.y - 800) <= 8, `${c.x},${c.y}`);
  assert.deepEqual([viewOf(t), t.ext.B.undo.length], [[0, 0, 1], 1]);
  await f.tap(1100, 700);
  assert.equal(t.ext.B.sel.size, 0);
});

test("a small wobble is still a tap", async () => {
  const t = await open(), f = fingers(t);
  f.down(1, 200, 320, el(t, "c1")); f.move(1, 204, 324); f.up(1, 204, 324);
  assert.deepEqual([[...t.ext.B.sel], viewOf(t)], [["c1"], [0, 0, 1]]);
});

test("two fingers pan and zoom around the point between them", async () => {
  const t = await open(), f = fingers(t);
  f.down(1, 400, 400); f.down(2, 600, 400);
  f.move(1, 300, 400); f.move(2, 700, 400); // twice as far apart, around 500,400
  assert.deepEqual(viewOf(t), [-500, -400, 2]);
  f.move(1, 310, 420); f.move(2, 710, 420); // together: a pan
  assert.deepEqual(viewOf(t), [-490, -380, 2]);
  f.up(2, 710, 420);
  f.move(1, 330, 430); // the finger left goes on panning
  assert.deepEqual(viewOf(t), [-470, -370, 2]);
  f.up(1, 330, 430);
  assert.deepEqual([t.ext.B.drag, t.ext.B.undo.length, t.ext.B.sel.size], [null, 0, 0]);
});

test("a second finger during a card's drag puts the card back and zooms", async () => {
  const t = await open(), f = fingers(t), before = t.ext.fn.snap();
  await t.pick("c1");
  f.down(1, 200, 320, el(t, "c1")); f.move(1, 230, 330);
  assert.notEqual(t.ext.fn.cardById("c1").x, 100);
  f.down(2, 430, 330); f.move(2, 630, 330);
  assert.equal(viewOf(t)[2], 2);
  f.up(2, 630, 330); f.up(1, 230, 330);
  await t.clock.advance(1000);
  assert.deepEqual([t.ext.fn.snap(), t.ext.B.undo.length, t.ext.B.cardEls.get("c1").style.left], [before, 0, "100px"]);
});

test("a double tap on the canvas makes one card, also when the browser reports a double-click too", async () => {
  const t = await open(), f = fingers(t);
  await f.tap(1000, 700); await f.tap(1004, 702);
  await t.clock.advance(300);
  assert.equal(t.ext.B.layout.cards.length, 4);
  t.page.send(t.ext.B.els.viewport, "dblclick", { clientX: 1004, clientY: 702 });
  await t.clock.advance(1500);
  assert.equal(t.ext.B.layout.cards.length, 4);
  t.ext.fn.exitEdit();
  await t.clock.advance(1000);
  const n = t.ext.B.layout.cards.length;
  await f.tap(1000, 700); await t.clock.advance(900); await f.tap(1000, 700); // too slow
  await f.tap(300, 700); // too far
  await t.clock.advance(1500);
  assert.equal(t.ext.B.layout.cards.length, n);
});

test("a tap on a card already selected edits it, and a double tap on a section's name renames it", async () => {
  const t = await open(), f = fingers(t);
  // Where the text cursor would go: the browser's business, so played here.
  const title = el(t, "c1");
  t.ext.stub({ caretTarget: () => ({ uid: "harbor", offset: 0 }) });
  await f.tap(200, 320, title);
  assert.equal(t.ext.B.editing, null);
  await t.clock.advance(1000);
  await f.tap(200, 320, title);
  await t.clock.advance(1000);
  assert.equal(t.ext.B.editing, "c1");
  t.ext.fn.exitEdit();
  await t.clock.advance(1000);
  const label = t.ext.B.secEls.get("s1").querySelector(".wb-sec-label");
  const renamed = [];
  t.ext.stub({ renameSection: (id) => { renamed.push(id); } });
  await f.tap(80, 190, label);
  assert.deepEqual([[...t.ext.B.sel], renamed], [["s1"], []]);
  await f.tap(80, 190, label);
  assert.deepEqual(renamed, ["s1"]);
});

test("holding a card adds it to the selection, and holding the canvas draws a box", async () => {
  const t = await open(), f = fingers(t);
  await f.tap(200, 320, el(t, "c1"));
  f.down(1, 800, 320, el(t, "c2")); await t.clock.advance(600); f.up(1, 800, 320);
  assert.deepEqual([...t.ext.B.sel], ["c1", "c2"]);
  f.down(1, 650, 250); await t.clock.advance(600); f.move(1, 900, 390); f.move(1, 1190, 700); f.up(1, 1190, 700);
  assert.deepEqual([[...t.ext.B.sel], viewOf(t)], [["c2"], [0, 0, 1]]);
  f.down(1, 650, 700); f.move(1, 700, 700); await t.clock.advance(600); f.move(1, 720, 700); f.up(1, 720, 700); // moving already: a pan
  assert.deepEqual(viewOf(t), [70, 0, 1]);
});

test("the dots, grips and corners of a card take a finger only once it is selected", async () => {
  const t = await open(), f = fingers(t), c = t.ext.B.cardEls.get("c1"), before = t.ext.fn.snap();
  const drag = (at) => { f.down(1, 460, 350, at); f.move(1, 500, 350); f.move(1, 520, 350); const mode = t.ext.B.drag.mode; t.page.under = t.ext.B.els.viewport; t.page.send(t.ext.B.els.viewport, "pointercancel", { pointerType: "touch", pointerId: 1, isPrimary: true }); return mode; };
  for (const part of [".wb-handle", ".wb-rs", ".wb-pull"]) assert.equal(drag(c.querySelector(part)), "pan", part);
  assert.equal(t.ext.fn.snap(), before);
  await t.pick("c1");
  assert.deepEqual([".wb-handle", ".wb-rs", ".wb-pull"].map((p) => drag(c.querySelector(p))), ["connect", "resize", "pull"]);
});

test("the board knows a finger from a mouse, and a mouse still draws a box", async () => {
  const t = await open(), f = fingers(t), has = () => t.root().classList.contains("wb-touch");
  assert.ok(!has());
  await f.tap(1100, 700);
  assert.ok(has());
  const vp = t.ext.B.els.viewport;
  t.page.send(vp, "pointerdown", { pointerType: "mouse", clientX: 650, clientY: 250 });
  assert.ok(!has());
  t.page.send(vp, "pointermove", { pointerType: "mouse", clientX: 1190, clientY: 700 });
  assert.equal(t.ext.B.drag.mode, "marquee");
  t.page.send(vp, "pointerup", { pointerType: "mouse", clientX: 1190, clientY: 700 });
  assert.deepEqual([...t.ext.B.sel], ["c2"]);
});
