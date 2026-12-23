// Saving a board: what goes to layout history first, two windows on one board, quitting mid-save.
import test from "node:test";
import assert from "node:assert/strict";
import { board, fakeClock, fakeRoam, loadExt, memoryBackend } from "./helpers.mjs";

const PROP = "workbench-layout", FENCE = "`".repeat(3), MINUTE = 60e3;
const CARDS = [{ id: "c1", uid: "harbor", x: 0, y: 0, w: 360 }, { id: "c2", uid: "market", x: 500, y: 0, w: 360 }];
const COPIED = "This board was also changed in another window. That version is in Layout history.";
const ASK = "This board was also changed in another window.";
const NOT_SAVING = "This board isn't saving. Your changes are still on screen.";
const LOST = "The last changes to this board weren't saved.";
const never = () => new Promise(() => {});
const hangs = () => ({ all: never, put: never, del: never });
const fails = () => ({ all: async () => { throw new Error("no storage"); }, put: async () => {}, del: async () => {} });
const withX = (x) => JSON.stringify({ v: 1, cards: [{ ...CARDS[0], x }, CARDS[1]], sections: [], edges: [] });

function load(layoutBlock) {
  const roam = fakeRoam({ uid: "page", title: "Board", children: [
    { uid: "layout", string: "{{workbench}}", ...layoutBlock },
    { uid: "harbor", string: "The harbor" },
    { uid: "market", string: "The market" },
  ] });
  const clock = fakeClock(), logs = [];
  const log = (...a) => logs.push(a);
  const document = { removeEventListener() {}, body: { classList: { add() {}, remove() {} } } };
  const ext = loadExt({ roam, globals: { ...clock.globals, document, console: { ...console, warn: log, error: log } } });
  return { roam, clock, logs, ext };
}

// Lets the real openBoard run without a page to draw on, with layout history in `history`.
function openable({ ext }, history = memoryBackend()) {
  const { makeHistory } = ext.fn;
  const nothing = Object.fromEntries(["applyTheme", "applyTextSize", "applyFont", "renderAll", "fit", "offerPlaceAll", "placeFmtBar"].map((n) => [n, () => {}]));
  ext.stub({
    ...nothing, themeIsDark: () => false, defaultFont: () => "sans", makeHistory: () => makeHistory(history),
    buildDom: () => { ext.B.els = { root: { remove() {} } }; },
  });
}

// An open board with a layout saved. `window` is this window, moving the first card and saving.
function setup(history = memoryBackend()) {
  const t = { history, ...load() };
  const { roam, clock, ext } = t;
  board(ext, { cards: CARDS, history });
  ext.B.els.root = { remove() {} };
  t.asked = [];
  ext.stub({
    placeFmtBar() {},
    toast: (msg, actions = [], opts = {}) => {
      ext.toasts.push(msg);
      if (actions.length) t.asked.push({ msg, opts, press: Object.fromEntries(actions) });
    },
  });
  t.opened = roam.block("layout").props[PROP];
  t.move = (x) => { ext.B.layout.cards[0].x = x; ext.fn.scheduleSave(); };
  t.moveAndSave = async (x) => { t.move(x); await clock.advance(500); };
  // Another window saves. The write isn't this extension's, so it isn't counted.
  const { update } = roam.api.data.block;
  t.elsewhere = (raw) => {
    update({ block: { uid: "layout", props: { [PROP]: raw } } });
    roam.writes.pop();
  };
  t.stored = () => roam.block("layout").props[PROP];
  t.entries = async () => (await ext.fn.makeHistory(history).list("layout")).map((e) => [e.why, e.raw]);
  t.quit = () => ext.fn.saveOnLeave();
  // From here on a write shows in Roam, and settles, only after `ms`; with none, when land() is
  // called on it. t.sent lists the layouts in the order they were sent.
  t.sent = [];
  t.held = [];
  t.slow = (ms) => {
    roam.api.data.block.update = (a) => {
      t.sent.push(a.block.props[PROP]);
      return new Promise((ok, no) => {
        const land = () => update(a).then(ok, no);
        ms == null ? t.held.push({ land, fail: () => no(new Error("refused")) }) : clock.globals.setTimeout(land, ms);
      });
    };
  };
  // From here on a write shows in Roam after `ms`, but its promise never settles.
  t.silent = (ms) => {
    roam.api.data.block.update = (a) => {
      t.sent.push(a.block.props[PROP]);
      clock.globals.setTimeout(() => update(a), ms);
      return never();
    };
  };
  t.normal = () => { roam.api.data.block.update = update; };
  t.refuse = () => { roam.api.data.block.update = async () => { throw new Error("offline"); }; };
  t.notices = []; // what is said with no board open; gone again once removed
  ext.stub({ notice: (msg) => {
    t.notices.push(msg);
    return { remove: () => { t.notices.splice(t.notices.indexOf(msg), 1); } };
  } });
  return t;
}
const written = (roam) => roam.writes.filter(([m]) => m === "data.block.update").map(([, a]) => a.block.props[PROP]);

