// Redo on a whole board, by its keys: what shows, and what is saved.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";

const PROP = "workbench-layout";
const GRAPH = () => [{ uid: "town", title: "Town", children: [
  { uid: "wb", string: "{{blackboard}}", props: { [PROP]: JSON.stringify({ v: 1, cards: [{ id: "c1", uid: "harbor", x: 100, y: 300, w: 360 }, { id: "c2", uid: "market", x: 700, y: 300, w: 360 }], sections: [], edges: [] }) } },
  { uid: "harbor", string: "The harbor", children: [{ uid: "tide", string: "High tide" }, { uid: "ropes", string: "Ropes" }] },
  { uid: "market", string: "The market", children: [] },
] }];

test("⌘Z and ⇧⌘Z go back and forth over a split, a combine and a paste, and each result is saved", async () => {
  const t = realBoard(GRAPH()), { fn } = t.ext;
  t.roam.mainUid = "town";
  fn.onload();
  fn.openBoardFor("town");
  await t.clock.advance(1500);
  const press = async (more) => { t.page.key("z", { metaKey: true, ...more }); await t.clock.advance(1500); };
  const look = () => ({
    kids: ["town", "harbor", "market"].map((u) => t.roam.block(u).children),
    shown: t.ext.B.layout.cards.map((c) => [c.uid, t.ext.B.cardEls.get(c.id).textContent]),
    drawn: t.ext.B.cardEls.size,
    saved: t.roam.block("wb").props[PROP] === fn.snap(),
  });
  const states = [look()];
  const steps = [() => fn.splitCard("c1"), () => fn.combineCards("c2", "c1", fn.snap()), () => fn.pasteText("Title\nline one")];
  for (const step of steps) { step(); await t.clock.advance(2500); states.push(look()); }
  assert.deepEqual(states.map((s) => s.drawn), [2, 4, 3, 4]);
  assert.ok(states.slice(1).every((s) => s.saved));
  for (let round = 0; round < 2; round++) {
    for (const i of [2, 1, 0]) { await press(); assert.deepEqual(look(), { ...states[i], saved: true }, "undo to " + i); }
    for (const i of [1, 2, 3]) { await press({ shiftKey: true }); assert.deepEqual(look(), states[i], "redo to " + i); }
  }
});

// Roam writes a deleted block's text over every ((reference)) to it. The stand-in doesn't, so
// these tests do it by hand where it matters.
async function pastedAndReferred() {
  const t = realBoard(GRAPH()), { fn } = t.ext;
  t.roam.mainUid = "town";
  fn.onload();
  fn.openBoardFor("town");
  await t.clock.advance(1500);
  fn.pasteText("A new thought");
  await t.clock.advance(2500);
  t.made = t.ext.B.layout.cards[2].uid;
  await fn.api().data.block.create({ location: { "parent-uid": "market", order: 0 }, block: { uid: "pointer", string: `See ((${t.made})) twice ((${t.made}))` } });
  await t.clock.advance(500);
  t.undo = async () => { t.page.key("z", { metaKey: true }); await t.clock.advance(1500); };
  t.redo = async () => { t.page.key("z", { metaKey: true, shiftKey: true }); await t.clock.advance(1500); };
  t.pointer = () => t.roam.block("pointer").string;
  t.setPointer = async (string) => { await fn.api().data.block.update({ block: { uid: "pointer", string } }); await t.clock.advance(200); };
  return t;
}

test("redo of a paste gives the blocks that referred to the pasted one their references back", async () => {
  const t = await pastedAndReferred();
  await t.undo();
  assert.ok(!t.roam.block(t.made));
  await t.setPointer("See A new thought twice A new thought"); // as Roam does on the delete
  await t.redo();
  assert.ok(t.roam.block(t.made));
  assert.equal(t.pointer(), `See ((${t.made})) twice ((${t.made}))`);
  // Not part of the step: undoing the redo writes nothing to that block.
  t.roam.writes.length = 0;
  await t.undo();
  assert.deepEqual(t.roam.writes.filter(([, a]) => a.block && a.block.uid === "pointer"), []);
});

test("a block that was edited after the undo is left as it is by the redo", async () => {
  const t = await pastedAndReferred();
  await t.undo();
  await t.setPointer("See A new thought twice, and more");
  await t.redo();
  assert.ok(t.roam.block(t.made));
  assert.equal(t.pointer(), "See A new thought twice, and more");
});

test("a change to Roam leaves no mark behind, and a board opened after one was cut short says so, once", async () => {
  const t = realBoard(GRAPH()), { fn } = t.ext;
  t.roam.mainUid = "town";
  fn.onload();
  fn.openBoardFor("town");
  await t.clock.advance(1500);
  fn.splitCard("c1");
  await t.clock.advance(2500);
  t.page.key("z", { metaKey: true });
  await t.clock.advance(1500);
  assert.equal(t.localStorage.getItem("wb-changing-town"), null);
  assert.ok(!t.toasts().some((x) => /closed in the middle/.test(x)));
  fn.closeBoard();
  await t.clock.advance(1500);
  t.localStorage.setItem("wb-changing-town", "left-behind");
  fn.openBoardFor("town");
  await t.clock.advance(7000);
  assert.ok(t.toasts().some((x) => /Roam closed in the middle of a change to this board/.test(x)), JSON.stringify(t.toasts()));
  assert.equal(t.localStorage.getItem("wb-changing-town"), null);
});
