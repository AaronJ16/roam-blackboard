// Linked references: listing what refers to a card or page, placing it, and lines between cards that
// refer to each other.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";

const PROP = "workbench-layout";
const card = (id, uid, x, more = {}) => ({ id, uid, x, y: 300, w: 360, h: 100, ...more });
const b = (uid, string, time, children = []) => ({ uid, string, time, children });
const GRAPH = (cards, more = {}) => [
  { uid: "essay", title: "Essay", children: [
    { uid: "wb", string: "{{blackboard}}", props: { [PROP]: JSON.stringify({ v: 1, cards, sections: [], edges: [], ...more }) } },
    b("verse-000", "The tide was out", 1, [b("verse-kid", "See [[Harbor 32]] and #Grace {{[[TODO]]}} #c:red", 1)]),
    b("lone", "Nothing here", 1),
    b("self", "The verse again: ((verse-000))", 1),
  ] },
  { uid: "harbor", title: "Harbor 32", children: [b("harbor-own", "This is [[Harbor 32]] itself", 1)] },
  { uid: "grace", title: "Grace" }, { uid: "todo", title: "TODO" }, { uid: "red", title: "c:red" }, { uid: "quiet", title: "Quiet" },
  { uid: "old", title: "January 1st, 2026", children: [
    b("old-1", "Reading", 10, [b("old-1a", "Second on [[Harbor 32]]", 11)]),
    b("old-2", "Third on [[Harbor 32]]", 12, [b("old-2a", "More on [[Harbor 32]]", 13)]),
  ] },
  { uid: "new", title: "[[notes]]/New", children: [b("new-1", "First on **[[Harbor 32]]**", 50), b("new-2", "On ((verse-000))", 60), b("new-3", "A [[Grace]] note about [[Essay]]", 40)] },
];
const TWO = () => [card("c1", "verse-000", 100), card("c2", "lone", 600)];

async function start(cards = TWO(), more, graph = GRAPH(cards, more)) {
  const t = realBoard(graph), { fn } = t.ext;
  t.roam.mainUid = "essay";
  fn.onload();
  fn.openBoardFor("essay");
  await t.clock.advance(1500);
  t.ext.B.view = { x: 0, y: 0, s: 1 };
  fn.applyView();
  t.roam.writes.length = 0;
  t.key = async (key, more) => { const e = t.page.key(key, more); await t.clock.advance(500); return e; };
  t.list = () => t.page.html.querySelector(".wb-refs");
  t.items = () => t.list().querySelectorAll(".wb-pal-item").filter((r) => !r.classList.contains("wb-pal-all"));
  t.rows = () => t.items().map((r) => [r.querySelector(".wb-pal-text").textContent, r.querySelector(".wb-pal-sub").textContent]);
  t.texts = () => t.rows().map(([x]) => x);
  t.all = () => t.list().querySelector(".wb-pal-all")?.textContent ?? null;
  t.tabs = () => t.list().querySelectorAll(".wb-ref-tab").map((x) => x.textContent + (x.classList.contains("wb-on") ? "*" : ""));
  t.says = () => t.list().querySelectorAll(".wb-pal-empty").map((x) => x.textContent).join(" ");
  t.type = async (text) => { const box = t.page.html.querySelector(".wb-pal input"); box.value = text; t.page.send(box, "input"); await t.clock.advance(400); };
  t.uids = () => t.ext.B.layout.cards.map((c) => c.uid);
  t.lines = () => t.ext.B.els.edgesSvg.querySelectorAll(".wb-refline").length;
  return t;
}

// ---- what is listed

test("R on a card lists what refers to it, and tabs for the pages it mentions", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  assert.deepEqual(t.tabs(), ["This card 2*", "Mentioned here 2", "Harbor 32 6", "Grace 2"]);
  assert.deepEqual(t.rows(), [["On The tide was out", "New · notes"], ["The verse again: The tide was out", "Essay"]]);
});

test("references are newest page first, in page order, under the block they sit in, and none twice", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  await t.key("Tab");
  await t.key("Tab");
  assert.equal(t.tabs()[2], "Harbor 32 6*");
  // Not the page's own block, the one in this card, or old-2a, which comes with old-2.
  assert.deepEqual(t.rows(), [["First on Harbor 32", "New · notes"], ["Second on Harbor 32", "January 1st, 2026 › Reading"], ["Third on Harbor 32", "January 1st, 2026"]]);
  assert.match(t.says(), /1 more is on the board/);
  await t.key("Tab", { shiftKey: true });
  await t.key("Tab", { shiftKey: true });
  assert.equal(t.tabs()[0], "This card 2*");
});

