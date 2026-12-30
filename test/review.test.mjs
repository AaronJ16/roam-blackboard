// What Roam's review of the extension asked for: a saved layout is checked before it is drawn, Enter
// on a page card never writes in the page's title, and a slow first save stays where it is read from.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeRoam, loadExt } from "./helpers.mjs";
import { realBoard } from "./fake-dom.mjs";

const PROP = "workbench-layout", UNREADABLE = /saved layout can't be read/;
const EVIL = 'e1"><img src="x" onerror="alert(1)">';
const card = (id, uid, x, more = {}) => ({ id, uid, x, y: 300, w: 360, h: 100, ...more });
const two = () => [card("c1", "harbor-01", 100), card("c2", "market-01", 700)];
const line = (more = {}) => ({ id: "e1", from: "c1", to: "c2", ...more });
const layoutOf = (more = {}) => ({ v: 1, cards: two(), sections: [], edges: [], ...more });

async function open(raw, more = []) {
  const t = realBoard([
    { uid: "town", title: "Town", children: [
      { uid: "townWb", string: "{{blackboard}}", props: { [PROP]: typeof raw === "string" ? raw : JSON.stringify(raw) } },
      { uid: "harbor-01", string: "The harbor" },
      { uid: "market-01", string: "The market" },
    ] },
    ...more,
  ]);
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("town");
  await t.clock.advance(1500);
  t.root = t.ext.B.els.root;
  t.box = () => t.page.document.activeElement;
  t.stored = () => t.roam.block("townWb").props[PROP];
  return t;
}

// ---- 1: what a saved layout may put on the page

test("a line's id can't add anything to the page", async () => {
  const t = await open(layoutOf({ edges: [line({ id: EVIL, label: "to market" })] }));
  t.ext.B.selEdge = EVIL;
  t.ext.fn.renderAll();
  assert.equal(t.root.querySelectorAll(".wb-edge-hit").length, 1);
  assert.equal(t.root.querySelectorAll(".wb-elabel").length, 1);
  assert.equal(t.root.querySelectorAll(".wb-eend").length, 2);
  assert.equal(t.root.querySelectorAll("img").length, 0);
  assert.equal(t.root.querySelector(".wb-edge-hit").dataset.edge, EVIL); // still the id the board knows it by
});

const section = { id: "s1", title: "One", x: 0, y: 0, w: 900, h: 600 };
const BROKEN = {
  "a card's x is text": { cards: [card("c1", "harbor-01", '0"/><img src="x" onerror="alert(1)">'), two()[1]], edges: [line()] },
  "a card's y is missing": { cards: [card("c1", "harbor-01", 0, { y: undefined })] },
  "a card's width is text": { cards: [card("c1", "harbor-01", 0, { w: "360" })] },
  "a card's height is text": { cards: [card("c1", "harbor-01", 0, { h: "100px" })] },
  "a card's block uid isn't text": { cards: [card("c1", { a: 1 }, 0)] },
  "a card's id isn't text": { cards: [card(7, "harbor-01", 0)] },
  "a section's x is text": { sections: [{ ...section, x: "0" }] },
  "a section has no width": { sections: [{ ...section, w: undefined }] },
  "a line's end isn't text": { edges: [line({ to: { a: 1 } })] },
  "a card is null": { cards: [null] },
};
for (const [what, more] of Object.entries(BROKEN))
  test(`a board isn't drawn, or saved over, when ${what}`, async () => {
    const raw = JSON.stringify(layoutOf(more)), t = await open(raw);
    assert.equal(t.ext.B.store.corrupt, true);
    assert.equal(t.root.querySelectorAll(".wb-card").length, 0);
    assert.ok(t.toasts().some((x) => UNREADABLE.test(x)), t.toasts().join());
    t.ext.fn.newNoteAt(900, 900);
    await t.clock.advance(8000);
    assert.equal(t.stored(), raw);
  });

test("a coordinate too large for a number isn't drawn", async () => {
  const t = await open(JSON.stringify(layoutOf()).replace('"x":100', '"x":1e999'));
  assert.equal(t.ext.B.store.corrupt, true);
});

test("a card may leave out its width and height, or have null for them", () => {
  const { validLayout } = loadExt({ roam: fakeRoam({ uid: "page", title: "Board" }) }).fn;
  for (const size of [{ w: undefined, h: undefined }, { w: null, h: null }]) assert.equal(validLayout(layoutOf({ cards: [card("c1", "harbor-01", 0, size)] })), true);
});

test("a broken layout from another window isn't taken onto an open board", async () => {
  const t = await open(layoutOf());
  t.roam.api.data.block.update({ block: { uid: "townWb", props: { [PROP]: JSON.stringify(layoutOf(BROKEN["a card's x is text"])) } } });
  await t.clock.advance(2000);
  assert.deepEqual(t.ext.B.layout, layoutOf());
  assert.equal(t.root.querySelectorAll("img").length, 0);
});

