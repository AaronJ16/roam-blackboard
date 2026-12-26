// The board list: which boards it holds, their order, and going to one from a board or from Roam.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";

const PROP = "workbench-layout", GO = "Blackboard: Go to board…";
const card = (id, uid, more = {}) => ({ id, uid, x: 100, y: 300, w: 360, h: 100, ...more });
const saved = (cards) => ({ [PROP]: JSON.stringify({ v: 1, cards, sections: [], edges: [] }) });
const note = (id) => ({ id, note: true, text: "check", x: 0, y: 600, w: 200, h: 80 });
const GRAPH = () => [
  { uid: "harbor", title: "[[trips]]/Harbor 32-33", children: [
    { uid: "harborWb", string: "{{workbench}}", time: 100, props: saved([card("c1", "verse-001"), card("c2", "verse-002"), note("n1")]) },
    { uid: "verse-001", string: "Blessed" }, { uid: "verse-002", string: "Forgiven" },
  ] },
  { uid: "port", title: "Port", children: [{ uid: "portWb", string: "{{blackboard}}", time: 300, props: saved([card("k1", "keel-0001")]) }, { uid: "keel-0001", string: "Keel" }] },
  { uid: "retail", title: "work/Strategy/Retail", children: [{ uid: "retailWb", string: "{{blackboard}}", time: 200 }] },
  { uid: "howto", title: "How boards work", children: [
    { uid: "howto-001", string: "The button", children: [{ uid: "howto-002", string: "{{blackboard}}" }] },
    { uid: "howto-003", string: "Type {{blackboard}} by hand" },
  ] },
  { uid: "other", title: "Other" },
];

async function start(page, graph = GRAPH()) {
  const t = realBoard(graph), { fn } = t.ext;
  t.roam.mainUid = page || "other";
  fn.onload();
  t.open = async (uid) => { fn.openBoardFor(uid); await t.clock.advance(1500); };
  t.key = async (key, more) => { const e = t.page.key(key, more); await t.clock.advance(1500); return e; };
  t.command = async () => { t.roam.commands.get(GO)(); await t.clock.advance(300); };
  t.list = () => t.page.html.querySelector(".wb-boards");
  t.rows = () => t.list().querySelectorAll(".wb-pal-item").map((r) => [r.querySelector(".wb-pal-name").textContent, r.querySelector(".wb-pal-sub").textContent]);
  t.names = () => t.rows().map(([name]) => name);
  t.chosen = () => t.list().querySelector(".wb-active")?.querySelector(".wb-pal-name").textContent;
  t.says = () => t.list().querySelectorAll(".wb-pal-empty").map((x) => x.textContent).join(" ");
  t.search = async (text) => { const box = t.list().querySelector("input"); box.value = text; t.page.send(box, "input"); await t.clock.advance(300); };
  t.at = () => (t.ext.B ? t.ext.B.pageUid : null);
  if (page) await t.open(page);
  t.roam.writes.length = 0;
  return t;
}

// ---- what is listed

test("every board is listed, with its short name, the rest of its path and its cards", async () => {
  const t = await start();
  await t.command();
  assert.deepEqual(t.rows(), [["Port", "1 card"], ["Retail", "work / Strategy · Empty"], ["Harbor 32-33", "trips · 2 cards"]]);
  assert.deepEqual(t.roam.writes, []);
});

test("a board that only holds notes, and one that can't be read, say so", async () => {
  const t = await start(null, [
    { uid: "a", title: "A", children: [{ uid: "aWb", string: "{{blackboard}}", time: 3, props: saved([note("n1")]) }] },
    { uid: "b", title: "B", children: [{ uid: "bWb", string: "{{blackboard}}", time: 2, props: { [PROP]: "{oops" } }] },
    { uid: "c", title: "C", children: [{ uid: "cWb", string: "{{blackboard}}", time: 1, children: [{ uid: "c-json-01", string: "`".repeat(3) + 'json\n{"v":1,"cards":[{"id":"x","uid":"cWb"}],"sections":[],"edges":[]}\n' + "`".repeat(3) }] }] },
  ]);
  await t.command();
  assert.deepEqual(t.rows(), [["A", "1 note"], ["B", "Layout can't be read"], ["C", "1 card"]]);
});

