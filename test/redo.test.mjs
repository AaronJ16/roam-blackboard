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
