// The last 20 layouts of each board, kept on this device.
import test from "node:test";
import assert from "node:assert/strict";
import { board, fakeClock, fakeRoam, loadExt, memoryBackend } from "./helpers.mjs";

function setup(backend = memoryBackend(), globals = {}) {
  const roam = fakeRoam({ uid: "page", title: "Board" });
  const warnings = [];
  const ext = loadExt({ roam, globals: { console: { ...console, warn: (...a) => warnings.push(a) }, ...globals } });
  return { ext, backend, warnings, history: ext.fn.makeHistory(backend) };
}
const raws = (entries) => entries.map((e) => e.raw);
const newest20 = Array.from({ length: 20 }, (_, i) => "layout " + (24 - i));

test("the newest 20 layouts are kept, newest first", async () => {
  const { history } = setup();
  for (let i = 0; i < 25; i++) assert.equal(await history.add("b1", "layout " + i, "auto"), true);
  assert.deepEqual(raws(await history.list("b1")), newest20);
  assert.equal(history.ok, true);
});

test("layouts added all at once are kept in order too", async () => {
  const { history } = setup();
  await Promise.all(Array.from({ length: 25 }, (_, i) => history.add("b1", "layout " + i, "auto")));
  assert.deepEqual(raws(await history.list("b1")), newest20);
});

test("a clock set back doesn't make the newest layout look old", async () => {
  const clock = fakeClock();
  const { history } = setup(undefined, clock.globals);
  for (let i = 0; i < 25; i++) {
    await history.add("b1", "layout " + i, "auto");
    clock.time -= 60e3;
  }
  assert.deepEqual(raws(await history.list("b1")), newest20);
});

test("an entry says which board, when, why and what", async () => {
  const clock = fakeClock();
  const { history } = setup(undefined, clock.globals);
  await history.add("b1", "one", "replaced");
  const [{ id, ...entry }] = await history.list("b1");
  assert.ok(id);
  assert.deepEqual(entry, { board: "b1", t: clock.time, why: "replaced", raw: "one" });
});

test("boards don't share entries", async () => {
  const { history } = setup();
  await history.add("b1", "same", "auto");
  await history.add("b2", "same", "auto");
  for (let i = 0; i < 25; i++) await history.add("b2", "layout " + i, "auto");
  assert.deepEqual(raws(await history.list("b1")), ["same"]);
  assert.equal((await history.list("b2")).length, 20);
});

test("a layout equal to the newest one isn't kept twice", async () => {
  const { history } = setup();
  assert.equal(await history.add("b1", "one", "auto"), true);
  assert.equal(await history.add("b1", "one", "other-window"), true);
  assert.equal((await history.list("b1")).length, 1);
});

test("a layout already anywhere in the list isn't added again, and moves up only when it came from two windows", async () => {
  const clock = fakeClock(), { history } = setup(undefined, clock.globals);
  const add = async (raw, why) => { clock.time += 60e3; assert.equal(await history.add("b1", raw, why), true); };
  const listed = async () => (await history.list("b1")).map((e) => [e.why, e.raw]);
  for (const raw of ["one", "two", "three"]) await add(raw, "auto");
  const before = await listed();
  for (const why of ["auto", "restore", "unreadable"]) await add("one", why);
  assert.deepEqual(await listed(), before);
  await add("one", "other-window");
  assert.deepEqual(await listed(), [["other-window", "one"], ["auto", "three"], ["auto", "two"]]);
  assert.equal((await history.list("b1"))[0].t, clock.time);
  await add("two", "replaced");
  assert.deepEqual(raws(await history.list("b1")), ["two", "one", "three"]);
});

test("a layout recorded again is the last to be dropped, wherever it is in the list", async () => {
  const { history } = setup();
  for (let i = 0; i < 20; i++) await history.add("b1", "layout " + i, "auto");
  await history.add("b1", "layout 0", "auto");
  for (let i = 20; i < 39; i++) await history.add("b1", "layout " + i, "auto");
  // The newest 20, and that one: it costs no other layout its place.
  assert.deepEqual(raws(await history.list("b1")), [...Array.from({ length: 20 }, (_, i) => "layout " + (38 - i)), "layout 0"]);
  await history.add("b1", "layout 39", "auto");
  assert.ok(!raws(await history.list("b1")).includes("layout 0"));
});

test("a listed layout moving to the top doesn't use up another's place", async () => {
  const { history } = setup();
  for (let i = 0; i < 20; i++) await history.add("b1", "layout " + i, "auto");
  await history.add("b1", "layout 0", "restore");
  for (const i of [5, 6, 5]) await history.add("b1", "layout " + i, "other-window");
  for (let i = 20; i < 39; i++) await history.add("b1", "layout " + i, "auto");
  assert.ok(raws(await history.list("b1")).includes("layout 0"));
  await history.add("b1", "layout 39", "auto");
  assert.ok(!raws(await history.list("b1")).includes("layout 0"));
});

test("layouts that move to the top after they were new still make room for others", async () => {
  const { history } = setup();
  for (let i = 0; i < 300; i++) {
    await history.add("b1", "layout " + i, "auto");
    if (i) await history.add("b1", "layout " + (i - 1), "other-window");
  }
  const kept = raws(await history.list("b1"));
  assert.ok(kept.length >= 20 && kept.length <= 22, kept.length + " kept");
  for (let i = 280; i < 300; i++) assert.ok(kept.includes("layout " + i));
});