test("with nothing selected, it starts from the board's page and the pages its cards mention", async () => {
  const t = await start();
  await t.key("r");
  assert.deepEqual(t.tabs(), ["Essay 1*", "Harbor 32 6", "Grace 2"]);
  assert.deepEqual(t.texts(), ["A Grace note about Essay"]);
});

test("with several cards selected, it starts from the pages they mention", async () => {
  const t = await start([...TWO(), card("c3", "new-3", 1100)]);
  t.ext.fn.select(["c1", "c3"]);
  await t.key("r");
  assert.deepEqual(t.tabs(), ["Harbor 32 6*"]); // only these cards refer to Grace and Essay
});

test("a page mentioned by more cards comes first, unless half the graph refers to it", async () => {
  const graph = GRAPH([card("a", "aa-000001", 100), card("b", "bb-000001", 600), card("c", "cc-000001", 1100)]);
  graph[0].children.push(b("aa-000001", "[[Common]] [[Rare]] [[Shared]]", 1), b("bb-000001", "[[Common]] [[Shared]]", 1), b("cc-000001", "[[Common]]", 1));
  graph.push({ uid: "common", title: "Common", children: [] }, { uid: "rare", title: "Rare", children: [] }, { uid: "shared", title: "Shared", children: [] },
    { uid: "far", title: "Far", children: [b("f1", "[[Rare]]", 1), b("f2", "[[Shared]]", 1), ...Array.from({ length: 210 }, (_, i) => b("g" + i, "[[Common]]", 1))] });
  const t = realBoard(graph);
  t.roam.mainUid = "essay";
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("essay");
  await t.clock.advance(1500);
  assert.deepEqual(t.ext.fn.refSubjects().map((x) => x.name), ["Essay", "Shared", "Rare", "Common"]);
});

test("cards that mention nothing else refers to say so", async () => {
  const t = await start([card("c2", "lone", 600), card("c3", "new-3", 1100)]);
  t.ext.fn.select(["c2", "c3"]);
  await t.roam.api.data.block.delete({ block: { uid: "verse-000" } });
  await t.key("r");
  assert.deepEqual(t.tabs(), []);
  assert.match(t.says(), /Nothing else refers to the pages these cards mention/);
  await t.key("Tab");
  await t.key("Enter");
  assert.equal(t.uids().length, 2);
});

test("a selected section counts as the cards in it", async () => {
  const t = await start(TWO(), { sections: [{ id: "s1", title: "S", x: 0, y: 200, w: 500, h: 300 }] });
  t.ext.fn.select(["s1"]);
  await t.key("r");
  assert.deepEqual(t.tabs().map((x) => x.replace("*", "")), ["Harbor 32 6", "Grace 2"]);
});

test("a card nothing refers to says so", async () => {
  const t = await start();
  t.ext.fn.select(["c2"]);
  await t.key("r");
  assert.deepEqual(t.rows(), []);
  assert.match(t.says(), /Nothing refers to this/);
  await t.key("Enter");
  assert.equal(t.uids().length, 2);
});

test("if Roam can't be asked, the list says so", async () => {
  const t = await start();
  t.roam.api.q = t.roam.api.data.q = () => { throw new Error("no"); };
  await t.key("r");
  assert.match(t.says(), /Roam didn't give the references/);
});

test("typing filters by text and page, and Escape closes", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  await t.key("Tab");
  await t.key("Tab");
  await t.type("january third");
  assert.deepEqual(t.texts(), ["Third on Harbor 32"]);
  await t.type("zebra");
  assert.deepEqual([t.texts(), t.all()], [[], null]);
  await t.key("Escape");
  assert.ok(!t.list());
  assert.deepEqual(t.roam.writes, []);
});

test("a long list is cut, and too many aren't placed at once", async () => {
  const graph = GRAPH(TWO());
  graph.find((p) => p.uid === "old").children = Array.from({ length: 250 }, (_, i) => b("r" + i, `Ref ${i} [[Quiet]]`, i));
  const t = realBoard(graph);
  t.roam.mainUid = "essay";
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("essay");
  await t.clock.advance(1500);
  t.ext.fn.openRefs({ uid: "quiet", name: "Quiet" });
  const list = t.page.html.querySelector(".wb-refs"), count = () => list.querySelectorAll(".wb-pal-text").length;
  assert.equal(count(), 200);
  assert.equal(list.querySelector(".wb-pal-all"), null);
  assert.match(list.textContent, /50 more/);
  const box = list.querySelector("input");
  box.value = "ref 24"; t.page.send(box, "input");
  await t.clock.advance(400);
  assert.equal(count(), 13); // 24, 124, 224, 240-249
  assert.match(list.querySelector(".wb-pal-all").textContent, /Place all 13/);
});