// ---- when a layout is recorded

test("opening and closing an unchanged board writes nothing and records nothing", async () => {
  const history = memoryBackend();
  const t = load({ props: { [PROP]: withX(0) } });
  openable(t, history);
  await t.ext.fn.openBoard("page", "Board");
  assert.equal(t.ext.B.layout.cards.length, 2);
  await t.clock.advance(5000);
  await t.ext.fn.closeBoard();
  assert.equal(t.ext.B, null);
  assert.equal(t.roam.writes.length, 0);
  assert.equal(history.entries.size, 0);
});

test("the first change records the layout as it was at open", async () => {
  const t = setup();
  await t.moveAndSave(40);
  assert.deepEqual(await t.entries(), [["auto", t.opened]]);
  assert.deepEqual(written(t.roam), [withX(40)]);
});

test("later changes record a layout at most every 10 minutes", async () => {
  const t = setup();
  await t.moveAndSave(40);
  await t.clock.advance(9 * MINUTE);
  await t.moveAndSave(80);
  assert.equal((await t.entries()).length, 1);
  await t.clock.advance(2 * MINUTE);
  await t.moveAndSave(120);
  assert.deepEqual(await t.entries(), [["auto", withX(80)], ["auto", t.opened]]);
  assert.equal(t.stored(), withX(120));
});

test("a board's first ever save has nothing to record", async () => {
  const history = memoryBackend(), { roam, ext } = load();
  const store = ext.fn.makeStore("layout");
  await ext.fn.saveBoard({ layoutUid: "layout", store, history: ext.fn.makeHistory(history), layout: { v: 1, cards: [], sections: [], edges: [] } });
  assert.equal(roam.writes.length, 1);
  assert.equal(history.entries.size, 0);
});

test("a layout kept in a child block is recorded and checked too", async () => {
  const inFence = (raw) => FENCE + "json\n" + raw + "\n" + FENCE;
  const history = memoryBackend(), { roam, ext } = load({ children: [{ uid: "json", string: inFence(withX(0)) }] });
  const store = ext.fn.makeStore("layout");
  const b = { layoutUid: "layout", store, history: ext.fn.makeHistory(history), layout: store.read() };
  b.layout.cards[0].x = 40;
  await ext.fn.saveBoard(b);
  assert.equal(roam.block("json").string, inFence(withX(40)));
  roam.api.data.block.update({ block: { uid: "json", string: inFence(withX(7)) } });
  b.layout.cards[0].x = 80;
  await ext.fn.saveBoard(b);
  assert.deepEqual((await b.history.list("layout")).map((e) => [e.why, e.raw]), [["other-window", withX(7)], ["auto", withX(0)]]);
  assert.equal(roam.block("json").string, inFence(withX(80)));
});

// ---- two windows

test("another window's layout is recorded word for word before it is replaced", async () => {
  const t = setup(), theirs = ' {"cards":[],"sections":[],"edges":[],"v":1,"note":"é"} ';
  t.elsewhere(theirs);
  const put = t.history.put;
  t.history.put = async (e) => { assert.equal(t.stored(), theirs); return put(e); };
  await t.moveAndSave(40);
  assert.deepEqual(await t.entries(), [["other-window", theirs]]);
  assert.equal(t.stored(), withX(40));
  assert.deepEqual(t.ext.toasts, [COPIED]);
});

test("a layout that arrives while another is being recorded is recorded as well", async () => {
  const t = setup(), put = t.history.put;
  t.history.put = async (e) => { t.history.put = put; await put(e); t.elsewhere(withX(8)); };
  t.elsewhere(withX(7));
  await t.moveAndSave(40);
  assert.deepEqual(await t.entries(), [["other-window", withX(8)], ["other-window", withX(7)]]);
  assert.equal(t.stored(), withX(40));
});

