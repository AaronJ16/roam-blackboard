// Dragging blocks from Roam's sidebar onto the board.
import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { fakeRoam, loadExt, board } from "./helpers.mjs";

// What Roam put under both of its block types when two selected blocks were dragged.
const RECORDED = "3Ww8N69ci\r\nF1eEWZ4iX";
const TWO = ["3Ww8N69ci", "F1eEWZ4iX"];

const PAGE = [
  {
    uid: "page", title: "Board", children: [
      { uid: "layout", string: "{{workbench}}" },
      { uid: "3Ww8N69ci", string: "Kettle on the stove", children: [{ uid: "cups", string: "Two cups" }] },
      { uid: "F1eEWZ4iX", string: "Rain on the roof" },
      { uid: "old", string: "A card already here" },
    ],
  },
  { uid: "orchard", title: "Orchard", children: [] },
];
const OLD = { id: "c_old", uid: "old", x: 2000, y: 2000, w: 360, h: 100 };

function setup({ cards = [OLD], sections = [] } = {}) {
  const roam = fakeRoam(PAGE);
  const ext = loadExt({ roam, globals: { document: { body: {}, activeElement: null } } });
  board(ext, { cards, sections });
  const seen = { actions: [], moves: [], classes: new Set() };
  ext.stub({
    toast: (msg, actions = []) => { ext.toasts.push(msg); seen.actions.push(...actions); },
    animateTo: (v) => { seen.moves.push(v); },
  });
  ext.B.els.root = { classList: { add: (c) => seen.classes.add(c), remove: (c) => seen.classes.delete(c), contains: (c) => seen.classes.has(c) } };
  return { roam, ext, seen };
}

function dragOf(data, more = {}) {
  const e = {
    dataTransfer: { types: Object.keys(data), getData: (t) => data[t] ?? "", effectAllowed: "all", dropEffect: "none" },
    clientX: 400, clientY: 300, altKey: false, prevented: false, stopped: false,
    preventDefault() { e.prevented = true; }, stopPropagation() { e.stopped = true; },
    ...more,
  };
  return e;
}
const blockDrag = (list, more) => dragOf({ "roam/block-uid-list": list, "roam/block-uid-list-only-parents": list, "text/plain": " " }, more);
const settle = async () => { for (let i = 0; i < 4; i++) await wait(5); }; // lets the restack run, two frames later, on a busy machine too
const uidsOn = (ext) => ext.B.layout.cards.map((c) => c.uid);
const card = (ext, id) => ext.fn.cardById(id);

test("a block drag is told by its types, before its data can be read", () => {
  const { ext } = setup();
  assert.equal(ext.fn.isBlockDrag({ dataTransfer: { types: ["roam/block-uid-list", "text/plain"] } }), true);
  assert.equal(ext.fn.isBlockDrag({ dataTransfer: { types: ["roam/block-uid-list-only-parents"] } }), true);
  for (const types of [["Files"], ["text/plain", "text/uri-list"], ["roam/roam-uri-list"], []])
    assert.equal(ext.fn.isBlockDrag({ dataTransfer: { types } }), false, String(types));
  assert.equal(ext.fn.isBlockDrag({}), false);
});

test("the recorded drag data gives both uids in order", () => {
  const { ext } = setup();
  assert.deepEqual(ext.fn.uidsFromDrag(blockDrag(RECORDED).dataTransfer), TWO);
});

test("uids are trimmed, take a bare line feed, and leave out blanks and repeats", () => {
  const { ext } = setup();
  assert.deepEqual(ext.fn.uidsFromDrag(blockDrag(" bbb \n\naaa\r\nbbb\r\n").dataTransfer), ["bbb", "aaa"]);
});

test("the list without the children is preferred", () => {
  const { ext } = setup();
  const data = dragOf({ "roam/block-uid-list": "3Ww8N69ci\r\ncups", "roam/block-uid-list-only-parents": "3Ww8N69ci" }).dataTransfer;
  assert.deepEqual(ext.fn.uidsFromDrag(data), ["3Ww8N69ci"]);
});

