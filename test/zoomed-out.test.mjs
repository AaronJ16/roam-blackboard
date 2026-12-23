// The board zoomed out: labels that keep out of each other's way, titles that stay readable,
// titles on hover, and arrowheads in proportion.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeRoam, loadExt } from "./helpers.mjs";
import { realBoard } from "./fake-dom.mjs";

const { fn } = loadExt({ roam: fakeRoam({ uid: "page", title: "Board" }) });
const H = 25; // a label's height on screen
// Where a label ends up on screen, with the board's corner at 0,0.
const boxOf = (s, scale, p) => ({ x: s.x * scale + p.x, y: s.y * scale + p.y, w: p.w, h: H });
const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const pairs = (list) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b]));
const onScreen = (s, k) => ({ x: s.x * k, y: s.y * k, w: s.w * k, h: s.h * k });

// Ten sections climbing to the right, each far narrower on screen than its label.
const CLIMB = Array.from({ length: 10 }, (_, i) => ({ id: "s" + i, x: 5000 + i * 4600, y: 16000 - i * i * 70, w: 2600, h: 1500, lw: 230 }));
const LOOSE = [{ x: 0, y: 15000, w: 900, h: 900 }, { x: 53000, y: 3000, w: 1800, h: 9000 }];

for (const s of [0.013, 0.02, 0.05, 0.1, 0.3])
  test(`at ${s * 100}% no label covers another label or another section`, () => {
    const spots = fn.labelSpots(CLIMB, s, LOOSE);
    const boxes = CLIMB.map((c) => ({ c, b: boxOf(c, s, spots.get(c.id)) }));
    for (const [p, q] of pairs(boxes)) assert.ok(!over(p.b, q.b), `${p.c.id} covers ${q.c.id}`);
    for (const { c, b } of boxes) for (const o of CLIMB) assert.ok(!over(b, onScreen(o, s)), `${c.id}'s label covers section ${o.id}`);
  });

test("a label with room stays above its section's top left corner, with no line", () => {
  const p = fn.labelSpots([{ id: "a", x: 0, y: 0, w: 4000, h: 1000, lw: 120 }], 0.1, []).get("a");
  assert.deepEqual([p.x, p.y, p.line], [0, -31, null]);
});

test("a label that moved away has a line that starts at its section and ends at the label", () => {
  const spots = fn.labelSpots(CLIMB, 0.013, LOOSE), moved = CLIMB.filter((c) => spots.get(c.id).line);
  assert.ok(moved.length > 0);
  for (const c of moved) {
    const p = spots.get(c.id), { x, h, up } = p.line;
    assert.ok(x >= 0 && x <= c.w * 0.013, "it touches the section");
    assert.ok(x >= p.x && x <= p.x + p.w, "it touches the label");
    assert.ok(Math.abs(h - (up ? -(p.y + H) : p.y - c.h * 0.013)) < 0.01);
  }
});

// A real shape: long titles over sections that climb and shrink.
const CROWD = [[7860, 15935, 6457, 2488], [15114, 15965, 5137, 2465], [20645, 15971, 4261, 1801], [27357, 14518, 2317, 1292], [31089, 15710, 3112, 2911], [35716, 14184, 2834, 1523], [40789, 12375, 2732, 2284], [44658, 11420, 1745, 1066], [47158, 10244, 1600, 1375], [49968, 9792, 1908, 1352]]
  .map(([x, y, w, h], i) => ({ id: "s" + i, x, y, w, h, lw: [400, 290, 230, 150, 330, 380, 340, 210, 370, 200][i] }));
const ENDS = [{ x: 2978, y: 15664, w: 3400, h: 1500 }, { x: 52921, y: 2751, w: 1865, h: 9217 }];

for (const s of [0.0112, 0.0138, 0.02])
  test(`at ${s * 100}% a label right up against another section has a line to its own`, () => {
    const spots = fn.labelSpots(CROWD, s, ENDS);
    for (const c of CROWD) {
      const p = spots.get(c.id), b = boxOf(c, s, p);
      if (p.line) continue;
      for (const o of CROWD) if (o !== c) assert.ok(!over({ ...b, y: b.y - 10, h: b.h + 20 }, onScreen(o, s)), `${c.id}'s label looks like ${o.id}'s`);
    }
  });

test("lines stay short: on a crowded climb no line is long", () => {
  const spots = fn.labelSpots(CROWD, 0.0138, ENDS);
  const far = CROWD.map((c) => { const { line } = spots.get(c.id); return line ? line.h : 0; });
  assert.ok(Math.max(...far) <= 28 * 3 + 6, String(far));
  assert.ok(far.reduce((a, b) => a + b, 0) <= 300, String(far));
});