test("with history off nothing is saved until Keep mine", async () => {
  const t = setup(fails());
  t.elsewhere(withX(7));
  await t.moveAndSave(40);
  await t.moveAndSave(50);
  assert.equal(t.roam.writes.length, 0);
  assert.equal(t.asked.length, 1);
  assert.equal(t.asked[0].msg, ASK);
  assert.deepEqual(Object.keys(t.asked[0].press), ["Keep mine", "Use theirs"]);
  assert.equal(t.asked[0].opts.stay, true);
  await t.asked[0].press["Keep mine"]();
  assert.deepEqual(written(t.roam), [withX(50)]);
  await t.moveAndSave(60);
  assert.equal(t.stored(), withX(60));
  assert.equal(t.asked.length, 1);
});

test("with history off, Use theirs loads the stored layout", async () => {
  const t = setup(fails());
  t.elsewhere(withX(7));
  t.ext.B.undo.push({ layout: t.opened, ops: null });
  await t.moveAndSave(40);
  t.move(45); // still waiting to be saved when the choice is made
  await t.asked[0].press["Use theirs"]();
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(7));
  assert.equal(t.ext.B.undo.length, 0);
  assert.equal(t.roam.writes.length, 0);
  await t.moveAndSave(50);
  assert.equal(t.stored(), withX(50));
});

test("Use theirs keeps asking if their layout can't be read", async () => {
  const t = setup(fails());
  t.elsewhere('{"v":1,"cards":[');
  await t.moveAndSave(40);
  await t.asked[0].press["Use theirs"]();
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.equal(t.asked.length, 2);
  await t.moveAndSave(50);
  assert.equal(t.roam.writes.length, 0);
});

test("closing with no choice made leaves the stored version", async () => {
  const t = setup(fails());
  t.elsewhere(withX(7));
  await t.moveAndSave(40);
  await t.ext.fn.closeBoard();
  assert.equal(t.roam.writes.length, 0);
  assert.equal(t.stored(), withX(7));
});

test("a repaired layout replacing an unreadable one's empty stand-in records nothing", async () => {
  const history = memoryBackend(), t = setup(history), { ext } = t;
  t.elsewhere('{"v":1,"cards":[');
  ext.B.store = ext.fn.makeStore("layout");
  assert.equal(ext.B.store.read(), null);
  ext.B.layout = { v: 1, cards: [], sections: [], edges: [] };
  ext.fn.watchLayout();
  t.elsewhere(withX(7));
  await t.clock.advance(1000);
  assert.equal(ext.fn.snap(), withX(7));
  assert.equal(ext.B.store.corrupt, false); // there is nothing unreadable left to protect
  assert.equal(history.entries.size, 0);
});

test("taking another window's layout records this window's", async () => {
  const t = setup();
  t.ext.fn.watchLayout();
  t.elsewhere(withX(7));
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(7));
  assert.deepEqual(await t.entries(), [["replaced", t.opened]]);
  assert.deepEqual(t.ext.toasts, ["Board updated from another window"]);
});

test("a change made while this window's layout is being recorded isn't replaced", async () => {
  const t = setup(), put = t.history.put;
  t.ext.fn.watchLayout();
  t.history.put = async (e) => { t.history.put = put; t.move(40); return put(e); };
  t.elsewhere(withX(7));
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.equal(t.stored(), withX(40));
  assert.deepEqual((await t.entries())[0], ["other-window", withX(7)]);
});

test("the watch doesn't settle the question for you", async () => {
  const t = setup(fails());
  t.ext.fn.watchLayout();
  t.elsewhere(withX(7));
  t.move(40);
  await t.clock.advance(1000);
  assert.equal(t.asked.length, 1);
  t.elsewhere(withX(8));
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(40));
});

// ---- order, failure, quitting

test("overlapping saves write in order, the last one last", async () => {
  const t = setup(), { update } = t.roam.api.data.block;
  // Roam takes longer over the first write than the second.
  let wait = 300;
  t.roam.api.data.block.update = async (a) => {
    const ms = wait;
    wait = 0;
    await new Promise((r) => t.clock.globals.setTimeout(r, ms));
    return update(a);
  };
  t.ext.B.layout.cards[0].x = 40;
  const first = t.ext.fn.saveBoard(t.ext.B);
  await t.clock.advance(10);
  t.ext.B.layout.cards[0].x = 80;
  const second = t.ext.fn.saveBoard(t.ext.B);
  await t.clock.advance(1000);
  await Promise.all([first, second]);
  assert.deepEqual(written(t.roam), [withX(40), withX(80)]);
  assert.deepEqual(t.ext.toasts, []);
});

