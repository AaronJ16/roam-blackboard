// ⌘Z in Roam also takes back what the board wrote: its layout, its cards' blocks, its own block.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeClock, fakeRoam, loadExt, memoryBackend } from "./helpers.mjs";

const PROP = "workbench-layout";
const UNDONE = "Roam's undo changed this board.", BACK = "Roam put this board back.";
const THEIRS = "Board updated from another window";
const GONE = "The block with this board's button is gone from the page, so this board isn't being saved.";
const KEPT = "Roam's undo changed this board. Your changes since were kept, and that version is in Layout history.";
const LOST = "The last changes to this board weren't saved.";
const card = (x) => ({ id: "c1", uid: "harbor", x, y: 0, w: 360 });
const withX = (x) => JSON.stringify({ v: 1, cards: [card(x)], sections: [], edges: [] });
const EMPTY = JSON.stringify({ v: 1, cards: [], sections: [], edges: [] });

// A board opened by the real openBoard. With `fresh`, the page has no board block yet.
async function open({ fresh, history = memoryBackend() } = {}) {
  const roam = fakeRoam([{ uid: "page", title: "Board", children: [
    ...(fresh ? [] : [{ uid: "layout", string: "{{workbench}}", props: { [PROP]: withX(0) } }]),
    { uid: "harbor", string: "The harbor" },
  ] }, { uid: "port", title: "Port", children: [{ uid: "portWb", string: "{{workbench}}" }] }]);
  const clock = fakeClock(), said = [], notices = [];
  const body = { classList: { add() {}, remove() {} } };
  const document = { removeEventListener() {}, body, activeElement: body };
  const ext = loadExt({ roam, globals: { ...clock.globals, document, console: { ...console, warn() {}, error() {} } } });
  const { makeHistory } = ext.fn;
  const nothing = Object.fromEntries(["applyTheme", "applyTextSize", "applyFont", "applyView", "renderAll", "renderSelTools", "refreshSelClasses", "fit", "offerPlaceAll", "placeFmtBar", "enterEdit"].map((n) => [n, () => {}]));
  ext.stub({
    ...nothing, themeIsDark: () => false, defaultFont: () => "sans", makeHistory: () => makeHistory(history),
    buildDom: () => { ext.B.els = { seltools: {}, root: { remove() {}, contains: () => false }, viewport: { getBoundingClientRect: () => ({ left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 }) } }; },
    // Those on screen are in `up`.
    toast: (msg, actions = [], { stay } = {}) => {
      const t = { msg, press: {}, remove: () => { up.delete(t); }, get isConnected() { return up.has(t); } };
      for (const [label, fn] of actions) t.press[label] = () => { t.remove(); return fn(); };
      for (const old of up) if (stay || !old.stay) old.remove();
      t.stay = stay;
      up.add(t);
      said.push(msg);
      return t;
    },
    notice: (msg) => { notices.push(msg); return { remove() {} }; },
  });
  const up = new Set();
  await ext.fn.openBoard("page", "Board");
  const uid = ext.B.layoutUid, { data } = roam.api;
  const t = {
    roam, clock, ext, uid, said, notices, history,
    move: async (x) => { ext.fn.mutate(() => { ext.B.layout.cards[0].x = x; }); await clock.advance(500); },
    place: async () => { ext.fn.mutate(() => { ext.B.layout.cards.push(card(0)); }); await clock.advance(500); },
    undo: async (wait = 400) => { assert.ok(roam.undo()); await clock.advance(wait); },
    redo: async (wait = 400) => { assert.ok(roam.redo()); await clock.advance(wait); },
    stored: () => { const b = roam.block(uid); return b && (b.props || {})[PROP]; },
    entries: async () => (await makeHistory(history).list(uid)).filter((e) => e.why !== "auto").map((e) => e.raw),
    button: (label) => { const [on] = [...up].filter((x) => x.press[label]); return on && on.press[label]; },
    reopen: async (by) => { // after another board, if `by` names one
      await ext.fn.closeBoard();
      if (by) { await ext.fn.openBoard(by, "Port"); await ext.fn.closeBoard(); }
      await ext.fn.openBoard("page", "Board");
      await clock.advance(400);
    },
    elsewhere: async (raw) => { data.block.update({ block: { uid, props: { [PROP]: raw } } }); roam.writes.pop(); await clock.advance(400); },
  };
  return t;
}