test("copies made for a restore can go past 20, up to 40, until the next ordinary one", async () => {
  const { history } = setup();
  for (let i = 0; i < 20; i++) await history.add("b1", "layout " + i, "auto");
  for (let i = 20; i < 45; i++) await history.add("b1", "layout " + i, "restore");
  assert.equal((await history.list("b1")).length, 40);
  await history.add("b1", "layout 45", "auto");
  assert.equal((await history.list("b1")).length, 20);
});

test("a backend that fails turns history off without throwing", async () => {
  const boom = () => { throw new Error("no storage"); };
  for (const broken of [{ all: boom, put: boom, del: boom }, { all: async () => [], put: async () => boom(), del: async () => {} }]) {
    const { history, warnings } = setup(broken);
    assert.equal(await history.add("b1", "one", "auto"), false);
    assert.equal(history.ok, false);
    assert.equal(await history.add("b1", "two", "auto"), false);
    assert.deepEqual(await history.list("b1"), []);
    assert.equal(warnings.length, 1);
  }
});

test("an old entry that can't be removed doesn't lose the new one", async () => {
  const backend = memoryBackend();
  backend.del = async () => { throw new Error("stuck"); };
  const { history } = setup(backend);
  for (let i = 0; i < 21; i++) assert.equal(await history.add("b1", "layout " + i, "auto"), true);
  assert.equal((await history.list("b1"))[0].raw, "layout 20");
  assert.equal(history.ok, true);
});

test("a backend that never answers counts as off after 3 seconds", async () => {
  const clock = fakeClock(), never = () => new Promise(() => {});
  const { history } = setup({ all: never, put: never, del: never }, clock.globals);
  const added = history.add("b1", "one", "auto");
  await clock.advance(2900);
  assert.equal(history.ok, true);
  await clock.advance(200);
  assert.equal(await added, false);
  assert.equal(history.ok, false);
});

test("without IndexedDB, or with one that refuses to open, history is off and nothing throws", async () => {
  const refuses = { open: () => { throw new Error("denied"); } };
  const errors = {
    open: () => {
      const r = { error: new Error("denied") };
      queueMicrotask(() => r.onerror());
      return r;
    },
  };
  for (const indexedDB of [undefined, refuses, errors]) {
    const { ext } = setup(undefined, { indexedDB });
    const history = ext.fn.makeHistory(ext.fn.idbBackend());
    assert.equal(await history.add("b1", "one", "auto"), false);
    assert.equal(history.ok, false);
    assert.deepEqual(await history.list("b1"), []);
  }
});

// ---- restoring a layout

const PROP = "workbench-layout", FENCE = "`".repeat(3), BAD = '{"v":1,"cards":[';
const inFence = (text) => FENCE + "json\n" + text + "\n" + FENCE;
const CARDS = [{ id: "c1", uid: "harbor", x: 0, y: 0, w: 360 }, { id: "c2", uid: "market", x: 500, y: 0, w: 360 }];
const withX = (x) => JSON.stringify({ v: 1, cards: [{ ...CARDS[0], x }, CARDS[1]], sections: [], edges: [] });
const EMPTY = JSON.stringify({ v: 1, cards: [], sections: [], edges: [] });
const NOT_COPIED = "This board's unreadable layout couldn't be copied to Layout history, so nothing was restored.";
const BUSY = "The board was busy, so nothing was restored. Try again.";
const fails = () => ({ all: async () => { throw new Error("no storage"); }, put: async () => {}, del: async () => {} });

// An open board showing withX(0). With `block`, its {{workbench}} block holds that instead, and is read again.
function opened({ block, backend = memoryBackend() } = {}) {
  const roam = fakeRoam({ uid: "page", title: "Board", children: [
    { uid: "layout", string: "{{workbench}}", children: (block && block.children) || [] },
    { uid: "harbor", string: "The harbor" },
    { uid: "market", string: "The market" },
  ] });
  const clock = fakeClock(), quiet = { ...console, warn() {}, error() {} };
  const ext = loadExt({ roam, globals: { ...clock.globals, console: quiet, document: { activeElement: null } } });
  board(ext, { cards: CARDS, history: backend });
  const { update } = roam.api.data.block;
  const t = { roam, clock, ext, backend, B: ext.B };
  // Another window saves. The write isn't this extension's, so it isn't counted.
  t.elsewhere = (raw) => {
    update({ block: { uid: "layout", props: { [PROP]: raw } } });
    roam.writes.pop();
  };
  if (block) {
    t.elsewhere(block.props ? block.props[PROP] : undefined);
    ext.B.store = ext.fn.makeStore("layout");
    ext.B.layout = ext.B.store.read() || JSON.parse(EMPTY);
  }
  t.shown = () => ext.fn.snap();
  t.list = () => ext.fn.makeHistory(backend).list("layout");
  // What is in history besides the entry t.restore() makes up.
  t.entries = async () => (await t.list()).filter((e) => e.t !== 1).map((e) => [e.why, e.raw]);
  t.restore = async (raw, entry = { id: "e1", board: "layout", t: 1, why: "auto", raw }) => {
    const done = ext.fn.restoreLayout(entry);
    await clock.advance(200);
    return done;
  };
  t.move = (x) => { ext.B.layout.cards[0].x = x; ext.fn.scheduleSave(); };
  // What opening the board again would show.
  t.reopened = () => {
    const store = ext.fn.makeStore("layout"), layout = store.read();
    return store.corrupt ? "unreadable" : JSON.stringify(layout);
  };
  return t;
}