test("a write that fails isn't taken as saved, and the next save tries again", async () => {
  const t = setup(), { update } = t.roam.api.data.block;
  t.roam.api.data.block.update = async () => { throw new Error("offline"); };
  await t.moveAndSave(40);
  assert.equal(t.ext.B.store.last, t.opened);
  assert.equal(t.ext.B.dirty, true);
  assert.deepEqual(t.roam.block("layout").children, []); // no second copy where a reopened board won't look
  assert.equal(t.logs.length, 1);
  t.roam.api.data.block.update = update;
  await t.ext.fn.closeBoard(); // no further change: closing is enough
  assert.equal(t.stored(), withX(40));
  assert.deepEqual(t.ext.toasts, [NOT_SAVING]);
  assert.deepEqual(t.notices, []);
});

test("quitting right after a change saves it before the page is gone, even if history never answers", () => {
  const t = setup(hangs());
  t.move(40);
  t.quit();
  assert.deepEqual(written(t.roam), [withX(40)]);
});

test("quitting while a save waits for history writes the newest layout, and the waiting save leaves it alone", async () => {
  const t = setup(hangs());
  await t.moveAndSave(40);
  assert.equal(t.roam.writes.length, 0);
  t.move(80);
  t.quit();
  assert.deepEqual(written(t.roam), [withX(80)]);
  await t.clock.advance(10e3); // the page came back after all
  assert.deepEqual(written(t.roam), [withX(80)]);
  assert.equal(t.asked.length, 0);
});

for (const [how, leave] of [["quitting", (t) => t.quit()], ["closing", (t) => t.ext.fn.closeBoard()]])
  test(`${how} right after an arrow-key nudge saves it`, async () => {
    const t = setup();
    t.ext.stub({ growSectionsFor() {} });
    t.ext.B.sel.add("c1");
    t.ext.fn.nudge("ArrowRight", 10);
    await leave(t);
    assert.deepEqual(written(t.roam), [withX(10)]);
  });

test("quitting just after closing still saves", async () => {
  const t = setup(hangs());
  t.move(40);
  t.ext.fn.closeBoard();
  assert.equal(t.ext.B, null);
  await t.clock.advance(10);
  assert.equal(t.roam.writes.length, 0);
  t.quit();
  assert.deepEqual(written(t.roam), [withX(40)]);
});

test("closing doesn't wait for history that never answers, and the save still lands", async () => {
  const t = setup(hangs());
  t.move(40);
  const closed = t.ext.fn.closeBoard();
  assert.equal(t.ext.B, null);
  await t.clock.advance(5000);
  await closed;
  assert.deepEqual(written(t.roam), [withX(40)]);
});

test("quitting over another window's layout records it, or with history off writes nothing", async () => {
  const on = setup();
  on.elsewhere(withX(7));
  on.move(40);
  on.quit();
  assert.deepEqual(written(on.roam), [withX(40)]);
  await on.clock.advance(0);
  assert.deepEqual(await on.entries(), [["other-window", withX(7)]]);

  const off = setup();
  off.ext.B.history.ok = false;
  off.elsewhere(withX(7));
  off.move(40);
  off.quit();
  assert.equal(off.roam.writes.length, 0);
});

test("quitting an unchanged board writes nothing", () => {
  const t = setup();
  t.quit();
  assert.equal(t.roam.writes.length, 0);
});

test("a board opened again waits for its last save", async () => {
  const t = setup(hangs()), drawn = [];
  t.move(40);
  t.ext.fn.closeBoard();
  openable(t);
  t.ext.stub({ buildDom: () => { drawn.push(t.ext.B); t.ext.B.els = { root: { remove() {} } }; } });
  const again = [t.ext.fn.openBoard("page", "Board"), t.ext.fn.openBoard("page", "Board")]; // a double click
  await t.clock.advance(5000);
  await Promise.all(again);
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.equal(drawn.length, 1);
});

// ---- Roam slow, or not answering

test("with slow writes, the watch never takes this window's own save for another's", async () => {
  const t = setup();
  t.ext.fn.watchLayout();
  t.ext.B.undo.push({ layout: t.opened, ops: null });
  t.slow(400);
  for (let i = 1; i <= 8; i++) {
    t.move(i * 10);
    await t.clock.advance(500);
    assert.equal(t.ext.fn.snap(), withX(i * 10));
  }
  await t.clock.advance(3000);
  assert.equal(t.ext.fn.snap(), withX(80));
  assert.equal(t.stored(), withX(80));
  assert.equal(t.ext.B.undo.length, 1);
  assert.deepEqual(t.ext.toasts, []);
  assert.deepEqual(await t.entries(), [["auto", t.opened]]);
});