test("one block places one card at the pointer and writes only the layout", async () => {
  const { roam, ext } = setup();
  const ids = ext.fn.placeBlocks(["3Ww8N69ci"], { x: 400, y: 300 });
  await settle();
  assert.equal(ids.length, 1);
  assert.deepEqual(card(ext, ids[0]), { id: ids[0], uid: "3Ww8N69ci", x: 220, y: 220, w: 360 });
  assert.deepEqual([...ext.B.sel], ids);
  await ext.fn.flushSave();
  assert.deepEqual(roam.writes.map(([m, a]) => [m, a.block.uid]), [["data.block.update", "layout"]]);
});

test("two blocks place two cards, the second 32px below the first by its real height", async () => {
  const { ext } = setup();
  const ids = ext.fn.placeBlocks(TWO, { x: 400, y: 300 });
  const [a, b] = ids.map((id) => card(ext, id));
  ext.B.heights.set(a.id, 200);
  await settle();
  assert.deepEqual([a.uid, b.uid], TWO);
  assert.equal(b.x, a.x);
  assert.equal(b.y, a.y + 200 + 32);
});

test("one undo takes all the dropped cards off", async () => {
  const { ext } = setup();
  ext.fn.placeBlocks(TWO, { x: 400, y: 300 });
  await settle();
  await ext.fn.undo();
  assert.deepEqual(uidsOn(ext), ["old"]);
  assert.equal(ext.B.undo.length, 0);
});

test("a block already on the board adds nothing, selects its card and offers Show", async () => {
  const { ext, seen } = setup();
  const before = JSON.stringify(ext.B.layout);
  assert.deepEqual(ext.fn.placeBlocks(["old"], { x: 400, y: 300 }), []);
  await settle();
  assert.equal(JSON.stringify(ext.B.layout), before);
  assert.equal(ext.B.undo.length, 0);
  assert.deepEqual([...ext.B.sel], ["c_old"]);
  assert.deepEqual(ext.toasts, ["Already on this board."]);
  assert.deepEqual(seen.actions.map(([label]) => label), ["Show"]);

  ext.B.sel.clear();
  seen.actions[0][1]();
  assert.deepEqual([...ext.B.sel], ["c_old"]);
  assert.equal(seen.moves.length, 1);
  const [v] = seen.moves; // the card's middle lands in the middle of the board
  assert.equal(v.x + (OLD.x + OLD.w / 2) * v.s, 600);
  assert.equal(v.y + (OLD.y + OLD.h / 2) * v.s, 420);
});

test("with again, it is placed a second time", async () => {
  const { ext } = setup();
  const ids = ext.fn.placeBlocks(["old"], { x: 400, y: 300 }, { again: true });
  await settle();
  assert.equal(ids.length, 1);
  assert.deepEqual(uidsOn(ext), ["old", "old"]);
  assert.deepEqual(ext.toasts, []);
});

test("a mix places only the new ones, and still offers Show for the other", async () => {
  const { ext, seen } = setup();
  const ids = ext.fn.placeBlocks(["old", "F1eEWZ4iX"], { x: 400, y: 300 });
  await settle();
  assert.deepEqual(uidsOn(ext), ["old", "F1eEWZ4iX"]);
  assert.deepEqual([...ext.B.sel], ids);
  assert.deepEqual(ext.toasts, ["Already on this board."]);
  assert.equal(seen.actions[0][0], "Show");
});

const holds = (s, r) => r.x >= s.x && r.y >= s.y && r.x + r.w <= s.x + s.w && r.y + r.h <= s.y + s.h;

test("a drop inside a section ends inside that section", async () => {
  // Small, and filled by another card, so the free spot lands outside it.
  const taken = { id: "c_old", uid: "old", x: 0, y: 0, w: 360, h: 100 };
  const { ext } = setup({ cards: [taken], sections: [{ id: "s1", x: -40, y: -40, w: 440, h: 200, title: "Kitchen", color: "gray" }] });
  const ids = ext.fn.placeBlocks(TWO, { x: 200, y: 100 });
  await settle();
  const sec = ext.fn.secById("s1");
  for (const id of ids) assert.ok(holds(sec, ext.fn.cardRect(card(ext, id))), id);
  assert.ok(holds(sec, ext.fn.cardRect(card(ext, "c_old"))));
});

test("a page, the workbench block, a missing block and an empty string are skipped", async () => {
  const { roam, ext } = setup();
  const before = JSON.stringify(ext.B.layout);
  assert.deepEqual(ext.fn.placeBlocks(["orchard", "layout", "gone-0001", ""], { x: 400, y: 300 }), []);
  await settle();
  assert.equal(JSON.stringify(ext.B.layout), before);
  assert.equal(ext.B.undo.length, 0);
  assert.deepEqual(ext.toasts, []);
  assert.deepEqual(roam.writes, []);
});