test("a layout is an object with cards, sections and edges", () => {
  const { ext } = setup();
  assert.equal(ext.fn.validLayout({ v: 1, cards: [], sections: [], edges: [] }), true);
  for (const x of [null, undefined, 3, "cards", [], {}, { cards: [], sections: [] }, { cards: {}, sections: [], edges: [] }]) assert.equal(ext.fn.validLayout(x), false);
});

test("restoring records the current layout, and one undo brings it back", async () => {
  const t = opened();
  assert.equal(await t.restore(withX(70)), true);
  assert.equal(t.shown(), withX(70));
  assert.deepEqual(await t.entries(), [["restore", withX(0)]]);
  assert.equal(t.B.undo.length, 1);
  await t.clock.advance(1000);
  assert.equal(t.reopened(), withX(70));
  await t.ext.fn.undo();
  assert.equal(t.shown(), withX(0));
  await t.clock.advance(1000);
  assert.equal(t.reopened(), withX(0));
});

test("undoing a restore right after an arrow-key nudge brings back the nudged layout", async () => {
  const t = opened();
  t.B.sel.add("c1");
  t.ext.fn.nudge("ArrowRight", 10);
  assert.equal(await t.restore(withX(70)), true);
  assert.deepEqual(await t.entries(), [["restore", withX(10)]]);
  await t.ext.fn.undo();
  assert.equal(t.shown(), withX(10));
  await t.ext.fn.undo();
  assert.equal(t.shown(), withX(0));
});

test("a nudge still pending doesn't resize sections in the restored layout", async () => {
  const t = opened();
  t.B.sel.add("c1");
  t.ext.fn.nudge("ArrowRight", 10);
  const old = JSON.stringify({ v: 1, cards: CARDS, sections: [{ id: "s1", x: -20, y: -20, w: 300, h: 200, title: "Pier" }], edges: [] });
  assert.equal(await t.restore(old), true);
  assert.equal(t.shown(), old);
});

test("a new card left empty is gone before the layout is recorded, so undo doesn't bring it back", async () => {
  const t = opened();
  await t.roam.api.data.block.create({ location: { "parent-uid": "page", order: 9 }, block: { uid: "fresh", string: "" } });
  t.B.layout.cards.push({ id: "c3", uid: "fresh", x: 0, y: 400, w: 360 });
  t.B.newCards.add("c3");
  t.B.editing = "c3";
  assert.equal(await t.restore(withX(70)), true);
  assert.deepEqual(await t.entries(), [["restore", withX(0)]]);
  await t.ext.fn.undo();
  assert.equal(t.shown(), withX(0));
});

test("a change made while the current layout is being recorded is recorded and undone to as well", async () => {
  const t = opened(), { put } = t.backend;
  t.backend.put = async (e) => { if (e.t !== 1) { t.backend.put = put; t.move(40); } return put(e); };
  assert.equal(await t.restore(withX(70)), true);
  assert.deepEqual(await t.entries(), [["restore", withX(40)], ["restore", withX(0)]]);
  await t.ext.fn.undo();
  assert.equal(t.shown(), withX(40));
});

test("with history failing, a readable board is still restored, and undo brings it back", async () => {
  const t = opened({ backend: fails() });
  assert.equal(await t.restore(withX(70)), true);
  await t.clock.advance(1000);
  assert.equal(t.reopened(), withX(70));
  await t.ext.fn.undo();
  assert.equal(t.shown(), withX(0));
});

test("an entry that isn't a layout changes nothing", async () => {
  for (const block of [undefined, { props: { [PROP]: BAD } }]) {
    const t = opened({ block }), before = t.shown();
    for (const raw of [BAD, "null", '{"v":1}', '"text"']) assert.equal(await t.restore(raw), false);
    await t.clock.advance(1000);
    assert.equal(t.shown(), before);
    assert.equal(t.B.undo.length, 0);
    assert.equal(t.roam.writes.length, 0);
    assert.equal(t.backend.entries.size, 0);
  }
});