for (const settles of [2000, Infinity])
  test(`another window's change right behind a slow save is taken, ${settles === 2000 ? "though the save settles later" : "though the save never settles"}`, async () => {
    const t = setup(), { update } = t.roam.api.data.block, later = t.clock.globals.setTimeout;
    t.ext.fn.watchLayout();
    t.roam.api.data.block.update = (a) => {
      later(() => update(a), 310);
      later(() => t.elsewhere(withX(7)), 315);
      return new Promise((ok) => { if (settles < Infinity) later(ok, settles); });
    };
    await t.moveAndSave(40);
    assert.equal(t.stored(), t.opened);
    await t.clock.advance(10e3);
    assert.equal(t.ext.fn.snap(), withX(7));
    assert.equal(t.stored(), withX(7));
    assert.deepEqual((await t.entries())[0], ["replaced", withX(40)]);
    assert.deepEqual(t.ext.toasts, ["Board updated from another window"]);
  });

test("a write that settles before Roam shows it isn't mistaken for another window's change", async () => {
  const t = setup(), { update } = t.roam.api.data.block;
  t.ext.fn.watchLayout();
  t.roam.api.data.block.update = async (a) => { t.clock.globals.setTimeout(() => update(a), 16); };
  for (const x of [40, 50, 60]) await t.moveAndSave(x);
  await t.clock.advance(1000);
  assert.equal(t.stored(), withX(60));
  assert.deepEqual(t.ext.toasts, []);
  assert.deepEqual(await t.entries(), [["auto", t.opened]]);
});

test("a board's first save stays in props when Roam shows it a moment after the write settles", async () => {
  const { roam, clock, ext } = load(), { update } = roam.api.data.block;
  roam.api.data.block.update = async (a) => { clock.globals.setTimeout(() => update(a), 16); };
  const store = ext.fn.makeStore("layout");
  assert.equal(store.read(), null);
  const done = ext.fn.saveBoard({ layoutUid: "layout", store, history: ext.fn.makeHistory(memoryBackend()), layout: JSON.parse(withX(1)) });
  await clock.advance(1000);
  await done;
  assert.equal(roam.block("layout").props[PROP], withX(1));
  assert.deepEqual(roam.block("layout").children, []);
});

for (const [state, history] of [["on", memoryBackend], ["off", fails]])
  test(`quitting during a slow write sends the newest layout, with history ${state}`, async () => {
    const t = setup(history());
    if (state === "off") t.ext.B.history.ok = false;
    t.slow(400);
    t.move(40);
    await t.clock.advance(460);
    t.move(50);
    t.quit();
    assert.deepEqual(t.sent, [withX(40), withX(50)]);
    await t.clock.advance(3000);
    assert.equal(t.stored(), withX(50));
    assert.equal(t.asked.length, 0);
    assert.deepEqual(await t.entries(), state === "on" ? [["auto", t.opened]] : []);
  });

test("quitting during a slow write after going back to the old layout still sends it", async () => {
  const t = setup();
  t.slow(400);
  t.move(40);
  await t.clock.advance(460);
  t.move(0);
  t.quit();
  await t.clock.advance(1000);
  assert.equal(t.stored(), withX(0));
});

test("if the page survives a quit that wrote over another window's layout, the board keeps its own", async () => {
  const t = setup();
  t.elsewhere(withX(7));
  t.slow(600);
  t.move(40);
  t.quit();
  t.ext.fn.watchLayout();
  t.elsewhere(withX(7) + " "); // something for the watch to notice before our write lands
  t.elsewhere(withX(7));
  await t.clock.advance(3000);
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.equal(t.stored(), withX(40));
  assert.deepEqual(await t.entries(), [["other-window", withX(7)]]);
});

test("an idle window taking 30 layouts from another doesn't push out its own history", async () => {
  const t = setup();
  t.ext.fn.watchLayout();
  await t.moveAndSave(40);
  await t.clock.advance(1000);
  for (let i = 1; i <= 30; i++) {
    t.elsewhere(withX(1000 + i));
    await t.clock.advance(1000);
  }
  assert.equal(t.ext.fn.snap(), withX(1030));
  assert.deepEqual(await t.entries(), [["replaced", withX(40)], ["auto", t.opened]]);
  await t.moveAndSave(60); // changed here again, so worth a copy
  t.elsewhere(withX(2000));
  await t.clock.advance(1000);
  assert.deepEqual((await t.entries())[0], ["replaced", withX(60)]);
});