test("dragging blocks over the board shows the drop highlight and takes the event from Roam", async () => {
  const { ext, seen } = setup();
  const e = blockDrag(RECORDED);
  ext.fn.onBlockDragOver(e);
  assert.ok(e.prevented && e.stopped);
  assert.equal(e.dataTransfer.dropEffect, "link");
  assert.ok(seen.classes.has("wb-dropping"));
  await wait(220); // no more dragover: the drag left the board or was cancelled
  assert.ok(!seen.classes.has("wb-dropping"));
});

test("with ⌥ held the drop effect is one macOS still allows", () => {
  const { ext } = setup();
  const e = blockDrag(RECORDED, { altKey: true });
  ext.fn.onBlockDragOver(e);
  assert.equal(e.dataTransfer.dropEffect, "copy");
});

test("a drop places the cards at the pointer, and ⌥ places one again", async () => {
  const { ext, seen } = setup();
  seen.classes.add("wb-dropping");
  const e = blockDrag(RECORDED);
  ext.fn.onBlockDrop(e);
  await settle();
  assert.ok(e.prevented && e.stopped);
  assert.ok(!seen.classes.has("wb-dropping"));
  assert.deepEqual(uidsOn(ext), ["old", ...TWO]);
  assert.equal(ext.B.layout.cards[1].x, 220);
  ext.fn.onBlockDrop(blockDrag("old", { altKey: true }));
  assert.deepEqual(uidsOn(ext), ["old", ...TWO, "old"]);
});

test("a drop gives the board the keys, so undo takes the card off again", async () => {
  const { roam, ext } = setup();
  Object.assign(ext.B, { dock: "docked", keys: "roam" }); // the drag began with a press in the sidebar
  ext.fn.onBlockDrop(blockDrag("3Ww8N69ci"));
  assert.deepEqual(uidsOn(ext), ["old", "3Ww8N69ci"]);
  assert.equal(ext.B.keys, "board");
  let used = 0;
  ext.fn.onKeyDown({ key: "z", metaKey: true, target: null, preventDefault() { used++; }, stopPropagation() {} });
  await settle();
  assert.equal(used, 1);
  assert.deepEqual(uidsOn(ext), ["old"]);
  assert.ok(roam.block("3Ww8N69ci"));
});

test("file and other drags are left alone, and so is a drag that began on the board", () => {
  const { ext } = setup();
  for (const e of [dragOf({ Files: "" }), dragOf({ "text/plain": "words" })]) {
    ext.fn.onBlockDragOver(e);
    ext.fn.onBlockDrop(e);
    assert.ok(!e.prevented && !e.stopped);
  }
  // Roam's own reordering inside a card being edited.
  const bullet = Object.assign(new EventTarget(), { isConnected: true });
  ext.fn.onDragStart({ target: bullet });
  const own = blockDrag("cups");
  ext.fn.onBlockDragOver(own);
  ext.fn.onBlockDrop(own);
  assert.ok(!own.prevented && !own.stopped);
  bullet.dispatchEvent(new Event("dragend"));
  const later = blockDrag("cups");
  ext.fn.onBlockDragOver(later);
  assert.ok(later.prevented);
  // Roam may replace the bullet before dragend reaches it.
  ext.fn.onDragStart({ target: bullet });
  bullet.isConnected = false;
  const next = blockDrag("cups");
  ext.fn.onBlockDragOver(next);
  assert.ok(next.prevented);
});

// ---- Where the cards land

const sectionAt = (x, y, w, h) => ({ id: "s1", x, y, w, h, title: "Kitchen", color: "gray" });
const cardAt = (id, x, y) => ({ id, uid: "old", x, y, w: 360, h: 100 });
const geom = ({ x, y, w, h }) => ({ x, y, w, h });
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const middleIn = (r, s) => r.x + r.w / 2 > s.x && r.x + r.w / 2 < s.x + s.w && r.y + r.h / 2 > s.y && r.y + r.h / 2 < s.y + s.h;
const rectOf = (ext, id) => ext.fn.cardRect(card(ext, id));
const saved = (roam) => JSON.parse(roam.block("layout").props["workbench-layout"]);
function assertNothingCovered(ext) {
  const all = ext.B.layout.cards.map((c) => [c.id, ext.fn.cardRect(c)]);
  for (const [i, [a, r]] of all.entries()) for (const [b, s] of all.slice(i + 1)) assert.ok(!overlaps(r, s), `${a} covers ${b}`);
}