// Every way a board can be unreadable. `keeps` is where the board is saved once it is restored.
const unreadable = {
  "props": { props: { [PROP]: BAD } },
  "a child block": { children: [{ uid: "json", string: inFence(BAD) }] },
  "props, with a good child block": { props: { [PROP]: BAD }, children: [{ uid: "json", string: inFence(withX(5)) }] },
  "props, with a child block that is unreadable too": { props: { [PROP]: BAD }, children: [{ uid: "json", string: inFence("{ also bad") }] },
};
for (const [where, block] of Object.entries(unreadable)) {
  test(`a board unreadable in ${where} can be restored, and opens with that layout next time`, async () => {
    const t = opened({ block }), before = t.shown();
    const child = block.children && t.roam.block("json").string;
    assert.equal(t.B.store.corrupt, true);
    assert.equal(t.B.store.bad, BAD);
    assert.equal(await t.restore(withX(70)), true);
    assert.equal(t.B.store.corrupt, false);
    assert.equal(t.roam.writes.length, 0);
    await t.clock.advance(1000);
    assert.equal(t.roam.writes.length, 1);
    assert.equal(t.reopened(), withX(70));
    // The unreadable text is kept once, and so is what the board showed, unless that was only the empty stand-in.
    assert.deepEqual(await t.entries(), [...(before === EMPTY ? [] : [["restore", before]]), ["unreadable", BAD]]);
    if (block.props && child) assert.equal(t.roam.block("json").string, child);
    t.move(80);
    await t.clock.advance(1000);
    assert.equal(t.reopened(), withX(80));
    await t.ext.fn.undo();
    assert.equal(t.shown(), before);
  });

  test(`a board unreadable in ${where} isn't restored if that text can't be copied`, async () => {
    const t = opened({ block, backend: fails() }), before = t.shown();
    assert.equal(await t.restore(withX(70)), false);
    await t.clock.advance(1000);
    assert.equal(t.B.store.corrupt, true);
    assert.equal(t.shown(), before);
    assert.equal(t.B.undo.length, 0);
    assert.equal(t.roam.writes.length, 0);
    assert.equal(t.reopened(), "unreadable");
    assert.deepEqual(t.ext.toasts, [NOT_COPIED]);
  });
}

test("a good props layout is restored to props, whatever an old child block holds", async () => {
  const t = opened({ block: { props: { [PROP]: withX(0) }, children: [{ uid: "json", string: inFence(BAD) }] } });
  assert.equal(await t.restore(withX(70)), true);
  await t.clock.advance(1000);
  assert.equal(t.reopened(), withX(70));
});

test("work done on an unreadable board is recorded before a restore replaces it", async () => {
  const t = opened({ block: unreadable.props });
  t.B.layout = JSON.parse(withX(3));
  t.ext.fn.scheduleSave();
  assert.equal(await t.restore(withX(70)), true);
  assert.deepEqual(await t.entries(), [["restore", withX(3)], ["unreadable", BAD]]);
  await t.ext.fn.undo();
  assert.equal(t.shown(), withX(3));
});

test("a layout repaired in another window is recorded before a restore writes over it", async () => {
  const t = opened({ block: unreadable.props });
  t.elsewhere(withX(7));
  assert.equal(await t.restore(withX(70)), true);
  await t.clock.advance(1000);
  assert.equal(t.reopened(), withX(70));
  assert.deepEqual(await t.entries(), [["other-window", withX(7)], ["unreadable", BAD]]);
});

test("a restore doesn't run during a drag, an undo or presenting", async () => {
  for (const during of [{ drag: { mode: "move" } }, { undoBusy: true }, { present: {} }]) {
    for (const block of [undefined, unreadable.props]) {
      const t = opened({ block }), before = t.shown();
      Object.assign(t.B, during);
      assert.equal(await t.restore(withX(70)), false);
      assert.equal(t.shown(), before);
      assert.equal(t.B.store.corrupt, block ? true : undefined);
      assert.equal(t.backend.entries.size, 0);
      assert.equal(!!t.B.undoBusy, !!during.undoBusy);
      assert.deepEqual(t.ext.toasts, [BUSY]);
    }
  }
});

test("a drag that starts while the copy is being kept stops the restore", async () => {
  for (const block of [undefined, unreadable.props]) {
    const t = opened({ block }), before = t.shown(), { put } = t.backend;
    t.backend.put = async (e) => { if (e.t !== 1) t.B.drag = { mode: "move" }; return put(e); };
    assert.equal(await t.restore(withX(70)), false);
    assert.equal(t.shown(), before);
    assert.equal(t.B.store.corrupt, block ? true : undefined);
    assert.equal(t.B.undoBusy, false);
  }
});

test("undo and redo pressed during a restore follow it, and a second restore is refused", async () => {
  const t = opened(), { put } = t.backend, pressed = [];
  t.backend.put = async (e) => {
    t.backend.put = put;
    pressed.push(t.ext.fn.undo(), t.ext.fn.redo(), t.ext.fn.undo());
    assert.equal(await t.ext.fn.restoreLayout({ board: "layout", raw: withX(90) }), false);
    return put(e);
  };
  t.move(20);
  t.ext.fn.pushUndo(withX(0));
  assert.equal(await t.restore(withX(70)), true);
  await t.clock.advance(100);
  await Promise.all(pressed);
  assert.equal(t.shown(), withX(20));
  await t.ext.fn.undo();
  assert.equal(t.shown(), withX(0));
});

test("a board closed while its copy is being kept isn't restored", async () => {
  const t = opened(), { put } = t.backend;
  t.backend.put = async (e) => { if (e.t !== 1) t.ext.B = null; return put(e); };
  assert.equal(await t.restore(withX(70)), false);
  assert.equal(JSON.stringify(t.B.layout), withX(0));
  assert.equal(t.roam.writes.length, 0);
});

// ---- looking through the list

