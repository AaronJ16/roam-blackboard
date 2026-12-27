// The outline: what it lists, when it is open, and where choosing an entry takes the board.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeClock, fakeRoam, loadExt, board } from "./helpers.mjs";

const card = (id, x, y, more = {}) => ({ id, uid: "b-" + id, x, y, w: 300, h: 100, ...more });
const note = (id, x, y) => ({ id, note: true, text: "a note", x, y, w: 260, h: 100 });
const section = (id, x, y, w, h, more = {}) => ({ id, x, y, w, h, title: id, color: "gray", ...more });
const line = (from, to) => ({ id: from + to, from, to, arrow: true });
const TITLES = { "b-bold": "**Oil** for [[Lamps]] & <b>wicks</b>", "b-empty": "" };

// Just enough of an element for the list and its rows. `writes` counts changes to any of them.
let writes = 0;
class El {
  constructor() { this.children = []; this.classes = new Set(); this.style = { setProperty: (k, v) => { this.style[k] = v; } }; this.dataset = {}; this.scrollTop = 0; }
  get classList() {
    const s = this.classes;
    return { contains: (n) => s.has(n), add: (n) => s.add(n), remove: (n) => s.delete(n), toggle: (n, on = !s.has(n)) => (on ? s.add(n) : s.delete(n)) };
  }
  set className(v) { writes++; this.classes = new Set(v.split(" ")); }
  set textContent(v) { writes++; this.text = v; }
  setAttribute(k, v) { this[k] = v; }
  addEventListener() {}
  replaceChildren(...els) { writes++; this.children = els; els.forEach((el, i) => { el.offsetTop = i * 20; el.offsetHeight = 20; }); }
}

// A board 1200 x 800 with the outline closed. `t.width(n)` resizes it; `t.frame()` lets it draw.
function start(layout) {
  const uids = new Set(layout.cards.filter((c) => c.uid && c.uid !== "b-gone").map((c) => c.uid));
  const roam = fakeRoam({ uid: "page", title: "Lamps", children: [{ uid: "wb", string: "{{workbench}}" }, ...[...uids].map((uid) => ({ uid, string: TITLES[uid] ?? "Text " + uid }))] });
  const clock = fakeClock(), saved = new Map(), t = { edits: [], shown: [], views: [] };
  const localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) };
  const body = {}, document = { body, activeElement: body, createElement: () => new El() };
  const { showCard, renderSelTools } = (t.ext = loadExt({ roam, globals: { ...clock.globals, localStorage, document, requestAnimationFrame: (fn) => clock.globals.setTimeout(fn, 0) } })).fn;
  board(t.ext, layout);
  const root = Object.assign(new El(), { contains: () => false, querySelector: () => null }), list = Object.assign(new El(), { clientHeight: 100 });
  const outline = { lastElementChild: list, get offsetWidth() { return root.classes.has("wb-outline-open") ? 250 : 0; } };
  Object.assign(t.ext.B, { dock: "docked", keys: "board" });
  Object.assign(t.ext.B.els, { root, outline, outlineBtn: new El() });
  const { enterEdit } = t.ext.fn;
  t.ext.stub({
    refreshSelClasses: () => t.ext.fn.markOutline(), renderEdges() {}, exitEdit() { t.exits = (t.exits || 0) + 1; },
    enterEdit: (id) => t.edits.push(id), showCard: (id, how) => t.shown.push([id, how.open]),
    animateTo: async (v) => { t.views.push(v); },
  });
  Object.assign(t, {
    roam, clock, saved, list, root, showCard, enterEdit, renderSelTools,
    width: (n) => { t.ext.B.at = { width: n }; t.ext.fn.fitOutline(); },
    frame: () => clock.advance(1),
    texts: () => list.children.map((el) => el.text),
    row: (id) => t.ext.B.olRows.get(id),
    key: (key, more = {}) => t.ext.fn.onKeyDown({ key, code: "", target: body, preventDefault() {}, stopPropagation() {}, ...more }),
  });
  t.width(1200);
  return t;
}
const rows = (layout) => start(layout).ext.fn.outlineRows().map((r) => `${"  ".repeat(r.depth)}${r.kind}${r.id ? " " + r.id : ""}`);