test("a drop in a roomy section takes the nearest free spot inside it and leaves it as it was", async () => {
  const room = sectionAt(-40, -60, 1400, 900);
  const { ext } = setup({ cards: [cardAt("c_in", 0, 0), cardAt("c_out", 0, -250)], sections: [room] });
  const [id] = ext.fn.placeBlocks(["F1eEWZ4iX"], { x: 100, y: 50 });
  await settle();
  const sec = ext.fn.secById("s1");
  assert.deepEqual(geom(sec), geom(room));
  assert.deepEqual([card(ext, id).x, card(ext, id).y], [0, 132]); // just under the card dropped on
  assert.ok(!middleIn(rectOf(ext, "c_out"), sec));
  assertNothingCovered(ext);
});

test("a section with no room takes the card below its contents and only grows downward", async () => {
  const { ext } = setup({ cards: [cardAt("c_in", 0, 0)], sections: [sectionAt(-40, -40, 440, 200)] });
  const [id] = ext.fn.placeBlocks(["F1eEWZ4iX"], { x: 200, y: 50 });
  await settle();
  assert.deepEqual([card(ext, id).x, card(ext, id).y], [0, 132]);
  assert.deepEqual(geom(ext.fn.secById("s1")), { x: -40, y: -40, w: 440, h: 332 });
});

test("a stack goes where all of it fits", async () => {
  const { ext, seen } = setup({ cards: [cardAt("c_low", 220, 500)] });
  const ids = ext.fn.placeBlocks(["3Ww8N69ci", "F1eEWZ4iX", "cups"], { x: 400, y: 300 });
  const spots = () => ids.map((id) => [card(ext, id).x, card(ext, id).y]);
  assert.deepEqual(spots(), [[220, 44], [220, 196], [220, 348]]); // 32px above the card there
  await settle();
  assert.deepEqual(spots(), [[220, 44], [220, 196], [220, 348]]);
  assert.deepEqual(seen.moves, []);
});

test("real heights still keep the cards off the ones already there", async () => {
  const { ext } = setup({ cards: [cardAt("c_low", 220, 500)] });
  const ids = ext.fn.placeBlocks(["3Ww8N69ci", "F1eEWZ4iX"], { x: 400, y: 300 });
  ext.B.heights.set(ids[0], 300);
  ext.B.heights.set(ids[1], 70);
  await settle();
  assert.deepEqual(ids.map((id) => card(ext, id).y), [66, 398]); // higher, to end 32px above it
  assertNothingCovered(ext);
});

test("a card moved before the restack is left where it was put", async () => {
  const { ext } = setup();
  const ids = ext.fn.placeBlocks(TWO, { x: 400, y: 300 });
  Object.assign(card(ext, ids[1]), { x: 900, y: 900 });
  ext.B.heights.set(ids[0], 200);
  await settle();
  assert.deepEqual([card(ext, ids[1]).x, card(ext, ids[1]).y], [900, 900]);
});

test("the layout saved at drop time already has its section grown, should the board close", async () => {
  const { roam, ext } = setup({ cards: [cardAt("c_in", 0, 0)], sections: [sectionAt(-40, -40, 440, 200)] });
  ext.fn.placeBlocks(TWO, { x: 200, y: 50 });
  await ext.fn.flushSave();
  ext.B = null;
  await settle();
  const { cards, sections } = saved(roam);
  assert.deepEqual(cards.map((c) => c.y), [0, 132, 284]);
  assert.deepEqual(geom(sections[0]), { x: -40, y: -40, w: 440, h: 484 });
});

test("real heights refine the section grown at drop time", async () => {
  const { ext } = setup({ cards: [cardAt("c_in", 0, 0)], sections: [sectionAt(-40, -40, 440, 200)] });
  const [id] = ext.fn.placeBlocks(["F1eEWZ4iX"], { x: 200, y: 50 });
  ext.B.heights.set(id, 60);
  await settle();
  assert.equal(ext.fn.secById("s1").h, 272);
});