test("a section inside another keeps its label at home, although that is inside the outer one", () => {
  const outer = { id: "outer", x: 0, y: 0, w: 5000, h: 4000, lw: 150 }, inner = { id: "inner", x: 1500, y: 2000, w: 1000, h: 1000, lw: 90 };
  const p = fn.labelSpots([outer, inner], 0.2, []).get("inner");
  assert.deepEqual([p.x, p.y, p.line], [0, -31, null]);
});

test("labels keep clear of loose cards when the next spot is as good", () => {
  const a = { id: "a", x: 1000, y: 1000, w: 1000, h: 500, lw: 100 }, loose = { x: 1000, y: 700, w: 1000, h: 280 };
  const p = fn.labelSpots([a], 0.1, [loose]).get("a");
  assert.ok(!over(boxOf(a, 0.1, p), onScreen(loose, 0.1)));
});

test("a long title is cut at 260px, or at its section's width if that is more", () => {
  const w = (width, lw) => fn.labelSpots([{ id: "a", x: 0, y: 0, w: width, h: 500, lw }], 0.1, []).get("a").w;
  assert.deepEqual([w(500, 900), w(4000, 900), w(500, 80)], [260, 400, 80]);
});

test("60 sections are placed quickly", () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ id: "m" + i, x: (i % 12) * 1500, y: Math.floor(i / 12) * 1200, w: 1200, h: 900, lw: 240 }));
  const cards = Array.from({ length: 500 }, (_, i) => ({ x: (i % 40) * 450, y: Math.floor(i / 40) * 450, w: 360, h: 300 }));
  const took = [0, 0, 0].map(() => { // the best of three: other tests may be running
    const t0 = performance.now();
    assert.equal(fn.labelSpots(many, 0.03, cards).size, 60);
    return performance.now() - t0;
  });
  assert.ok(Math.min(...took) < 250, String(took));
});

test("a title is readable on a card with room for it, for as many lines as fit", () => {
  const lines = (w, h, s, fs = 1) => fn.titleLines({ x: 0, y: 0, w, h }, s, fs);
  assert.deepEqual([lines(800, 800, 0.1), lines(800, 200, 0.1), lines(500, 800, 0.1), lines(800, 100, 0.1), lines(800, 9000, 0.1)], [4, 1, 0, 0, 4]);
  assert.equal(lines(800, 800, 0.41, 1.6), 0, "large text is readable as it is");
  assert.equal(lines(800, 800, 0.42), 0, "not zoomed out");
});

test("arrowheads keep 13px until 42%, then shrink, but never below 5px", () => {
  const { arrowSize } = fn;
  assert.deepEqual([arrowSize(1), arrowSize(0.42), arrowSize(0.01)], [13, 13, 5]);
  assert.ok(arrowSize(0.2) < 10 && arrowSize(0.2) > arrowSize(0.1));
});

// ---- on the board

const card = (id, uid, x, y, more = {}) => ({ id, uid, x, y, w: 800, h: 700, ...more });
async function open(layout, { s = 0.1 } = {}) {
  const t = realBoard([{ uid: "town", title: "Town", children: [
    { uid: "townWb", string: "{{blackboard}}", props: { "workbench-layout": JSON.stringify({ v: 1, cards: [], sections: [], edges: [], ...layout }) } },
    { uid: "harbor-01", string: "The **harbor**", children: [{ uid: "tide-0001", string: "High tide" }] },
    { uid: "market-01", string: "The market" },
    { uid: "empty-001", string: "" },
  ] }]);
  t.ext.fn.onload();
  t.view = async (v) => { t.ext.B.view = v; t.ext.fn.applyView(); await t.clock.advance(300); };
  t.ext.fn.openBoardFor("town");
  await t.clock.advance(1500);
  await t.view({ x: 0, y: 0, s });
  t.root = t.ext.B.els.root;
  t.card = (id) => t.ext.B.cardEls.get(id);
  t.peek = () => { const p = t.root.querySelector(".wb-peek"); return p && !p.classList.contains("wb-off") ? p.textContent : null; };
  t.over = (el) => t.page.send(el, "pointermove", { clientX: 5, clientY: 5 });
  return t;
}
// Three in a row, too close for their labels.
const ROW = () => [sec("a", 0, "The harbor in the morning"), sec("b", 1000, "The market at noon, and after"), sec("c", 2000, "The mill when the light goes")];
const sec = (id, x, title, more = {}) => ({ id, x, y: 1000, w: 900, h: 500, title, color: "blue", ...more });