// ---- what it lists

const NESTED = {
  cards: [card("a", 50, 100), card("b", 50, 350), card("c", 1050, 50), card("loose", -900, 0)],
  sections: [section("Outer", 0, 0, 900, 700), section("Inner", 20, 300, 500, 300), section("Right", 1000, 0, 400, 300)],
};

test("cards nest under their sections, in reading order", () => {
  assert.deepEqual(rows(NESTED), ["section Outer", "  card a", "  section Inner", "    card b", "section Right", "  card c", "off", "  card loose"]);
});

test("a line decides the order here too, and puts a card outside every section on the path", () => {
  assert.deepEqual(rows({ ...NESTED, edges: [line("Right", "Outer"), line("Right", "loose")] }),
    ["card loose", "section Right", "  card c", "section Outer", "  card a", "  section Inner", "    card b"]);
});

test("loose cards come last, after one heading; a board of nothing else has no heading", () => {
  const cards = [card("x", -900, 0), card("in", 50, 50), card("y", 900, 0)];
  assert.deepEqual(rows({ cards, sections: [section("S", 0, 0, 400, 300)] }), ["section S", "  card in", "off", "  card x", "  card y"]);
  assert.deepEqual(rows({ cards }), ["card x", "card in", "card y"]);
  assert.deepEqual(rows({ cards: [] }), []);
});

test("notes are left out, on the path or off it", () => {
  const cards = [note("n1", 50, 50), card("a", 50, 200), note("n2", 900, 0), note("n3", 1300, 0), card("z", 900, 600)];
  assert.deepEqual(rows({ cards, sections: [section("S", 0, 0, 400, 400)], edges: [line("n2", "n3")] }), ["section S", "  card a", "off", "  card z"]);
  assert.deepEqual(rows({ cards: cards.slice(2), edges: [line("n2", "n3")] }), ["card z"]); // only notes are on the path
  assert.deepEqual(rows({ cards: [card("a", 50, 200), note("n", 900, 0)], sections: [section("S", 0, 0, 400, 400)] }), ["section S", "  card a"]); // only a note is off it
});

test("a block placed twice is listed twice", () => {
  assert.deepEqual(rows({ cards: [card("a1", 0, 0, { uid: "same" }), card("a2", 400, 0, { uid: "same" })] }), ["card a1", "card a2"]);
});

test("the Cards panel is gone", () => {
  const src = readFileSync(new URL("../extension.js", import.meta.url), "utf8");
  for (const name of ["wb-panel", "openInPanel", "wb-pbody", "wb-pitem", "--pw", "B.panel"]) assert.ok(!src.includes(name), name);
});

// ---- the list on screen

const LIST = {
  cards: [card("bold", 50, 50), card("empty", 50, 200), card("gone", 50, 350), card("far", 2000, 0)],
  sections: [section("Lighting <i>", 0, 0, 400, 500, { color: "blue" }), section("Blank", 500, 0, 400, 500, { title: "" })],
};

test("rows show plain titles, a section's color, and a missing card as the board does", async () => {
  const t = start(LIST);
  t.ext.fn.toggleOutline();
  await t.frame();
  assert.deepEqual(t.texts(), ["Lighting <i>", "Oil for Lamps & <b>wicks</b>", "Untitled", "Missing block", "Untitled", "Not on the path", "Text b-far"]); // set as text, never as HTML
  assert.equal(t.row("Lighting <i>").style["--c"], "#4a86e8");
  assert.ok(t.row("gone").classes.has("wb-missing"));
  assert.ok(!t.row("bold").classes.has("wb-missing"));
});

