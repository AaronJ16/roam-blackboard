// What Roam's review of the extension asked for: a saved layout is checked before it is drawn, Enter
// on a page card never writes in the page's title, a slow first save stays where it is read from,
// unloading stops uploads and compiles, and a refused board block is reported.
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

// ---- After 1.5.2: a block's uid is escaped too

test("a block's uid can't add anything to a card, in a list or in a table", () => {
  const { bodyHtml } = loadExt({ roam: fakeRoam({ uid: "page", title: "Board" }) }).fn;
  const kid = (uid, string, kids = []) => ({ ":block/uid": uid, ":block/string": string, ":block/children": kids });
  const safe = "e1&quot;&gt;&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;";
  for (const [what, kids, count] of [
    ["a line", [kid(EVIL, "Tide")], 1],
    ["a table and its cells", [kid(EVIL, "{{[[table]]}}", [kid(EVIL, "Head", [kid(EVIL, "Next")]), kid(EVIL, "Row")])], 4],
  ]) {
    const html = bodyHtml(kids);
    assert.ok(!html.includes("<img"), what);
    assert.equal(html.split(`data-uid="${safe}"`).length - 1, count, what);
  }
});

// ---- After 1.5.2: nothing is written once the extension is unloaded

const added = (t) => t.roam.block("town").children.map((u) => t.roam.block(u).string).filter((s) => !/^(\{\{blackboard\}\}|The )/.test(s));
const pdf = (name) => ({ name, type: "application/pdf" });
// Makes Roam's nth new block from now wait. `t.land()` lets it through.
function holdBlock(t, n) {
  const { block } = t.roam.api.data, { create } = block;
  block.create = async (a) => { if (!--n) await new Promise((r) => { t.land = r; }); return create(a); };
}

test("a file still uploading when the extension is unloaded writes nothing, and no other file is uploaded", async () => {
  for (const ok of [true, false]) {
    const t = await open(layoutOf()), asked = [];
    let finish;
    t.roam.api.file.upload = ({ file }) => new Promise((yes, no) => { asked.push(file.name); finish = () => (ok ? yes("https://files.example.com/one.pdf") : no(new Error("no"))); });
    t.ext.fn.addFiles([pdf("one.pdf"), pdf("two.pdf")], 300, 300);
    await t.clock.advance(100);
    t.ext.fn.onunload();
    await t.clock.advance(100);
    const before = t.roam.writes.length;
    finish();
    await t.clock.advance(12e3);
    assert.deepEqual([t.roam.writes.length - before, asked, added(t), t.toasts()], [0, ["one.pdf"], [], []]);
  }
});

test("loading the extension again doesn't carry on an upload from before", async () => {
  const t = await open(layoutOf());
  let finish;
  t.roam.api.file.upload = () => new Promise((yes) => { finish = () => yes("https://files.example.com/one.pdf"); });
  t.ext.fn.addFiles([pdf("one.pdf")], 300, 300);
  await t.clock.advance(100);
  t.ext.fn.onunload();
  t.ext.fn.onload();
  await t.clock.advance(100);
  finish();
  await t.clock.advance(12e3);
  assert.deepEqual([added(t), t.toasts()], [[], []]);
});

test("a compile under way when the extension is unloaded stops at the block Roam has", async () => {
  const t = await open(layoutOf());
  holdBlock(t, 2);
  t.ext.fn.compile("outline");
  await t.clock.advance(100);
  t.ext.fn.onunload();
  await t.clock.advance(100);
  const before = t.roam.writes.length;
  t.land();
  await t.clock.advance(12e3);
  assert.deepEqual(t.roam.writes.slice(before).map(([m]) => m), ["data.block.create"]); // the one already sent
  assert.deepEqual(t.toasts(), []);
});

test("Roam not answering a write says nothing once the extension is unloaded", async () => {
  for (const start of [(t) => t.ext.fn.compile("outline"), (t) => t.ext.fn.addFiles([pdf("one.pdf")], 300, 300)]) {
    const t = await open(layoutOf());
    holdBlock(t, 1);
    start(t);
    await t.clock.advance(100);
    assert.ok(t.land);
    t.ext.fn.onunload();
    await t.clock.advance(12e3);
    assert.deepEqual(t.toasts(), []);
  }
});

// ---- After 1.5.2: Roam refuses the board's block

const REFUSED = "Roam didn't accept the board's block, so the board wasn't opened.";
async function refusing() {
  const t = await open(layoutOf(), [{ uid: "plain-001", title: "Plain" }]), { block } = t.roam.api.data;
  const { create } = block;
  block.create = async () => { throw new Error("refused"); };
  t.accept = () => { block.create = create; };
  return t;
}

test("a board whose block Roam refuses isn't opened, and says so", async () => {
  const t = await refusing();
  await Promise.all([t.ext.fn.openBoardFor("plain-001"), t.clock.advance(1500)]);
  assert.equal(t.ext.B, null);
  assert.deepEqual(t.toasts(), [REFUSED]);
  await t.clock.advance(9000);
  assert.deepEqual(t.toasts(), []);
  t.accept(); // and trying again works
  await Promise.all([t.ext.fn.openBoardFor("plain-001"), t.clock.advance(1500)]);
  assert.equal(t.ext.B.pageUid, "plain-001");
});

test("a refused block says nothing if another board was asked for meanwhile", async () => {
  const t = await refusing(), { block } = t.roam.api.data;
  let refuse;
  block.create = () => new Promise((_, no) => { refuse = () => no(new Error("refused")); });
  const first = t.ext.fn.openBoardFor("plain-001");
  await t.clock.advance(1500);
  await Promise.all([t.ext.fn.openBoardFor("town"), t.clock.advance(1500)]);
  refuse();
  await Promise.all([first, t.clock.advance(1500)]);
  assert.deepEqual([t.ext.B.pageUid, t.toasts()], ["town", []]);
});