test("an undo before the restack leaves the board as it was", async () => {
  const { ext } = setup({ cards: [cardAt("c_in", 0, 0)], sections: [sectionAt(-40, -40, 440, 200)] });
  const before = JSON.stringify(ext.B.layout);
  ext.fn.placeBlocks(TWO, { x: 200, y: 50 });
  await ext.fn.undo();
  await settle();
  assert.equal(JSON.stringify(ext.B.layout), before);
});

test("a drop is placed by where the board sits in the window", async () => {
  const { ext } = setup();
  ext.B.els.viewport = { getBoundingClientRect: () => ({ left: 100, top: 50, right: 1300, bottom: 850, width: 1200, height: 800 }) };
  ext.fn.onBlockDrop(blockDrag("3Ww8N69ci"));
  await settle();
  const c = ext.B.layout.cards[1];
  assert.deepEqual([c.x, c.y], [120, 170]);
});

test("a drop on a card outside any section lands beside it and stretches no section", async () => {
  const { ext } = setup({ cards: [cardAt("c_in", 0, 0)], sections: [sectionAt(-40, 300, 440, 200)] });
  const [id] = ext.fn.placeBlocks(["F1eEWZ4iX"], { x: 100, y: 50 });
  await settle();
  assert.deepEqual(geom(ext.fn.secById("s1")), { x: -40, y: 300, w: 440, h: 200 });
  assert.ok(id);
  assertNothingCovered(ext);
});

// Drops one block at (x, y) on the screen, which at 100% is (x, y) on the board, and lets it settle at `height`.
async function dropOne(ext, x, y, height = 120) {
  const [id] = ext.fn.placeBlocks(["F1eEWZ4iX"], ext.fn.toWorld(x, y));
  ext.B.heights.set(id, height);
  await settle();
  return card(ext, id);
}
const HERE = cardAt("here", 400, 300); // to 760 across and 400 down

test("a drop just below, just above or between cards lands right there, and the board stays still", async () => {
  for (const [name, cards, y, height, want] of [
    ["just below", [HERE], 420, 120, [400, 432]],
    ["just above", [HERE], 280, 120, [400, 148]],
    ["just above, and short", [HERE], 280, 60, [400, 200]],
    ["between", [cardAt("up", 400, 180), cardAt("low", 400, 500)], 390, 120, [400, 312]],
    ["in the open", [HERE], 600, 120, [400, 520]],
  ]) {
    const { ext, seen } = setup({ cards });
    const c = await dropOne(ext, 580, y, height);
    assert.deepEqual([c.x, c.y], want, name);
    assert.deepEqual(seen.moves, [], name);
  }
});

test("between cards too close for it, a drop goes to the nearest side", async () => {
  const { ext, seen } = setup({ cards: [cardAt("a", 400, 100), cardAt("b", 400, 250), cardAt("c", 400, 400), cardAt("d", 400, 550)] });
  const c = await dropOne(ext, 600, 375);
  assert.deepEqual([c.x, c.y], [792, 295]);
  assert.deepEqual(seen.moves, []);
});

test("in a narrow board, a drop under a card stays in sight with the ones it came with", async () => {
  const { ext, seen } = setup({ cards: [cardAt("here", -440, 137)] });
  ext.B.els.viewport = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 540, bottom: 800, width: 540, height: 800 }) };
  ext.B.view = { x: 530, y: 100, s: 1 };
  const ids = ext.fn.placeBlocks(["3Ww8N69ci", "F1eEWZ4iX", "cups"], { x: -260, y: 257 });
  await settle();
  assert.deepEqual(ids.map((id) => [card(ext, id).x, card(ext, id).y]), [[-440, 269], [-440, 421], [-440, 573]]); // 32px under it
  assert.deepEqual(seen.moves, []);
});

test("a drop near the edge of the board lands wholly in sight without moving it", async () => {
  const { ext, seen } = setup();
  for (const [x, y, want] of [[10, 400, [24, 320]], [1190, 795, [816, 656]]]) {
    const c = await dropOne(ext, x, y);
    assert.deepEqual([c.x, c.y], want);
    ext.B.layout.cards.splice(1);
  }
  assert.deepEqual(seen.moves, []);
});