test("the list is drawn again only when something it shows has changed", async () => {
  const t = start(LIST), { fn, B } = t.ext;
  fn.toggleOutline();
  await t.frame();
  t.list.scrollTop = 60;
  const was = writes, row = t.row("bold");
  fn.cardById("bold").x += 5;
  fn.refreshOutline();
  await t.frame();
  assert.equal(writes, was);

  t.roam.api.data.block.update({ block: { uid: "b-bold", string: "Resin" } });
  fn.refreshContent("b-bold");
  fn.refreshOutline();
  await t.frame();
  assert.equal(t.row("bold"), row); // the same element, so a press on it under way still counts
  assert.equal(row.text, "Resin");
  assert.ok(writes - was <= 2);

  fn.cardById("bold").y = 210; // now below the empty one
  fn.cardById("empty").y = 50;
  fn.refreshOutline();
  await t.frame();
  assert.deepEqual(t.texts().slice(1, 3), ["Untitled", "Resin"]);
  assert.equal(t.list.scrollTop, 60);
});

test("nothing is worked out during a drag, and it catches up when the drag ends", async () => {
  const t = start(LIST), { fn, B } = t.ext;
  fn.toggleOutline();
  await t.frame();
  let asked = 0;
  const { outlineRows } = fn;
  t.ext.stub({ outlineRows: () => { asked++; return outlineRows(); }, drawGuides() {}, growSectionsFor() {}, scheduleSave() {}, pushUndo() {} });
  B.els.viewport.releasePointerCapture = () => {};
  B.drag = { mode: "resize", moved: true };
  for (let i = 0; i < 5; i++) { fn.refreshOutline(); await t.frame(); }
  assert.equal(asked, 0);
  fn.onPointerUp({ type: "pointerup", clientX: 0, clientY: 0 });
  await t.frame();
  assert.equal(asked, 1);
});

test("the selected row is marked and brought into view once, then left where it was scrolled", async () => {
  const cards = Array.from({ length: 40 }, (_, i) => card("c" + i, 0, i * 200)), t = start({ cards }), { fn } = t.ext;
  fn.toggleOutline();
  await t.frame();
  fn.select(["c30"]);
  assert.deepEqual([...t.ext.B.olRows].filter(([, el]) => el.classes.has("wb-on")).map(([id]) => id), ["c30"]);
  assert.equal(t.list.scrollTop, 560); // the middle of the list
  t.list.scrollTop = 0;
  fn.refreshSelClasses();
  fn.refreshOutline();
  await t.frame();
  assert.equal(t.list.scrollTop, 0);
  fn.select(["c2"]); // in view already
  assert.equal(t.list.scrollTop, 0);
  fn.select(["c30", "c31"]);
  assert.equal(t.list.scrollTop, 0);
});

// ---- open and closed

test("⇧O opens and closes the outline, and doesn't open the selected card", () => {
  const t = start(LIST);
  t.ext.fn.select(["bold"]);
  t.key("O", { shiftKey: true });
  assert.equal(t.ext.B.outline, true);
  assert.ok(t.root.classes.has("wb-outline-open"));
  assert.equal(t.saved.get("wb-outline"), "on");
  t.key("O", { shiftKey: true });
  assert.equal(t.ext.B.outline, false);
  assert.equal(t.saved.get("wb-outline"), "off");
  assert.deepEqual(t.shown, []);
  t.key("o");
  assert.deepEqual(t.shown, [["bold", true]]);
});

test("⇧O brings a hidden interface back with the outline open", () => {
  const t = start(LIST);
  t.root.classes.add("wb-chrome-off");
  t.key("O", { shiftKey: true });
  assert.ok(!t.root.classes.has("wb-chrome-off"));
  assert.equal(t.ext.B.outline, true);
});

test("the choice is kept for the next board", () => {
  const t = start(LIST);
  t.saved.set("wb-outline", "on");
  Object.assign(t.ext.B, { narrow: undefined, outline: undefined });
  t.width(900);
  assert.equal(t.ext.B.outline, true);
  Object.assign(t.ext.B, { narrow: undefined, outline: undefined });
  t.width(899);
  assert.ok(!t.ext.B.outline);
});