test("a reference under a listed one is counted, and found by its own text", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  assert.doesNotMatch(t.says(), /under/);
  await t.key("Tab");
  await t.key("Tab");
  assert.match(t.says(), /1 more is under these and comes along/);
  await t.type("more on");
  assert.deepEqual(t.texts(), ["Third on Harbor 32"]);
});

test("the line under a reference shows a link's words, not its code", async () => {
  const graph = GRAPH(TWO());
  graph.find((p) => p.uid === "old").children = [b("up", "He [reads](((verse-000))) [it]([[Grace]]) [here](https://x.y)", 1, [b("down", "On [[Quiet]]", 1)])];
  const t = realBoard(graph);
  t.roam.mainUid = "essay";
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("essay");
  await t.clock.advance(1500);
  t.ext.fn.openRefs({ uid: "quiet", name: "Quiet" });
  assert.equal(t.page.html.querySelector(".wb-refs").querySelector(".wb-pal-sub").textContent, "January 1st, 2026 › He reads it here");
});

// ---- placing

test("Enter places the chosen one beside the card, as the same block, and ⌘Z takes it off", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  await t.key("Enter");
  assert.ok(!t.list());
  assert.deepEqual(t.uids(), ["verse-000", "lone", "new-2"]);
  const [c1, c2, made] = t.ext.B.layout.cards;
  assert.ok(made.x >= c1.x + c1.w || made.y >= c1.y + c1.h || made.y + 100 <= c1.y);
  assert.ok(Math.hypot(made.x - c1.x, made.y - c1.y) < 1200, JSON.stringify([c2, made]));
  assert.deepEqual([...t.ext.B.sel], [made.id]);
  assert.deepEqual(t.roam.writes.filter(([m]) => m !== "data.block.update"), []);
  await t.key("z", { metaKey: true });
  assert.deepEqual(t.uids(), ["verse-000", "lone"]);
});

test("a reference placed near a section's edge goes wholly inside the section", async () => {
  const sec = { id: "s1", title: "One", color: "blue", x: 60, y: 260, w: 700, h: 180 };
  const t = await start(TWO().slice(0, 1), { sections: [sec] });
  t.ext.fn.select(["c1"]);
  await t.key("r");
  await t.key("Enter");
  await t.clock.advance(200);
  const made = t.ext.B.layout.cards[1], s = t.ext.B.layout.sections[0];
  const h = t.ext.fn.cardRect(made).h;
  assert.ok(made.x >= s.x && made.x + made.w <= s.x + s.w && made.y >= s.y && made.y + h <= s.y + s.h, JSON.stringify([made, s]));
});

test("⌘Enter places one and keeps the list, without it", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  await t.key("Enter", { metaKey: true });
  assert.deepEqual(t.uids().slice(2), ["new-2"]);
  assert.deepEqual(t.tabs()[0], "This card 2*"); // still the card it started from
  assert.deepEqual(t.texts(), ["The verse again: The tide was out"]);
  assert.match(t.says(), /1 more is on the board/);
});

test("Place all places what the filter leaves, as one step", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  await t.key("Tab");
  await t.key("Tab");
  assert.match(t.all(), /Place all 3/);
  await t.type("january");
  assert.match(t.all(), /Place both/);
  t.page.send(t.list().querySelector(".wb-pal-all"), "pointerdown");
  await t.clock.advance(1000);
  assert.deepEqual(t.uids().slice(2), ["old-1a", "old-2"]);
  assert.equal(t.ext.B.sel.size, 2);
  const [p, q] = t.ext.B.layout.cards.slice(2).map(t.ext.fn.cardRect);
  assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y);
  await t.key("z", { metaKey: true });
  assert.equal(t.uids().length, 2);
});

test("the first reference is chosen to start with, not Place all", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  assert.equal(t.list().querySelector(".wb-active").querySelector(".wb-pal-text").textContent, "On The tide was out");
  await t.key("ArrowUp");
  assert.ok(t.list().querySelector(".wb-active").classList.contains("wb-pal-all"));
  await t.key("Enter");
  await t.clock.advance(1000);
  assert.deepEqual(t.uids().slice(2), ["new-2", "self"]);
});

