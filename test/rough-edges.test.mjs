// Where Split and ⌘D put their cards, and what becomes of keys pressed while a card is still opening.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";

const card = (id, uid, x, y, more = {}) => ({ id, uid, x, y, w: 360, h: 100, ...more });
const NOTE = { id: "n1", note: true, text: "Old", x: 100, y: 550, w: 260, h: 80 };

// The board starts at 100%, or at `s`, with c1 in sight.
async function open({ cards = [card("c1", "harbor-01", 100, 300)], sections = [], s = 1 } = {}) {
  const props = { "workbench-layout": JSON.stringify({ v: 1, cards, sections, edges: [] }) };
  const t = realBoard([{ uid: "town", title: "Town", children: [
    { uid: "townWb", string: "{{workbench}}", props },
    { uid: "harbor-01", string: "The harbor", children: [{ uid: "tide-0001", string: "High tide" }, { uid: "ropes-001", string: "Ropes" }, { uid: "nets-0001", string: "Nets" }] },
    { uid: "market-01", string: "The market" },
    { uid: "lamp-0001", string: "A lamp" },
  ] }]);
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("town");
  await t.clock.advance(1500);
  t.ext.B.view = { x: 0, y: 0, s };
  t.ext.fn.applyView();
  t.type = (text) => { for (const key of text) t.press1(key); };
  // Like a browser: a key nobody claims goes into the text box that has the cursor.
  t.press1 = (key, more = {}) => {
    const at = t.page.document.activeElement, e = t.page.key(key, more);
    if (!e.prevented && at.tagName === "TEXTAREA" && key.length === 1) t.page.document.execCommand("insertText", false, key);
    return e;
  };
  t.box = () => t.page.document.activeElement;
  t.added = () => t.ext.B.layout.cards.slice(cards.length);
  return t;
}
const run = async (t, what) => { await Promise.all([what, t.clock.advance(1500)]); };
const gap = (a, b) => Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h));
function nothingCovered(t) {
  const rects = t.ext.B.layout.cards.map((c) => ({ id: c.id, ...t.ext.fn.cardRect(c) }));
  rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => assert.ok(gap(a, b) >= 20, `${JSON.stringify(a)} and ${JSON.stringify(b)}`)));
}
function inSight(t, c) {
  const { x, y, s } = t.ext.B.view, r = t.ext.fn.cardRect(c);
  const [left, top, right, bottom] = [r.x * s + x, r.y * s + y, (r.x + r.w) * s + x, (r.y + r.h) * s + y];
  assert.ok(left >= 0 && right <= 1200 && top >= 52 && bottom <= 800, `at ${[left, top, right, bottom].map(Math.round)}`);
}

// ---- Split

test("Split keeps its column beside the card when there is room", async () => {
  const t = await open();
  await run(t, t.ext.fn.splitCard("c1"));
  const [a, ...rest] = t.added();
  assert.deepEqual([a.x, a.y, rest.map((c) => c.x)], [540, 300, [540, 540]]);
  nothingCovered(t);
});

test("Split lays its cards clear of the ones already there, in one column", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 100, 300), card("c2", "market-01", 540, 300), card("c3", "lamp-0001", 560, 560)] });
  const others = structuredClone(t.ext.B.layout.cards);
  await run(t, t.ext.fn.splitCard("c1"));
  assert.equal(t.added().length, 3);
  assert.equal(new Set(t.added().map((c) => c.x)).size, 1);
  assert.deepEqual(t.ext.B.layout.cards.slice(0, 3), others);
  nothingCovered(t);
});

test("the layout Split saves before its cards are measured is clear too", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 100, 300), card("c2", "market-01", 540, 300)] });
  const split = t.ext.fn.splitCard("c1");
  while (!t.added().length) await t.clock.advance(1);
  nothingCovered(t);
  await run(t, split);
});

test("Split moves the board when its cards would be out of sight", async () => {
  const t = await open({ s: 1.5 });
  t.ext.B.view = { x: 400, y: -300, s: 1.5 };
  await run(t, t.ext.fn.splitCard("c1"));
  inSight(t, t.added()[0]);
  assert.equal(t.ext.B.view.s, 1.5);
});

test("tall cards made by Split don't cover each other", async () => {
  const t = await open(), B = t.ext.B;
  const split = t.ext.fn.splitCard("c1");
  const drawn = () => t.added().length === 3 && t.added().every((c) => B.cardEls.has(c.id));
  while (!drawn()) await t.clock.advance(1);
  // The browser reports sizes at the end of the next frame, after what was asked to run in it.
  await t.clock.advance(17);
  for (const c of t.added()) B.heights.set(c.id, 300);
  await run(t, split);
  assert.deepEqual(t.added().map((c) => c.y - t.added()[0].y), [0, 324, 648]);
});

