// Compile writes a board to a new page, in three shapes. The expected pages were recorded from
// the code as it stood on 2026-12-22 and read over by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeRoam, loadExt, board } from "./helpers.mjs";

const TREE = [
  { uid: "page", title: "Town plan", children: [
    { uid: "layout", string: "{{workbench}}" },
    { uid: "harbor001", string: "The harbor", children: [
      { uid: "tide00001", string: "High tide at **noon**", children: [{ uid: "gulls0001", string: "Gulls follow the boats" }] },
      { uid: "ropes0001", string: "Ropes", heading: 3 },
    ] },
    { uid: "ferry0001", string: "The ferry" },
    { uid: "stall0001", string: "Stalls", children: [{ uid: "bread0001", string: "Bread, see [[Bakery]]" }] },
    { uid: "lamp00001", string: "" },
    { uid: "bench0001", string: "A bench" },
  ] },
  { uid: "bakery001", title: "Bakery", children: [{ uid: "oven00001", string: "Oven on at four" }] },
];
const LAYOUT = {
  cards: [
    { id: "loose", uid: "bench0001", x: -900, y: 0, w: 300, h: 100 },
    { id: "ferry", uid: "ferry0001", x: 50, y: 250, w: 300, h: 100 },
    { id: "harbor", uid: "harbor001", x: 50, y: 50, w: 300, h: 100 },
    { id: "stall", uid: "stall0001", x: 1050, y: 50, w: 300, h: 100 },
    { id: "note", note: true, text: "Ask about parking", x: 1050, y: 250, w: 260, h: 60 },
    { id: "bakery", uid: "bakery001", x: 1090, y: 450, w: 300, h: 100 },
    { id: "lamp", uid: "lamp00001", x: 1090, y: 600, w: 300, h: 100 },
    { id: "gone", uid: "deleted01", x: 1050, y: 900, w: 300, h: 100 },
  ],
  sections: [
    { id: "market", x: 1000, y: 0, w: 500, h: 1100, title: "Market", color: "blue" },
    { id: "indoors", x: 1050, y: 400, w: 400, h: 400, title: "", color: "gray" }, // inside Market
    { id: "water", x: 0, y: 0, w: 400, h: 400, title: "Waterfront", color: "green" },
  ],
  edges: [{ id: "e1", from: "water", to: "market", arrow: true }],
};

// The date shown depends on the day and the machine's language, so both are fixed.
class FixedDate extends Date {
  constructor() { super(2026, 0, 5, 12); }
  toLocaleDateString(_, options) { return super.toLocaleDateString("en-US", options); }
}

// One line per block, indented by depth, with its heading level in front when it has one.
const outline = (roam, uid, depth = 0) => roam.block(uid).children.flatMap((k) => {
  const { string, heading } = roam.block(k);
  return ["  ".repeat(depth) + (heading ? `H${heading} ` : "") + string, ...outline(roam, k, depth + 1)];
});

async function compiled(shape) {
  const roam = fakeRoam(TREE);
  const ext = loadExt({ roam, globals: { Date: FixedDate } });
  board(ext, LAYOUT);
  const before = outline(roam, "page");
  await ext.fn.compile(shape);
  assert.deepEqual(outline(roam, "page"), before, "the board's own page is left alone");
  const [, { page }] = roam.writes.find(([method]) => method === "data.page.create");
  return { title: page.title, lines: outline(roam, page.uid), ext, roam };
}

test("outline: nested bullets, sections in bold, card content copied", async () => {
  const { title, lines } = await compiled("outline");
  assert.equal(title, "Town plan — Outline Jan 5, 2026");
  assert.deepEqual(lines, [
    "Compiled from the [[Town plan]] board on January 5, 2026. This is a copy: edit freely; compiling again makes a new page.",
    "**Waterfront**",
    "  The harbor",
    "    High tide at **noon**",
    "      Gulls follow the boats",
    "    H3 Ropes",
    "  The ferry",
    "**Market**",
    "  Stalls",
    "    Bread, see [[Bakery]]",
    "  **Untitled section**",
    "    Bakery",
    "      Oven on at four",
    "    Untitled",
    "**Not on the path**",
    "  A bench",
  ]);
});

test("document: sections and cards as headings, card content copied", async () => {
  const { title, lines } = await compiled("document");
  assert.equal(title, "Town plan — Document Jan 5, 2026");
  assert.deepEqual(lines, [
    "Compiled from the [[Town plan]] board on January 5, 2026. This is a copy: edit freely; compiling again makes a new page.",
    "H2 Waterfront",
    "  H3 The harbor",
    "    High tide at **noon**",
    "      Gulls follow the boats",
    "    H3 Ropes",
    "  H3 The ferry",
    "H2 Market",
    "  H3 Stalls",
    "    Bread, see [[Bakery]]",
    "  H3 Untitled section",
    "    **Bakery**",
    "      Oven on at four",
    "    **Untitled**",
    "H2 Not on the path",
    "  H3 A bench",
  ]);
});

test("live: references to the cards in place of copies", async () => {
  const { title, lines } = await compiled("live");
  assert.equal(title, "Town plan — Live references Jan 5, 2026");
  assert.deepEqual(lines, [
    "Compiled from the [[Town plan]] board on January 5, 2026. These are references: edit them here or on the board, and both change.",
    "**Waterfront**",
    "  {{[[embed]]: ((harbor001))}}",
    "  ((ferry0001))",
    "**Market**",
    "  {{[[embed]]: ((stall0001))}}",
    "  **Untitled section**",
    "    [[Bakery]]",
    "    ((lamp00001))",
    "**Not on the path**",
    "  ((bench0001))",
  ]);
});

test("compiling again on the same day makes a second page", async () => {
  const { ext, roam } = await compiled("outline");
  await ext.fn.compile("outline");
  const titles = roam.writes.filter(([method]) => method === "data.page.create").map(([, { page }]) => page.title);
  assert.deepEqual(titles, ["Town plan — Outline Jan 5, 2026", "Town plan — Outline Jan 5, 2026 (2)"]);
});