test("a board that gets narrow closes the outline, and one that gets wide again brings it back", () => {
  const t = start(LIST), { fn } = t.ext;
  fn.toggleOutline();
  t.width(880); // Roam's sidebar opened
  assert.equal(t.ext.B.outline, false);
  assert.equal(t.saved.get("wb-outline"), "on");
  t.width(1200);
  assert.equal(t.ext.B.outline, true);
  fn.toggleOutline(false);
  t.width(880);
  t.width(1200);
  assert.equal(t.ext.B.outline, false);
});

test("on a narrow board it closes after a choice, and none of that is saved", () => {
  const t = start(LIST), { fn } = t.ext;
  t.width(800);
  fn.toggleOutline();
  assert.equal(t.ext.B.outline, true);
  t.width(820);
  assert.equal(t.ext.B.outline, true); // still narrow, and the user just opened it
  fn.flyTo("far");
  assert.equal(t.ext.B.outline, false);
  assert.equal(t.saved.has("wb-outline"), false);
  fn.toggleOutline();
  t.width(1200); // room now, so it can stay
  assert.equal(t.ext.B.outline, true);
});

// ---- flying to an entry

const middle = (v, r) => [Math.round(v.x + (r.x + r.w / 2) * v.s), Math.round(v.y + (r.y + r.h / 2) * v.s)];

test("choosing an entry selects it and centers it beside the outline, even if it is in view already", () => {
  const t = start(LIST), { fn, B } = t.ext;
  fn.toggleOutline();
  B.view = { x: 300, y: 100, s: 0.5 };
  fn.flyTo("bold");
  assert.deepEqual([...B.sel], ["bold"]);
  assert.equal(t.views[0].s, 1.2, "100%");
  assert.deepEqual(middle(t.views[0], fn.cardById("bold")), [725, 425]); // 250 to 1200, and a little below the middle for the toolbar
  fn.flyTo("bold"); // selected already: a click on the board would edit it now
  assert.deepEqual(t.edits, []);
  assert.deepEqual(t.shown, [["bold", false], ["bold", false]]);
});

test("a section or a large card is fitted, and nothing is enlarged past 100%", () => {
  const big = section("Big", 0, 0, 4000, 1000), small = section("Small", 0, 2000, 200, 120);
  const t = start({ cards: [card("wide", 0, 3000, { w: 2000 })], sections: [big, small] }), { fn } = t.ext;
  fn.toggleOutline();
  for (const [id, r] of [["Big", big], ["wide", fn.cardById("wide")]]) {
    fn.flyTo(id);
    const v = t.views.at(-1);
    assert.ok(v.x + r.x * v.s >= 250 + 20 && v.x + (r.x + r.w) * v.s <= 1200 - 20, id);
    assert.equal(middle(v, r)[0], 725);
  }
  fn.flyTo("Small");
  assert.equal(t.views.at(-1).s, 1.2, "100%");
});

test("choosing an entry ends an edit, or one about to start; an entry that has gone does nothing", () => {
  const t = start(LIST), { fn, B } = t.ext;
  B.entering = "empty";
  fn.flyTo("bold");
  assert.equal(t.exits, 1);
  assert.equal(B.entering, null);
  fn.flyTo("nothing");
  assert.equal(t.views.length, 1);
  assert.deepEqual([...B.sel], ["bold"]);
});

test("a card shown in the sidebar isn't panned to until the board has finished flying to it", async () => {
  const t = start(LIST), { B } = t.ext, order = [];
  t.ext.stub({
    clickShows: () => true, readySidebar: () => "block", useSidebar: async () => { order.push("shown"); return true; },
    animateTo: async (v) => { order.push("pan"); B.view = v; },
  });
  B.view = { x: -3000, y: 0, s: 0.3 }; // halfway there
  B.flight = t.clock.advance(0).then(() => { order.push("landed"); B.view = { x: 300, y: 100, s: 1 }; });
  await t.showCard("bold", { open: false });
  assert.deepEqual(order, ["shown", "landed"]); // in view by then, so there is nothing left to pan
});

