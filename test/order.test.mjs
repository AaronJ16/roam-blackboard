// The reading order that Compile, Present and the outline share.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeRoam, loadExt, board } from "./helpers.mjs";

const card = (id, x, y, more = {}) => ({ id, uid: "block-" + id, x, y, w: 300, h: 100, ...more });
const section = (id, x, y, w, h) => ({ id, x, y, w, h, title: id, color: "gray" });

function open(layout) {
  const ext = loadExt({ roam: fakeRoam({ uid: "page", title: "Board", children: [{ uid: "layout", string: "{{workbench}}" }] }) });
  board(ext, layout);
  return ext.fn;
}
// What a section holds in order, or with no section, what the board itself does.
const order = (layout, sec = null) => open(layout).boardOrder()(sec);

// Two neat columns, the second starting lower than the first, so rows would give another order.
const columns = [card("a1", 40, 40), card("b1", 440, 100), card("a2", 40, 240), card("b2", 440, 300), card("a3", 40, 440), card("b3", 440, 500)];
const byColumn = ["a1", "a2", "a3", "b1", "b2", "b3"];

test("two sections joined by a line are read in line order, not left to right", () => {
  const cards = [card("left", 50, 50), card("middle", 1050, 50), card("right", 2050, 50)];
  const sections = [section("L", 0, 0, 400, 300), section("M", 1000, 0, 400, 300), section("R", 2000, 0, 400, 300)];
  assert.deepEqual(order({ cards, sections }), ["L", "M", "R"]);
  assert.deepEqual(order({ cards, sections, edges: [{ id: "e", from: "L", to: "R", arrow: true }] }), ["L", "R", "M"]);
});

test("a line between cards orders the sections they are in", () => {
  const cards = [card("left", 50, 50), card("middle", 1050, 50), card("right", 2050, 50)];
  const sections = [section("L", 0, 0, 400, 300), section("M", 1000, 0, 400, 300), section("R", 2000, 0, 400, 300)];
  assert.deepEqual(order({ cards, sections, edges: [{ id: "e", from: "left", to: "right", arrow: true }] }), ["L", "R", "M"]);
});

test("reading starts at the leftmost section even when its line points in from the right", () => {
  const cards = [card("left", 50, 50), card("right", 1050, 50)];
  const sections = [section("L", 0, 0, 400, 300), section("R", 1000, 0, 400, 300)];
  assert.deepEqual(order({ cards, sections, edges: [{ id: "e", from: "R", to: "L", arrow: true }] }), ["L", "R"]);
});

test("a section's cards read down neat columns", () => {
  assert.deepEqual(order({ cards: columns, sections: [section("S", 0, 0, 800, 700)] }, "S"), byColumn);
});

test("a card nudged 4px keeps its place", () => {
  for (const id of byColumn)
    for (const [dx, dy] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
      const cards = columns.map((c) => (c.id === id ? { ...c, x: c.x + dx, y: c.y + dy } : c));
      assert.deepEqual(order({ cards, sections: [section("S", 0, 0, 800, 700)] }, "S"), byColumn, `${id} moved ${dx},${dy}`);
    }
});

// The outline's and Compile's own tests cover what they do with loose cards and notes.
test("Present steps along the path, and leaves loose cards and notes out", () => {
  const steps = (layout) => open(layout).planSlides().map((s) => s.focus || "all");
  const note = (id, x, y) => ({ id, note: true, text: "a note", x, y, w: 260, h: 100 });
  const cards = [card("loose", -1000, 0), card("in", 50, 50), note("n", 50, 200), card("from", 1000, 0), card("to", 1400, 0), note("end", 1800, 0)];
  const edges = [{ id: "e", from: "from", to: "to", arrow: true }, { id: "f", from: "to", to: "end", arrow: true }];
  assert.deepEqual(steps({ cards, sections: [section("S", 0, 0, 400, 400), section("T", 20, 180, 300, 150)], edges }), ["all", "S", "T", "from", "to", "all"]);
  assert.deepEqual(steps({ cards }), ["all", "loose", "in", "from", "to", "all"]); // no path, so every card
});