test("of two spots about as near, the one in sight is taken", async () => {
  const { ext, seen } = setup({ cards: [cardAt("top", 400, 110)] });
  const c = await dropOne(ext, 580, 160); // 130px down to clear it, or 122px up and off the board
  assert.deepEqual([c.x, c.y], [400, 242]);
  assert.deepEqual(seen.moves, []);
});

test("with no room in sight, the board moves just enough to show the card, once", async () => {
  const cards = [];
  for (let x = -400; x < 1600; x += 380) for (let y = -130; y < 800; y += 130) cards.push(cardAt(`c${x},${y}`, x, y));
  const { ext, seen } = setup({ cards });
  const c = await dropOne(ext, 540, 700);
  assertNothingCovered(ext);
  assert.equal(c.y, 912); // under the last row
  assert.deepEqual(seen.moves, [{ x: 0, y: 800 - 24 - (912 + 120), s: 1 }]);
});

test("the board isn't moved from under someone already dragging or editing", async () => {
  for (const busy of [{ drag: { mode: "cards" } }, { editing: "c_old" }]) {
    const { ext, seen } = setup({ cards: [OLD, ...[0, 1, 2, 3, 4, 5, 6].flatMap((r) => [0, 1, 2, 3].map((k) => cardAt(`g${r}${k}`, k * 380 - 100, r * 130)))] });
    const [id] = ext.fn.placeBlocks(["F1eEWZ4iX"], { x: 540, y: 700 });
    Object.assign(ext.B, busy);
    await settle();
    assert.ok(id);
    assert.deepEqual(seen.moves, []);
  }
});

test("on a crowded board the free spot is the nearest there is, and is found quickly", () => {
  let seed = 7;
  const rand = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const { ext } = setup();
  ext.B.view = { x: 600, y: 400, s: 0.02 }; // all in sight
  const gapped = (x, y, w, hh) => !ext.B.layout.cards.map(ext.fn.cardRect).some((r) => x < r.x + r.w + 32 && x + w + 32 > r.x && y < r.y + r.h + 32 && y + hh + 32 > r.y);
  for (let round = 0; round < 12; round++) {
    ext.B.layout.cards = Array.from({ length: 60 }, (_, i) => ({ ...cardAt("c" + i, rand(3000), rand(2000)), w: 200 + rand(300), h: 60 + rand(300) }));
    const x = rand(3000), y = rand(2000), at = ext.fn.freeSpot(x, y, 360, 120);
    assert.ok(gapped(at.x, at.y, 360, 120));
    const far = Math.hypot(at.x - x, at.y - y);
    for (let dx = -2000; dx <= 2000; dx += 25) for (let dy = -2000; dy <= 2000; dy += 25)
      if (Math.hypot(dx, dy) < far - 1) assert.ok(!gapped(x + dx, y + dy, 360, 120), `round ${round}: ${dx},${dy} is nearer than ${far}`);
  }
  ext.B.layout.cards = Array.from({ length: 1000 }, (_, i) => cardAt("c" + i, (i % 32) * 390 + rand(9), Math.floor(i / 32) * 130 + rand(9)));
  // About 15ms here. The best of five, and a wide margin, as the machine may be busy.
  const took = Array.from({ length: 5 }, () => {
    const t = performance.now(), at = ext.fn.freeSpot(6000, 2000, 360, 424);
    assert.ok(gapped(at.x, at.y, 360, 424));
    return performance.now() - t;
  });
  assert.ok(Math.min(...took) < 1000);
});

test("a card added from the toolbar or ⌘K takes a free spot; a double-click takes its exact point", async () => {
  const { ext, seen } = setup({ cards: [HERE] }), edits = [];
  ext.stub({ enterEdit: (id) => edits.push(id) });
  await ext.fn.newCardAt(600, 350, { free: true });
  await ext.fn.newCardAt(600, 350, { free: true });
  ext.fn.newNoteAt(600, 350, { free: true });
  assertNothingCovered(ext);
  for (const c of ext.B.layout.cards.slice(1)) assert.ok(Math.hypot(c.x - 420, c.y - 320) < 420, `${c.x},${c.y}`);
  await ext.fn.newCardAt(600, 350);
  ext.fn.newNoteAt(600, 350);
  assert.deepEqual(ext.B.layout.cards.slice(-2).map((c) => [c.x, c.y]), [[420, 320], [470, 320]]);
  assert.equal(edits.length, 5);

  ext.B.layout.cards = [HERE];
  ext.fn.placeExisting("F1eEWZ4iX");
  const c = ext.B.layout.cards[1];
  ext.B.heights.set(c.id, 300); // taller than it was taken for
  await settle();
  assertNothingCovered(ext);
  assert.deepEqual(seen.moves, []);
  assert.deepEqual([...ext.B.sel], [c.id]);
  await ext.fn.undo();
  assert.equal(ext.B.layout.cards.length, 1);
});

