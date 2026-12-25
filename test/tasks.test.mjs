// ⌘Enter on a selected card: no checkbox, to do, done, and around again.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";

const PROP = "workbench-layout";
const card = (id, uid, x, more = {}) => ({ id, uid, x, y: 300, w: 360, h: 100, ...more });
const TEXT = "  Call the harbor  {{[[TODO]]}} later ";

async function start(text = TEXT, cards = [card("c1", "task", 100), card("c2", "other", 600), card("p1", "harbor", 1100), { id: "n1", note: true, text: "a note", x: 100, y: 700, w: 260 }]) {
  const t = realBoard([
    { uid: "essay", title: "Essay", children: [
      { uid: "wb", string: "{{blackboard}}", props: { [PROP]: JSON.stringify({ v: 1, cards, sections: [], edges: [] }) } },
      { uid: "task", string: text, children: [{ uid: "kid", string: "a child" }] },
      { uid: "other", string: "Another" },
    ] },
    { uid: "harbor", title: "Harbor" }, { uid: "todo", title: "TODO" }, { uid: "done", title: "DONE" },
  ]);
  t.roam.mainUid = "essay";
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("essay");
  await t.clock.advance(1500);
  t.roam.writes.length = 0;
  t.key = async (key, more) => { const e = t.page.key(key, more); await t.clock.advance(1500); return e; };
  t.press = (more) => t.key("Enter", { metaKey: true, ...more });
  t.text = (uid = "task") => t.roam.block(uid).string;
  return t;
}

test("⌘Enter goes from no checkbox to to do, to done, and back to the very same text", async () => {
  const t = await start();
  t.ext.fn.select(["c1"]);
  await t.press();
  assert.equal(t.text(), "{{[[TODO]]}} " + TEXT);
  await t.press();
  assert.equal(t.text(), "{{[[DONE]]}} " + TEXT);
  await t.press();
  assert.equal(t.text(), TEXT);
  assert.equal(t.ext.B.editing, null);
});

test("a checkbox written without brackets keeps its form", async () => {
  const t = await start("{{TODO}} Call");
  t.ext.fn.select(["c1"]);
  await t.press();
  assert.equal(t.text(), "{{DONE}} Call");
  await t.press();
  assert.equal(t.text(), "Call");
});

test("every card of that block shows the change", async () => {
  const t = await start("Call", [card("c1", "task", 100), card("c3", "task", 600)]);
  t.ext.fn.select(["c1"]);
  await t.press();
  for (const id of ["c1", "c3"]) assert.equal(t.ext.B.cardEls.get(id)._ct.title, "{{[[TODO]]}} Call", id);
});

test("⌘Z takes the checkbox back and ⇧⌘Z puts it on again", async () => {
  const t = await start("Call");
  t.ext.fn.select(["c1"]);
  await t.press();
  await t.key("z", { metaKey: true });
  assert.equal(t.text(), "Call");
  await t.key("z", { metaKey: true, shiftKey: true });
  assert.equal(t.text(), "{{[[TODO]]}} Call");
});

test("⌘Z leaves text alone that was changed since", async () => {
  const t = await start("Call");
  t.ext.fn.select(["c1"]);
  await t.press();
  await t.roam.api.data.block.update({ block: { uid: "task", string: "{{[[TODO]]}} Call at noon" } });
  await t.key("z", { metaKey: true });
  assert.equal(t.text(), "{{[[TODO]]}} Call at noon");
});

test("it changes the text as it is in Roam now, not as the card last showed it", async () => {
  const t = await start("Call");
  t.ext.fn.select(["c1"]);
  t.ext.B.content.get("task").title = "stale";
  await t.roam.api.data.block.update({ block: { uid: "task", string: "Call at noon" } });
  await t.press();
  assert.equal(t.text(), "{{[[TODO]]}} Call at noon");
});

test("a held key changes it once", async () => {
  const t = await start("Call");
  t.ext.fn.select(["c1"]);
  await t.press();
  const e = await t.press({ repeat: true });
  assert.equal(t.text(), "{{[[TODO]]}} Call");
  assert.ok(e.prevented);
});

test("two quick presses make two steps", async () => {
  const t = await start("Call");
  t.ext.fn.select(["c1"]);
  t.page.key("Enter", { metaKey: true });
  await t.press();
  assert.equal(t.text(), "{{[[DONE]]}} Call");
});

for (const [what, ids] of [["a page", ["p1"]], ["a note", ["n1"]], ["several cards", ["c1", "c2"]], ["nothing", []]]) {
  test(`⌘Enter does nothing with ${what} selected`, async () => {
    const t = await start("Call");
    t.ext.fn.select(ids);
    await t.press();
    assert.deepEqual([t.text(), t.text("other")], ["Call", "Another"]);
    assert.equal(t.ext.B.undo.length, 0);
    assert.equal(t.ext.B.editing, null);
  });
}

test("a block that is gone is left alone", async () => {
  const t = await start("Call");
  t.ext.fn.select(["c1"]);
  await t.roam.api.data.block.delete({ block: { uid: "task" } });
  t.roam.writes.length = 0;
  await t.press();
  assert.ok(!t.roam.writes.some((w) => JSON.stringify(w).includes("TODO")));
  assert.equal(t.ext.B.undo.length, 0);
});

test("the ⋯ menu names what comes next", async () => {
  for (const [text, label] of [["Call", "Make a to-do"], ["{{[[TODO]]}} Call", "Mark as done"], ["{{[[DONE]]}} Call", "Remove the checkbox"]]) {
    const t = await start(text);
    t.ext.fn.select(["c1"]);
    await t.clock.advance(200);
    t.ext.B.els.seltools.querySelectorAll(".wb-btn").find((b) => b.getAttribute("title") === "More").click();
    const item = t.page.html.querySelectorAll(".wb-toolmenu .wb-menu-item").find((b) => b.textContent.startsWith(label));
    assert.ok(item, label);
    item.click();
    await t.clock.advance(1500);
    assert.notEqual(t.text(), text);
  }
});