test("Roam's undo of a save says so, and Put it back restores it as one undo step", async () => {
  const t = await open(), { ext } = t;
  await t.move(40);
  const writes = t.roam.writes.length;
  await t.undo();
  assert.deepEqual([ext.fn.snap(), t.said.at(-1)], [withX(0), UNDONE]);
  assert.deepEqual(await t.entries(), [withX(40)]); // though a layout was recorded a moment ago
  await t.clock.advance(60e3);
  assert.equal(t.roam.writes.length, writes); // never written back by itself
  await t.button("Put it back")();
  assert.equal(ext.fn.snap(), withX(40));
  await t.clock.advance(500);
  assert.equal(t.stored(), withX(40));
  assert.equal(t.button("Put it back"), undefined);
  assert.equal(ext.B.undo.length, 1);
  await ext.fn.undo();
  assert.equal(ext.fn.snap(), withX(0));
});

test("after several, Put it back returns to the layout before the first, and history has one entry", async () => {
  for (const wait of [400, 20]) {
    const t = await open();
    for (const x of [40, 50, 60]) await t.move(x);
    await t.undo(wait);
    await t.undo(wait);
    await t.undo(400);
    assert.equal(t.ext.fn.snap(), withX(0));
    assert.deepEqual(await t.entries(), [withX(60)]);
    await t.button("Put it back")();
    await t.clock.advance(500);
    assert.deepEqual([t.ext.fn.snap(), t.stored(), t.said.includes(THEIRS)], [withX(60), withX(60), false]);
    assert.equal(t.history.entries.size, 2); // with the one from the first change
    // Undone again, it starts over.
    await t.undo();
    assert.equal(t.ext.fn.snap(), withX(0));
    await t.button("Put it back")();
    assert.equal(t.ext.fn.snap(), withX(60));
  }
});

test("Roam's redo brings the layout back and takes the button away", async () => {
  const t = await open();
  for (const x of [40, 50]) await t.move(x);
  await t.undo();
  await t.undo();
  await t.redo();
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.ok(t.button("Put it back"));
  await t.redo();
  assert.equal(t.ext.fn.snap(), withX(50));
  assert.equal(t.button("Put it back"), undefined);
  assert.equal(t.said.at(-1), BACK);
  assert.deepEqual(await t.entries(), [withX(50)]);
  const writes = t.roam.writes.length;
  await t.ext.fn.closeBoard();
  assert.equal(t.roam.writes.length, writes);
});

test("a change on the board takes the button away", async () => {
  const t = await open();
  for (const x of [40, 50]) await t.move(x);
  await t.undo();
  t.ext.fn.mutate(() => { t.ext.B.layout.cards[0].x = 90; });
  assert.equal(t.button("Put it back"), undefined);
  await t.clock.advance(500);
  assert.equal(t.stored(), withX(90));
  await t.undo();
  await t.button("Put it back")();
  assert.equal(t.ext.fn.snap(), withX(90));
});

test("with unsaved changes ours are saved, and what Roam went back to is in history", async () => {
  const t = await open();
  for (const x of [40, 50]) await t.move(x);
  t.ext.fn.mutate(() => { t.ext.B.layout.cards[0].x = 60; });
  await t.undo(1000);
  assert.deepEqual([t.ext.fn.snap(), t.stored(), t.said.at(-1)], [withX(60), withX(60), KEPT]);
  assert.ok((await t.entries()).includes(withX(40)));
});

test("undone while a card is being edited, the board follows once that ends", async () => {
  const t = await open();
  await t.move(40);
  t.ext.B.editing = "c1";
  await t.undo(5000);
  assert.equal(t.ext.fn.snap(), withX(40));
  t.ext.B.editing = null;
  await t.clock.advance(400);
  assert.equal(t.ext.fn.snap(), withX(0));
  await t.button("Put it back")();
  assert.equal(t.ext.fn.snap(), withX(40));
});

test("closed before the board has followed Roam's undo, the layout is in history", async () => {
  for (const editing of [null, "c1"]) {
    const t = await open();
    await t.move(40);
    t.ext.B.editing = editing;
    t.ext.stub({ exitEdit() { t.ext.B.editing = null; } });
    await t.undo(20);
    await t.ext.fn.closeBoard();
    await t.clock.advance(500);
    assert.deepEqual(await t.entries(), [withX(40)]);
    assert.equal(t.stored(), withX(0));
  }
});