test("an edit called off on its way to the card doesn't start", async () => {
  const t = start(LIST), { B } = t.ext;
  let arrive;
  t.ext.stub({ animateTo: () => new Promise((r) => { arrive = r; }), exitEdit() {} });
  B.view = { x: 0, y: 0, s: 0.2 };
  const edit = t.enterEdit("far");
  assert.equal(B.entering, "far");
  const land = arrive;
  t.ext.fn.flyTo("bold");
  B.cardEls.set("far", {});
  land();
  await edit;
  assert.equal(B.editing, null);
  assert.deepEqual([...B.sel], ["bold"]);
});

test("Enter presses the outline row that has the focus, and otherwise edits the selected card", () => {
  const t = start(LIST), row = { tagName: "BUTTON", closest: (sel) => (sel === ".wb-outline" ? {} : null) };
  t.ext.fn.select(["bold"]);
  t.key("Enter", { target: row });
  assert.deepEqual(t.edits, []);
  t.key("Enter");
  assert.deepEqual(t.edits, ["bold"]);
});

test("Space presses the outline row that has the focus, and otherwise starts the hand tool", () => {
  const t = start(LIST), row = { tagName: "BUTTON", closest: (sel) => (sel === ".wb-outline" ? {} : null) };
  let kept = 0;
  t.key(" ", { code: "Space", target: row, preventDefault() { kept++; } });
  assert.equal(kept, 0); // the browser presses the row when the key comes up
  assert.ok(!t.ext.B.space && !t.root.classes.has("wb-grab"));
  t.key(" ", { code: "Space" });
  assert.ok(t.ext.B.space && t.root.classes.has("wb-grab"));
});

// ---- what else keeps clear of it

const last = (t) => t.ext.B.layout.cards.at(-1);
// What pasting or N makes with the pointer last seen at (cx, 400): its left and right edges on screen.
const PASTES = {
  text: (t) => t.ext.fn.pasteText("Wick"),
  refs: (t) => t.ext.fn.pasteText("((b-far))"),
  "a copied card": (t) => { t.ext.fn.select(["far"]); t.ext.fn.copySelection(); return t.ext.fn.pasteText("((b-far))"); },
  "a file": (t) => {
    t.roam.api.file = { upload: async () => "https://files.example/wick.txt" };
    return t.ext.fn.onPaste({ target: null, clipboardData: { files: [{ name: "wick.txt", type: "text/plain" }] }, preventDefault() {}, stopPropagation() {} });
  },
  N: (t) => t.key("n"),
};
async function pastedAt(what, cx, open, view = { x: 0, y: 0, s: 1 }) {
  const t = start(LIST), { B, fn } = t.ext;
  if (open) fn.toggleOutline();
  B.view = { ...view };
  B.pointer = { cx, cy: 400 };
  await PASTES[what](t);
  const c = last(t);
  assert.equal(B.layout.cards.length, 5, what);
  return [c.x * view.s + view.x, (c.x + c.w) * view.s + view.x];
}
for (const what of Object.keys(PASTES))
  test(`the outline doesn't cover a new card: ${what}`, async () => {
    const near = await pastedAt(what, 255, true);
    if (what !== "N") assert.ok(near[0] >= 250 && near[0] <= 300, `just right of the outline: ${near}`); // N opens an edit, which pans
    for (const cx of [120, 250]) { // where the outline is now
      const [a, b] = await pastedAt(what, cx, true);
      assert.equal((a + b) / 2, 725, `under the outline, at ${cx}`);
    }
    for (const [cx, open] of [[800, true], [800, false], [255, false], [120, false]]) {
      const [a, b] = await pastedAt(what, cx, open);
      assert.equal((a + b) / 2, cx, `at the pointer: ${cx}, ${open}`);
    }
    const [zoomed] = await pastedAt(what, 300, true, { x: -400, y: 90, s: 2 });
    if (what !== "N") assert.ok(zoomed >= 250, `at 200%: ${zoomed}`);
  });

