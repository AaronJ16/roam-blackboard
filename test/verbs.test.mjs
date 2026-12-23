// Every verb that waits for Roam, with its board closed partway, another opened partway, or Roam
// refusing partway: nothing is left half done, nothing lands on the wrong board, and it says so.
import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { fakeRoam, loadExt, memoryBackend, until } from "./helpers.mjs";

const PROP = "workbench-layout";
const layoutOf = (cards, more = {}) => ({ [PROP]: JSON.stringify({ v: 1, cards, sections: [], edges: [], ...more }) });
const PAGES = () => [
  { uid: "town", title: "Town", children: [
    { uid: "townWb", string: "{{workbench}}", props: layoutOf([
      { id: "c1", uid: "harbor", x: 0, y: 0, w: 360, h: 200 },
      { id: "c2", uid: "market", x: 500, y: 0, w: 360, h: 200 },
      { id: "c3", uid: "lamp-0001", x: 1000, y: 0, w: 360, h: 100 },
      { id: "n1", note: true, text: "Rowing\n1. Oars\n2. Rope", x: 0, y: 600, w: 260, h: 80 },
    ], { edges: [{ id: "e1", from: "c1", to: "c2", arrow: true }] }) },
    { uid: "harbor", string: "The harbor", children: [
      { uid: "tide", string: "High tide", children: [{ uid: "gulls", string: "Gulls" }] },
      { uid: "ropes", string: "Ropes" },
    ] },
    { uid: "market", string: "The market", children: [{ uid: "bread", string: "Bread" }, { uid: "fish", string: "Fish" }, { uid: "plums", string: "Plums" }] },
    { uid: "lamp-0001", string: "A lamp by the harbor gate" },
    { uid: "bench", string: "A bench" },
  ] },
  { uid: "port", title: "Port", children: [
    { uid: "portWb", string: "{{workbench}}", props: layoutOf([{ id: "k1", uid: "keel", x: 40, y: 40, w: 360, h: 100 }]) },
    { uid: "keel", string: "Keel" },
  ] },
];

// Every block under a page. Layouts are left out: they are looked at by themselves.
function blocks(roam, uid, out = {}) {
  const { string, heading, parent, order, children } = roam.block(uid);
  out[uid] = { string, heading, parent, order, children };
  for (const k of children) blocks(roam, k, out);
  return out;
}

// The Town board open, by the real openBoard. `t.at(n, fn)` runs `fn` when Roam has taken the nth
// block write from now, before that write settles; `t.refuse(n)` turns the nth down.
async function start() {
  const roam = fakeRoam(PAGES()), history = memoryBackend();
  const body = { tagName: "BODY", classList: { add() {}, remove() {} } };
  const document = {
    body, activeElement: body, removeEventListener() {}, querySelector: () => null,
    execCommand(cmd, ui, text) {
      const ta = document.activeElement, at = ta.selectionStart + text.length;
      ta.value = ta.value.slice(0, ta.selectionStart) + text + ta.value.slice(ta.selectionEnd);
      ta.setSelectionRange(at, at);
      return true;
    },
  };
  const ext = loadExt({ roam, globals: { document, console: { ...console, warn() {}, error() {} } } });
  const { makeHistory } = ext.fn, t = { roam, ext, document, history, toasts: [], notices: [] };
  const nothing = {};
  for (const n of ["applyTheme", "applyTextSize", "applyFont", "applyView", "renderAll", "renderSelTools", "refreshSelClasses", "fit", "offerPlaceAll", "placeFmtBar"]) nothing[n] = () => {};
  ext.stub({
    ...nothing, themeIsDark: () => false, defaultFont: () => "sans", makeHistory: () => makeHistory(history),
    enterEdit() {},
    toast: (msg) => { t.toasts.push([ext.B.pageUid, msg]); },
    notice: (msg) => { t.notices.push(msg); return { remove() {} }; },
    buildDom: () => {
      const rect = { left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 };
      ext.B.els = { root: { contains: () => false, remove() {} }, viewport: { getBoundingClientRect: () => rect }, seltools: {} };
    },
  });
  await ext.fn.openBoard("town", "Town");
  const { block } = roam.api.data;
  let n = 0, on = {}, no = null, lie = null, hang = null;
  t.count = () => n;
  t.at = (k, fn) => { on = { [n + k]: fn }; };
  t.refuse = (k) => { no = n + k; };
  t.lie = (k) => { lie = n + k; }; // Roam does it, and reports an error
  t.hang = (k) => { hang = n + k; }; // Roam neither does it nor answers, until t.land() or t.fail()
  for (const name of ["create", "update", "move", "delete"]) {
    const real = block[name];
    block[name] = async (a) => {
      if (a.block.props) return real(a); // the board's own save
      const k = ++n;
      if (k === no) throw new Error("not accepted");
      if (k === hang) await new Promise((ok, fail) => { t.land = ok; t.fail = () => fail(new Error("not accepted")); });
      await real(a);
      if (k === lie) throw new Error("reported as not accepted");
      if (on[k]) await on[k]();
    };
  }
  t.stored = (uid) => JSON.parse(roam.block(uid).props[PROP]);
  t.settle = async () => { await wait(230); };
  return t;
}

// A card open in Roam's editor with some of its text selected.
function editing(t, cardId, uid, from, to) {
  const ta = {
    id: "block-input-wb-" + uid, tagName: "TEXTAREA", value: t.roam.block(uid).string, selectionStart: from, selectionEnd: to,
    classList: { contains: () => false },
    closest: (sel) => (sel === ".wb-card" ? { dataset: { id: cardId } } : null),
    setSelectionRange(a, b) { ta.selectionStart = a; ta.selectionEnd = b; },
    blur() {
      if (t.document.activeElement === ta) t.document.activeElement = t.document.body;
      if (t.roam.block(uid).string !== ta.value) t.roam.api.data.block.update({ block: { uid, string: ta.value } });
    },
  };
  t.ext.B.cardEls.set(cardId, { querySelector: () => ({ innerHTML: "", querySelector: () => ta }), classList: { remove() {} } });
  t.ext.B.editing = cardId;
  t.document.activeElement = ta;
  return ta;
}

const pullTo = (t, id, parent, order) => ({ c: t.ext.fn.cardById(id), parent, order });
const VERBS = {
  "duplicate": ({ ext }) => { ext.fn.select(["c1", "c2", "n1"]); return ext.fn.duplicateSelection(); },
  "paste copied cards": ({ ext }) => { ext.fn.select(["c1", "c3"]); ext.fn.copySelection(); return ext.fn.pasteText("((harbor))\n((lamp-0001))"); },
  "paste text": ({ ext }) => ext.fn.pasteText("Title\nline one\nline two"),
  "split": ({ ext }) => ext.fn.splitCard("c2"),
  "combine": ({ ext }) => ext.fn.combineCards("c1", "c2", ext.fn.snap()),
  "pull a line out": ({ ext }) => ext.fn.pullOut("c1", "tide", { x: 700, y: 700 }),
  "pull a line out, leaving a reference": ({ ext }) => ext.fn.pullOut("c1", "tide", { x: 700, y: 700 }, true),
  "move a line to another card": (t) => t.ext.fn.pullInto("c1", "tide", pullTo(t, "c2", "market", 1)),
  "move a line to another card, leaving a reference": (t) => t.ext.fn.pullInto("c1", "tide", pullTo(t, "c2", "market", "last"), true),
  "move a line inside its card": (t) => t.ext.fn.pullInto("c2", "bread", pullTo(t, "c2", "market", 3)),
  "pull selected text out": (t) => t.ext.fn.pullSelection(editing(t, "c3", "lamp-0001", 6, 25)),
  "Make block": ({ ext }) => ext.fn.noteToBlock("n1"),
  "new card": ({ ext }) => ext.fn.newCardAt(300, 900),
};