// ---- ⌘D

test("⌘D moves the board to a copy that would be out of sight, at the same zoom", async () => {
  const t = await open({ s: 2 });
  t.ext.B.view = { x: 0, y: -400, s: 2 };
  t.ext.fn.select(["c1"]);
  await run(t, t.press1("d", { metaKey: true }));
  assert.equal(t.added().length, 1);
  inSight(t, t.added()[0]);
  assert.equal(t.ext.B.view.s, 2);
});

test("⌘D leaves the board alone when the copy is in sight", async () => {
  const t = await open();
  t.ext.fn.select(["c1"]);
  await run(t, t.press1("d", { metaKey: true }));
  assert.deepEqual([t.added().map((c) => [c.x, c.y]), t.ext.B.view], [[[500, 300]], { x: 0, y: 0, s: 1 }]);
});

test("⌘D puts the copy clear of a card that is already beside it", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 100, 300), card("c2", "market-01", 500, 300)] });
  t.ext.fn.select(["c1"]);
  await run(t, t.press1("d", { metaKey: true }));
  assert.equal(t.added().length, 1);
  nothingCovered(t);
});

// ---- sections

const SEC = { id: "s1", x: 60, y: 240, w: 880, h: 1000, title: "Town", color: "gray" };
const BESIDE = [card("c1", "harbor-01", 100, 300), card("c2", "market-01", 540, 300, { h: 420 })];
const inside = (r, s) => r.x >= s.x && r.y >= s.y && r.x + r.w <= s.x + s.w && r.y + r.h <= s.y + s.h;

for (const [name, go] of [["⌘D", (t) => { t.ext.fn.select(["c1"]); return t.press1("d", { metaKey: true }); }], ["Split", (t) => t.ext.fn.splitCard("c1")]]) {
  test(`${name} stays in the card's section when it has room, though a spot outside is nearer`, async () => {
    const t = await open({ cards: BESIDE, sections: [SEC] });
    await run(t, go(t));
    assert.ok(t.added().length);
    for (const c of t.added()) assert.ok(inside(t.ext.fn.cardRect(c), SEC), JSON.stringify(c));
    assert.deepEqual(t.ext.B.layout.sections, [SEC]);
    nothingCovered(t);
  });
  test(`${name} takes the nearest free spot when the card's section is full`, async () => {
    const t = await open({ cards: BESIDE, sections: [{ ...SEC, h: 500 }] });
    await run(t, go(t));
    assert.ok(t.added().length);
    nothingCovered(t);
  });
}

// ---- typing while a card opens

for (const s of [0.4, 1])
  test(`what is typed while a card opens at ${s * 100}% goes into the card, in order`, async () => {
    const t = await open({ s }), before = structuredClone(t.ext.B.layout);
    t.ext.fn.select(["c1"]);
    t.press1("Enter");
    t.type(" so");
    await t.clock.advance(40);
    t.type("p");
    await t.clock.advance(1000);
    t.type("n");
    assert.equal(t.box().value, "The harbor sopn");
    assert.deepEqual([t.ext.B.layout, !!t.ext.B.present], [before, false]); // no shortcut ran
    t.press1("Escape");
    t.ext.fn.exitEdit();
    await t.clock.advance(500);
    assert.equal(t.roam.block("harbor-01").string, "The harbor sopn");
  });

test("a key pressed just as Roam's text box appears comes after the ones before it", async () => {
  const t = await open();
  t.ext.fn.select(["c1"]);
  t.press1("Enter");
  t.type("ab");
  for (let i = 0; i < 200 && t.box().tagName !== "TEXTAREA"; i++) await t.clock.advance(1);
  t.type("c");
  await t.clock.advance(1000);
  assert.equal(t.box().value, "The harborabc");
});

test("what is typed lands where the double-click was", async () => {
  const t = await open({ s: 0.4 });
  t.ext.fn.enterEdit("c1", { uid: "harbor-01", offset: 3 });
  t.type(" old");
  await t.clock.advance(1000);
  t.type("!");
  assert.equal(t.box().value, "The old! harbor");
});

test("a note gets what is typed while it opens, with Backspace and Enter", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 100, 300), NOTE], s: 0.4 });
  t.ext.fn.select(["n1"]);
  t.press1("Enter");
  t.type("er x");
  t.press1("Backspace");
  t.press1("Enter");
  t.type("y");
  await t.clock.advance(1000);
  assert.equal(t.box().value, "Older \ny");
  assert.equal(t.ext.B.layout.cards.length, 2);
});

