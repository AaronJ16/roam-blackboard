// Where a board's layout is kept: the {{workbench}} block's props, or a JSON block under it.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeRoam, loadExt } from "./helpers.mjs";

const layout = { v: 1, cards: [{ id: "c1", uid: "block0001", x: 1, y: 2, w: 360 }], sections: [], edges: [] };
const FENCE = "`".repeat(3);
const inFence = (text) => FENCE + "json\n" + text + "\n" + FENCE;

function setup(layoutBlock = {}) {
  const roam = fakeRoam({ uid: "page", title: "Board", children: [{ uid: "layout", string: "{{workbench}}", ...layoutBlock }] });
  const warnings = [];
  const ext = loadExt({ roam, globals: { console: { ...console, warn: (msg) => warnings.push(msg) } } });
  return { roam, warnings, store: ext.fn.makeStore("layout") };
}

test("a layout in the block's props is read", () => {
  const { store, roam } = setup({ props: { "workbench-layout": JSON.stringify(layout) } });
  assert.deepEqual(store.read(), layout);
  assert.equal(store.last, JSON.stringify(layout));
  assert.equal(roam.writes.length, 0);
});

test("a board with nothing saved reads as null", () => {
  assert.equal(setup().store.read(), null);
});

test("what is written can be peeked at and read back", async () => {
  const { store, roam } = setup();
  await store.write(layout);
  assert.equal(store.peek(), JSON.stringify(layout));
  assert.deepEqual(store.read(), layout);
  assert.deepEqual(roam.writes, [["data.block.update", { block: { uid: "layout", props: { "workbench-layout": JSON.stringify(layout) } } }]]);
});

test("an unreadable layout is never written over", async () => {
  for (const block of [
    { props: { "workbench-layout": '{"v":1,"cards":[' } },
    { children: [{ uid: "json", string: inFence('{"v":1,"cards":[') }] },
  ]) {
    const { store, roam, warnings } = setup(block);
    assert.equal(store.read(), null);
    assert.equal(store.corrupt, true);
    assert.equal(warnings.length, 1);
    await store.write(layout);
    assert.equal(roam.writes.length, 0);
  }
});

test("a layout in a JSON child block is read, and saved back to that block", async () => {
  const { store, roam } = setup({ children: [{ uid: "json", string: inFence(JSON.stringify(layout)) }] });
  assert.deepEqual(store.read(), layout);
  const next = { ...layout, cards: [] };
  await store.write(next);
  assert.equal(roam.block("json").string, inFence(JSON.stringify(next)));
  assert.equal(roam.block("layout").props, undefined);
});

test("a layout in a JSON child block can be peeked at as it was written", async () => {
  const { store } = setup({ children: [{ uid: "json", string: inFence(JSON.stringify(layout)) }] });
  store.read();
  assert.equal(store.last, JSON.stringify(layout));
  assert.equal(store.peek(), store.last);
  await store.write({ ...layout, cards: [] });
  assert.equal(store.peek(), store.last);
});

test("where props can't be written, a failed first save can be tried again", async () => {
  const { store, roam } = setup(), { block } = roam.api.data, { create, update } = block;
  block.update = async (a) => { if (a.block.props) throw new Error("no props"); return update(a); };
  block.create = async () => { throw new Error("offline"); };
  await assert.rejects(store.write(layout), /offline/);
  assert.equal(store.last, null);
  block.create = create;
  await store.write(layout);
  const [kid, ...rest] = roam.block("layout").children;
  assert.deepEqual(rest, []);
  assert.equal(roam.block(kid).string, inFence(JSON.stringify(layout)));
  assert.deepEqual(store.read(), layout);
});