test("many are placed in rows below the board, without covering each other", async () => {
  const graph = GRAPH(TWO());
  graph.find((p) => p.uid === "old").children = Array.from({ length: 30 }, (_, i) => b("r" + i, `Ref ${i} [[Quiet]]`, i));
  const t = realBoard(graph);
  t.roam.mainUid = "essay";
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("essay");
  await t.clock.advance(1500);
  t.ext.fn.openRefs({ uid: "quiet", name: "Quiet" });
  t.page.send(t.page.html.querySelector(".wb-pal-all"), "pointerdown");
  await t.clock.advance(1500);
  const rects = t.ext.B.layout.cards.map(t.ext.fn.cardRect);
  assert.equal(rects.length, 32);
  assert.ok(rects.slice(2).every((r) => r.y > 400));
  for (const [i, p] of rects.entries()) for (const q of rects.slice(i + 1)) assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y);
  assert.ok(new Set(rects.slice(2).map((r) => r.x)).size > 1);
});

// ---- ways in

test("the card's toolbar shows how many refer to it, and only then", async () => {
  const t = await start(), button = () => t.ext.B.els.seltools.querySelectorAll("button").find((x) => /^References/.test(x.textContent));
  t.ext.fn.select(["c2"]);
  assert.equal(button(), undefined);
  t.ext.fn.select(["c1"]);
  assert.equal(button().textContent, "References 2");
  button().click();
  await t.clock.advance(300);
  assert.equal(t.tabs()[0], "This card 2*");
});

test("in ⌘K, a result shows its references, and Tab or a click lists them", async () => {
  const t = await start();
  await t.key("k", { metaKey: true });
  await t.type("harbor 32");
  await t.key("ArrowDown"); // past the block on this page
  const row = () => t.page.html.querySelector(".wb-pal-item.wb-active");
  assert.equal(row().querySelector(".wb-pal-refs").textContent, "6 references");
  await t.key("Tab");
  assert.deepEqual(t.tabs(), ["Harbor 32 6*"]);
  assert.equal(t.texts().length, 3);
  assert.equal(t.page.html.querySelectorAll(".wb-pal-wrap").length, 1);
  await t.key("Escape");
  await t.key("k", { metaKey: true });
  await t.type("harbor 32");
  await t.key("ArrowDown");
  t.page.send(row().querySelector(".wb-pal-refs"), "pointerdown");
  await t.clock.advance(300);
  assert.ok(t.list());
  assert.equal(t.uids().length, 2); // listed, not placed
  await t.key("Escape");
  await t.key("k", { metaKey: true });
  await t.type("quiet");
  assert.equal(row().querySelector(".wb-pal-refs"), null);
  await t.key("Tab");
  assert.ok(!t.list());
});

test("R does nothing while typing, over another dialog or while presenting", async () => {
  const t = await start(), { fn } = t.ext;
  fn.openCompile();
  await t.key("r");
  assert.ok(!t.list());
  t.ext.B.palette.close();
  fn.startPresent();
  await t.clock.advance(500);
  await t.key("r");
  assert.ok(!t.list());
});

// ---- lines between cards

const THREE = () => [...TWO(), card("c3", "new-2", 1100), card("c4", "self", 1600)];

test("a selected card has dotted lines to the cards it refers to or that refer to it", async () => {
  const t = await start(THREE());
  assert.equal(t.lines(), 0);
  t.ext.fn.select(["c1"]);
  assert.equal(t.lines(), 2);
  t.ext.fn.select(["c3"]);
  assert.equal(t.lines(), 1);
  t.ext.fn.select(["c2"]);
  assert.equal(t.lines(), 0);
  assert.equal(t.ext.B.layout.edges.length, 0);
});

test("⇧R keeps them all on, on this device, except while presenting", async () => {
  const t = await start(THREE());
  await t.key("R", { shiftKey: true });
  assert.ok(!t.list());
  assert.equal(t.lines(), 2);
  t.ext.fn.startPresent();
  await t.clock.advance(500);
  assert.equal(t.lines(), 0);
  t.ext.fn.stopPresent();
  assert.equal(t.lines(), 2);
  await t.ext.fn.closeBoard();
  t.ext.fn.openBoardFor("essay");
  await t.clock.advance(1500);
  assert.equal(t.lines(), 2);
  await t.key("R", { shiftKey: true });
  assert.equal(t.lines(), 0);
});