test("zoomed out, colliding labels move and get a line; zoomed in, they go home", async () => {
  const t = await open({ sections: ROW() }, { s: 0.05 });
  const lines = () => [...t.ext.B.secEls.values()].filter((el) => el.classList.contains("wb-away")).length;
  assert.ok(lines() >= 1);
  await t.view({ x: 0, y: 0, s: 1 });
  assert.equal(lines(), 0);
});

test("labels are placed again after sections move or are removed", async () => {
  const t = await open({ sections: ROW() }, { s: 0.05 });
  const away = () => [...t.ext.B.secEls.values()].some((el) => el.classList.contains("wb-away"));
  t.ext.fn.mutate(() => { t.ext.fn.secById("b").x = 20000; t.ext.fn.secById("c").x = 40000; });
  await t.clock.advance(100);
  assert.equal(away(), false);
  t.ext.fn.mutate(() => { t.ext.fn.secById("b").x = 1000; t.ext.fn.secById("c").x = 2000; });
  await t.clock.advance(100);
  assert.equal(away(), true);
  t.ext.fn.mutate(() => { t.ext.B.layout.sections.splice(1); });
  await t.clock.advance(100);
  assert.equal(away(), false);
});

test("zoomed out, big cards show a readable title and small ones don't", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0), card("c2", "market-01", 1000, 0, { w: 360, h: 100 }), card("c3", "empty-001", 2000, 0)] });
  const big = () => ["c1", "c2", "c3"].map((id) => t.card(id).classList.contains("wb-bigtitle"));
  assert.deepEqual(big(), [true, false, false]);
  assert.equal(t.card("c1").querySelector(".wb-farlabel").textContent, "The harbor");
  await t.view({ x: 0, y: 0, s: 0.6 });
  assert.deepEqual(big(), [false, false, false]);
});

test("hovering a card too small to read shows its title, until the pointer or the board moves on", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0), card("c2", "market-01", 1000, 0, { w: 360, h: 100 })] });
  t.over(t.card("c2"));
  assert.equal(t.peek(), "The market");
  t.over(t.card("c1"));
  assert.equal(t.peek(), null, "its title can be read already");
  t.over(t.card("c2"));
  t.over(t.ext.B.els.viewport);
  assert.equal(t.peek(), null);
  t.over(t.card("c2"));
  await t.view({ x: 40, y: 0, s: 0.1 });
  assert.equal(t.peek(), null);
  t.over(t.card("c2"));
  t.page.send(t.ext.B.els.viewport, "pointerleave");
  assert.equal(t.peek(), null);
  await t.view({ x: 0, y: 0, s: 1 });
  t.over(t.card("c2"));
  assert.equal(t.peek(), null, "nothing to explain at 100%");
});

test("a note shows the start of its text", async () => {
  const t = await open({ cards: [{ id: "n1", note: true, text: "- Ask the **ferryman**\nabout Sunday", x: 0, y: 0, w: 360, h: 100 }] });
  t.over(t.card("n1"));
  assert.equal(t.peek(), "Ask the ferryman");
});

test("Fit leaves room for labels that moved up or down", async () => {
  const sections = Array.from({ length: 8 }, (_, i) => sec("s" + i, i * 5000, "A rather long section title, number " + i, { w: 2500, h: 1500, y: 9000 }));
  const t = await open({ sections });
  t.ext.fn.fit();
  await t.clock.advance(300);
  const { x, y, s } = t.ext.B.view, a = t.ext.fn.sight();
  const spots = t.ext.fn.labelSpots(t.ext.fn.labelledSections(), s, []);
  for (const c of sections) {
    const b = boxOf(c, s, spots.get(c.id));
    assert.ok(b.x + x >= 0 && b.x + x + b.w <= 1200 && b.y + y >= a.top && b.y + y + b.h <= 800, `${c.id}'s label is in sight`);
  }
});

test("hovering a readable title that is cut off shows all of it", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0)] }), label = t.card("c1").querySelector(".wb-farlabel");
  t.over(t.card("c1"));
  assert.equal(t.peek(), null);
  Object.defineProperty(label, "scrollHeight", { value: label.clientHeight + 20 });
  t.over(t.card("c1"));
  assert.equal(t.peek(), "The harbor");
});

test("a quote's title has no > in front", () => {
  assert.equal(fn.farTitle({}, { title: "> A town that waits" }), "A town that waits");
  assert.equal(fn.farTitle({}, { title: ">5 boats" }), ">5 boats");
});