// A full list, oldest withX(101), newest withX(120).
async function full(options) {
  const t = opened(options), H = t.ext.fn.makeHistory(t.backend);
  for (let x = 101; x <= 120; x++) await H.add("layout", withX(x), "auto");
  t.clock.time += 60e3;
  return t;
}
const x101to120 = Array.from({ length: 20 }, (_, i) => withX(120 - i));

test("restoring every layout in a full list, one after another, loses none and leaves them in order", async () => {
  for (const block of [undefined, ...Object.values(unreadable)]) {
    const t = await full({ block }), before = t.shown(), corrupt = t.B.store.corrupt;
    for (const entry of await t.list()) {
      assert.equal(await t.restore(entry.raw, entry), true);
      await t.clock.advance(1000);
      assert.equal(t.reopened(), entry.raw);
    }
    const kept = raws(await t.list());
    assert.deepEqual(kept.filter((raw) => x101to120.includes(raw)), x101to120);
    // Besides those, only what the board held before the first restore.
    assert.deepEqual(kept.filter((raw) => !x101to120.includes(raw)).sort(), [...(before === EMPTY ? [] : [before]), ...(corrupt ? [BAD] : [])].sort());
  }
});

test("the oldest layout, restored and undone, is still in history, also after more work", async () => {
  for (const block of [undefined, unreadable.props]) {
    const t = await full({ block }), oldest = (await t.list()).at(-1);
    assert.equal(await t.restore(oldest.raw, oldest), true);
    await t.clock.advance(1000);
    await t.ext.fn.undo();
    await t.clock.advance(1000);
    assert.ok(raws(await t.list()).includes(oldest.raw));
    const H = t.ext.fn.makeHistory(t.backend);
    for (let x = 201; x <= 210; x++) await H.add("layout", withX(x), "auto");
    assert.ok(raws(await t.list()).includes(oldest.raw));
  }
});

// Edits through the real save path, 11 minutes apart. Each but the first adds the layout before it to history.
async function work(t, edits, from = 300) {
  for (let x = from; x < from + edits; x++) {
    await t.clock.advance(11 * 60e3);
    t.move(x);
    await t.clock.advance(1000);
  }
}
// Restores a full list from the top down, and returns what must outlive it.
async function walked(options, start) {
  const t = await full(options);
  if (start) {
    t.B.layout = JSON.parse(start);
    t.ext.fn.scheduleSave();
    await t.clock.advance(1000);
  }
  const from = t.shown(), list = await t.list();
  for (const entry of list) {
    assert.equal(await t.restore(entry.raw, entry), true);
    await t.clock.advance(1000);
  }
  return { t, from, settled: list.at(-1).raw };
}
const has = async (t, raw) => raws(await t.list()).includes(raw);

test("after a walk down the list, the layout the user came from and the one the user settled on outlive the next 19 entries", async () => {
  // He came from a layout not in the list, from the newest in it, and from one far down.
  for (const start of [undefined, withX(120), withX(103)]) {
    const { t, from, settled } = await walked({}, start);
    await work(t, 20);
    assert.equal((await t.list()).filter((e) => e.raw.includes('"x":3')).length, 19);
    assert.ok(await has(t, from));
    assert.ok(await has(t, settled));
    await work(t, 1, 340);
    assert.ok(!(await has(t, from)));
    assert.ok(!(await has(t, settled)));
    assert.equal((await t.list()).length, 20);
  }
});

test("layouts only tried on the way age as they did before", async () => {
  const { t } = await walked();
  await work(t, 2);
  // Two were added since the list was full: the one the user came from, and one of the user's work. So the two
  // oldest are due, and one of those the user settled on.
  assert.deepEqual(raws(await t.list()), [withX(300), withX(0), ...x101to120.slice(0, 18), withX(101)]);
});

test("a slow walk, with saves more than 10 minutes apart, doesn't keep what was only tried either", async () => {
  const t = await full();
  for (const entry of (await t.list()).reverse()) {
    await t.clock.advance(11 * 60e3);
    assert.equal(await t.restore(entry.raw, entry), true);
    await t.clock.advance(1000);
  }
  await work(t, 2);
  assert.deepEqual(raws(await t.list()), [withX(300), withX(0), ...x101to120.slice(0, 18)]);
});

test("trying a layout, undoing and trying another keeps where the user came from and the last one", async () => {
  const t = await full(), [, , , fourth, , sixth] = (await t.list()).reverse();
  await t.restore(fourth.raw, fourth);
  await t.clock.advance(1000);
  await t.ext.fn.undo();
  await t.clock.advance(1000);
  await t.restore(sixth.raw, sixth);
  await work(t, 11);
  assert.ok(!(await has(t, fourth.raw)));
  assert.ok(await has(t, sixth.raw));
  assert.ok(await has(t, withX(0)));
});

test("the layout the user came from is kept when the user also restores that very one on the way", async () => {
  const t = await full(), list = await t.list(), here = list.at(-3), other = list[5];
  t.B.layout = JSON.parse(here.raw);
  for (const entry of [here, other]) {
    assert.equal(await t.restore(entry.raw, entry), true);
    await t.clock.advance(1000);
  }
  await work(t, 11);
  assert.ok(await has(t, here.raw));
});