test("a write that never settles is reported after 5 seconds and doesn't hold up the next", async () => {
  const t = setup();
  t.slow();
  await t.moveAndSave(40);
  await t.clock.advance(4800);
  assert.deepEqual(t.ext.toasts, []);
  await t.clock.advance(200);
  assert.deepEqual(t.ext.toasts, [NOT_SAVING]);
  assert.equal(t.ext.B.dirty, true);
  t.normal();
  await t.moveAndSave(50);
  assert.equal(t.stored(), withX(50));
  assert.equal(t.ext.B.dirty, false);
  assert.deepEqual(t.ext.toasts, [NOT_SAVING]);
  assert.deepEqual(await t.entries(), [["auto", t.opened]]);
});

test("a late write that lands after a newer one doesn't stay last", async () => {
  const t = setup();
  t.ext.fn.watchLayout();
  t.slow();
  await t.moveAndSave(40);
  await t.clock.advance(5000);
  t.normal();
  await t.moveAndSave(50);
  t.held[0].land();
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(50));
  assert.equal(t.stored(), withX(50));
  assert.deepEqual(t.ext.toasts, [NOT_SAVING]);
  assert.deepEqual((await t.entries()).filter(([why]) => why !== "auto"), []);
});

test("a late write that lands once the board has been closed and opened again doesn't stay last", async () => {
  const t = setup();
  t.slow();
  await t.moveAndSave(40);
  await t.clock.advance(5000);
  t.normal();
  await t.moveAndSave(50);
  await t.ext.fn.closeBoard();
  openable(t);
  await t.ext.fn.openBoard("page", "Board");
  t.ext.B.layout.cards[0].x = 60;
  t.ext.fn.scheduleSave();
  await t.clock.advance(1000);
  t.held[0].land();
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(60));
  assert.equal(t.stored(), withX(60));
});

test("another window's change that our own save is about to land on isn't shown and taken away again", async () => {
  const t = setup();
  t.ext.fn.watchLayout();
  t.slow(600);
  await t.moveAndSave(40);
  t.elsewhere(withX(7));
  await t.clock.advance(3000);
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.equal(t.stored(), withX(40));
  assert.deepEqual(t.ext.toasts, []);
});

test("after Use theirs, a layout equal to a refused write of ours is theirs too", async () => {
  const t = setup(fails());
  t.ext.fn.watchLayout();
  t.refuse();
  await t.moveAndSave(40);
  t.normal();
  t.elsewhere(withX(7));
  await t.moveAndSave(50);
  t.asked[0].press["Use theirs"]();
  assert.equal(t.ext.fn.snap(), withX(7));
  t.elsewhere(withX(40));
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(40));
});

test("a new board whose first save is never confirmed still follows another window", async () => {
  const t = load();
  openable(t);
  t.ext.stub({ toast() {} });
  await t.ext.fn.openBoard("page", "Board");
  const { update } = t.roam.api.data.block;
  t.roam.api.data.block.update = (a) => { update(a); return never(); };
  t.ext.B.layout = JSON.parse(withX(40));
  t.ext.fn.scheduleSave();
  await t.clock.advance(1000);
  update({ block: { uid: "layout", props: { [PROP]: withX(7) } } });
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(7));
});

test("another window's layout that equals an old write of ours is still theirs", async () => {
  const t = setup();
  t.ext.fn.watchLayout();
  t.slow(); // never settles
  await t.moveAndSave(40);
  await t.clock.advance(5000);
  t.normal();
  await t.moveAndSave(50);
  t.elsewhere(withX(40));
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.equal(t.stored(), withX(40));
  assert.deepEqual((await t.entries())[0], ["replaced", withX(50)]);
});

test("a board opened again while a quit's write is on its way waits for it", async () => {
  const t = setup();
  t.slow(400);
  t.move(40);
  t.quit(); // the page survives
  t.ext.fn.closeBoard();
  openable(t);
  const again = t.ext.fn.openBoard("page", "Board");
  await t.clock.advance(1000);
  await again;
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.equal(t.stored(), withX(40));
  assert.deepEqual(t.ext.toasts, []);
});

test("an earlier save finishing after closing doesn't hide that the last one failed", async () => {
  const t = setup();
  t.slow();
  await t.moveAndSave(40);
  t.move(50);
  t.ext.fn.closeBoard();
  t.refuse(); // the save made on closing, still waiting for the first
  t.held[0].land();
  await t.clock.advance(1000);
  assert.equal(t.stored(), withX(40));
  assert.deepEqual(t.notices, [LOST]);
  t.normal();
  t.quit();
  assert.equal(t.stored(), withX(50));
});