test("a page with two buttons is listed once, with the layout it opens", async () => {
  const t = await start(null, [{ uid: "a", title: "A", children: [{ uid: "aNew", string: "{{blackboard}}", time: 9 }, { uid: "aOld", string: "{{workbench}}", time: 1, props: saved([card("c", "x")]) }, { uid: "x", string: "X" }] }]);
  await t.command();
  assert.deepEqual(t.rows(), [["A", "1 card"]]);
});

test("the open board's cards are counted as they are now, not as last saved", async () => {
  const t = await start("port");
  t.ext.B.layout.cards.push(card("k2", "verse-001"));
  await t.key("b");
  assert.deepEqual(t.rows()[0], ["Port", "Open now · 2 cards"]);
});

test("with no boards, the list says how to make one", async () => {
  const t = await start(null, [{ uid: "other", title: "Other" }]);
  await t.command();
  assert.match(t.says(), /No boards yet.*Blackboard: Open board for this page/);
  await t.key("Enter");
  assert.equal(t.at(), null);
  assert.deepEqual(t.roam.writes, []);
});

test("if Roam can't be searched, the list says so", async () => {
  const t = await start();
  t.roam.api.q = t.roam.api.data.q = () => { throw new Error("no"); };
  await t.command();
  assert.match(t.says(), /Roam didn't give the list of boards/);
});

// ---- the order, and going back and forth

test("the open board is first and the previous one is chosen, so B then Enter goes back and forth", async () => {
  const t = await start("harbor");
  await t.open("retail");
  await t.key("b");
  assert.deepEqual(t.names(), ["Retail", "Harbor 32-33", "Port"]);
  assert.equal(t.chosen(), "Harbor 32-33");
  await t.key("Enter");
  assert.equal(t.at(), "harbor");
  assert.ok(!t.list());
  await t.key("b");
  await t.key("Enter");
  assert.equal(t.at(), "retail");
  assert.equal(t.roam.mainUid, "retail");
});

test("the order is remembered on this device after a reload", async () => {
  const t = await start("harbor");
  await t.open("retail");
  t.ext.fn.onunload();
  await t.clock.advance(1000);
  const again = t.load();
  again.fn.onload();
  await t.command();
  assert.deepEqual(t.names(), ["Retail", "Harbor 32-33", "Port"]);
  assert.equal(t.chosen(), "Retail"); // no board is open, so the last one is the one to go to
});

test("an order that can't be read is ignored", async () => {
  const t = await start("harbor");
  t.localStorage.setItem("wb-recent", "{oops");
  await t.key("b");
  assert.deepEqual(t.names(), ["Harbor 32-33", "Port", "Retail"]);
  t.localStorage.setItem("wb-recent", '{"a":1}');
  await t.key("Escape");
  await t.open("port");
  await t.key("b");
  assert.equal(t.names()[0], "Port");
});

test("the arrow keys choose, and stop at the ends", async () => {
  const t = await start("harbor");
  await t.key("b");
  const seen = [t.chosen()];
  for (const k of ["ArrowDown", "ArrowDown", "ArrowUp", "ArrowUp", "ArrowUp"]) { await t.key(k); seen.push(t.chosen()); }
  assert.deepEqual(seen, ["Port", "Retail", "Retail", "Port", "Harbor 32-33", "Harbor 32-33"]);
});

// ---- searching

test("every word must be in the title or its path, and the first match is chosen", async () => {
  const t = await start("harbor");
  await t.key("b");
  await t.search("RET str");
  assert.deepEqual([t.names(), t.chosen()], [["Retail"], "Retail"]);
  await t.search("trips/harbor");
  assert.deepEqual([t.names(), t.chosen()], [["Harbor 32-33"], "Harbor 32-33"]);
  await t.search("zebra");
  assert.deepEqual([t.names(), t.says()], [[], "No board matches"]);
  await t.key("Enter"); // nothing to go to
  assert.equal(t.at(), "harbor");
  await t.search("");
  assert.deepEqual([t.names().length, t.chosen()], [3, "Port"]);
  await t.search("port");
  await t.key("Enter");
  assert.equal(t.at(), "port");
});

// ---- choosing

test("a click on a row goes to that board, saving the one left", async () => {
  const t = await start("harbor");
  t.ext.fn.mutate(() => { t.ext.fn.cardById("c1").x = 777; });
  t.page.html.querySelector(".wb-board-title").click();
  await t.clock.advance(100);
  t.page.send(t.list().querySelectorAll(".wb-pal-item")[2], "pointerdown");
  await t.clock.advance(1500);
  assert.equal(t.at(), "retail");
  assert.equal(JSON.parse(t.roam.block("harborWb").props[PROP]).cards[0].x, 777);
});

test("choosing the open board only closes the list", async () => {
  const t = await start("harbor"), board = t.ext.B;
  t.ext.fn.mutate(() => { t.ext.fn.cardById("c1").x = 777; });
  await t.key("b");
  await t.key("ArrowUp");
  assert.equal(t.chosen(), "Harbor 32-33");
  await t.key("Enter");
  assert.ok(!t.list());
  assert.ok(t.ext.B === board);
  await t.key("z", { metaKey: true });
  assert.equal(t.ext.fn.cardById("c1").x, 100);
});

test("a board whose button has gone since isn't made again", async () => {
  const t = await start("harbor");
  await t.key("b");
  await t.roam.api.data.block.delete({ block: { uid: "portWb" } });
  t.roam.writes.length = 0;
  await t.key("Enter");
  assert.equal(t.at(), "harbor");
  assert.deepEqual(t.roam.writes, []);
  assert.deepEqual(t.names(), ["Harbor 32-33", "Retail"]);
  assert.match(t.says(), /Port.*no longer has a board/);
  await t.key("Enter");
  assert.equal(t.at(), "retail");
});

test("Escape, or a press outside, closes the list and the board has its keys back", async () => {
  const t = await start("harbor");
  await t.key("b");
  await t.key("Escape");
  assert.ok(!t.list());
  await t.key("b");
  t.page.send(t.list(), "pointerdown");
  assert.ok(!t.list());
  await t.key("b");
  assert.ok(t.list());
  assert.deepEqual(t.roam.writes, []);
});

// ---- opening it

test("from Roam with no board open, the command lists the boards and Enter opens the first", async () => {
  const t = await start(), before = t.page.body.children.length;
  await t.command();
  assert.equal(t.page.document.activeElement.tagName, "INPUT");
  await t.command(); // again: still one
  assert.equal(t.page.html.querySelectorAll(".wb-boards").length, 1);
  await t.key("Escape");
  assert.deepEqual([!!t.list(), t.at(), t.page.body.children.length], [false, null, before]);
  await t.command();
  await t.key("Enter");
  assert.deepEqual([t.at(), !!t.list()], ["port", false]);
});

test("the command works while the keys are with Roam, and while presenting", async () => {
  const t = await start("harbor");
  t.ext.B.keys = "roam";
  await t.command();
  assert.equal(t.page.document.activeElement.tagName, "INPUT");
  await t.key("Escape");
  t.ext.fn.startPresent();
  await t.clock.advance(500);
  await t.command();
  assert.ok(t.list() && !t.ext.B.present);
  await t.key("Enter");
  assert.equal(t.at(), "port");
});

test("B is a letter while typing, and does nothing over another dialog, while presenting or in Roam", async () => {
  const t = await start("harbor"), { fn } = t.ext;
  fn.enterEdit("c1");
  await t.clock.advance(800);
  assert.equal((await t.key("b")).prevented, false);
  assert.ok(!t.list());
  t.page.document.activeElement.blur();
  fn.exitEdit();
  fn.openCompile();
  await t.key("b");
  assert.ok(!t.list());
  await t.command(); // the command takes its place
  assert.ok(t.list());
  assert.equal(t.page.html.querySelectorAll(".wb-pal-wrap").length, 1);
  await t.key("Escape");
  fn.startPresent();
  await t.clock.advance(500);
  await t.key("b");
  assert.ok(!t.list());
  fn.stopPresent();
  t.ext.B.keys = "roam";
  await t.key("b");
  assert.ok(!t.list());
});

test("a board opened another way, or unloading, closes the list", async () => {
  const t = await start();
  await t.command();
  await t.open("port");
  assert.ok(!t.list());
  t.ext.fn.closeBoard();
  await t.clock.advance(1500);
  await t.command();
  assert.ok(t.list());
  t.ext.fn.onunload();
  assert.ok(!t.list());
  assert.equal(t.roam.commands.size, 0);
});

test("the board's title opens the list, and shows the full title on hover", async () => {
  const t = await start("harbor"), title = t.page.html.querySelector(".wb-board-title");
  assert.equal(title.tagName, "BUTTON");
  assert.equal(title.getAttribute("title"), "trips/Harbor 32-33\nGo to another board (B)");
  assert.equal(title.querySelector("span").textContent, "Harbor 32-33");
  title.click();
  assert.ok(t.list());
});

const SERIES = () => [...GRAPH(), { uid: "series", title: "Series", children: [
  { uid: "seriesWb", string: "{{blackboard}}", time: 50, props: saved([card("p1", "port"), card("p2", "other", { x: 600 }), card("p3", "mention", { x: 1100 }), card("p4", "one-link", { x: 1600 })]) },
  { uid: "mention", string: "See [[Port]] and [[work/Strategy/Retail]] and [[Other]]" },
  { uid: "one-link", string: "Start at [[Port]]" },
] }];

test("a card whose page has a board opens it from the toolbar, and a page card with a board is marked", async () => {
  const t = await start("series", SERIES());
  await t.open("series");
  const buttons = () => t.ext.B.els.seltools.querySelectorAll("button").map((x) => x.textContent).filter((x) => /^Boards?$/.test(x));
  const el = (id) => t.ext.B.cardEls.get(id);
  assert.deepEqual(["p1", "p2", "p3", "p4"].map((id) => el(id).classList.contains("wb-hasboard")), [true, false, false, false]);
  t.ext.fn.select(["p2"]);
  assert.deepEqual(buttons(), []);
  t.ext.fn.select(["p3"]);
  assert.deepEqual(buttons(), ["Boards"]);
  t.ext.fn.select(["p4"]);
  assert.deepEqual(buttons(), ["Board"]);
  t.ext.fn.select(["p1"]);
  assert.deepEqual(buttons(), ["Board"]);
  t.ext.B.els.seltools.querySelectorAll("button").find((x) => x.textContent === "Board").click();
  await t.clock.advance(1500);
  assert.equal(t.ext.B.pageUid, "port");
  // B then Enter comes back.
  await t.key("b");
  await t.key("Enter");
  assert.equal(t.ext.B.pageUid, "series");
});

test("a card for the open board's own page has no Board button", async () => {
  const graph = SERIES();
  graph.at(-1).children[0].props = saved([card("p1", "series")]);
  const t = await start("series", graph);
  await t.open("series");
  t.ext.fn.select(["p1"]);
  assert.deepEqual(t.ext.B.els.seltools.querySelectorAll("button").map((x) => x.textContent).filter((x) => /^Boards?$/.test(x)), []);
  assert.ok(!t.ext.B.cardEls.get("p1").classList.contains("wb-hasboard"));
});