test("the zoom buttons and ⇧0 keep the middle of the open space still", () => {
  const t = start(LIST), { fn, B } = t.ext;
  const held = (v, from) => (725 - v.x) / v.s - (725 - from.x) / from.s; // how far the board moved there
  fn.toggleOutline();
  fn.flyTo("bold");
  const from = (B.view = { ...t.views.at(-1) });
  fn.zoomBy(1.25);
  assert.equal(t.views.at(-1).s, 1.5, "125%");
  assert.equal(middle(t.views.at(-1), fn.cardById("bold"))[0], 725);
  t.key("0", { code: "Digit0", shiftKey: true });
  assert.ok(Math.abs(held(t.views.at(-1), from)) < 0.01);
  assert.equal(t.views.at(-1).s, 1.2, "100%");
  fn.toggleOutline(false);
  B.view = { x: 0, y: 0, s: 1 };
  assert.deepEqual(fn.viewCenterWorld(), { x: 600, y: 400 });
  fn.zoomBy(1.25);
  assert.deepEqual(t.views.at(-1), { x: -150, y: -100, s: 1.25 });
});

test("finding, editing and following the card window center on the open space", async () => {
  const t = start(LIST), { fn, B } = t.ext, far = { x: 2000, y: 0, w: 300, h: 100 };
  t.ext.stub({ clickShows: () => true, readySidebar: () => "block", useSidebar: async () => true });
  const hit = { x: 100, y: 200, w: 300, h: 100 }; // from 100 to 400 across, so partly under the outline
  assert.equal(fn.onScreen(hit), true);
  fn.toggleOutline();
  assert.equal(fn.onScreen(hit), false);
  assert.equal(fn.onScreen({ ...hit, x: 260 }), true);
  fn.goToHit(far);
  assert.equal(middle(t.views.at(-1), far)[0], 725);

  B.view = { x: -1800, y: 100, s: 1 }; // the card is at 200, 50px of it covered
  await t.showCard("far", { open: false });
  assert.deepEqual(t.views.at(-1), { x: -1800 + 74, y: 100, s: 1 }); // the least that clears it, with a margin
  t.views.length = 0;
  t.enterEdit("far"); // no further than it has to go, here either
  assert.deepEqual(t.views, [{ x: -1800 + 74, y: 100, s: 1 }]);
  B.entering = null;
  B.view = { x: 0, y: 0, s: 0.5 };
  t.enterEdit("far");
  assert.equal(middle(t.views.at(-1), far)[0], 725);
});

test("toolbars stay right of the outline, and a drag starts to scroll at its edge", () => {
  const t = start(LIST), { fn, B } = t.ext;
  const box = Object.assign(new El(), { offsetWidth: 200, offsetHeight: 40, _key: "|bold" });
  B.els.seltools = box;
  B.els.top = { getBoundingClientRect: () => ({ bottom: 60 }) };
  const at = () => { t.renderSelTools(); const mid = parseFloat(box.style.left); fn.placeFree(box, 0, 100); box.classes.clear(); return [mid, parseFloat(box.style.left)]; };
  fn.select(["bold"]); // its middle is at 200
  assert.deepEqual(at(), [200, 6]);
  assert.ok(fn.edgeVelocity(10, 400).x > 0);
  assert.equal(fn.edgeVelocity(260, 400).x, 0);
  fn.toggleOutline();
  assert.deepEqual(at(), [360, 256]);
  assert.ok(fn.edgeVelocity(260, 400).x > 0);
  assert.equal(fn.edgeVelocity(310, 400).x, 0);
});

test("Fit leaves the outline's space free", () => {
  const t = start(LIST), { fn } = t.ext;
  fn.fit(true);
  const b = fn.boundsOf(["far", "Lighting <i>"]), mid = () => middle(t.views.at(-1), b)[0];
  assert.equal(mid(), 600);
  fn.toggleOutline();
  fn.fit(true);
  assert.equal(mid(), 725);
});

test("nothing can be dropped on the outline", () => {
  const t = start(LIST), over = (cls) => ({ closest: (sel) => (sel === "." + cls ? {} : null) });
  t.root.contains = () => true;
  assert.equal(t.ext.fn.offBoard(over("wb-outline")), true);
  assert.equal(t.ext.fn.offBoard(over("wb-card")), false);
});