test("a tried layout the user undid back to, and left again, ages as it did before", async () => {
  const t = await full(), list = (await t.list()).reverse();
  for (const entry of [list[3], list[5]]) {
    assert.equal(await t.restore(entry.raw, entry), true);
    await t.clock.advance(1000);
  }
  await t.ext.fn.undo();
  await t.clock.advance(1000);
  assert.equal(t.shown(), list[3].raw);
  assert.equal(await t.restore(list[9].raw, list[9]), true);
  await work(t, 11);
  assert.ok(!(await has(t, list[3].raw)));
  assert.ok(await has(t, list[9].raw));
});

test("a tried layout ages as before, even if the board changed while it was being restored", async () => {
  const t = await full(), list = (await t.list()).reverse(), { put } = t.backend;
  t.backend.put = async (e) => { t.backend.put = put; t.move(40); return put(e); };
  for (const entry of [list[3], list[9]]) {
    assert.equal(await t.restore(entry.raw, entry), true);
    await t.clock.advance(1000);
  }
  assert.ok(await has(t, withX(40)));
  await work(t, 11);
  assert.ok(!(await has(t, list[3].raw)));
  assert.ok(await has(t, list[9].raw));
});

test("restoring the same layout twice in a row keeps it", async () => {
  const t = await full(), oldest = (await t.list()).at(-1);
  for (let i = 0; i < 2; i++) {
    assert.equal(await t.restore(oldest.raw, oldest), true);
    await t.clock.advance(1000);
  }
  // Another window's work, since the user's own would mark it again.
  const H = t.ext.fn.makeHistory(t.backend);
  for (let x = 201; x <= 210; x++) await H.add("layout", withX(x), "auto");
  assert.ok(await has(t, oldest.raw));
});

test("work begun on a restored layout settles on it, even if the user later undoes back and restores another", async () => {
  const t = await full(), list = await t.list(), oldest = list.at(-1);
  await t.restore(oldest.raw, oldest);
  await t.clock.advance(1000);
  t.move(250);
  t.ext.fn.pushUndo(oldest.raw);
  await t.clock.advance(1000);
  await t.ext.fn.undo();
  await t.clock.advance(1000);
  assert.equal(t.shown(), oldest.raw);
  await t.restore(list[0].raw, list[0]);
  await work(t, 15);
  assert.ok(await has(t, oldest.raw));
});

test("after a walk on an unreadable board, no ordinary entry drops the unreadable copy", async () => {
  for (const block of Object.values(unreadable)) {
    const { t, from, settled } = await walked({ block });
    await work(t, 20);
    assert.ok(await has(t, BAD));
    assert.ok(await has(t, settled));
    if (from !== EMPTY) assert.ok(await has(t, from));
    await work(t, 30, 330);
    assert.ok(await has(t, BAD));
    assert.equal((await t.list()).length, 21);
  }
});

test("a conflict right after a walk drops none of them", async () => {
  for (const block of [undefined, ...Object.values(unreadable)]) {
    for (const theirs of [withX(900), withX(110)]) { // new, and already in the list
      const { t, from, settled } = await walked({ block });
      if (t.B.store.mode === "child") t.roam.api.data.block.update({ block: { uid: "json", string: inFence(theirs) } });
      else t.elsewhere(theirs);
      await t.clock.advance(11 * 60e3);
      t.move(300);
      await t.clock.advance(1000);
      assert.equal(t.reopened(), withX(300));
      assert.equal((await t.list())[0].raw, theirs);
      for (const raw of [settled, ...(from === EMPTY ? [] : [from]), ...(block ? [BAD] : [])]) assert.ok(await has(t, raw), raw);
    }
  }
});

test("conflict after conflict with a layout already listed doesn't make the list grow", async () => {
  const t = await full(), sizes = [];
  for (let round = 0; round < 120; round++) {
    const theirs = (await t.list())[1 + (round % 5)].raw;
    await work(t, 1, 300 + 2 * round);
    t.elsewhere(theirs);
    await work(t, 1, 301 + 2 * round);
    assert.ok(await has(t, theirs));
    sizes.push((await t.list()).length);
  }
  // The newest 20, and at most the five listed ones that keep coming back. It stays there.
  assert.ok(Math.max(...sizes) <= 25, Math.max(...sizes) + " kept");
  assert.equal(Math.max(...sizes.slice(60)), Math.max(...sizes.slice(0, 60)));
});

test("after a single restore the layout settled on outlives 19 new entries, and so does the one the user came from", async () => {
  for (const block of [undefined, ...Object.values(unreadable)]) {
    const t = await full({ block }), from = t.shown(), oldest = (await t.list()).at(-1);
    assert.equal(await t.restore(oldest.raw, oldest), true);
    // Another window's work, since the user's own would mark the layout again.
    const H = t.ext.fn.makeHistory(t.backend);
    for (let x = 201; x <= 219; x++) await H.add("layout", withX(x), "auto");
    assert.ok(await has(t, oldest.raw));
    if (from !== EMPTY) assert.ok(await has(t, from));
    await H.add("layout", withX(220), "auto");
    assert.ok(!(await has(t, oldest.raw)));
  }
});