test("Backspace with nothing typed yet doesn't take the opening card off the board", async () => {
  const t = await open({ s: 0.4 });
  t.ext.fn.select(["c1"]);
  t.press1("Enter");
  t.press1("Backspace");
  await t.clock.advance(1000);
  assert.deepEqual([t.ext.B.layout.cards.length, t.box().value], [1, "The harbor"]);
});

test("a held N or Enter that opens a card isn't typed into it", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 100, 300), NOTE], s: 0.4 });
  t.press1("n");
  for (let i = 0; i < 3; i++) t.press1("n", { repeat: true });
  await t.clock.advance(1000);
  assert.deepEqual([t.box().value, t.ext.B.layout.cards.length], ["", 3]);
});

test("typing for a card that isn't opened after all doesn't reach another card", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 100, 300), card("c2", "market-01", 600, 300)], s: 0.4 });
  t.ext.fn.enterEdit("c1");
  t.type("ab");
  t.ext.fn.enterEdit("c2");
  t.type("cd");
  await t.clock.advance(1000);
  assert.deepEqual([t.box().value, t.roam.block("harbor-01").string], ["The marketcd", "The harbor"]);
});

test("shortcuts with ⌘ still work while a card opens", async () => {
  const t = await open({ s: 0.4 });
  t.ext.fn.enterEdit("c1");
  t.press1("k", { metaKey: true });
  assert.ok(t.ext.B.palette);
});

test("keys pressed in Roam while a card opens stay in Roam", async () => {
  const t = await open({ s: 0.4 });
  t.ext.fn.enterEdit("c1");
  t.ext.B.keys = "roam";
  assert.ok(!t.press1("a").prevented);
});

test("if Roam never opens the card's text, it says that the typing was lost", async () => {
  const t = await open();
  t.roam.api.ui.components.renderBlock = () => {};
  t.ext.fn.enterEdit("c1");
  t.type("ab");
  await t.clock.advance(1000);
  assert.ok(t.toasts().some((x) => x.includes("“ab”")), t.toasts().join());
  assert.ok(!t.press1("Shift").prevented);
});

test("Arrange lines the selected cards up, spaces them evenly and frees their heights, each as one undo step", async () => {
  const cards = [card("c1", "harbor-01", 100, 300), card("c2", "market-01", 640, 340, { h: 160 }), card("c3", "lamp-0001", 1500, 420)];
  const t = await open({ cards, sections: [{ id: "s1", title: "One", color: "blue", x: 60, y: 260, w: 2000, h: 400 }] });
  const { fn } = t.ext, at = () => t.ext.B.layout.cards.map((c) => [c.x, c.y]);
  const menu = async (label) => {
    t.ext.B.els.seltools.querySelectorAll("button").find((x) => x.textContent === "Arrange").click();
    await t.clock.advance(50);
    const item = t.page.html.querySelectorAll(".wb-menu-item").find((x) => x.textContent === label);
    assert.ok(item, label);
    item.click();
    await t.clock.advance(50);
  };
  fn.select(["c1"]);
  assert.ok(!t.ext.B.els.seltools.querySelectorAll("button").some((x) => x.textContent === "Arrange"), "one card has nothing to line up with");
  fn.select(["c1", "c2", "c3"]);
  await menu("Align top");
  assert.deepEqual(at(), [[100, 300], [640, 300], [1500, 300]]);
  await menu("Space evenly across");
  assert.deepEqual(at(), [[100, 300], [800, 300], [1500, 300]]);
  await menu("Align bottom");
  assert.deepEqual(at().map(([, y]) => y), [360, 300, 360]);
  await menu("Align left");
  assert.deepEqual(at().map(([x]) => x), [100, 100, 100]);
  await menu("Auto height");
  assert.ok(t.ext.B.layout.cards.every((c) => !c.h));
  for (let i = 0; i < 5; i++) { t.page.key("z", { metaKey: true }); await t.clock.advance(300); }
  assert.deepEqual(at(), [[100, 300], [640, 340], [1500, 420]]);
  assert.deepEqual(t.ext.B.layout.cards.map((c) => c.h), [100, 160, 100]);
});

test("a card lined up across its section's edge stretches the section, as a drag there would", async () => {
  const cards = [card("c1", "harbor-01", 100, 300), card("c2", "market-01", 300, 600)];
  const t = await open({ cards, sections: [{ id: "s1", title: "One", color: "blue", x: 60, y: 260, w: 440, h: 180 }] });
  t.ext.fn.select(["c1", "c2"]);
  t.ext.fn.arrange(["c1", "c2"], "right");
  const s = t.ext.B.layout.sections[0], c1 = t.ext.B.layout.cards[0];
  assert.equal(c1.x, 300);
  assert.ok(s.x + s.w >= c1.x + c1.w + 40, JSON.stringify(s));
});