// ---- 5: text that is JSON but no layout

for (const raw of ["{}", "null", "[]", "3", '{"v":1,"cards":[]}'])
  test(`a board saved as ${raw} opens, says so, and isn't saved over`, async () => {
    const t = await open(raw);
    assert.ok(t.toasts().some((x) => UNREADABLE.test(x)), t.toasts().join());
    t.ext.fn.newNoteAt(900, 900);
    await t.clock.advance(8000);
    assert.equal(t.stored(), raw);
  });

// ---- 2: opening a page card

const PAGES = [
  { uid: "tides-001", title: "Tides", children: [{ uid: "high-0001", string: "High tide" }, { uid: "low-00001", string: "Low tide" }] },
  { uid: "bare-0001", title: "Bare" },
  { uid: "port-0001", title: "Port", children: [{ uid: "portWb001", string: "{{blackboard}}" }, { uid: "keel-0001", string: "Keel" }] },
  { uid: "quay-0001", title: "Quay", children: [{ uid: "quayWb001", string: "{{blackboard}}" }] },
];
const pageCard = (uid) => open(layoutOf({ cards: [card("p1", uid, 100)] }), PAGES);
async function enterAndType(t, at) {
  t.ext.B.view = { x: 0, y: 0, s: 1 };
  t.ext.fn.applyView();
  t.ext.fn.enterEdit("p1", at);
  for (const key of "zz") t.page.key(key);
  await t.clock.advance(1500);
}
const leave = async (t) => { t.box().blur(); t.ext.fn.exitEdit(); await t.clock.advance(1000); };

test("Enter on a page card puts the cursor and what was typed in its first block, not its title", async () => {
  const t = await pageCard("tides-001");
  await enterAndType(t);
  assert.equal(t.box().value, "High tidezz");
  await leave(t);
  assert.deepEqual([t.roam.block("tides-001").title, t.roam.block("high-0001").string], ["Tides", "High tidezz"]);
});

test("a double-click on a page card's title doesn't write in the title either", async () => {
  const t = await pageCard("tides-001");
  await enterAndType(t, { uid: "tides-001", offset: 2 });
  assert.equal(t.box().value, "High tidezz");
  await leave(t);
  assert.equal(t.roam.block("tides-001").title, "Tides");
});

test("a page card's board button is skipped: its text is what makes the page a board", async () => {
  const t = await pageCard("port-0001");
  await enterAndType(t);
  assert.equal(t.box().value, "Keelzz");
  await leave(t);
  assert.equal(t.roam.block("portWb001").string, "{{blackboard}}");
});

for (const [uid, what] of [["bare-0001", "without blocks"], ["quay-0001", "with only a board button"]])
  test(`Enter on the card of a page ${what} writes nowhere, and says the typing was lost`, async () => {
    const t = await pageCard(uid), before = structuredClone(t.roam.block(uid));
    t.page.referring = ["harbor-01"]; // a block elsewhere, shown under the page's references
    await enterAndType(t);
    assert.notEqual(t.box().tagName, "TEXTAREA");
    assert.ok(t.toasts().some((x) => x.includes("“zz”")), t.toasts().join());
    t.ext.fn.exitEdit();
    await t.clock.advance(1000);
    assert.deepEqual([t.roam.block(uid), t.roam.block("harbor-01").string], [before, "The harbor"]);
  });

// ---- 3: a slow first save

function store(slow) {
  const roam = fakeRoam({ uid: "page", title: "Board", children: [{ uid: "layout", string: "{{blackboard}}" }] });
  const ext = loadExt({ roam, globals: { console: { ...console, warn() {} } } }), { block } = roam.api.data, { update } = block;
  let first = true;
  block.update = async (a) => {
    if (!a.block.props || !first) return update(a);
    first = false;
    slow(() => update(a)); // the promise settles before Roam shows the write
  };
  return { roam, ext, make: () => ext.fn.makeStore("layout") };
}

test("a first save that Roam shows late stays in props, and so do the saves after it", async () => {
  const { roam, make } = store((land) => setTimeout(land, 400)), S = make();
  await S.write(layoutOf());
  const later = layoutOf({ cards: [card("c1", "harbor-01", 999)] });
  await S.write(later);
  assert.deepEqual(roam.block("layout").children, []);
  assert.deepEqual(make().read(), later);
});

test("a first save that Roam never shows is reported, not taken as saved", async () => {
  const { roam, make } = store(() => {}), S = make();
  await assert.rejects(S.write(layoutOf()), /hasn't shown/);
  assert.deepEqual(roam.block("layout").children, []);
  await S.write(layoutOf()); // the next try goes to the same place
  assert.deepEqual(make().read(), layoutOf());
});