test("the newest 5 unreadable copies are kept, apart from the 20", async () => {
  const { history } = setup();
  for (let i = 0; i < 20; i++) await history.add("b1", "layout " + i, "auto");
  for (let i = 0; i < 5; i++) await history.add("b1", "bad " + i, "unreadable");
  assert.equal((await history.list("b1")).length, 25);
  await history.add("b1", "bad 0", "unreadable"); // about to be replaced again, so not the oldest
  await history.add("b1", "bad 5", "unreadable");
  const bad = async () => raws(await history.list("b1")).filter((raw) => raw.startsWith("bad")).sort();
  assert.deepEqual(await bad(), ["bad 0", "bad 2", "bad 3", "bad 4", "bad 5"]);
  assert.equal((await history.list("b1")).length, 25);
  for (let i = 20; i < 60; i++) await history.add("b1", "layout " + i, "auto");
  assert.deepEqual(await bad(), ["bad 0", "bad 2", "bad 3", "bad 4", "bad 5"]);
  assert.equal((await history.list("b1")).length, 25);
});

test("another window's text that can't be read counts as an unreadable copy", async () => {
  for (const theirs of ["{ worse", '{"cards":[null],"sections":[],"edges":[]}']) {
    const t = opened();
    t.elsewhere(theirs);
    t.move(40);
    await t.clock.advance(1000);
    assert.equal(t.reopened(), withX(40));
    assert.deepEqual(await t.entries(), [["unreadable", theirs]]);
  }
});

test("a trim already under way in another window can't delete a copy this one has just vouched for", async () => {
  const vouch = [
    (H, e) => H.add("b1", e.raw, "other-window"),
    (H, e) => H.add("b1", e.raw, "restore"),
    (H, e) => H.use(e),
  ];
  for (const again of vouch) {
    const { ext, backend, history } = setup(), { del } = backend;
    for (let i = 0; i < 20; i++) await history.add("b1", "layout " + i, "auto");
    const oldest = (await history.list("b1")).at(-1);
    let go, reached;
    const atDelete = new Promise((r) => { reached = r; }), gate = new Promise((r) => { go = r; });
    backend.del = async (id) => { reached(); await gate; return del(id); };
    const trimming = ext.fn.makeHistory(backend).add("b1", "from the other window", "auto");
    await atDelete;
    assert.ok(await again(history, oldest));
    go();
    assert.equal(await trimming, true);
    const kept = (await history.list("b1")).filter((e) => e.raw === oldest.raw);
    assert.equal(kept.length, 1);
  }
});

test("an entry another window dropped while the list was open is put back when it is restored", async () => {
  const t = await full(), oldest = (await t.list()).at(-1);
  t.backend.entries.delete(oldest.id);
  assert.equal(await t.restore(oldest.raw, oldest), true);
  assert.equal((await t.list()).at(-1).raw, oldest.raw);
});

const SECTION = { id: "s1", x: 0, y: 0, w: 900, h: 600 }, LINE = { id: "e1", from: "c1", to: "c2" };
test("an entry with a broken card, section or line changes nothing, and can't be chosen", async () => {
  const ok = JSON.parse(withX(70)), good = { sections: [SECTION], edges: [LINE] };
  const broken = [
    ...[null, 3, {}, { id: "c3" }, { uid: "harbor" }, { note: true }].map((c) => ({ ...ok, ...good, cards: [...ok.cards, c] })),
    ...[null, "s", {}].flatMap((x) => [{ ...ok, sections: [x] }, { ...ok, edges: [x] }]),
  ];
  for (const layout of broken) {
    const raw = JSON.stringify(layout);
    assert.equal(setup().ext.fn.historyRow({ t: 1, raw }).ok, false);
    for (const block of [undefined, unreadable.props]) {
      const t = opened({ block }), before = t.shown();
      assert.equal(await t.restore(raw), false, raw);
      assert.equal(t.shown(), before);
      assert.equal(t.B.store.corrupt, block ? true : undefined);
      assert.equal(t.B.undo.length, 0);
      assert.equal(t.backend.entries.size, 0);
    }
  }
  const note = JSON.stringify({ ...ok, ...good, cards: [...ok.cards, { id: "n1", note: true, text: "", x: 0, y: 0 }] });
  assert.equal(await opened().restore(note), true);
});

test("an entry of another board changes nothing", async () => {
  const t = opened();
  assert.equal(await t.restore(null, { id: "e1", board: "other", t: 1, why: "auto", raw: withX(70) }), false);
  assert.equal(t.shown(), withX(0));
  assert.equal(t.backend.entries.size, 0);
});

// ---- an unreadable board, repaired in another window

test("a repaired layout replaces what was done on the unreadable board, which is recorded first", async () => {
  for (const block of [unreadable.props, unreadable["props, with a good child block"]]) {
    const t = opened({ block });
    t.ext.fn.watchLayout();
    t.B.layout = JSON.parse(withX(3));
    t.ext.fn.scheduleSave();
    await t.clock.advance(1000);
    t.elsewhere(withX(7));
    await t.clock.advance(1000);
    assert.equal(t.shown(), withX(7));
    assert.deepEqual(await t.entries(), [["replaced", withX(3)]]);
    assert.equal(t.roam.writes.length, 0);
    // From here on it is a board like any other.
    assert.equal(t.B.store.corrupt, false);
    assert.equal(t.B.dirty, false);
    t.move(80);
    await t.clock.advance(1000);
    assert.equal(t.reopened(), withX(80));
  }
});