test("a reference to a page joins the page's card, and one to a block inside a card joins that card", async () => {
  const t = await start([card("c1", "verse-000", 100), card("c2", "harbor", 600)]);
  t.ext.fn.select(["c2"]);
  assert.equal(t.lines(), 1);
  await t.roam.api.data.block.update({ block: { uid: "lone", string: "Under it: ((verse-kid))" } });
  const u = await start([card("c1", "verse-000", 100), card("c2", "lone", 600)]);
  await u.roam.api.data.block.update({ block: { uid: "lone", string: "Under it: ((verse-kid))" } });
  await u.clock.advance(1000); // the board hears of it from Roam
  u.ext.fn.select(["c1"]);
  assert.equal(u.lines(), 1);
});

test("no dotted line where one of your own joins the cards, or from a card to itself", async () => {
  const t = await start([...THREE(), card("c5", "verse-000", 2100)], { edges: [{ id: "e1", from: "c3", to: "c1" }] });
  t.ext.fn.select(["c1"]);
  assert.equal(t.lines(), 1); // c4 only
  t.ext.fn.mutate(() => { t.ext.B.layout.edges = []; });
  t.ext.fn.select(["c1"]);
  assert.equal(t.lines(), 2);
  t.ext.fn.mutate(() => { t.ext.B.layout.cards = t.ext.B.layout.cards.filter((c) => c.id !== "c4"); });
  t.ext.fn.select(["c1"]);
  assert.equal(t.lines(), 1);
});

test("reference lines aren't in the layout, can't be clicked, and don't change the reading order", async () => {
  const t = await start(THREE()), before = JSON.stringify(t.ext.fn.boardOrder());
  await t.key("R", { shiftKey: true });
  assert.equal(JSON.stringify(t.ext.fn.boardOrder()), before);
  assert.equal(t.ext.B.els.edgesSvg.querySelectorAll(".wb-edge-hit").length, 0);
  await t.clock.advance(2000);
  assert.deepEqual(t.roam.writes, []);
});

// ---- what a card refers to

// c1 refers to a block with children, a page, itself, a tool page, its own child, and one that is gone.
const outward = (cards, string = "On [[Quiet]], [an alias](((old-2))), ((old-2)), ((src-kid)), ((src)) and ((gone-0000)) {{[[TODO]]}}") => {
  const g = GRAPH(cards);
  g[0].children.push(b("src", string, 1, [b("src-kid", "Then ((new-2)) and [[Essay]]", 1)]), b("cm", "[[roam/comments]]", 1));
  return g;
};
async function startOut(cards = [card("c1", "src", 100)], string) {
  const t = await start(cards, {}, outward(cards, string));
  t.ext.fn.select(["c1"]);
  return t;
}

test("Mentioned here lists what the card refers to, in the order it is said, and none twice", async () => {
  const t = await startOut();
  await t.key("r");
  assert.equal(t.tabs()[1], "Mentioned here 3*"); // no block outside the card refers to it, so the list opens here
  assert.deepEqual(t.rows(), [["Quiet", "Page"], ["Third on Harbor 32", "January 1st, 2026"], ["On The tide was out", "New · notes"]]);
});

test("the list opens on what refers to the card when something does", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.key("r");
  assert.equal(t.tabs()[0], "This card 2*");
});

test("Enter places a page or block the card mentions, the same one, and ⌘Z takes it off", async () => {
  const t = await startOut();
  await t.key("r");
  await t.key("Enter");
  assert.deepEqual(t.uids(), ["src", "quiet"]);
  assert.ok(t.roam.writes.every(([call, w]) => call === "data.block.update" && w.block.uid === "wb")); // only the layout
  await t.key("z", { metaKey: true });
  assert.deepEqual(t.uids(), ["src"]);
});

test("what the card mentions and is on the board already is only counted", async () => {
  const t = await startOut([card("c1", "src", 100), card("c2", "quiet", 600), card("c3", "new-2", 1100)]);
  await t.key("r");
  assert.deepEqual(t.texts(), ["Third on Harbor 32"]);
  assert.match(t.says(), /2 more are on the board already/);
});

test("a card that mentions nothing has no such tab, nor do several cards", async () => {
  const t = await start();
  t.ext.fn.select(["c2"]);
  await t.key("r");
  assert.deepEqual(t.tabs(), ["This card 0*"]);
  await t.key("Escape");
  t.ext.fn.select(["c1", "c2"]);
  await t.key("r");
  assert.ok(!t.tabs().some((x) => x.startsWith("Mentioned")));
});