// Every write from 1 to n, side by side: each has a board of its own.
const each = (n, run) => Promise.all(Array.from({ length: n }, (_, i) => run(i + 1)));

const CLOSED = "The board closed before that was finished, so it was taken back.";
const REFUSED = "Roam didn't accept that, so nothing was changed.";
const UNANSWERED = "Roam hasn't answered, so that change didn't finish. Check the page “Town”.";
const FINISHED = "Roam answered after all, and that change is finished. ⌘Z undoes it.";
const BUSY = "The board was busy, so nothing was changed. Try again.";

// Side by side too: most of the time goes on waiting for text Roam may still be saving.
describe("interrupted", { concurrency: true }, () => {
for (const [name, run] of Object.entries(VERBS)) {
  const writes = async () => { const t = await start(); await run(t); return t.count(); };

  for (const next of [null, "port"])
    test(`${name}: ${next ? "another board opened" : "the board closed"} partway leaves nothing behind`, async () => {
      const n = await writes();
      assert.ok(n > 0);
      await each(n, async (k) => {
        const t = await start(), { roam, ext } = t, was = [blocks(roam, "town"), blocks(roam, "port")], stored = [t.stored("townWb"), t.stored("portWb")];
        t.at(k, () => { next ? ext.fn.openBoard("port", "Port") : ext.fn.closeBoard(); return wait(5); });
        await run(t);
        await t.settle();
        const what = `at write ${k} of ${n}`;
        assert.deepEqual([blocks(roam, "town"), blocks(roam, "port")], was, what);
        assert.deepEqual([t.stored("townWb"), t.stored("portWb")], stored, what);
        assert.deepEqual(t.notices, [CLOSED], what);
        if (!next) return assert.equal(ext.B, null);
        assert.equal(ext.B.pageUid, "port");
        assert.deepEqual(ext.B.layout, stored[1], what);
        assert.deepEqual([ext.B.undo, !!ext.B.undoBusy, t.toasts.filter(([on]) => on === "port")], [[], false, []], what);
        const writesNow = roam.writes.length;
        await ext.fn.undo();
        assert.deepEqual([t.toasts.at(-1), roam.writes.length], [["port", "Nothing to undo"], writesNow], what);
      });
    });

  test(`${name}: refused partway, it is taken back and says so`, async () => {
    const n = await writes();
    await each(n, async (k) => {
      const t = await start(), { roam, ext } = t, was = blocks(roam, "town"), wasLayout = structuredClone(ext.B.layout);
      ext.fn.mutate(() => { ext.fn.cardById("c3").x = 1100; });
      const moved = structuredClone(ext.B.layout);
      t.refuse(k);
      await run(t);
      await t.settle();
      const what = `at write ${k} of ${n}`;
      assert.deepEqual(blocks(roam, "town"), was, what);
      assert.deepEqual(ext.B.layout, moved, what);
      assert.deepEqual([t.toasts.at(-1), !!ext.B.undoBusy, ext.B.undo.length], [["town", REFUSED], false, 1], what);
      await ext.fn.undo();
      assert.deepEqual(ext.B.layout, wasLayout, what); // the step before it is still there
    });
  });

  test(`${name}: refused by a Roam that did it all the same, it is taken back and says so`, async () => {
    const n = await writes();
    await each(n, async (k) => {
      const t = await start(), { roam, ext } = t, was = blocks(roam, "town"), wasLayout = structuredClone(ext.B.layout);
      t.lie(k);
      await run(t);
      await t.settle();
      const what = `at write ${k} of ${n}`;
      assert.deepEqual(blocks(roam, "town"), was, what);
      assert.deepEqual([ext.B.layout, t.toasts.at(-1), ext.B.undo.length], [wasLayout, ["town", REFUSED], 0], what);
    });
  });

  test(`${name}: with no answer from Roam it says so, and a late one finishes it as a step of its own, or takes it back`, async () => {
    const n = await writes();
    const jobs = Array.from({ length: n }, (_, i) => i + 1).flatMap((k) => ["never", "land", "fail", "closed", "closed, land"].map((then) => [k, then]));
    await Promise.all(jobs.map(async ([k, then]) => {
      const t = await start(), { roam, ext } = t, was = blocks(roam, "town"), wasLayout = structuredClone(ext.B.layout);
      const what = `at write ${k} of ${n}, ${then}`;
      t.hang(k);
      const done = run(t);
      await until(() => t.land);
      assert.ok(ext.B.undoBusy, what);
      if (then.startsWith("closed")) ext.fn.closeBoard();
      const said = () => (then.startsWith("closed") ? t.notices : t.toasts.map(([, msg]) => msg));
      await until(() => said().includes(UNANSWERED));
      await wait(50);
      assert.equal(said().filter((m) => m === UNANSWERED).length, 1, what);
      if (then === "never" || then === "closed") return;
      if (then === "closed, land") {
        t.land();
        await done;
        await t.settle();
        assert.deepEqual([blocks(roam, "town"), t.notices.at(-1)], [was, CLOSED], what);
        return;
      }
      assert.ok(!ext.B.undoBusy, what);
      ext.fn.mutate(() => { ext.fn.cardById("c3").x = 1100; });
      const moved = structuredClone(ext.B.layout);
      t[then]();
      await done;
      await t.settle();
      if (then === "fail") assert.deepEqual([blocks(roam, "town"), ext.B.layout, t.toasts.at(-1)[1]], [was, moved, REFUSED], what);
      else {
        assert.notDeepEqual(blocks(roam, "town"), was, what);
        assert.ok(t.toasts.some(([, msg]) => msg === FINISHED), what);
        assert.equal(ext.B.undo.length, 2, what);
        await ext.fn.undo();
        assert.deepEqual(ext.B.layout, moved, what);
        if (name !== "new card") assert.deepEqual(blocks(roam, "town"), was, what);
      }
      await ext.fn.undo();
      assert.deepEqual(ext.B.layout, wasLayout, what);
    }));
  });

  if (name !== "new card")
    test(`${name}: ⌘Z pressed meanwhile undoes it once it is done, and arrow keys do nothing`, async () => {
      const t = await start(), { roam, ext } = t, was = blocks(roam, "town"), wasLayout = structuredClone(ext.B.layout);
      ext.fn.mutate(() => { ext.fn.cardById("c3").x = 1100; });
      const moved = structuredClone(ext.B.layout);
      let undone;
      t.at(1, () => { undone = ext.fn.undo(); ext.B.sel = new Set(["c3"]); ext.fn.nudge("ArrowLeft", 10); });
      await run(t);
      assert.equal(ext.B.nudge ?? null, null);
      if (ext.B.editing) { // it leaves the cursor in the card, where ⌘Z is Roam's
        await undone;
        assert.equal(ext.B.undo.length, 2);
        await ext.fn.undo();
      }
      await undone;
      assert.deepEqual([ext.B.layout, blocks(roam, "town"), ext.B.undo.length], [moved, was, 1]);
      await ext.fn.undo();
      assert.deepEqual(ext.B.layout, wasLayout);
    });
}
});