test("a change made on the unreadable board while it is being recorded is recorded too", async () => {
  const t = opened({ block: unreadable.props }), { put } = t.backend;
  t.ext.fn.watchLayout();
  t.B.layout = JSON.parse(withX(3));
  t.backend.put = async (e) => { t.backend.put = put; t.move(4); return put(e); };
  t.elsewhere(withX(7));
  await t.clock.advance(1500);
  assert.equal(t.shown(), withX(7));
  assert.deepEqual(await t.entries(), [["replaced", withX(4)], ["replaced", withX(3)]]);
});

test("a repaired layout waits for a drag to end", async () => {
  const t = opened({ block: unreadable.props });
  t.ext.fn.watchLayout();
  t.B.drag = { mode: "marquee" };
  t.elsewhere(withX(7));
  await t.clock.advance(2000);
  assert.equal(t.shown(), EMPTY);
  t.B.drag = null;
  await t.clock.advance(1000);
  assert.equal(t.shown(), withX(7));
});

test("with history off, work done on an unreadable board isn't replaced, and nothing is saved over the repair", async () => {
  const t = opened({ block: unreadable.props, backend: fails() });
  t.ext.fn.watchLayout();
  t.B.layout = JSON.parse(withX(3));
  t.ext.fn.scheduleSave();
  await t.clock.advance(1000);
  t.elsewhere(withX(7));
  await t.clock.advance(1000);
  assert.equal(t.shown(), withX(3));
  assert.equal(t.B.store.corrupt, true);
  assert.equal(t.roam.writes.length, 0);
  assert.equal(t.reopened(), withX(7));
});

test("text that still can't be read is left alone", async () => {
  const t = opened({ block: unreadable.props });
  t.ext.fn.watchLayout();
  t.elsewhere("{ worse");
  await t.clock.advance(1000);
  assert.equal(t.shown(), EMPTY);
  assert.equal(t.B.store.corrupt, true);
});

test("a layout from another window waits for an undo under way", async () => {
  const t = opened();
  t.ext.fn.watchLayout();
  t.B.undoBusy = true;
  t.elsewhere(withX(7));
  await t.clock.advance(1000);
  assert.equal(t.shown(), withX(0));
  t.B.undoBusy = false;
  await t.clock.advance(1000);
  assert.equal(t.shown(), withX(7));
});

test("an undo that begins while the watch keeps a copy, and changes nothing, doesn't lose the other layout", async () => {
  const t = opened(), { put } = t.backend;
  t.ext.fn.watchLayout();
  t.backend.put = async (e) => { t.backend.put = put; t.B.undoBusy = true; return put(e); };
  t.elsewhere(withX(7));
  await t.clock.advance(1000);
  assert.equal(t.shown(), withX(0));
  t.B.undoBusy = false;
  await t.clock.advance(1000);
  assert.equal(t.shown(), withX(7));
});

// ---- the list and the warning

test("the list says when, and how much is in each layout", () => {
  const { ext } = setup();
  const many = JSON.stringify({ v: 1, cards: Array(57).fill(CARDS[0]), sections: Array(10).fill(SECTION), edges: Array(38).fill(LINE) });
  const one = JSON.stringify({ v: 1, cards: [CARDS[0]], sections: [SECTION], edges: [LINE] });
  const t = new Date(2026, 0, 5, 9, 41).getTime();
  const rows = [["auto", many], ["restore", one], ["unreadable", BAD], ["other-window", BAD]].map(([why, raw]) => ext.fn.historyRow({ t, why, raw }));
  assert.deepEqual(rows.map((r) => r.what), ["57 cards · 10 sections · 38 lines", "1 card · 1 section · 1 line", "Unreadable copy", "Unreadable copy"]);
  assert.deepEqual(rows.map((r) => r.ok), [true, true, false, false]);
  assert.match(rows[0].when, /2026/);
  assert.match(rows[0].when, /41/);
});

test("the unreadable-layout warning stays up, and looking at the history doesn't dismiss it", async () => {
  const t = opened({ block: unreadable.props }), shown = [];
  let looked = 0, removed = 0;
  t.ext.stub({
    toast: (msg, actions = [], opts) => { shown.push({ msg, press: Object.fromEntries(actions), opts }); return { remove: () => { removed++; } }; },
    openHistory: () => { looked++; },
  });
  t.ext.fn.warnUnreadable();
  assert.equal(shown[0].msg, "This board's saved layout can't be read. Nothing will be saved over it; check the block with the board's button.");
  assert.deepEqual(Object.keys(shown[0].press), ["Layout history", "OK"]);
  assert.equal(shown[0].opts.stay, true);
  shown[0].press["Layout history"]();
  assert.equal(looked, 1);
  assert.equal(shown.length, 2);
  shown[1].press.OK();
  assert.equal(shown.length, 2);
  // Once the board can save again the warning is no longer true.
  assert.equal(removed, 0);
  assert.equal(await t.restore(withX(70)), true);
  assert.equal(shown.at(-1).msg, "Layout restored · ⌘Z undoes");
  assert.equal(removed, 1);
});