test("a late write that lands on a closed board's newer work, and can't be put right, is reported", async () => {
  const t = setup();
  t.slow();
  await t.moveAndSave(40);
  await t.clock.advance(5000);
  t.normal();
  await t.moveAndSave(50);
  await t.ext.fn.closeBoard();
  t.refuse();
  t.held[0].land();
  await t.clock.advance(1000);
  assert.equal(t.stored(), withX(40));
  assert.deepEqual(t.notices, [LOST]);
  t.normal();
  openable(t);
  await t.ext.fn.openBoard("page", "Board");
  await t.clock.advance(1000);
  assert.equal(t.stored(), withX(50));
  assert.deepEqual(t.notices, []);
});

test("writes that hang don't pile up", async () => {
  const t = setup();
  t.slow();
  for (let i = 1; i <= 300; i++) await t.moveAndSave(i);
  await t.clock.advance(400e3);
  const { writes } = t.ext.B.store;
  assert.ok((writes.length ?? writes.size) <= 10);
  t.normal();
  await t.moveAndSave(500);
  assert.equal(t.stored(), withX(500));
  assert.equal(writes.length ?? writes.size, 0);
});

// ---- closed with work unsaved, while another window goes on

test("quitting leaves alone what another window saved after this board closed unsaved", async () => {
  const t = setup();
  t.refuse();
  t.move(40);
  await t.ext.fn.closeBoard();
  t.normal();
  await t.clock.advance(180 * MINUTE);
  t.elsewhere(withX(777));
  t.quit();
  assert.equal(t.stored(), withX(777));
  await t.clock.advance(1000);
  assert.equal(t.stored(), withX(777));
});

for (const [when, ms] of [["at once", 16], ["after 7 seconds", 7000]]) {
  test(`a save Roam shows ${when} but never confirms counts as saved, with the board open`, async () => {
    const t = setup();
    t.ext.fn.watchLayout();
    t.silent(ms);
    await t.moveAndSave(40);
    await t.clock.advance(10e3);
    assert.equal(t.ext.B.dirty, false);
    assert.deepEqual(t.ext.toasts, ms > 5000 ? [NOT_SAVING] : []);
    t.elsewhere(withX(777));
    await t.clock.advance(1000);
    assert.equal(t.ext.fn.snap(), withX(777));
    t.quit();
    await t.clock.advance(10e3);
    assert.equal(t.stored(), withX(777));
    assert.deepEqual(t.sent, [withX(40)]);
  });

  test(`a save Roam shows ${when} but never confirms counts as saved, with the board closed`, async () => {
    const t = setup(), { removePullWatch } = t.roam.api.data;
    let unwatched = 0;
    t.roam.api.data.removePullWatch = (...a) => { unwatched++; return removePullWatch(...a); };
    t.ext.fn.watchLayout();
    t.silent(ms);
    t.move(40);
    t.ext.fn.closeBoard();
    await t.clock.advance(6000);
    assert.deepEqual(t.notices, ms > 5000 ? [LOST] : []);
    await t.clock.advance(4000);
    assert.deepEqual(t.notices, []);
    assert.ok(unwatched); // nothing left to wait for
    t.elsewhere(withX(777));
    t.quit();
    openable(t);
    await t.ext.fn.openBoard("page", "Board");
    await t.clock.advance(10e3);
    assert.equal(t.ext.fn.snap(), withX(777));
    assert.equal(t.stored(), withX(777));
    assert.deepEqual(t.sent, [withX(40)]);
  });
}

test("another window going back to an old layout is still another window's change", async () => {
  const t = setup();
  t.ext.fn.watchLayout();
  t.slow(); // the first write replaces t.opened, and never settles
  await t.moveAndSave(40);
  await t.clock.advance(5000);
  t.normal();
  await t.moveAndSave(50);
  t.elsewhere(t.opened);
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), t.opened);
  assert.equal(t.stored(), t.opened);
  assert.deepEqual((await t.entries())[0], ["replaced", withX(50)]);
});

test("a late write that lands with nothing newer counts as saved", async () => {
  const t = setup();
  t.slow();
  await t.moveAndSave(40);
  await t.clock.advance(5000);
  t.held[0].land();
  await t.clock.advance(100);
  assert.equal(t.ext.B.dirty, false);
  assert.deepEqual(t.sent, [withX(40)]);
});