// ---- Block drags that must not reach Roam

// An element inside these classes.
const inside = (...classes) => ({ closest: (sel) => (sel.split(", ").some((s) => classes.includes(s.slice(1))) ? {} : null) });
const guarded = (ext, target, data = blockDrag("cups")) => {
  data.target = target;
  ext.fn.guardDrag(data);
  return data;
};
const refused = (e) => e.prevented && e.stopped && e.dataTransfer.dropEffect === "none";
const untouched = (e) => !e.prevented && !e.stopped;

test("a sidebar drag is refused everywhere on the board but the canvas", () => {
  const { ext } = setup();
  for (const where of [["wb-top"], ["wb-seltools"], ["wb-zoom"], ["wb-outline"]])
    assert.ok(refused(guarded(ext, inside(...where))), where.join(" "));
  assert.ok(untouched(guarded(ext, inside("wb-viewport"))));
  // A file too: the browser would open it in place of Roam.
  for (const where of [["wb-top"], ["wb-outline"], ["wb-pal-wrap"], ["wb-present-catch"]])
    assert.ok(refused(guarded(ext, inside(...where), dragOf({ Files: "" }))), where.join(" "));
  assert.ok(untouched(guarded(ext, inside("wb-viewport"), dragOf({ Files: "" }))));
  assert.ok(untouched(guarded(ext, inside("wb-top"), dragOf({ "text/plain": "" }))));
});

test("a drag begun on the board reaches only Roam's own blocks", () => {
  const { ext } = setup();
  ext.fn.onDragStart({ target: Object.assign(new EventTarget(), { isConnected: true }) });
  assert.ok(untouched(guarded(ext, inside("wb-viewport", "wb-roam"))));
  assert.ok(refused(guarded(ext, inside("wb-viewport"))));
  assert.ok(refused(guarded(ext, inside("wb-top"))));
  // A drag can sit over a text node.
  assert.ok(refused(guarded(ext, { parentElement: inside("wb-viewport") })));
});

// A roomy section with a card outside it must come through a drop unchanged.
function assertStaysPut(ext, room, ids) {
  const sec = ext.fn.secById("s1");
  assert.deepEqual(geom(sec), geom(room));
  assert.ok(!middleIn(rectOf(ext, "c_out"), sec));
  for (const id of ids) assert.ok(holds(sec, rectOf(ext, id)), id);
  assertNothingCovered(ext);
}

test("a block that turns out tall moves to room inside the section", async () => {
  const room = sectionAt(-40, -60, 1400, 900);
  const cards = [cardAt("c_in", 0, 0), cardAt("c_in2", 0, 400), cardAt("c_out", 0, 900)];
  const { ext } = setup({ cards, sections: [room] });
  const ids = ext.fn.placeBlocks(["F1eEWZ4iX"], { x: 100, y: 50 });
  ext.B.heights.set(ids[0], 500);
  await settle();
  assertStaysPut(ext, room, ids);
});

test("a stack starts higher to fit inside its section", async () => {
  const room = sectionAt(-40, -40, 1400, 900);
  const { ext } = setup({ cards: [cardAt("c_out", 320, 900)], sections: [room] });
  const ids = ext.fn.placeBlocks(["3Ww8N69ci", "F1eEWZ4iX", "cups"], { x: 500, y: 800 });
  assertStaysPut(ext, room, ids); // already at drop time, by estimated heights
  await settle();
  assertStaysPut(ext, room, ids);
});

test("a stack that turns out taller looks again for room inside", async () => {
  const room = sectionAt(-40, -40, 1400, 900);
  const { ext } = setup({ cards: [cardAt("c_out", 320, 900)], sections: [room] });
  const ids = ext.fn.placeBlocks(["3Ww8N69ci", "F1eEWZ4iX", "cups"], { x: 500, y: 800 });
  for (const id of ids) ext.B.heights.set(id, 220);
  await settle();
  assertStaysPut(ext, room, ids);
});