test("a real other window still gets the old message, and ends a run of undos", async () => {
  const t = await open();
  await t.move(40);
  await t.elsewhere(withX(7));
  assert.deepEqual([t.ext.fn.snap(), t.said.at(-1), t.button("Put it back")], [withX(7), THEIRS, undefined]);
  await t.move(50);
  await t.undo(); // to their layout, which this window has shown
  assert.deepEqual([t.ext.fn.snap(), t.said.at(-1)], [withX(7), UNDONE]);
  await t.elsewhere(withX(9));
  assert.deepEqual([t.ext.fn.snap(), t.said.at(-1), t.button("Put it back")], [withX(9), THEIRS, undefined]);
});

test("a new board: undone back past its first save, and past its block, nothing is lost", async () => {
  for (const wait of [400, 20]) {
    const t = await open({ fresh: true }), { ext, roam } = t;
    await t.place();
    await t.move(40);
    await t.undo(wait);
    await t.undo(wait);
    if (wait === 400) assert.equal(ext.fn.snap(), EMPTY);
    await t.undo(400); // the block
    assert.equal(roam.block(t.uid), null);
    assert.equal(ext.fn.snap(), wait === 400 ? EMPTY : withX(40)); // as it was on screen
    assert.equal(t.said.at(-1), GONE);
    assert.deepEqual(await t.entries(), [withX(40)]);
    const writes = roam.writes.length;
    await t.clock.advance(20e3);
    assert.equal(roam.writes.length, writes);
    await t.button("Put it back")();
    await t.clock.advance(500);
    assert.deepEqual([ext.fn.snap(), t.stored(), roam.block(t.uid).string], [withX(40), withX(40), "{{blackboard}}"]);
    assert.equal(t.button("Put it back"), undefined);
    await t.move(60);
    assert.equal(t.stored(), withX(60));
  }
});

test("redone after its block was gone, the board is back and saves", async () => {
  const t = await open({ fresh: true });
  await t.place();
  await t.move(40);
  for (let i = 0; i < 3; i++) await t.undo();
  for (let i = 0; i < 3; i++) await t.redo();
  assert.deepEqual([t.ext.fn.snap(), t.said.at(-1), t.button("Put it back")], [withX(40), BACK, undefined]);
  await t.move(60);
  assert.equal(t.stored(), withX(60));
});

test("changes made while the block is gone aren't written to it, stay on screen, and are saved once it is back", async () => {
  const t = await open({ fresh: true }), { ext, roam } = t;
  await t.place();
  await t.undo(20);
  await t.undo();
  const writes = roam.writes.length;
  await t.move(70);
  await t.move(80);
  assert.deepEqual([ext.fn.snap(), roam.writes.length, ext.B.dirty], [withX(80), writes, true]);
  assert.equal(t.said.filter((m) => m === GONE).length, 1);
  assert.ok(t.button("Put it back")); // still offered: the board still isn't being saved
  await t.redo(3000);
  assert.deepEqual([ext.fn.snap(), t.stored(), ext.B.dirty, t.button("Put it back")], [withX(80), withX(80), false, undefined]);
});

test("closed while its block is gone, the board says so, and opening it again brings it back", async () => {
  for (const [undos, wait] of [[1, 400], [1, 20], [2, 400]]) {
    const t = await open({ fresh: true }), { ext, roam } = t;
    await t.place();
    if (undos === 2) await t.move(40);
    for (let i = 0; i <= undos; i++) await t.undo(wait);
    assert.equal(roam.block(t.uid), null);
    const writes = roam.writes.length;
    await ext.fn.closeBoard();
    await t.clock.advance(500);
    assert.deepEqual([roam.writes.length, t.notices], [writes, [LOST]]);
    await ext.fn.openBoard("page", "Board");
    await t.clock.advance(1000);
    const x = undos === 2 ? 40 : 0;
    assert.deepEqual([ext.fn.snap(), t.stored()], [withX(x), withX(x)]);
  }
});

test("quitting while the block is gone writes nothing", async () => {
  const t = await open({ fresh: true });
  await t.place();
  await t.undo(20);
  await t.undo();
  await t.move(70);
  const writes = t.roam.writes.length;
  t.ext.fn.saveOnLeave();
  await t.clock.advance(1000);
  assert.equal(t.roam.writes.length, writes);
});