test("a board opened again while its save hangs shows the unsaved work, not Roam's older layout", async () => {
  const t = setup();
  t.slow();
  t.move(40);
  t.ext.fn.closeBoard();
  openable(t);
  const again = t.ext.fn.openBoard("page", "Board");
  await t.clock.advance(4900);
  assert.equal(t.ext.B, null);
  await t.clock.advance(200);
  await again;
  assert.equal(t.ext.fn.snap(), withX(40));
  assert.deepEqual(t.notices, []);
  t.normal();
  t.ext.B.layout.cards[0].x = 50;
  t.ext.fn.scheduleSave();
  await t.clock.advance(1000);
  assert.equal(t.stored(), withX(50));
  t.held[0].land(); // the first session's write, at last
  await t.clock.advance(1000);
  assert.equal(t.ext.fn.snap(), withX(50));
  assert.equal(t.stored(), withX(50));
});

test("a board opened again saves its unsaved work without another change", async () => {
  const t = setup();
  t.refuse();
  t.move(40);
  await t.ext.fn.closeBoard();
  t.normal();
  openable(t);
  await t.ext.fn.openBoard("page", "Board");
  assert.equal(t.ext.fn.snap(), withX(40));
  await t.clock.advance(1000);
  assert.equal(t.stored(), withX(40));
});

test("failed saves are reported once per run of failures", async () => {
  const t = setup();
  t.refuse();
  await t.moveAndSave(40);
  await t.moveAndSave(50);
  assert.deepEqual(t.ext.toasts, [NOT_SAVING]);
  t.normal();
  await t.moveAndSave(60);
  assert.equal(t.stored(), withX(60));
  t.refuse();
  await t.moveAndSave(70);
  assert.deepEqual(t.ext.toasts, [NOT_SAVING, NOT_SAVING]);
});

test("a save that fails on closing says so with no board open, and quitting tries once more", async () => {
  const t = setup();
  t.refuse();
  t.move(40);
  await t.ext.fn.closeBoard();
  assert.deepEqual(t.notices, [LOST]);
  t.normal();
  t.quit();
  assert.equal(t.stored(), withX(40));
});

test("the notice goes away if the closing save lands after all", async () => {
  const t = setup();
  t.slow();
  t.move(40);
  t.ext.fn.closeBoard();
  await t.clock.advance(5100);
  assert.deepEqual(t.notices, [LOST]);
  t.held[0].land();
  await t.clock.advance(100);
  assert.deepEqual(t.notices, []);
});

test("closing on a conflict nobody was asked about says the changes weren't saved", async () => {
  const t = setup(fails());
  t.elsewhere(withX(7));
  t.move(40);
  await t.ext.fn.closeBoard();
  assert.equal(t.stored(), withX(7));
  assert.deepEqual(t.notices, [LOST]);
  openable(t);
  await t.ext.fn.openBoard("page", "Board");
  assert.equal(t.ext.fn.snap(), withX(7));
  assert.deepEqual(t.notices, []);
});

test("quitting while typing in a note saves the text, and leaving the note later can still be undone", async () => {
  const t = setup(), { ext } = t, ta = { value: "half a thought  \n" };
  ext.stub({ refreshAllContent() {} });
  ext.B.layout.cards.push({ id: "n1", note: true, x: 0, y: 300, w: 240, text: "half" });
  await t.moveAndSave(0);
  const host = { innerHTML: "" };
  ext.B.cardEls.set("n1", { querySelector: (q) => (q === ".wb-note-ta" ? ta : host), classList: { remove() {} } });
  ext.B.editing = "n1";
  ext.B.noteBefore = ext.fn.snap();
  t.quit();
  assert.equal(JSON.parse(t.stored()).cards[2].text, "half a thought");
  const writes = t.roam.writes.length;
  t.quit(); // nothing typed since
  assert.equal(t.roam.writes.length, writes);
  ext.fn.exitEdit(); // the page came back
  assert.equal(ext.B.undo.length, 1);
  assert.equal(JSON.parse(ext.B.undo[0].layout).cards[2].text, "half");
});

test("an unreadable layout is never saved over, and nothing is recorded", async () => {
  const history = memoryBackend(), bad = '{"v":1,"cards":[';
  for (const block of [{ props: { [PROP]: bad } }, { children: [{ uid: "json", string: FENCE + "json\n" + bad + "\n" + FENCE }] }]) {
    const { roam, ext } = load(block), store = ext.fn.makeStore("layout");
    assert.equal(store.read(), null);
    assert.equal(store.bad, bad);
    const b = { layoutUid: "layout", store, history: ext.fn.makeHistory(history), layout: { v: 1, cards: CARDS, sections: [], edges: [] } };
    await ext.fn.saveBoard(b);
    await ext.fn.saveBoard(b, { leaving: true });
    assert.equal(store.corrupt, true);
    assert.equal(roam.writes.length, 0);
    assert.equal(history.entries.size, 0);
  }
});