test("what was written meanwhile is kept, and it says that part couldn't be taken back", async () => {
  const later = (roam, uid, string) => roam.api.data.block.update({ block: { uid, string } });
  // [verb, at which write, what is written into, does Roam refuse the next write?]
  const cases = [
    ["paste text", 1, (roam) => roam.block("town").children.at(-1)],
    ["duplicate", 2, (roam) => roam.block("town").children.at(-1)],
    ["Make block", 2, (roam) => roam.block("town").children.at(-1)],
    ["pull a line out, leaving a reference", 1, (roam) => roam.block("harbor").children[0]],
    ["pull selected text out", 1, (roam) => roam.block("town").children.at(-1)],
  ];
  await Promise.all(cases.flatMap((c) => [[...c, false], [...c, true]]).map(async ([name, k, find, refused]) => {
    if (refused && name === "pull selected text out") return; // it makes one write
    const t = await start();
    let uid;
    t.at(k, async () => { uid = find(t.roam); await later(t.roam, uid, "Three paragraphs"); if (refused) t.refuse(1); else t.ext.fn.closeBoard(); });
    await VERBS[name](t);
    await t.settle();
    assert.equal(t.roam.block(uid).string, "Three paragraphs", name);
    const said = refused ? t.toasts.at(-1)[1] : t.notices.at(-1);
    assert.match(said, /couldn't be taken back.*“Town”/, name);
    assert.ok(!t.ext.B || !t.ext.B.undoBusy);
  }));
});

test("a block under the cursor isn't deleted when a half-done paste is taken back", async () => {
  const t = await start();
  let uid;
  t.at(2, () => {
    uid = t.roam.block("town").children.at(-1);
    t.ext.fn.closeBoard();
    // Typed in, and not saved by Roam yet.
    t.document.activeElement = { tagName: "TEXTAREA", id: "block-input-main-" + t.roam.block(uid).children[0], value: "More" };
  });
  await VERBS["paste text"](t);
  await t.settle();
  assert.ok(t.roam.block(uid));
  assert.match(t.notices.at(-1), /couldn't be taken back/);
});

test("⌘Z doesn't delete what was written in the first copy while the rest were still being made", async () => {
  for (const [name, k] of [["duplicate", 2], ["paste text", 2], ["Make block", 2]]) {
    const t = await start();
    let uid;
    t.at(k, async () => { uid = t.roam.block("town").children.at(-1); await t.roam.api.data.block.update({ block: { uid: t.roam.block("town").children.at(-1), string: "New thoughts" } }); });
    await VERBS[name](t);
    await t.ext.fn.undo();
    assert.equal(t.roam.block(uid) && t.roam.block(uid).string, "New thoughts", name);
    assert.equal(t.toasts.at(-1)[1], "Those blocks have changed since, so this can't be undone.", name);
  }
});

test("a block the cursor was in at any point while things were taken back is kept", async () => {
  for (const when of ["before the first", "between two"]) {
    const t = await start(), first = () => t.roam.block("town").children.find((u) => t.roam.block(u).string === "The harbor" && u !== "harbor");
    const { block } = t.roam.api.data, del = block.delete;
    let uid;
    const visit = () => {
      uid = first();
      const ta = { tagName: "TEXTAREA", id: "block-input-main-" + uid, value: "The harbor, and more" };
      t.document.activeElement = ta;
      t.ext.fn.onFocusIn({ target: ta });
      t.document.activeElement = t.document.body; // gone again, and Roam saves what was typed 100ms later
      setTimeout(() => t.roam.block(uid) && block.update({ block: { uid, string: ta.value } }), 100);
    };
    if (when === "between two") block.delete = async (a) => { if (!uid) visit(); return del(a); };
    else setTimeout(visit, 120);
    t.refuse(6); // the second copy's first line
    await VERBS.duplicate(t);
    await wait(200);
    assert.ok(uid, when);
    assert.equal(t.roam.block(uid) && t.roam.block(uid).string, "The harbor, and more", when);
    assert.match(t.toasts.at(-1)[1], /couldn't be taken back/, when);
  }
});

test("a line moved elsewhere meanwhile isn't dragged back, and the ones moved with it stay put", async () => {
  const t = await start();
  t.at(2, async () => { await t.roam.api.data.block.move({ location: { "parent-uid": "lamp-0001", order: 0 }, block: { uid: "bread" } }); t.ext.fn.closeBoard(); });
  await VERBS.split(t);
  await t.settle();
  assert.deepEqual([t.roam.block("bread").parent, t.roam.block("fish").parent], ["lamp-0001", "town"]);
  assert.match(t.notices.at(-1), /couldn't be taken back/);
});

test("taking back isn't believed until it shows: a Roam that says yes and does nothing", async () => {
  const t = await start(), { block } = t.roam.api.data;
  t.refuse(3);
  block.delete = async () => {};
  await VERBS["paste text"](t);
  await t.settle();
  assert.match(t.toasts.at(-1)[1], /couldn't be taken back/);
});

test("verbs asked for while another is under way run after it, in order, each a step of its own", async () => {
  const t = await start(), { ext, roam } = t, was = structuredClone(ext.B.layout), page = blocks(roam, "town"), text = (c) => roam.block(c.uid).string;
  await Promise.all(["First\nline", "Second", "Third"].map((x) => ext.fn.pasteText(x)));
  assert.deepEqual(ext.B.layout.cards.slice(4).map(text), ["First", "Second", "Third"]);
  assert.deepEqual([ext.B.undo.length, t.toasts], [3, []]);
  for (const left of [["First", "Second"], ["First"], []]) {
    await ext.fn.undo();
    assert.deepEqual(ext.B.layout.cards.slice(4).map(text), left);
  }
  assert.deepEqual([ext.B.layout, blocks(roam, "town")], [was, page]);
});

test("⌘D twice copies, then copies the copy, as two slower presses do", async () => {
  const quick = await start(), slow = await start();
  for (const t of [quick, slow]) t.ext.fn.select(["c1", "c2"]);
  const twice = [quick.ext.fn.duplicateSelection(), quick.ext.fn.duplicateSelection()];
  await Promise.all(twice);
  await slow.ext.fn.duplicateSelection();
  await slow.ext.fn.duplicateSelection();
  const places = (t) => t.ext.B.layout.cards.map((c) => [c.x, c.y, c.uid ? t.roam.block(c.uid).string : c.text]);
  assert.equal(quick.ext.B.layout.cards.length, 8);
  assert.deepEqual(places(quick), places(slow));
  assert.equal(quick.ext.B.undo.length, 2);
});

test("a verb pressed just as the one before it ends doesn't overtake one already waiting", async () => {
  const t = await start(), { ext, roam } = t;
  const first = ext.fn.pasteText("First"), second = ext.fn.pasteText("Second");
  await first;
  const third = ext.fn.pasteText("Third");
  await Promise.all([second, third]);
  assert.deepEqual(ext.B.layout.cards.slice(4).map((c) => roam.block(c.uid).string), ["First", "Second", "Third"]);
});

test("a waiting verb does nothing if its board has closed or its card has gone", async () => {
  for (const next of [null, "port"]) {
    const t = await start(), was = blocks(t.roam, "town"), first = t.ext.fn.pasteText("First");
    const waiting = [t.ext.fn.pasteText("Second"), t.ext.fn.splitCard("c2"), t.ext.fn.newCardAt(0, 0)];
    next ? t.ext.fn.openBoard(next, "Port") : t.ext.fn.closeBoard();
    await Promise.all([first, ...waiting]);
    await t.settle();
    assert.deepEqual([blocks(t.roam, "town"), blocks(t.roam, "port")], [was, blocks((await start()).roam, "port")]);
  }
  const names = ["split", "combine", "pull a line out", "move a line to another card", "Make block"];
  for (const name of names) {
    const t = await start(), was = blocks(t.roam, "town"), first = t.ext.fn.pasteText("First"), waiting = VERBS[name](t);
    t.ext.fn.mutate(() => { t.ext.B.layout.cards = []; t.ext.B.layout.edges = []; });
    await Promise.all([first, waiting]);
    await t.ext.fn.undo();
    assert.deepEqual(blocks(t.roam, "town"), was, name);
  }
});

test("a line dropped while a verb is under way lands by the line it was dropped at, or stays if that isn't possible any more", async () => {
  const drop = (t) => ({ ...pullTo(t, "c2", "market", 1), li: { dataset: { uid: "fish" } }, before: true });
  const t = await start(), first = t.ext.fn.pullInto("c2", "bread", pullTo(t, "c2", "market", 3)); // to the end
  await Promise.all([first, t.ext.fn.pullInto("c1", "tide", drop(t))]);
  assert.deepEqual(t.roam.block("market").children, ["tide", "fish", "plums", "bread"]);

  const u = await start(), into = u.ext.fn.pullInto("c2", "fish", pullTo(u, "c1", "tide", "last"));
  await Promise.all([into, u.ext.fn.pullInto("c1", "tide", drop(u))]); // the marked line is inside it by now
  assert.equal(u.roam.block("tide").parent, "harbor");
  assert.equal(u.ext.B.undo.length, 1);
});

test("a line dropped beside one that the move before it puts inside it stays where it is", async () => {
  const t = await start(), into = (uid, at) => t.ext.fn.pullInto("c2", uid, { ...pullTo(t, "c2"), ...at });
  await Promise.all([into("fish", { parent: "bread", order: 0 }), into("bread", { parent: "market", order: 2, li: { dataset: { uid: "fish" } }, before: false })]);
  assert.deepEqual([t.roam.block("fish").parent, t.roam.block("bread").parent, t.ext.B.undo.length], ["bread", "market", 1]);
  assert.ok(!t.toasts.some(([, msg]) => msg === REFUSED));
});

test("the same line pulled out or moved twice quickly makes one card, or one move", async () => {
  const out = (t, x) => t.ext.fn.pullOut("c1", "tide", { x, y: 700 });
  const t = await start();
  await Promise.all([out(t, 700), out(t, 1200)]);
  assert.deepEqual([t.ext.B.layout.cards.filter((c) => c.uid === "tide").length, t.ext.B.undo.length], [1, 1]);
  const u = await start(); // out, then into another card
  await Promise.all([out(u, 700), u.ext.fn.pullInto("c1", "tide", pullTo(u, "c2", "market", "last"))]);
  assert.deepEqual([u.roam.block("tide").parent, u.ext.B.undo.length], ["town", 1]);
  const v = await start(); // into another card, then out
  await Promise.all([v.ext.fn.pullInto("c1", "tide", pullTo(v, "c2", "market", "last")), out(v, 700)]);
  assert.deepEqual([v.roam.block("tide").parent, v.ext.B.layout.cards.length, v.ext.B.undo.length], ["market", 4, 1]);
  const w = await start(); // from a card that shows the whole page
  w.ext.B.layout.cards.push({ id: "p1", uid: "town", x: 0, y: 900, w: 360, h: 300 });
  w.ext.fn.refreshContent("town");
  await Promise.all([700, 1200].map((x) => w.ext.fn.pullOut("p1", "bench", { x, y: 700 })));
  assert.equal(w.ext.B.layout.cards.filter((c) => c.uid === "bench").length, 1);
});

test("a line isn't dropped by one that has moved to another card meanwhile", async () => {
  const t = await start(), first = t.ext.fn.pullInto("c2", "fish", pullTo(t, "c1", "harbor", "last"));
  const second = t.ext.fn.pullInto("c1", "tide", { ...pullTo(t, "c2", "market", 1), li: { dataset: { uid: "fish" } }, before: true });
  await Promise.all([first, second]);
  assert.deepEqual([t.roam.block("harbor").children, t.ext.B.undo.length], [["tide", "ropes", "fish"], 1]);
});

test("a new card's line isn't drawn from a card that has gone meanwhile", async () => {
  const t = await start(), first = t.ext.fn.pasteText("First"), card = t.ext.fn.newCardAt(300, 900, { connectFrom: "c3" });
  t.ext.fn.mutate(() => { t.ext.B.layout.cards = t.ext.B.layout.cards.filter((c) => c.id !== "c3"); });
  await Promise.all([first, card]);
  assert.deepEqual([t.ext.B.layout.cards.length, t.ext.B.layout.edges.map((e) => e.id)], [5, ["e1"]]);
});

// ---- ⌘Z and ⇧⌘Z pressed quickly

const texts = (t) => t.ext.B.layout.cards.slice(4).map((c) => t.roam.block(c.uid).string);
async function pasted(...names) {
  const t = await start();
  for (const name of names) await t.ext.fn.pasteText(name);
  return t;
}

test("two and three quick ⌘Z undo two and three steps that changed Roam", async () => {
  for (const [presses, left] of [[2, ["One"]], [3, []]]) {
    const t = await pasted("One", "Two", "Three"), page = blocks((await start()).roam, "town");
    await Promise.all(Array.from({ length: presses }, () => t.ext.fn.undo()));
    assert.deepEqual([texts(t), t.toasts, t.ext.B.undo.length], [left, [], left.length]);
    if (!left.length) assert.deepEqual(blocks(t.roam, "town"), page);
  }
});

test("⌘Z and ⇧⌘Z pressed quickly run in the order pressed", async () => {
  const t = await start(), x = () => t.ext.fn.cardById("c3").x;
  t.ext.fn.mutate(() => { t.ext.fn.cardById("c3").x = 1100; });
  await t.ext.fn.pasteText("One");
  await Promise.all([t.ext.fn.undo(), t.ext.fn.undo(), t.ext.fn.redo()]); // the paste, the move, the move again
  assert.deepEqual([x(), texts(t), t.ext.B.undo.length, t.toasts], [1100, [], 1, []]);
  await Promise.all([t.ext.fn.pasteText("Two"), t.ext.fn.undo(), t.ext.fn.pasteText("Three"), t.ext.fn.undo(), t.ext.fn.undo()]);
  assert.deepEqual([x(), texts(t), t.ext.B.undo.length], [1000, [], 0]);
});

test("a refusal drops the ⌘Z presses waiting behind it, and its message stays", async () => {
  const cases = {
    "changed since": async (t) => { await t.roam.api.data.block.update({ block: { uid: t.ext.B.layout.cards.at(-1).uid, string: "New" } }); return [() => t.ext.fn.undo(), "Those blocks have changed since, so this can't be undone."]; },
    "refused by Roam": async (t) => { t.refuse(1); return [() => t.ext.fn.undo(), "Roam didn't accept that undo. Check the cards it touched."]; },
    "a refused paste": async (t) => { t.refuse(1); return [() => t.ext.fn.pasteText("Three"), REFUSED]; },
    "never answered": async (t) => { t.hang(1); return [() => t.ext.fn.undo(), "Roam hasn't answered, so that undo didn't finish. Check the page “Town”."]; },
    "a paste never answered": async (t) => { t.hang(1); return [() => t.ext.fn.pasteText("Three"), UNANSWERED]; },
  };
  await Promise.all(Object.entries(cases).map(async ([name, make]) => {
    const t = await pasted("One", "Two"), [act, message] = await make(t), one = t.ext.B.layout.cards[4].uid;
    act();
    assert.ok(t.ext.B.undoBusy, name);
    await Promise.all([t.ext.fn.undo(), t.ext.fn.redo(), t.ext.fn.undo()]);
    await wait(100);
    assert.equal(t.toasts.at(-1)[1], message, name);
    assert.equal(t.toasts.length, 1, name);
    assert.ok(t.ext.B.layout.cards.some((c) => c.uid === one) && t.roam.block(one), name);
    await t.ext.fn.pasteText("Four"); // and the next presses count again
    const n = t.ext.B.layout.cards.length;
    await Promise.all([t.ext.fn.undo(), t.ext.fn.undo()]);
    assert.ok(t.ext.B.layout.cards.length < n, name);
  }));
});

test("⌘Z behind a verb that came to nothing isn't spent on an older step", async () => {
  const t = await pasted("One"), first = t.ext.fn.pasteText("Two"), split = t.ext.fn.splitCard("c2"), undone = t.ext.fn.undo();
  t.ext.fn.mutate(() => { t.ext.B.layout.cards = t.ext.B.layout.cards.filter((c) => c.id !== "c2"); });
  await Promise.all([first, split, undone]);
  assert.deepEqual(t.ext.B.layout.cards.slice(3).map((c) => t.roam.block(c.uid).string), ["One", "Two"]);
});

test("a waiting ⌘Z does nothing once another board is open, or this one is presenting, dragged on or edited", async () => {
  const meanwhile = {
    "another board": (t) => t.ext.fn.openBoard("port", "Port"), closed: (t) => t.ext.fn.closeBoard(),
    presenting: (t) => { t.ext.B.present = {}; }, dragged: (t) => { t.ext.B.drag = {}; }, edited: (t) => { t.ext.B.editing = "c3"; },
  };
  for (const [name, act] of Object.entries(meanwhile)) {
    const t = await pasted("One", "Two"), uids = t.ext.B.layout.cards.slice(4).map((c) => c.uid), board = t.ext.B;
    const both = [t.ext.fn.undo(), t.ext.fn.undo()];
    await wait(5);
    act(t);
    await Promise.all(both);
    await wait(50);
    assert.ok(t.roam.block(uids[0]), name);
    assert.equal(board.undo.length, 1, name);
    if (name === "another board") assert.deepEqual([t.ext.B.undo.length, t.ext.B.layout.cards.length, t.toasts.filter(([on]) => on === "port")], [0, 1, []]);
  }
});

test("no more than three presses wait", async () => {
  const t = await pasted("1", "2", "3", "4", "5", "6");
  await Promise.all(Array.from({ length: 6 }, () => t.ext.fn.undo()));
  assert.deepEqual(texts(t), ["1", "2"]); // the one under way, and three
});

test("a verb still waiting after 5 seconds is refused, and says so", async () => {
  const t = await start(), { ext, roam } = t;
  // The one under way is slow, but Roam answers now and then.
  const { block } = roam.api.data, { create } = block;
  block.create = async (a) => { await wait(1500); return create(a); };
  const first = ext.fn.pasteText("First\na\nb\nc\nd");
  await wait(20);
  block.create = create;
  await ext.fn.pasteText("Second");
  assert.deepEqual(t.toasts.map(([, msg]) => msg), []);
  assert.equal(ext.B.undo.length, 2);
  await first;

  const hung = await start();
  hung.ext.B.undoBusy = {}; // whatever it is
  hung.ext.fn.mutate(() => { hung.ext.fn.cardById("c3").x = 1100; });
  const late = hung.ext.fn.pasteText("Late");
  await wait(500);
  const undone = hung.ext.fn.undo(); // meant for that paste
  await late;
  assert.deepEqual([hung.toasts.at(-1)[1], hung.count()], [BUSY, 0]);
  hung.ext.B.undoBusy = false;
  await undone;
  assert.equal(hung.ext.fn.cardById("c3").x, 1100);
});

test("a verb Roam answers late has the board to itself again while it finishes", async () => {
  const t = await start();
  t.hang(1);
  const done = VERBS["paste text"](t);
  await until(() => t.land && !t.ext.B.undoBusy);
  const busy = [];
  t.at(1, () => { busy.push(!!t.ext.B.undoBusy); });
  t.land();
  await done;
  assert.deepEqual([busy, !!t.ext.B.undoBusy], [[true], false]);
});

test("after 5 seconds without an answer undo works again, and a late answer is a step of its own", async () => {
  const [never, paste, combine] = await Promise.all([start(), start(), start()]), answer = [];
  never.at(1, () => new Promise(() => {}));
  for (const t of [paste, combine]) t.at(1, () => new Promise((r) => answer.push(r)));
  VERBS["paste text"](never);
  const done = [VERBS["paste text"](paste), VERBS.combine(combine)];
  await until(() => answer.length === 2);
  for (const t of [never, paste, combine]) assert.ok(t.ext.B.undoBusy);
  await until(() => [never, paste, combine].every((t) => !t.ext.B.undoBusy));
  const was = [];
  for (const { ext } of [paste, combine]) { ext.fn.mutate(() => { ext.fn.cardById("c3").x = 1100; }); was.push(structuredClone(ext.B.layout)); }
  // One of them is answered while an undo is under way.
  await paste.ext.fn.pasteText("Title");
  paste.ext.B.roamSaved = wait(60);
  const undone = paste.ext.fn.undo();
  answer.forEach((r) => r());
  await Promise.all([undone, ...done]);
  for (const [i, { ext }] of [paste, combine].entries()) {
    assert.equal(ext.B.layout.cards.length, [5, 3][i]);
    await ext.fn.undo();
    assert.deepEqual(ext.B.layout, was[i]);
    await ext.fn.undo();
    assert.equal(ext.fn.cardById("c3").x, 1000);
  }
});

test("text typed while its selection is being pulled out isn't cut", async () => {
  const t = await start(), was = blocks(t.roam, "town"), ta = editing(t, "c3", "lamp-0001", 6, 25);
  t.at(1, () => { ta.value = "Now a lamp by the harbor gate"; });
  await t.ext.fn.pullSelection(ta);
  assert.equal(ta.value, "Now a lamp by the harbor gate");
  assert.deepEqual(blocks(t.roam, "town"), was);
  assert.equal(t.ext.B.layout.cards.length, 4);
});

test("a note edited while it is being made a block stays a note", async () => {
  const t = await start(), was = blocks(t.roam, "town");
  t.at(1, () => { t.ext.fn.cardById("n1").text = "Rowing, at dawn"; });
  await t.ext.fn.noteToBlock("n1");
  assert.deepEqual([t.ext.fn.cardById("n1").note, t.ext.fn.cardById("n1").text], [true, "Rowing, at dawn"]);
  assert.deepEqual(blocks(t.roam, "town"), was);
});

for (const [name, then] of [["split", (t) => t.roam.block("market").children.length === 0], ["combine", (t) => t.roam.block("harbor").parent === "market"]])
  test(`${name}: closing just after it is done keeps it, in Roam and in the layout`, async () => {
    const t = await start(), done = VERBS[name](t);
    while (!t.ext.B.undo.length) await wait(0);
    const cards = t.ext.B.layout.cards.map((c) => c.id);
    await t.ext.fn.closeBoard();
    await done;
    await t.settle();
    assert.ok(then(t));
    assert.deepEqual(t.stored("townWb").cards.map((c) => c.id), cards);
  });

// ---- placing all

test("Place all: the board closed or another opened before the cards are measured keeps them, on their own board", async () => {
  for (const next of [null, "port"]) {
    const t = await start(), done = t.ext.fn.placeAllHere();
    await (next ? t.ext.fn.openBoard(next, "Port") : t.ext.fn.closeBoard());
    await done;
    await t.settle();
    assert.deepEqual(t.stored("townWb").cards.map((c) => c.uid).filter(Boolean), ["harbor", "market", "lamp-0001", "bench"]);
    assert.equal(t.stored("portWb").cards.length, 1);
    if (next) assert.deepEqual([t.ext.B.undo.length, t.ext.B.layout.cards.length], [0, 1]);
  }
});

test("Place all can be undone, also while the cards are being measured", async () => {
  for (const early of [false, true]) {
    const t = await start(), was = structuredClone(t.ext.B.layout), done = t.ext.fn.placeAllHere();
    if (early) await t.ext.fn.undo();
    await done;
    if (!early) { assert.equal(t.ext.B.layout.cards.length, 5); await t.ext.fn.undo(); }
    assert.deepEqual(t.ext.B.layout, was);
    assert.equal(t.ext.B.undo.length, 0);
  }
});

// ---- uploads

// `t.uploads` holds the files Roam is still taking: call one to let it finish.
async function uploading() {
  const t = await start();
  t.uploads = {};
  t.roam.api.file.upload = ({ file }) => new Promise((ok, no) => { t.uploads[file.name] = (e) => (e ? no(e) : ok(`https://files.example.com/${file.name}`)); });
  t.finish = async (name, e) => { t.uploads[name](e); await wait(5); };
  return t;
}
const pdf = (name) => ({ name, type: "application/pdf" });
const added = (t, uid = "town") => t.roam.block(uid).children.map((u) => t.roam.block(u)).filter((b) => /^(one|two)$/.test(b.string));

test("a file whose board closes during the upload still gets its block, on its own page, and it says so", async () => {
  for (const next of [null, "port"]) {
    const t = await uploading(), done = t.ext.fn.addFiles([pdf("one.pdf"), pdf("two.pdf")], 300, 300);
    await t.finish("one.pdf");
    await (next ? t.ext.fn.openBoard(next, "Port") : t.ext.fn.closeBoard());
    const stored = [t.stored("townWb"), t.stored("portWb")];
    assert.equal(stored[0].cards.length, 5); // the first is on the board, and saved
    await t.finish("two.pdf");
    await done;
    await t.settle();
    assert.deepEqual(added(t).map((b) => [b.string, t.roam.block(b.children[0]).string]), [["one", "{{[[pdf]]: https://files.example.com/one.pdf}}"], ["two", "{{[[pdf]]: https://files.example.com/two.pdf}}"]]);
    assert.equal(added(t, "port").length, 0);
    assert.deepEqual([t.stored("townWb"), t.stored("portWb")], stored);
    assert.deepEqual(t.notices, ["The board closed during the upload. 1 file is on the page “Town”, but not on its board."]);
    if (next) {
      assert.deepEqual([t.ext.B.undo.length, t.ext.B.layout.cards.map((c) => c.id)], [0, ["k1"]]);
      await t.ext.fn.undo();
      assert.deepEqual(t.stored("townWb"), stored[0]);
    }
  }
});

test("a file Roam takes but whose block it refuses leaves nothing half made, and says so", async () => {
  for (const k of [1, 2]) {
    const t = await uploading(), was = blocks(t.roam, "town"), done = t.ext.fn.addFiles([pdf("one.pdf"), pdf("two.pdf")], 300, 300);
    t.refuse(k);
    await t.finish("one.pdf");
    await wait(200);
    assert.ok(t.toasts.some(([, msg]) => msg === "Couldn't add one.pdf"));
    assert.deepEqual(blocks(t.roam, "town"), was);
    await t.finish("two.pdf");
    await done;
    assert.equal(t.ext.B.layout.cards.length, 5);
    assert.equal(t.ext.B.undo.length, 1);
  }
});

test("⌘Z after an upload takes off only the file, whatever was done meanwhile", async () => {
  const doings = {
    "a note": ({ ext }) => { ext.fn.newNoteAt(200, 900); ext.fn.cardById(ext.B.layout.cards.at(-1).id).text = "Ask Ann"; ext.B.newCards.clear(); },
    "a move": ({ ext }) => ext.fn.mutate(() => { ext.fn.cardById("c1").x = -400; }),
    "a nudge": ({ ext }) => { ext.fn.select(["c1"]); ext.fn.nudge("ArrowLeft", 10); },
    "a new card": ({ ext }) => ext.fn.newCardAt(300, 900),
  };
  for (const [name, act] of Object.entries(doings)) {
    const t = await uploading(), start0 = structuredClone(t.ext.B.layout), done = t.ext.fn.addFiles([pdf("one.pdf")], 300, 300);
    await act(t);
    const after = structuredClone(t.ext.B.layout);
    await t.finish("one.pdf");
    await done;
    assert.equal(t.ext.B.layout.cards.length, after.cards.length + 1, name);
    await t.ext.fn.undo();
    assert.deepEqual(t.ext.B.layout, after, name);
    await t.ext.fn.undo();
    if (name !== "a note") assert.deepEqual(t.ext.B.layout, start0, name);
    assert.equal(added(t).length, 1, name); // its block stays on the page
  }
});

test("a new card whose block is being made as a file arrives is a step of its own", async () => {
  const t = await uploading(), was = structuredClone(t.ext.B.layout), done = t.ext.fn.addFiles([pdf("one.pdf")], 300, 300);
  t.at(1, () => t.finish("one.pdf")); // the card's block is made; the file's follow
  await Promise.all([t.ext.fn.newCardAt(300, 900), done]);
  assert.equal(t.ext.B.layout.cards.length, 6);
  await t.ext.fn.undo();
  assert.equal(t.ext.B.layout.cards.length, 5);
  await t.ext.fn.undo();
  assert.deepEqual(t.ext.B.layout, was);
});

test("a file that arrives while an undo is under way goes on the board after it", async () => {
  const t = await uploading(), done = t.ext.fn.addFiles([pdf("one.pdf")], 300, 300);
  await t.ext.fn.pasteText("Title");
  const { block } = t.roam.api.data, del = block.delete;
  let go;
  block.delete = async (a) => { await new Promise((r) => { go = r; }); return del(a); };
  const undone = t.ext.fn.undo();
  await until(() => go);
  await t.finish("one.pdf");
  await wait(60);
  assert.equal(added(t)[0].children.length, 1); // its block is there
  assert.equal(t.ext.B.layout.cards.length, 5); // and only the pasted card is
  go();
  await Promise.all([undone, done]);
  assert.deepEqual(t.ext.B.layout.cards.slice(4).map((c) => t.roam.block(c.uid).string), ["one"]);
});

test("two files are two steps", async () => {
  const t = await uploading(), was = structuredClone(t.ext.B.layout), done = t.ext.fn.addFiles([pdf("one.pdf"), pdf("two.pdf")], 300, 300);
  await t.finish("one.pdf");
  const one = structuredClone(t.ext.B.layout);
  t.ext.fn.mutate(() => { t.ext.fn.cardById("c1").x = -400; });
  const moved = structuredClone(t.ext.B.layout);
  await t.finish("two.pdf");
  await done;
  for (const then of [moved, one, was]) {
    await t.ext.fn.undo();
    assert.deepEqual(t.ext.B.layout, then);
  }
  assert.equal(t.ext.B.undo.length, 0);
});

test("a file that arrives during an undo waits for it", async () => {
  const t = await uploading();
  await t.ext.fn.pasteText("Title");
  const done = t.ext.fn.addFiles([pdf("one.pdf")], 300, 300);
  t.ext.B.roamSaved = wait(80);
  const undone = t.ext.fn.undo();
  await t.finish("one.pdf");
  await Promise.all([undone, done]);
  assert.deepEqual(t.ext.B.layout.cards.slice(4).map((c) => t.roam.block(c.uid).string), ["one"]);
});

test("a file whose block Roam doesn't answer for is reported, the next goes ahead, and a late answer finishes it", async () => {
  const LATE = "Roam hasn't answered, so one.pdf isn't finished. Check the page “Town”.";
  await Promise.all([[1, "land"], [2, "land"], [1, "fail"], [2, "fail"], [1, "closed"], [2, "closed"]].map(async ([k, then]) => {
    const t = await uploading(), what = `write ${k}, ${then}`, done = t.ext.fn.addFiles([pdf("one.pdf"), pdf("two.pdf")], 300, 300);
    t.hang(k);
    await t.finish("one.pdf");
    if (then === "closed") t.ext.fn.closeBoard();
    const said = () => [...t.toasts.map(([, m]) => m), ...t.notices];
    await until(() => said().includes(LATE));
    await until(() => t.uploads["two.pdf"]);
    await t.finish("two.pdf");
    await done;
    assert.equal(added(t).filter((b) => b.string === "two").length, 1, what);
    if (then === "closed") {
      t.land();
      await until(() => added(t).some((b) => b.string === "one" && b.children.length));
      await wait(20);
      assert.equal(t.notices.filter((m) => m === "The board closed during the upload. 1 file is on the page “Town”, but not on its board.").length, 2, what);
      return;
    }
    assert.equal(t.ext.B.layout.cards.length, 5, what);
    t[then]();
    await wait(250);
    if (then === "fail") {
      assert.deepEqual([added(t).length, t.ext.B.layout.cards.length, said().at(-1)], [1, 5, "Couldn't add one.pdf"], what);
      return;
    }
    assert.deepEqual([t.ext.B.layout.cards.length, said().at(-1)], [6, "Roam answered after all, and one.pdf is on the board."], what);
    await t.ext.fn.undo();
    assert.deepEqual(t.ext.B.layout.cards.slice(4).map((c) => t.roam.block(c.uid).string), ["two"], what);
  }));
});

test("an upload may take as long as it needs", async () => {
  const t = await uploading(), done = t.ext.fn.addFiles([pdf("one.pdf")], 300, 300);
  await wait(5300);
  assert.deepEqual(t.toasts.map(([, m]) => m), ["Uploading 1 file…"]);
  await t.finish("one.pdf");
  await done;
  assert.equal(t.ext.B.layout.cards.length, 5);
});

// ---- Compile

test("Compile says so when Roam doesn't answer, and again if it does after all", async () => {
  const title = (t) => t.roam.writes.find(([m]) => m === "data.page.create")[1].page.title;
  await Promise.all([[1, "land"], [3, "fail"], [2, "closed"]].map(async ([k, then]) => {
    const t = await start(), what = `write ${k}, ${then}`, done = t.ext.fn.compile("document"), said = () => [...t.toasts.map(([, m]) => m), ...t.notices];
    t.hang(k);
    if (then === "closed") t.ext.fn.closeBoard();
    await until(() => said().length === 2);
    assert.equal(said().at(-1), `Roam hasn't answered, so “${title(t)}” isn't finished. Check that page.`, what);
    then === "fail" ? t.fail() : t.land();
    await done;
    assert.equal(said().length, 3, what);
    assert.equal(said().at(-1), then === "fail" ? `Roam didn't accept all of “${title(t)}”, so that page is incomplete.` : `Roam answered after all, and “${title(t)}” is finished.`, what);
  }));
});

test("Compile finishes its page when the board closes or another opens, and reports it", async () => {
  const pageOf = (t) => { const [, { page }] = t.roam.writes.find(([m]) => m === "data.page.create"); return [page.title, blocks(t.roam, page.uid)]; };
  const texts = ([, all]) => Object.values(all).map((b) => b.string);
  for (const shape of ["outline", "document", "live"]) {
    const whole = await start();
    await whole.ext.fn.compile(shape);
    const n = whole.count();
    await Promise.all([1, 3, n].flatMap((k) => [[k, null], [k, "port"]]).map(async ([k, next]) => {
      const t = await start(), was = blocks(t.roam, "town");
      t.at(k, () => { next ? t.ext.fn.openBoard("port", "Port") : t.ext.fn.closeBoard(); return wait(5); });
      await t.ext.fn.compile(shape);
      await t.settle();
      assert.deepEqual(texts(pageOf(t)), texts(pageOf(whole)), `${shape}, at ${k}`);
      assert.deepEqual(blocks(t.roam, "town"), was);
      assert.deepEqual(t.notices, [`Compiled to “${pageOf(t)[0]}”`]);
      if (next) assert.deepEqual([t.ext.B.layout.cards.length, t.ext.B.undo.length], [1, 0]);
    }));
  }
});

test("Compile says so if Roam refuses part of the page", async () => {
  for (const k of [1, 4]) {
    const t = await start();
    t.refuse(k);
    await t.ext.fn.compile("outline");
    assert.match(t.toasts.at(-1)[1], /^Roam didn't accept all of “Town — Outline .*”, so that page is incomplete\.$/);
    assert.ok(!t.ext.B.undoBusy);
  }
});

// ---- the board closed while one of these is being undone

const byId = (l) => ({ cards: [...l.cards].sort((a, b) => (a.id < b.id ? -1 : 1)), sections: l.sections, edges: l.edges });
const UNDO_REFUSED = "Roam didn't accept that undo. Check the cards it touched.";
const UNDO_UNANSWERED = "Roam hasn't answered, so that undo didn't finish. Check the page “Town”.";
const UNDO_LATE = "Roam answered after all, and that undo is finished.";

describe("undo, with the board closed partway", { concurrency: true }, () => {
for (const [name, run] of Object.entries(VERBS)) {
  if (name === "new card") continue; // undone on the board alone, so at once
  // The verb done, and the number of writes its undo takes.
  const ready = async () => {
    const t = await start();
    t.was = blocks(t.roam, "town");
    t.wasLayout = t.stored("townWb");
    await run(t);
    if (t.document.activeElement.blur) t.document.activeElement.blur(); // else leaving the card is the undo's first write
    await t.settle();
    return t;
  };
  const writes = async () => { const t = await ready(), n = t.count(); await t.ext.fn.undo(); return t.count() - n; };
  const undone = (t, layout, what) => {
    assert.deepEqual(blocks(t.roam, "town"), t.was, what);
    assert.deepEqual(byId(layout), byId(t.wasLayout), what);
  };

  for (const next of [null, "port"])
    test(`${name}: ${next ? "another board opened" : "closed"}, the undo is finished and saved`, async () => {
      const n = await writes();
      assert.ok(n > 0);
      await each(n, async (k) => {
        const t = await ready(), what = `at write ${k} of ${n}`, port = t.stored("portWb");
        t.at(k, () => { next ? t.ext.fn.openBoard("port", "Port") : t.ext.fn.closeBoard(); return wait(60); });
        await t.ext.fn.undo();
        await t.settle();
        undone(t, t.stored("townWb"), what);
        assert.deepEqual([t.stored("portWb"), t.notices], [port, []], what);
        if (next) assert.deepEqual([t.ext.B.layout, t.ext.B.undo], [port, []], what);
        await t.ext.fn.openBoard("town", "Town");
        undone(t, t.ext.B.layout, what);
      });
    });

  test(`${name}: opened again before the undo is over, the board follows and keeps newer work`, async () => {
    const n = await writes();
    await each(n, async (k) => {
      const t = await ready(), what = `at write ${k} of ${n}`;
      t.at(k, async () => {
        await t.ext.fn.closeBoard();
        await t.ext.fn.openBoard("town", "Town");
        t.ext.fn.mutate(() => { t.ext.B.layout.cards.push({ id: "new", note: true, text: "Newer", x: 0, y: 2000, w: 260 }); });
      });
      await t.ext.fn.undo();
      const without = (l) => ({ ...l, cards: l.cards.filter((c) => c.id !== "new") });
      assert.ok(t.ext.fn.cardById("new"), what);
      undone(t, without(t.ext.B.layout), what);
      await wait(700);
      assert.ok(t.stored("townWb").cards.some((c) => c.id === "new"), what);
      undone(t, without(t.stored("townWb")), what);
      await t.ext.fn.undo(); // the newer step doesn't bring the undone cards back
      undone(t, t.ext.B.layout, what);
    });
  });

  test(`${name}: refused after the board closed, it says so, and no card is left without its block`, async () => {
    const n = await writes();
    await each(n, async (k) => {
      const t = await ready(), what = `at write ${k} of ${n}`;
      t.hang(k);
      const undoing = t.ext.fn.undo();
      await until(() => t.land);
      const shown = structuredClone(t.ext.B.layout);
      await t.ext.fn.closeBoard();
      t.fail();
      await undoing;
      await t.settle();
      assert.deepEqual(t.notices, [UNDO_REFUSED], what);
      const there = shown.cards.filter((c) => c.note || t.roam.block(c.uid)).map((c) => c.id);
      assert.deepEqual(t.stored("townWb").cards.map((c) => c.id), there, what);
    });
  });
}

test("answered late, after the board closed, it is finished, saved and says so", async () => {
  const t = await start(), was = blocks(t.roam, "town"), wasLayout = t.stored("townWb");
  await VERBS.split(t);
  await wait(20);
  t.hang(1);
  const undoing = t.ext.fn.undo();
  await until(() => t.land);
  await t.ext.fn.closeBoard();
  await until(() => t.notices.length);
  t.land();
  await undoing;
  await t.settle();
  assert.deepEqual(t.notices, [UNDO_UNANSWERED, UNDO_LATE]);
  assert.deepEqual([blocks(t.roam, "town"), byId(t.stored("townWb"))], [was, byId(wasLayout)]);
});

test("what another window, or a later session here, saved since is kept", async () => {
  for (const how of ["another window", "a later session"]) {
    const t = await start(), wasLayout = t.stored("townWb");
    await VERBS.split(t);
    await wait(20);
    t.hang(1);
    const undoing = t.ext.fn.undo();
    await until(() => t.land);
    await t.ext.fn.closeBoard();
    if (how === "another window") {
      const theirs = t.stored("townWb");
      theirs.cards.find((c) => c.id === "n1").x = 777;
      await t.roam.api.data.block.update({ block: { uid: "townWb", props: { [PROP]: JSON.stringify(theirs) } } });
    } else {
      await t.ext.fn.openBoard("town", "Town");
      t.ext.fn.mutate(() => { t.ext.fn.cardById("n1").x = 777; });
      await t.ext.fn.closeBoard();
    }
    t.land();
    await undoing;
    await t.settle();
    wasLayout.cards.find((c) => c.id === "n1").x = 777;
    assert.deepEqual(byId(t.stored("townWb")), byId(wasLayout), how);
    assert.deepEqual(t.notices, [], how);
  }
});
});