test("if the block can't be put back, the board says it isn't saving and offers it again", async () => {
  const t = await open({ fresh: true });
  await t.place();
  await t.undo(20);
  await t.undo();
  const { block } = t.roam.api.data, { create } = block;
  block.create = async () => { throw new Error("offline"); };
  await t.button("Put it back")();
  assert.equal(t.ext.fn.snap(), withX(0));
  block.create = create;
  await t.button("Put it back")();
  await t.clock.advance(500);
  assert.equal(t.stored(), withX(0));
});

test("a card whose block Roam took back stays on the board, and has its text again after a redo", async () => {
  const t = await open(), { ext, roam } = t;
  await ext.fn.pasteText("Tide tables");
  const { id, uid } = ext.B.layout.cards.at(-1), text = () => ext.B.content.get(uid);
  await t.clock.advance(500);
  const whole = ext.fn.snap();
  await t.undo(20); // the layout
  await t.undo(400); // the block
  assert.equal(roam.block(uid), null);
  assert.equal(ext.fn.snap(), withX(0));
  await t.button("Put it back")();
  await t.clock.advance(500);
  assert.equal(ext.fn.snap(), whole);
  assert.ok(ext.fn.cardById(id) && text().missing);

  const r = await open();
  await r.ext.fn.pasteText("Tide tables");
  await r.clock.advance(500);
  const kept = r.ext.fn.snap(), card = r.ext.B.layout.cards.at(-1).uid;
  await r.undo(20);
  await r.undo();
  await r.redo(20);
  await r.redo();
  assert.equal(r.ext.fn.snap(), kept);
  assert.equal(r.ext.B.content.get(card).title, "Tide tables");
});

test("only a short list of hashes is kept of the layouts this window had", async () => {
  const { ext } = await open(), S = ext.B.store;
  for (let i = 0; i < 1000; i++) S.note(withX(i));
  assert.ok(S.had.length <= 200 && S.had.every((h) => typeof h === "number"));
  assert.deepEqual([S.knows(withX(999)), S.knows(withX(1001)), S.knows(withX(3))], [true, false, false]);
  assert.equal(new Set(Array.from({ length: 5000 }, (_, i) => ext.fn.hashOf(withX(i)))).size, 5000);
});

// ---- a board closed and opened again

test("Roam's undo is known for what it is after the board was closed and opened again", async () => {
  for (const by of [null, "port"]) {
    const t = await open();
    for (const x of [40, 50]) await t.move(x);
    await t.reopen(by);
    await t.undo();
    assert.deepEqual([t.ext.fn.snap(), t.said.at(-1), await t.entries()], [withX(40), UNDONE, [withX(50)]]);
    await t.undo();
    assert.equal(t.ext.fn.snap(), withX(0));
    await t.button("Put it back")();
    await t.clock.advance(500);
    assert.deepEqual([t.ext.fn.snap(), t.stored(), t.said.includes(THEIRS)], [withX(50), withX(50), false]);
  }
});

test("a new board closed, opened again and undone past its first save shows that, and is in history", async () => {
  const t = await open({ fresh: true });
  await t.place();
  await t.reopen();
  await t.undo();
  assert.equal(t.stored(), undefined);
  assert.deepEqual([t.ext.fn.snap(), t.said.at(-1), await t.entries()], [EMPTY, UNDONE, [withX(0)]]);
  await t.button("Put it back")();
  await t.clock.advance(500);
  assert.equal(t.stored(), withX(0));
});

test("a layout that goes missing is shown and kept, also if this window never had an empty one", async () => {
  const t = await open();
  await t.roam.api.data.block.update({ block: { uid: "layout", props: {} } });
  await t.clock.advance(400);
  assert.deepEqual([t.ext.fn.snap(), t.said.at(-1), await t.entries()], [EMPTY, UNDONE, [withX(0)]]);
  await t.button("Put it back")();
  assert.equal(t.ext.fn.snap(), withX(0));
});

test("a board emptied in another window arrives, with what it showed in history", async () => {
  for (const first of [[], [7]]) { // also when that came from the other window
    const t = await open();
    for (const x of first) await t.elsewhere(withX(x));
    const had = t.ext.fn.snap();
    await t.elsewhere(EMPTY);
    assert.deepEqual([t.ext.fn.snap(), t.said.at(-1)], [EMPTY, THEIRS]);
    assert.ok((await t.entries()).includes(had));
  }
});

test("known layouts are kept for the boards used last, not for every one", async () => {
  const { ext } = await open();
  const first = ext.fn.layoutsKnown("a"), again = () => ext.fn.layoutsKnown("a");
  first.push(1);
  for (let i = 0; i < 49; i++) ext.fn.layoutsKnown("b" + i);
  assert.deepEqual(again(), [1]);
  for (let i = 0; i < 60; i++) ext.fn.layoutsKnown("c" + i);
  assert.deepEqual(again(), []);
});

// ---- the question that has to be answered

const QUESTION = "This board was also changed in another window.";
const noHistory = () => { const b = memoryBackend(); b.put = async () => { throw new Error("off"); }; return b; };
async function asked() {
  const t = await open({ history: noHistory() });
  t.ext.fn.mutate(() => { t.ext.B.layout.cards[0].x = 60; });
  await t.elsewhere(withX(7));
  await t.clock.advance(500);
  assert.equal(t.said.at(-1), QUESTION);
  return t;
}

test("Keep mine or Use theirs comes back after another lasting message, until it is answered", async () => {
  const t = await asked(), remove = () => t.roam.api.data.block.delete({ block: { uid: "layout" } });
  await remove();
  await t.clock.advance(400);
  assert.equal(t.said.at(-1), GONE);
  t.button("OK")();
  assert.equal(t.button("Keep mine"), undefined);
  await t.undo(3000); // the block is back, with their layout
  assert.equal(t.stored(), withX(7));
  assert.ok(t.button("Keep mine"));
  await t.button("Keep mine")();
  await t.clock.advance(500);
  assert.equal(t.stored(), withX(60));
  await t.move(80);
  assert.equal(t.stored(), withX(80));
});

test("with the question open and the block gone, Put it back saves this board", async () => {
  const t = await asked();
  await t.roam.api.data.block.delete({ block: { uid: "layout" } });
  await t.clock.advance(400);
  await t.button("Put it back")();
  await t.clock.advance(500);
  assert.equal(t.stored(), withX(60));
  await t.move(80);
  assert.equal(t.stored(), withX(80));
});

// ---- closed while the block is gone

test("work done while the board's block is gone is in history once it closes, however soon", async () => {
  for (const ms of [0, 100, 400]) {
    const t = await open();
    await t.move(40);
    await t.roam.api.data.block.delete({ block: { uid: "layout" } });
    await t.clock.advance(ms);
    t.ext.fn.mutate(() => { t.ext.B.layout.cards[0].x = 60; });
    await t.ext.fn.closeBoard();
    await t.clock.advance(100);
    assert.ok((await t.entries()).includes(withX(60)), `after ${ms} ms`);
  }
  const u = await open(); // and with nothing done since
  await u.move(40);
  await u.roam.api.data.block.delete({ block: { uid: "layout" } });
  await u.ext.fn.closeBoard();
  await u.clock.advance(100);
  assert.deepEqual(await u.entries(), [withX(40)]);
});

test("a block that comes back without Roam saying so is noticed all the same", async () => {
  const t = await open(), { data } = t.roam.api, { addPullWatch } = data;
  let heard = true;
  data.addPullWatch = (p, e, fn) => { const f = (...a) => heard && fn(...a); return addPullWatch(p, e, f); };
  await t.reopen();
  await t.move(40);
  await data.block.delete({ block: { uid: t.uid } });
  await t.clock.advance(400);
  assert.equal(t.said.at(-1), GONE);
  heard = false;
  await t.undo(2500);
  assert.deepEqual([!!t.ext.B.gone, t.button("Put it back")], [false, undefined]);
  await t.move(50);
  assert.equal(t.stored(), withX(50));
});

test("Roam's undo of a save made by Keep mine is known for what it is", async () => {
  const t = await asked();
  await t.button("Keep mine")();
  await t.clock.advance(500);
  assert.equal(t.stored(), withX(60));
  await t.undo();
  assert.deepEqual([t.ext.fn.snap(), t.said.at(-1)], [withX(7), UNDONE]);
});

test("the copy kept for Roam's undo counts as the latest, so the next save adds no other", async () => {
  const t = await open();
  for (const x of [40, 50]) await t.move(x);
  await t.clock.advance(3600e3);
  await t.undo();
  const { size } = t.history.entries;
  await t.move(60);
  assert.equal(t.history.entries.size, size);
});
