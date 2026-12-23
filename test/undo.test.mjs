// Verbs that move Roam blocks, and undo putting everything back.
import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { fakeRoam, loadExt, board, until } from "./helpers.mjs";

const PAGE = {
  uid: "page", title: "Board", children: [
    { uid: "layout", string: "{{workbench}}" },
    { uid: "harbor", string: "The harbor", children: [
      { uid: "tide", string: "High tide at noon", children: [{ uid: "gulls", string: "Gulls follow the boats" }] },
      { uid: "ropes", string: "Ropes on the quay" },
      { uid: "nets", string: "Nets drying" },
    ] },
    { uid: "market", string: "The market", children: [
      { uid: "bread", string: "Bread by the door", heading: 3 },
      { uid: "fish", string: "Fish on ice" },
      { uid: "plums", string: "Plums in crates" },
      { uid: "honey", string: "Honey from the hill" },
    ] },
    { uid: "lamp-0001", string: "A lamp by the harbor gate" },
  ],
};
const BLOCKS = ["layout", "harbor", "tide", "gulls", "ropes", "nets", "market", "bread", "fish", "plums", "honey", "lamp-0001"];

function setup(globals) {
  const roam = fakeRoam(PAGE);
  const ext = loadExt({ roam, globals });
  board(ext, {
    cards: [
      { id: "c1", uid: "harbor", x: 0, y: 0, w: 360, h: 200 },
      { id: "c2", uid: "market", x: 500, y: 0, w: 360, h: 200, color: "blue" },
      { id: "c3", uid: "lamp-0001", x: 1000, y: 0, w: 360, h: 100 },
    ],
    sections: [{ id: "s1", x: -40, y: -40, w: 1000, h: 400, title: "Town", color: "gray" }],
    edges: [{ id: "e1", from: "c1", to: "c2", arrow: true }, { id: "e2", from: "c1", to: "c3" }],
  });
  return { roam, ext };
}

// Every block under the page with its text, parent and place. Props are left out: they hold the layout.
function blocks(roam, uid = "page", out = {}) {
  const { string, heading, parent, order, children } = roam.block(uid);
  out[uid] = { string, heading, parent, order, children };
  for (const k of children) blocks(roam, k, out);
  return out;
}

const pulled = (ext, id) => ({ c: ext.fn.cardById(id) });
const VERBS = {
  "pulling a line out": {
    run: (ext) => ext.fn.pullOut("c1", "tide", { x: 700, y: 700 }),
    then: (roam, ext) => {
      assert.equal(roam.block("tide").parent, "page");
      assert.deepEqual(roam.block("harbor").children, ["ropes", "nets"]);
      assert.equal(ext.B.layout.cards.length, 4);
    },
  },
  "pulling a line out and leaving a reference": {
    run: (ext) => ext.fn.pullOut("c1", "ropes", { x: 700, y: 700 }, true),
    then: (roam) => assert.equal(roam.block(roam.block("harbor").children[1]).string, "((ropes))"),
  },
  "moving a line into another card": {
    run: (ext) => ext.fn.pullInto("c1", "tide", { ...pulled(ext, "c2"), parent: "market", order: 1 }),
    then: (roam) => assert.deepEqual(roam.block("market").children, ["bread", "tide", "fish", "plums", "honey"]),
  },
  "moving a line into another card and leaving a reference": {
    run: (ext) => ext.fn.pullInto("c1", "tide", { ...pulled(ext, "c2"), parent: "market", order: "last" }, true),
    then: (roam) => {
      assert.deepEqual(roam.block("market").children, ["bread", "fish", "plums", "honey", "tide"]);
      assert.equal(roam.block(roam.block("harbor").children[0]).string, "((tide))");
    },
  },
  "moving a line down inside its card": {
    run: (ext) => ext.fn.pullInto("c1", "tide", { ...pulled(ext, "c1"), parent: "harbor", order: 2 }),
    then: (roam) => assert.deepEqual(roam.block("harbor").children, ["ropes", "tide", "nets"]),
  },
  "moving a line up inside its card": {
    run: (ext) => ext.fn.pullInto("c1", "nets", { ...pulled(ext, "c1"), parent: "harbor", order: 0 }),
    then: (roam) => assert.deepEqual(roam.block("harbor").children, ["nets", "tide", "ropes"]),
  },
  "combining two cards": {
    run: (ext) => ext.fn.combineCards("c1", "c2", ext.fn.snap()),
    then: (roam, ext) => {
      assert.deepEqual(roam.block("market").children, ["bread", "fish", "plums", "honey", "harbor"]);
      assert.deepEqual(ext.B.layout.cards.map((c) => c.id), ["c2", "c3"]);
      assert.deepEqual(ext.B.layout.edges.map((e) => [e.from, e.to]), [["c2", "c3"]]);
    },
  },
  "splitting a card": {
    run: async (ext) => {
      await ext.fn.splitCard("c2");
      await wait(20); // the new cards are restacked a frame later
    },
    then: (roam, ext) => {
      assert.deepEqual(roam.block("page").children, ["layout", "harbor", "market", "bread", "fish", "plums", "honey", "lamp-0001"]);
      assert.deepEqual(ext.B.layout.cards.slice(3).map((c) => [c.uid, c.x, c.y, c.color]), [["bread", 940, 132, "blue"], ["fish", 940, 276, "blue"], ["plums", 940, 420, "blue"], ["honey", 940, 564, "blue"]]);
    },
  },
};

for (const [name, { run, then }] of Object.entries(VERBS))
  test(`undo after ${name} puts every block and the layout back`, async () => {
    const { roam, ext } = setup();
    const wasBlocks = blocks(roam), wasLayout = structuredClone(ext.B.layout);
    assert.deepEqual(Object.keys(wasBlocks).sort(), ["page", ...BLOCKS].sort());

    await run(ext);
    then(roam, ext);
    assert.equal(ext.B.undo.length, 1);

    await ext.fn.undo();
    assert.deepEqual(blocks(roam), wasBlocks);
    assert.deepEqual(ext.B.layout, wasLayout);
    assert.equal(ext.B.undo.length, 0);
  });

test("undo with nothing to undo says so and writes nothing", async () => {
  const { roam, ext } = setup();
  await ext.fn.undo();
  assert.deepEqual(ext.toasts, ["Nothing to undo"]);
  assert.equal(roam.writes.length, 0);
});

// ---- blocks that changed since the step

const REFUSED = "Those blocks have changed since, so this can't be undone.";
const write = (roam, uid, string) => roam.api.data.block.update({ block: { uid, string } });
const writeUnder = (roam, parent, order = 0) =>
  roam.api.data.block.create({ location: { "parent-uid": parent, order }, block: { uid: "added0001", string: "three paragraphs" } });

// The step on top must be refused: Roam and the board stay as they are, and the step is gone.
async function refused(roam, ext) {
  const wasBlocks = blocks(roam), wasLayout = structuredClone(ext.B.layout), writes = roam.writes.length, steps = ext.B.undo.length;
  await ext.fn.undo();
  assert.equal(ext.toasts.at(-1), REFUSED);
  assert.equal(roam.writes.length, writes);
  assert.deepEqual(blocks(roam), wasBlocks);
  assert.deepEqual(ext.B.layout, wasLayout);
  assert.equal(ext.B.undo.length, steps - 1);
}

// A card open in Roam's editor with [from, to) selected. As in Roam, what is typed reaches the
// block only after the editor loses focus, and not at once.
function editor(globals) {
  const document = {
    execCommand(cmd, ui, text) {
      const ta = document.activeElement, at = ta.selectionStart + text.length;
      ta.value = ta.value.slice(0, ta.selectionStart) + text + ta.value.slice(ta.selectionEnd);
      ta.setSelectionRange(at, at);
      return true;
    },
  };
  const { roam, ext } = setup({ document, ...globals });
  const open = (cardId, uid, from, to) => {
    const ta = {
      id: "block-input-wb-" + uid, value: roam.block(uid).string, selectionStart: from, selectionEnd: to,
      classList: { contains: () => false },
      closest: (sel) => (sel === ".wb-card" ? { dataset: { id: cardId } } : null),
      setSelectionRange(a, b) { ta.selectionStart = a; ta.selectionEnd = b; },
      blur() { setTimeout(() => write(roam, uid, ta.value), 60); },
    };
    const host = { innerHTML: "", querySelector: () => ta };
    ext.B.cardEls.set(cardId, { querySelector: () => host, classList: { remove() {} } });
    ext.B.editing = cardId;
    document.activeElement = ta;
    return ta;
  };
  return { roam, ext, open };
}

const lastUid = (ext) => ext.B.layout.cards.at(-1).uid;
const CREATES = {
  "a paste": async (ext) => { await ext.fn.pasteText("Title\nline one"); return lastUid(ext); },
  "a duplicate": async (ext) => { ext.fn.select(["c1"]); await ext.fn.duplicateSelection(); return lastUid(ext); },
  "Make block": async (ext) => {
    ext.B.layout.cards.push({ id: "n1", note: true, text: "# Rowing\n1. Oars\n2. Rope", x: 0, y: 600, w: 260 });
    await ext.fn.noteToBlock("n1");
    return lastUid(ext);
  },
};

for (const [name, run] of Object.entries(CREATES)) {
  test(`undoing ${name} deletes its block when nothing changed`, async () => {
    const { roam, ext } = setup();
    const was = blocks(roam);
    await run(ext);
    await ext.fn.undo();
    assert.deepEqual(blocks(roam), was);
    assert.ok(!ext.toasts.includes(REFUSED));
  });

  test(`undoing ${name} keeps what was written into the card since`, async () => {
    const { roam, ext } = setup();
    const uid = await run(ext);
    await writeUnder(roam, uid, 1);
    await refused(roam, ext);
    assert.equal(roam.block("added0001").string, "three paragraphs");
    assert.ok(ext.B.layout.cards.some((c) => c.uid === uid));
    assert.equal(ext.B.undo.length, 0);
  });
}

test("any change to a pasted block or the lines under it stops the undo", async () => {
  const line = (roam, uid) => roam.block(uid).children[0];
  const changes = {
    "its text": (roam, uid) => write(roam, uid, "Title, longer"),
    "a line's text": (roam, uid) => write(roam, line(roam, uid), "line one, longer"),
    "a line far down": (roam, uid) => writeUnder(roam, line(roam, uid)),
    "a heading": (roam, uid) => roam.api.data.block.update({ block: { uid, heading: 2 } }),
    "the list style": (roam, uid) => roam.api.data.block.update({ block: { uid, "children-view-type": "numbered" } }),
    "the order of its lines": (roam, uid) => roam.api.data.block.move({ location: { "parent-uid": uid, order: "last" }, block: { uid: line(roam, uid) } }),
    "a line gone": (roam, uid) => roam.api.data.block.delete({ block: { uid: line(roam, uid) } }),
    "the block gone": (roam, uid) => roam.api.data.block.delete({ block: { uid } }),
  };
  for (const [what, change] of Object.entries(changes)) {
    const { roam, ext } = setup();
    await ext.fn.pasteText("Title\nline one\nline two");
    await change(roam, lastUid(ext));
    await refused(roam, ext).catch((e) => { e.message = `${what}: ${e.message}`; throw e; });
  }
});

test("a heading or list style set and taken off again doesn't stop the undo", async () => {
  const { roam, ext } = setup();
  const was = blocks(roam);
  await ext.fn.pasteText("Title\nline one");
  const uid = lastUid(ext);
  await roam.api.data.block.update({ block: { uid, heading: 2, "children-view-type": "numbered" } });
  await roam.api.data.block.update({ block: { uid, heading: 0, "children-view-type": "bullet" } });
  await ext.fn.undo();
  assert.deepEqual(blocks(roam), was);
});

test("one changed copy keeps every copy of a duplicated group", async () => {
  const { roam, ext } = setup();
  ext.fn.select(["c1", "c2"]);
  await ext.fn.duplicateSelection();
  await writeUnder(roam, ext.B.layout.cards.at(-2).uid);
  await refused(roam, ext);
});

test("a reference left behind isn't deleted once something is written under it", async () => {
  const { roam, ext } = setup();
  await ext.fn.pullOut("c1", "ropes", { x: 700, y: 700 }, true);
  await writeUnder(roam, roam.block("harbor").children[1]);
  await refused(roam, ext);
});

test("a refused step leaves the older ones to undo", async () => {
  const { roam, ext } = setup();
  const was = blocks(roam);
  await ext.fn.pullOut("c1", "tide", { x: 700, y: 700 });
  await ext.fn.pasteText("Title");
  const uid = lastUid(ext);
  await writeUnder(roam, uid);
  await refused(roam, ext);
  await ext.fn.undo();
  assert.deepEqual(roam.block("harbor").children, was.harbor.children);
  assert.deepEqual(roam.block(uid).children, ["added0001"]);
});

test("paste, pull a line out of the pasted card, undo twice", async () => {
  const { roam, ext } = setup();
  const was = blocks(roam), wasLayout = structuredClone(ext.B.layout);
  await ext.fn.pasteText("Title\nline one\nline two");
  const card = ext.B.layout.cards.at(-1);
  await ext.fn.pullOut(card.id, roam.block(card.uid).children[0], { x: 700, y: 700 });
  await ext.fn.undo();
  assert.deepEqual(roam.block(card.uid).children.map((u) => roam.block(u).string), ["line one", "line two"]);
  await ext.fn.undo();
  assert.deepEqual(blocks(roam), was);
  assert.deepEqual(ext.B.layout, wasLayout);
  assert.ok(!ext.toasts.includes(REFUSED));
});

// ---- splits

test("undoing a split puts the first child back first, never past the end of the card", async () => {
  const { roam, ext } = setup();
  await VERBS["splitting a card"].run(ext);
  const n = roam.writes.length;
  await ext.fn.undo();
  assert.deepEqual(roam.writes.slice(n).map(([, a]) => [a.block.uid, a.location.order]), [["bread", 0], ["fish", 1], ["plums", 2], ["honey", 3]]);
  assert.deepEqual(roam.block("market").children, ["bread", "fish", "plums", "honey"]);
});

test("a split child that was edited moves back with the edit", async () => {
  const { roam, ext } = setup();
  await VERBS["splitting a card"].run(ext);
  await write(roam, "fish", "Fish on ice, sold by noon");
  await writeUnder(roam, "fish");
  await ext.fn.undo();
  assert.deepEqual(roam.block("market").children, ["bread", "fish", "plums", "honey"]);
  assert.equal(roam.block("fish").string, "Fish on ice, sold by noon");
  assert.deepEqual(roam.block("fish").children, ["added0001"]);
});

test("a split child moved elsewhere since stops the whole undo", async () => {
  const { roam, ext } = setup();
  await VERBS["splitting a card"].run(ext);
  await roam.api.data.block.move({ location: { "parent-uid": "harbor", order: 0 }, block: { uid: "fish" } });
  await refused(roam, ext);
});

test("splitting a page card is undone on the board alone", async () => {
  const { roam, ext } = setup();
  ext.B.layout.cards.push({ id: "c4", uid: "page", x: 0, y: 900, w: 360 });
  ext.fn.refreshAllContent();
  const wasLayout = structuredClone(ext.B.layout);
  await ext.fn.splitCard("c4");
  await wait(20);
  assert.ok(ext.B.layout.cards.length > 4);
  await ext.fn.undo();
  assert.deepEqual(ext.B.layout, wasLayout);
  assert.equal(roam.writes.length, 0);
});

// ---- text pulled out of a card being edited

test("undo right after pulling text out waits for Roam to save the shorter text", async () => {
  const { roam, ext, open } = editor();
  const was = blocks(roam), wasLayout = structuredClone(ext.B.layout);
  const ta = open("c3", "lamp-0001", 6, 25);
  await ext.fn.pullSelection(ta);
  const uid = lastUid(ext);
  assert.equal(roam.block(uid).string, "by the harbor gate");
  assert.equal(ta.value, "A lamp");
  assert.equal(roam.block("lamp-0001").string, "A lamp by the harbor gate"); // not saved yet
  await ext.fn.undo();
  await wait(100); // a save arriving late would put the shorter text back
  assert.deepEqual(blocks(roam), was);
  assert.equal(roam.block(uid), null);
  assert.deepEqual(ext.B.layout, wasLayout);
  assert.ok(!ext.toasts.includes(REFUSED));
});

test("two pulls from one card undo one at a time", async () => {
  const { roam, ext, open } = editor();
  const was = blocks(roam);
  const ta = open("c3", "lamp-0001", 6, 25);
  await ext.fn.pullSelection(ta);
  ta.setSelectionRange(0, 2);
  await ext.fn.pullSelection(ta);
  assert.equal(ta.value, "lamp");
  await ext.fn.undo();
  assert.equal(roam.block("lamp-0001").string, "A lamp");
  await ext.fn.undo();
  assert.deepEqual(blocks(roam), was);
});

test("pulled-out text goes back only if the block it left still reads the same", async () => {
  const { roam, ext, open } = editor();
  const ta = open("c3", "lamp-0001", 6, 25);
  await ext.fn.pullSelection(ta);
  ta.value = "A lamp, newly lit"; // typed on after the pull
  await ext.fn.undo();
  assert.equal(ext.toasts.at(-1), REFUSED);
  assert.equal(roam.block("lamp-0001").string, "A lamp, newly lit");
  assert.equal(roam.block(lastUid(ext)).string, "by the harbor gate");
  assert.equal(ext.B.layout.cards.length, 4);
});

test("undoing a text pull keeps what was written into the new card since", async () => {
  const { roam, ext, open } = editor();
  await ext.fn.pullSelection(open("c3", "lamp-0001", 6, 25));
  ext.fn.exitEdit();
  await wait(160);
  await writeUnder(roam, lastUid(ext));
  await refused(roam, ext);
});

test("undo right after leaving a card sees what was just typed into it", async () => {
  const { roam, ext, open } = editor();
  await ext.fn.pasteText("Title");
  const { id, uid } = ext.B.layout.cards.at(-1);
  open(id, uid, 0, 0).value = "Title and a long thought";
  ext.fn.exitEdit(); // a click on the canvas
  await ext.fn.undo();
  assert.equal(ext.toasts.at(-1), REFUSED);
  assert.equal(roam.block(uid).string, "Title and a long thought");
});

test("pulling all the text out of a card made this session can be undone", async () => {
  const { roam, ext, open } = editor();
  const was = blocks(roam);
  ext.B.newCards.add("c3");
  await ext.fn.pullSelection(open("c3", "lamp-0001", 0, 25));
  await ext.fn.undo();
  assert.deepEqual(blocks(roam), was);
});

test("closing the board while undo waits for Roam changes nothing", async () => {
  const { roam, ext, open } = editor();
  await ext.fn.pullSelection(open("c3", "lamp-0001", 6, 25));
  const undoing = ext.fn.undo();
  ext.B = null;
  await undoing;
  await wait(20);
  assert.equal(roam.block("lamp-0001").string, "A lamp");
  assert.equal(roam.writes.filter(([m]) => m === "data.block.delete").length, 0);
});

// ---- Roam refusing part of an undo

const STOPPED = "Roam didn't accept that undo. Check the cards it touched.";
const quiet = { console: { ...console, warn() {} } };

// From now on Roam turns down the `method` calls that `which` picks out.
function refuse(roam, method, which) {
  const { block } = roam.api.data, real = block[method];
  block[method] = async (a) => {
    if (which(a)) throw new Error("not accepted");
    return real(a);
  };
}

test("pulled-out text stays in its new card if Roam won't put it back", async () => {
  const { roam, ext, open } = editor(quiet);
  await ext.fn.pullSelection(open("c3", "lamp-0001", 6, 25));
  const uid = lastUid(ext), wasLayout = structuredClone(ext.B.layout);
  refuse(roam, "update", (a) => a.block.string === "A lamp by the harbor gate");
  await ext.fn.undo();
  assert.equal(ext.toasts.at(-1), STOPPED);
  assert.equal(roam.block("lamp-0001").string, "A lamp");
  assert.equal(roam.block(uid).string, "by the harbor gate");
  assert.deepEqual(ext.B.layout, wasLayout);
});

test("pulled-out text is back, and its card stays, if Roam won't delete the new block", async () => {
  const { roam, ext, open } = editor(quiet);
  await ext.fn.pullSelection(open("c3", "lamp-0001", 6, 25));
  const uid = lastUid(ext), wasLayout = structuredClone(ext.B.layout);
  refuse(roam, "delete", () => true);
  await ext.fn.undo();
  assert.equal(ext.toasts.at(-1), STOPPED);
  assert.equal(roam.block("lamp-0001").string, "A lamp by the harbor gate");
  assert.equal(roam.block(uid).string, "by the harbor gate");
  assert.deepEqual(ext.B.layout, wasLayout);
});

test("a refused delete stops the rest, and only the deleted copy leaves the board", async () => {
  const { roam, ext } = setup(quiet);
  ext.fn.select(["c1", "c2", "c3"]);
  await ext.fn.duplicateSelection();
  const [one, two, three] = ext.B.layout.cards.slice(3).map((c) => c.uid);
  const wasLayout = structuredClone(ext.B.layout), n = roam.writes.length;
  refuse(roam, "delete", (a) => a.block.uid === two);
  await ext.fn.undo();
  assert.equal(ext.toasts.at(-1), STOPPED);
  assert.deepEqual(roam.writes.slice(n).map(([m, a]) => [m, a.block.uid]), [["data.block.delete", three]]);
  assert.ok(roam.block(one) && roam.block(two));
  const gone = wasLayout.cards.at(-1).id;
  assert.deepEqual(ext.B.layout.cards, wasLayout.cards.filter((c) => c.id !== gone));
  assert.deepEqual(ext.B.layout.edges, wasLayout.edges.filter((e) => e.from !== gone && e.to !== gone));
  assert.equal(ext.B.layout.edges.length, wasLayout.edges.length - 1);
  assert.ok(!ext.B.undoBusy);
});

test("a refused move stops the rest of a split's undo and keeps every card", async () => {
  const { roam, ext } = setup(quiet);
  await VERBS["splitting a card"].run(ext);
  const wasLayout = structuredClone(ext.B.layout), n = roam.writes.length;
  refuse(roam, "move", (a) => a.block.uid === "fish");
  await ext.fn.undo();
  assert.equal(ext.toasts.at(-1), STOPPED);
  assert.deepEqual(roam.writes.slice(n).map(([, a]) => a.block.uid), ["bread"]);
  assert.deepEqual(roam.block("market").children, ["bread"]);
  assert.deepEqual(ext.B.layout, wasLayout);
});

test("undoing a split is refused once the card it came from is deleted", async () => {
  const { roam, ext } = setup();
  await VERBS["splitting a card"].run(ext);
  await roam.api.data.block.delete({ block: { uid: "market" } });
  await refused(roam, ext);
});

test("a read that fails during the check refuses the step and leaves undo working", async () => {
  const steps = {
    "the text": [(ext, open) => ext.fn.pullSelection(open("c3", "lamp-0001", 6, 25)), "pull"],
    "a block to delete": [(ext) => ext.fn.pasteText("Title"), "pull"],
    "a parent": [(ext) => ext.fn.pullOut("c1", "ropes", { x: 700, y: 700 }), "q"],
  };
  for (const [what, [run, read]] of Object.entries(steps)) {
    const { roam, ext, open } = editor(quiet);
    await ext.fn.pullOut("c1", "tide", { x: 700, y: 700 });
    await run(ext, open);
    ext.fn.exitEdit();
    await wait(160);
    const real = roam.api[read];
    roam.api[read] = () => { throw new Error("unreadable"); };
    await refused(roam, ext).catch((e) => { e.message = `${what}: ${e.message}`; throw e; });
    roam.api[read] = real;
    await ext.fn.undo();
    assert.equal(roam.block("tide").parent, "harbor", what);
  }
});

// ---- an arrow-key nudge just before the step

const AFTER_NUDGE = {
  ...CREATES,
  ...Object.fromEntries(Object.entries(VERBS).map(([name, { run }]) => [name, run])),
};
for (const [name, run] of Object.entries(AFTER_NUDGE))
  if (name !== "combining two cards") // a drag, which settles the nudge as it starts
    test(`a nudge just before ${name} is its own step under it`, async () => {
      const { roam, ext } = setup();
      const was = blocks(roam), start = structuredClone(ext.B.layout);
      ext.fn.select(["c1"]);
      ext.fn.nudge("ArrowLeft", 10);
      let nudged;
      if (name === "Make block") { // adds its note before the step
        await run(ext);
        nudged = JSON.parse(ext.B.undo.at(-1).layout);
      } else {
        const twin = setup();
        twin.ext.fn.select(["c1"]);
        twin.ext.fn.nudge("ArrowLeft", 10);
        twin.ext.fn.flushNudge();
        nudged = twin.ext.B.layout;
        await run(ext);
      }
      assert.equal(nudged.cards[0].x, -10);
      assert.equal(nudged.sections[0].x, -50); // grown around the nudged card
      assert.equal(ext.B.undo.length, 2);
      await ext.fn.undo();
      assert.deepEqual(ext.B.layout, nudged);
      assert.deepEqual(blocks(roam), was);
      await ext.fn.undo();
      assert.deepEqual(ext.B.layout.cards.slice(0, 3), start.cards);
      assert.deepEqual(ext.B.layout.sections, start.sections);
      assert.equal(ext.B.undo.length, 0);
    });

test("a drag settles a pending nudge as it starts, so combining is a step of its own", async () => {
  const { roam, ext } = setup();
  const was = blocks(roam), start = structuredClone(ext.B.layout);
  ext.stub({ hitInfo: () => ({ kind: "card", id: "c1" }) });
  ext.B.els.root = { classList: { toggle() {} } };
  ext.fn.select(["c1"]);
  ext.fn.nudge("ArrowLeft", 10);
  ext.fn.onPointerDown({ button: 0, clientX: 50, clientY: 50, detail: 1 });
  const nudged = structuredClone(ext.B.layout);
  assert.equal(nudged.sections[0].x, -50);
  ext.fn.cardById("c1").x = 480; // dragged over the other card
  await ext.fn.combineCards("c1", "c2", ext.B.drag.before);
  await ext.fn.undo();
  assert.deepEqual(ext.B.layout, nudged);
  assert.deepEqual(blocks(roam), was);
  await ext.fn.undo();
  assert.deepEqual(ext.B.layout, start);
  await wait(620); // the nudge's own timer adds nothing later
  assert.equal(ext.B.undo.length, 0);
});

test("arrow keys do nothing while a paste is still being written", async () => {
  const { roam, ext } = setup();
  const was = blocks(roam), start = structuredClone(ext.B.layout);
  const pasting = ext.fn.pasteText("Title\nline one");
  ext.B.sel = new Set(["c1"]);
  ext.fn.nudge("ArrowLeft", 10);
  await pasting;
  assert.deepEqual(ext.B.layout.cards.slice(0, 3), start.cards);
  assert.deepEqual([ext.B.undo.length, ext.B.nudge ?? null], [1, null]);
  await ext.fn.undo();
  assert.deepEqual(ext.B.layout, start);
  assert.deepEqual(blocks(roam), was);
});

test("the undo list holds 200 steps, those that changed Roam included", async () => {
  const { ext } = setup();
  for (let i = 0; i < 203; i++) await ext.fn.pasteText("Title " + i);
  assert.equal(ext.B.undo.length, 200);
});

test("pulling text out says where ⌘Z works", async () => {
  const { ext, open } = editor();
  await ext.fn.pullSelection(open("c3", "lamp-0001", 6, 25));
  assert.equal(ext.toasts.at(-1), "Pulled out into a card · ⌘Z on the board undoes");
});

// ---- after an undo is refused

const REFUSALS = ["Those blocks have changed since, so this can't be undone.", "Roam didn't accept that undo. Check the cards it touched."];
// Two moves of c3, then the verb, then `later` makes its undo refused.
async function thenRefused(verb, later) {
  const { roam, ext } = setup({ requestAnimationFrame: (fn) => fn() });
  const said = [];
  ext.stub({ toast: (msg) => said.push(msg) });
  for (const y of [300, 600]) ext.fn.mutate(() => { ext.fn.cardById("c3").y = y; });
  const old = new Set(ext.B.layout.cards.map((c) => c.id));
  await verb(ext);
  const added = ext.B.layout.cards.filter((c) => !old.has(c.id));
  await later(roam, ext, added);
  const before = structuredClone(ext.B.layout);
  await ext.fn.undo();
  assert.ok(REFUSALS.includes(said.at(-1)), said.at(-1));
  return { roam, ext, added, before, lamp: () => ext.fn.cardById("c3").y };
}
const AFTER = {
  duplicate: [(ext) => { ext.fn.select(["c1", "c2"]); return ext.fn.duplicateSelection(); }, (roam, ext, added) => write(roam, added[0].uid, "New thoughts")],
  split: [(ext) => ext.fn.splitCard("c2"), (roam) => write(roam, "market", "").then(() => roam.api.data.block.move({ location: { "parent-uid": "harbor", order: 0 }, block: { uid: "fish" } }))],
  paste: [(ext) => ext.fn.pasteText("Title\nline"), (roam, ext, added) => write(roam, added[0].uid, "New thoughts")],
};
for (const [name, [verb, later]] of Object.entries(AFTER))
  test(`after a refused undo of ${name}, the next ones leave its cards on the board`, async () => {
    const { ext, added, before, lamp } = await thenRefused(verb, later);
    const now = () => added.map((c) => ext.fn.cardById(c.id));
    assert.ok(added.length);
    for (const y of [300, 0]) {
      await ext.fn.undo();
      assert.equal(lamp(), y);
      assert.deepEqual(now(), added);
      assert.deepEqual(ext.B.layout.edges, before.edges); // a duplicate's line comes with it
    }
    ext.fn.redo();
    assert.equal(lamp(), 300);
    assert.deepEqual(now(), added);
    ext.fn.redo();
    assert.deepEqual(ext.B.layout, before);
  });

test("after a refused undo of Make block, the next ones keep the block's card and don't bring the note back", async () => {
  const { roam, ext } = setup();
  ext.B.layout.cards.push({ id: "n1", note: true, text: "Rowing", x: 0, y: 600, w: 260, h: 80, color: "blue" });
  for (const x of [50, 90]) ext.fn.mutate(() => { ext.fn.cardById("n1").x = x; ext.fn.cardById("c3").x = 1000 + x; });
  await ext.fn.noteToBlock("n1");
  const { uid } = ext.fn.cardById("n1");
  await write(roam, uid, "Rowing at dawn, and what it asks of the crew");
  await ext.fn.undo();
  for (const x of [1050, 1000]) {
    await ext.fn.undo();
    const shown = ext.B.layout.cards.filter((c) => c.id === "n1");
    assert.deepEqual([shown.length, shown[0].uid, shown[0].note, shown[0].text, shown[0].color], [1, uid, undefined, undefined, "blue"]);
    assert.equal(ext.fn.cardById("c3").x, x);
  }
});

test("an undo Roam stopped partway keeps the cards that are left, and not the one whose block it deleted", async () => {
  const { ext, added, lamp } = await thenRefused(AFTER.duplicate[0], (roam, ext, added) => refuse(roam, "delete", (a) => a.block.uid === added[0].uid));
  assert.equal(added.length, 2);
  for (const y of [300, 0]) {
    await ext.fn.undo();
    assert.equal(lamp(), y);
    assert.deepEqual(ext.B.layout.cards.map((c) => c.id), ["c1", "c2", "c3", added[0].id]);
    assert.deepEqual(ext.B.layout.edges.map((e) => e.id), ["e1", "e2"]);
  }
});

test("a line drawn to a kept card stays, one to a card that goes does not, and a card taken off stays off", async () => {
  const { roam, ext } = setup();
  await ext.fn.pasteText("Going");
  const going = ext.B.layout.cards.at(-1).id;
  await ext.fn.pasteText("Staying");
  const staying = ext.B.layout.cards.at(-1), ids = (id) => ext.B.layout.edges.filter((e) => e.from === id || e.to === id).map((e) => e.id);
  await write(roam, staying.uid, "Staying, and written in");
  await ext.fn.undo(); // refused
  ext.B.layout.edges.push({ id: "e8", from: "c1", to: staying.id }, { id: "e9", from: staying.id, to: going });
  await ext.fn.undo(); // takes back "Going"
  assert.equal(ext.fn.cardById(going), undefined);
  assert.deepEqual(ids(staying.id), ["e8"]);

  const other = setup();
  other.ext.fn.mutate(() => { other.ext.fn.cardById("c3").y = 300; });
  await other.ext.fn.pasteText("Off again");
  const c = other.ext.B.layout.cards.at(-1);
  await write(other.roam, c.uid, "Written in");
  await other.ext.fn.undo(); // refused
  other.ext.B.layout.cards = other.ext.B.layout.cards.filter((x) => x.id !== c.id);
  await other.ext.fn.undo();
  assert.equal(other.ext.fn.cardById(c.id), undefined);
});

test("a kept card goes with its section, and a pasted section comes with its cards", async () => {
  const inside = (ext, c, s) => ext.fn.centerIn(ext.fn.cardRect(c), s);
  const { roam, ext } = setup();
  ext.fn.mutate(() => { for (const id of ["c1", "c2", "s1"]) (ext.fn.cardById(id) || ext.fn.secById(id)).x += 3000; });
  await ext.fn.pullOut("c1", "tide", { x: 3300, y: 320 });
  const line = ext.B.layout.cards.at(-1);
  assert.ok(inside(ext, line, ext.fn.secById("s1")));
  const place = () => [ext.fn.cardById(line.id).x - ext.fn.secById("s1").x, ext.fn.cardById(line.id).y - ext.fn.secById("s1").y], was = place();
  await write(roam, "tide", "High tide");
  await roam.api.data.block.move({ location: { "parent-uid": "harbor", order: 0 }, block: { uid: "tide" } });
  await ext.fn.undo(); // refused
  await ext.fn.undo();
  assert.equal(ext.fn.secById("s1").x, -40);
  assert.deepEqual(place(), was); // where it was in it, too

  const two = setup();
  two.ext.fn.mutate(() => { two.ext.fn.cardById("c3").y = 900; });
  two.ext.fn.select(["s1", "c1", "c2"]);
  await two.ext.fn.duplicateSelection();
  const sec = two.ext.B.layout.sections.at(-1), copy = two.ext.B.layout.cards.at(-1);
  await write(two.roam, copy.uid, "Written in");
  await two.ext.fn.undo(); // refused
  await two.ext.fn.undo();
  assert.deepEqual(two.ext.B.layout.sections.map((s) => s.id), ["s1", sec.id]);
});

test("a kept card isn't put beside an older card that shows the same block", async () => {
  const { roam, ext } = setup();
  ext.B.layout.cards.push({ id: "t1", uid: "tide", x: 0, y: 900, w: 360 });
  ext.fn.mutate(() => { ext.B.layout.cards = ext.B.layout.cards.filter((c) => c.id !== "t1"); });
  await ext.fn.pullOut("c1", "tide", { x: 700, y: 700 });
  await roam.api.data.block.move({ location: { "parent-uid": "harbor", order: 0 }, block: { uid: "tide" } });
  await ext.fn.undo(); // refused
  await ext.fn.undo();
  assert.deepEqual(ext.B.layout.cards.filter((c) => c.uid === "tide").map((c) => c.id), ["t1"]);
});

test("after a refused undo of combine, the dragged card doesn't come back while its block is inside the other", async () => {
  const { roam, ext } = setup();
  for (const y of [300, 600]) ext.fn.mutate(() => { ext.fn.cardById("c3").y = y; });
  await ext.fn.combineCards("c1", "c2", ext.fn.snap());
  refuse(roam, "move", () => true);
  await ext.fn.undo(); // refused by Roam
  assert.equal(roam.block("harbor").parent, "market");
  for (const y of [300, 0]) {
    await ext.fn.undo();
    assert.equal(ext.fn.cardById("c3").y, y);
    assert.deepEqual(ext.B.layout.cards.map((c) => c.id), ["c2", "c3"]);
    assert.deepEqual(ext.B.layout.edges.map((e) => [e.id, e.from, e.to]), [["e2", "c2", "c3"]]); // as combining left it
  }
});

test("a card taken off by hand comes back, also when its block is inside another card's", async () => {
  const { ext } = setup();
  ext.B.layout.cards.push({ id: "t1", uid: "tide", x: 0, y: 900, w: 360 });
  ext.fn.mutate(() => { ext.B.layout.cards = ext.B.layout.cards.filter((c) => c.id !== "t1"); });
  await ext.fn.undo();
  assert.ok(ext.fn.cardById("t1"));
});

// ---- Roam not answering an undo

test("an undo Roam never answers lets the board go after 5 seconds, and says so", async () => {
  const said = [], { roam, ext } = setup();
  ext.stub({ toast: (msg) => said.push(msg) });
  await ext.fn.pasteText("Title");
  await ext.fn.pasteText("Other");
  const { block } = roam.api.data, del = block.delete;
  block.delete = () => new Promise(() => {});
  ext.fn.undo();
  await until(() => said.length);
  assert.equal(said.at(-1), "Roam hasn't answered, so that undo didn't finish. Check the page “Board”.");
  assert.ok(!ext.B.undoBusy);
  block.delete = del;
  await ext.fn.pasteText("More"); // everything works again
  await ext.fn.undo();
  assert.equal(ext.B.layout.cards.length, 5);
});

test("an undo answered late takes back only its own step, whatever was done since", async () => {
  const verbs = {
    duplicate: AFTER.duplicate[0], split: AFTER.split[0], paste: AFTER.paste[0],
    combine: (ext) => ext.fn.combineCards("c1", "c2", ext.fn.snap()),
    "Make block": (ext) => ext.fn.noteToBlock("n1"),
    "pull out": (ext) => ext.fn.pullOut("c1", "tide", { x: 700, y: 700 }),
  };
  await Promise.all(Object.entries(verbs).flatMap(([name, verb]) => [true, false].map(async (busy) => {
    const { roam, ext } = setup({ requestAnimationFrame: (fn) => fn() }), was = blocks(roam), said = [];
    ext.stub({ toast: (msg) => said.push(msg) });
    ext.B.layout.cards.push({ id: "n1", note: true, text: "Rowing", x: 0, y: 600, w: 260, h: 80 });
    const start = structuredClone(ext.B.layout);
    await verb(ext);
    const { block } = roam.api.data, waiting = [];
    for (const m of ["delete", "move"]) { const run = block[m]; block[m] = (a) => new Promise((r) => waiting.push(() => r(run(a)))); }
    const undone = ext.fn.undo();
    await until(() => said.some((msg) => msg.startsWith("Roam hasn't answered")));
    if (busy) {
      ext.fn.mutate(() => { ext.fn.cardById("c3").y = 700; });
      ext.fn.mutate(() => { ext.B.layout.cards.push({ id: "n2", note: true, text: "Newer", x: 900, y: 900, w: 260 }); });
    }
    let over = false;
    undone.then(() => { over = true; });
    while (!over) { waiting.splice(0).forEach((go) => go()); await wait(5); }
    const ids = (l) => l.cards.map((c) => [c.id, c.uid, c.text]).sort();
    assert.deepEqual(blocks(roam), was, name);
    assert.deepEqual(ids(ext.B.layout), ids(start).concat(busy ? [["n2", undefined, "Newer"]] : []).sort(), name);
    assert.deepEqual(ext.B.layout.edges.map((e) => JSON.stringify(e)).sort(), start.edges.map((e) => JSON.stringify(e)).sort(), name);
    assert.equal(ext.fn.cardById("c3").y, busy ? 700 : 0, name);
    assert.equal(said.at(-1), "Roam answered after all, and that undo is finished.", name);
    if (!busy) return;
    for (const left of [["n1", "c1", "c2", "c3"], ["n1", "c1", "c2", "c3"]]) { // the newer steps don't bring its cards back
      await ext.fn.undo();
      assert.deepEqual(ids(ext.B.layout), ids(start), name + left.length);
    }
    assert.equal(ext.fn.cardById("c3").y, 0, name);
  })));
});

test("restoring a layout lets the board go after 5 seconds, and doesn't put it over newer work later", async () => {
  // Slow either way: what was typed is still being saved, or the copy is being kept.
  await Promise.all(["typing", "copy"].map(async (slow) => {
    const { ext } = setup(), said = [], entry = { board: ext.B.layoutUid, raw: JSON.stringify({ v: 1, cards: [], sections: [], edges: [] }) };
    ext.stub({ toast: (msg) => said.push(msg) });
    const { history } = ext.B, { add } = history;
    let answer;
    const wait5 = new Promise((r) => { answer = r; });
    if (slow === "typing") ext.B.roamSaved = wait5;
    else history.add = () => wait5;
    const restored = ext.fn.restoreLayout(entry);
    await until(() => said.length);
    assert.deepEqual([said, !!ext.B.undoBusy], [["The board was busy, so nothing was restored. Try again."], false], slow);
    ext.B.roamSaved = null;
    history.add = add;
    await ext.fn.pasteText("Newer");
    const now = structuredClone(ext.B.layout);
    answer(true);
    assert.equal(await restored, false, slow);
    assert.deepEqual([ext.B.layout, said.length], [now, 1], slow);
  }));
});

test("once an undo is answered late, the ones before it work as if it had been quick", async () => {
  const { roam, ext } = setup(), said = [];
  ext.stub({ toast: (msg) => said.push(msg) });
  ext.B.layout.cards.push({ id: "n1", note: true, text: "Rowing", x: 0, y: 600, w: 260, h: 80 });
  ext.fn.mutate(() => { ext.fn.cardById("n1").y = 900; });
  await ext.fn.noteToBlock("n1");
  const del = slow(roam, "delete"), undone = ext.fn.undo();
  await until(() => said.some((msg) => msg.startsWith("Roam hasn't answered")));
  del.go();
  await undone;
  assert.deepEqual([ext.fn.cardById("n1").text, ext.fn.cardById("n1").y], ["Rowing", 900]);
  await ext.fn.undo();
  assert.equal(ext.fn.cardById("n1").y, 600);
});

test("the 5 seconds are for each answer, not for a whole undo", async () => {
  const { roam, ext } = setup(), said = [];
  ext.stub({ toast: (msg) => said.push(msg) });
  await ext.fn.pasteText("Title");
  ext.B.roamSaved = wait(3000);
  const { block } = roam.api.data, run = block.delete;
  block.delete = async (a) => { await wait(3000); return run(a); };
  await ext.fn.undo();
  assert.deepEqual([said.filter((msg) => /answered/.test(msg)), ext.B.layout.cards.length], [[], 3]);
});

// ---- what is written while an undo is under way

const SOME = "Some of those blocks have changed since, so only part of that was undone. Check the cards it touched.";
// The first write of a kind waits for `go()`.
function slow(roam, name) {
  const { block } = roam.api.data, run = block[name];
  let go;
  block[name] = async (a) => { block[name] = run; await new Promise((r) => { go = r; }); return run(a); };
  return { go: () => go(), started: () => until(() => go) };
}

test("an undo looks at each block again just before it changes it, however late that is", async () => {
  const write = (roam, uid, string) => roam.api.data.block.update({ block: { uid, string } });
  const meanwhile = {
    "written in": async (roam, ext, uid) => { await write(roam, uid, "New thoughts"); },
    "a line under it": async (roam, ext, uid) => { await roam.api.data.block.create({ location: { "parent-uid": uid, order: "last" }, block: { uid: "new-00001", string: "New" } }); },
    "the cursor in it": async (roam, ext, uid, doc) => { ext.fn.onFocusIn({ target: { tagName: "TEXTAREA", id: "block-input-x-" + uid } }); },
  };
  await Promise.all(Object.entries(meanwhile).flatMap(([name, act]) => [100, 5200].map(async (ms) => {
    const { roam, ext } = setup(), said = [], what = `${name}, after ${ms} ms`;
    ext.stub({ toast: (msg) => said.push(msg) });
    ext.fn.select(["c1", "c2"]);
    await ext.fn.duplicateSelection();
    const [first, second] = ext.B.layout.cards.slice(3), first0 = blocks(roam, first.uid), held = slow(roam, "delete");
    const undone = ext.fn.undo();
    await held.started();
    await wait(ms);
    await act(roam, ext, first.uid);
    held.go();
    await undone;
    assert.ok(roam.block(first.uid), what);
    assert.ok(!roam.block(second.uid), what);
    assert.deepEqual(ext.B.layout.cards.slice(3).map((c) => c.id), [first.id], what);
    assert.equal(said.at(-1), SOME, what);
    ext.fn.mutate(() => { ext.fn.cardById("c3").y = 90; });
    await ext.fn.undo();
    assert.ok(ext.fn.cardById(first.id), what);
    if (name === "the cursor in it") assert.deepEqual(blocks(roam, first.uid), first0);
  })));
});

test("a line moved to another card while Split is being undone stays there", async () => {
  await Promise.all([100, 5200].map(async (ms) => {
    const { roam, ext } = setup(), said = [];
    ext.stub({ toast: (msg) => said.push(msg) });
    await ext.fn.splitCard("c2");
    await wait(50);
    const held = slow(roam, "move"), undone = ext.fn.undo(); // the first line goes back first
    await held.started();
    await wait(ms);
    await roam.api.data.block.move({ location: { "parent-uid": "harbor", order: 0 }, block: { uid: "plums" } });
    held.go();
    await undone;
    assert.equal(roam.block("plums").parent, "harbor");
    assert.equal(said.at(-1), SOME);
  }));
});

test("work done while a slow undo is under way stays, and has its own steps", async () => {
  for (const when of ["while text is being saved", "during the undo"]) {
    const { roam, ext } = setup(), c3 = () => ext.fn.cardById("c3"), was = structuredClone(ext.B.layout);
    ext.B.undo = [];
    await ext.fn.pasteText("Title");
    const held = slow(roam, "delete");
    if (when !== "during the undo") ext.B.roamSaved = wait(100);
    const undone = ext.fn.undo();
    when === "during the undo" ? await held.started() : await wait(20);
    ext.fn.mutate(() => { c3().y = 700; });
    ext.fn.mutate(() => { ext.B.layout.cards.push({ id: "n2", note: true, text: "Newer", x: 900, y: 900, w: 260 }); });
    await held.started();
    held.go();
    await undone;
    assert.deepEqual(ext.B.layout.cards.map((c) => c.id), ["c1", "c2", "c3", "n2"], when);
    assert.equal(c3().y, 700, when);
    await ext.fn.undo();
    assert.deepEqual([ext.fn.cardById("n2"), c3().y], [undefined, 700], when);
    await ext.fn.undo();
    assert.deepEqual([ext.B.layout, ext.B.undo.length], [was, 0], when);
    ext.fn.redo(); ext.fn.redo();
    assert.deepEqual([ext.fn.cardById("n2").text, c3().y], ["Newer", 700], when);
  }
});

test("after an undo that went only partway, a later one doesn't bring back a card whose block it deleted", async () => {
  const { roam, ext } = setup();
  ext.fn.select(["c1", "c2"]);
  await ext.fn.duplicateSelection();
  const [first, second] = ext.B.layout.cards.slice(3), held = slow(roam, "delete"), undone = ext.fn.undo();
  await held.started();
  ext.fn.mutate(() => { ext.fn.cardById("c3").y = 90; }); // a step that holds both copies
  await roam.api.data.block.update({ block: { uid: first.uid, string: "New" } });
  held.go();
  await undone;
  await ext.fn.undo();
  assert.deepEqual([ext.fn.cardById("c3").y, !!ext.fn.cardById(first.id), !!ext.fn.cardById(second.id)], [0, true, false]);
});

// ---- redo of steps that changed Roam

const REDO_REFUSED = "Those blocks have changed since, so nothing was changed.";
const PULLS = {
  "pulling text out": async (ext, open) => ext.fn.pullSelection(open("c3", "lamp-0001", 6, 25)),
};

for (const [name, run] of [...Object.entries(VERBS).map(([k, v]) => [k, v.run]), ...Object.entries(CREATES), ...Object.entries(PULLS)])
  test(`redo after undoing ${name} does it again, as often as asked`, async () => {
    const { roam, ext, open } = editor();
    await run(ext, open);
    await ext.fn.undo();
    const wasBlocks = blocks(roam), wasLayout = structuredClone(ext.B.layout);
    await ext.fn.redo();
    const didBlocks = blocks(roam), didLayout = structuredClone(ext.B.layout);
    assert.notDeepEqual(didBlocks, wasBlocks);
    for (let i = 0; i < 2; i++) {
      await ext.fn.undo();
      assert.deepEqual(blocks(roam), wasBlocks);
      assert.deepEqual(ext.B.layout, wasLayout);
      await ext.fn.redo();
      assert.deepEqual(blocks(roam), didBlocks);
      assert.deepEqual(ext.B.layout, didLayout);
    }
    assert.equal(ext.B.redo.length, 0);
    assert.equal(ext.B.undoBusy, false);
  });

test("redo gives back exactly what the undo took: blocks, uids and layout", async () => {
  for (const [name, run] of [...Object.entries(VERBS).map(([k, v]) => [k, v.run]), ...Object.entries(CREATES)]) {
    const { roam, ext } = setup();
    await run(ext);
    await wait(20);
    const did = blocks(roam), layout = structuredClone(ext.B.layout);
    await ext.fn.undo();
    await ext.fn.redo();
    assert.deepEqual(blocks(roam), did, name);
    assert.deepEqual(ext.B.layout, layout, name);
  }
});

test("a mixed run of steps is undone and redone in order", async () => {
  const { roam, ext } = setup(), states = [], state = () => structuredClone([blocks(roam), ext.B.layout]);
  const steps = [
    () => ext.fn.mutate(() => { ext.fn.cardById("c3").y = 500; }),
    () => ext.fn.pullOut("c1", "tide", { x: 700, y: 700 }),
    () => ext.fn.mutate(() => { ext.fn.cardById("c2").y = 90; }),
    () => ext.fn.pasteText("Title\nline one\nline two"),
    () => ext.fn.combineCards("c1", "c2", ext.fn.snap()),
    () => ext.fn.mutate(() => { ext.fn.cardById("c2").x = 20; }),
  ];
  for (const step of steps) { states.push(state()); await step(); }
  states.push(state());
  for (let i = steps.length - 1; i >= 0; i--) { await ext.fn.undo(); assert.deepEqual(state(), states[i], "undo to " + i); }
  for (let i = 1; i <= steps.length; i++) { await ext.fn.redo(); assert.deepEqual(state(), states[i], "redo to " + i); }
  await ext.fn.redo();
  assert.equal(ext.toasts.at(-1), "Nothing to redo");
  assert.equal(ext.B.undo.length, steps.length);
});

test("undo and redo pressed quickly one after another keep their order", async () => {
  const { roam, ext } = setup();
  await ext.fn.pullOut("c1", "tide", { x: 700, y: 700 });
  await ext.fn.combineCards("c1", "c2", ext.fn.snap());
  const did = blocks(roam), layout = structuredClone(ext.B.layout);
  await Promise.all([ext.fn.undo(), ext.fn.undo(), ext.fn.redo(), ext.fn.redo()]);
  assert.deepEqual(blocks(roam), did);
  assert.deepEqual(ext.B.layout, layout);
});

test("a redone block has its list style, alignment, props and folded lines again", async () => {
  const { roam, ext } = setup();
  await ext.fn.pasteText("Title\nline one\nline two");
  const uid = lastUid(ext), line = roam.block(uid).children[0], { api } = roam;
  await api.data.block.update({ block: { uid: line, open: false, props: { note: { deep: [1, { a: "b" }] } } } });
  await ext.fn.undo();
  await ext.fn.redo();
  const pulled = () => api.pull("[:block/uid :block/string :block/open :block/props :block/heading :children/view-type]", [":block/uid", line]);
  assert.equal(pulled()[":block/open"], false);
  assert.deepEqual(roam.block(line).props, { note: { deep: [1, { a: "b" }] } });
});

test("new work after an undo leaves nothing to redo", async () => {
  for (const work of [(ext) => ext.fn.mutate(() => { ext.fn.cardById("c3").y = 9; }), (ext) => ext.fn.pasteText("Other")]) {
    const { roam, ext } = setup();
    await ext.fn.combineCards("c1", "c2", ext.fn.snap());
    await ext.fn.undo();
    await work(ext);
    const was = blocks(roam);
    await ext.fn.redo();
    assert.equal(ext.toasts.at(-1), "Nothing to redo");
    assert.deepEqual(blocks(roam), was);
  }
});

test("redo is refused if a block isn't as the undo left it, and works once it is", async () => {
  const { roam, ext, open } = editor();
  await PULLS["pulling text out"](ext, open);
  await ext.fn.undo();
  await write(roam, "lamp-0001", "A lamp, repainted");
  const was = blocks(roam), layout = structuredClone(ext.B.layout), n = roam.writes.length;
  await ext.fn.redo();
  assert.equal(ext.toasts.at(-1), REDO_REFUSED);
  assert.equal(roam.writes.length, n);
  assert.deepEqual([blocks(roam), ext.B.layout], [was, layout]);
  await write(roam, "lamp-0001", "A lamp by the harbor gate");
  await ext.fn.redo();
  assert.equal(roam.block("lamp-0001").string, "A lamp");
});

test("redo is refused if a block it moves, or where it goes, is gone or elsewhere", async () => {
  const { block } = setup().roam.api.data;
  assert.ok(block);
  for (const change of [
    (data) => data.block.delete({ block: { uid: "harbor" } }),
    (data) => data.block.delete({ block: { uid: "market" } }),
    (data) => data.block.move({ location: { "parent-uid": "lamp-0001", order: 0 }, block: { uid: "harbor" } }),
  ]) {
    const { roam, ext } = setup();
    await ext.fn.combineCards("c1", "c2", ext.fn.snap());
    await ext.fn.undo();
    await change(roam.api.data);
    const was = blocks(roam), n = roam.writes.length;
    await ext.fn.redo();
    assert.equal(ext.toasts.at(-1), REDO_REFUSED);
    assert.deepEqual([blocks(roam), roam.writes.length], [was, n]);
  }
});

test("if Roam refuses part of a redo, the rest is taken back, and it can be tried again", async () => {
  const all = { ...Object.fromEntries(Object.entries(VERBS).map(([k, v]) => [k, v.run])), ...CREATES, ...PULLS };
  for (const [name, method] of [["splitting a card", "move"], ["a paste", "create"], ["Make block", "create"], ["pulling text out", "update"], ["pulling a line out and leaving a reference", "move"]]) {
    const { roam, ext, open } = editor(quiet);
    await all[name](ext, open);
    if (PULLS[name]) ext.fn.exitEdit();
    await wait(100); // the shorter text is saved by then
    const did = blocks(roam);
    await ext.fn.undo();
    const was = blocks(roam), layout = structuredClone(ext.B.layout), { block } = roam.api.data, real = block[method];
    let n = 0;
    block[method] = async (a) => { if (++n === (method === "update" ? 1 : name === "pulling a line out and leaving a reference" ? 1 : 2)) throw new Error("not accepted"); return real(a); };
    await ext.fn.redo();
    assert.equal(ext.toasts.at(-1), "Roam didn't accept that, so nothing was changed.", name);
    assert.deepEqual([blocks(roam), ext.B.layout], [was, layout], name);
    block[method] = real;
    await ext.fn.redo();
    assert.deepEqual(blocks(roam), did, name);
  }
});

test("closing the board during a redo takes it back", async () => {
  const { roam, ext } = setup(quiet), said = [];
  ext.stub({ notice: (msg) => said.push(msg) });
  await ext.fn.pasteText("Title\nline one");
  await ext.fn.undo();
  const was = blocks(roam), held = slow(roam, "create"), redone = ext.fn.redo();
  await held.started();
  ext.B = null;
  held.go();
  await redone;
  assert.deepEqual(blocks(roam), was);
  assert.equal(said.at(-1), "The board closed before that was finished, so it was taken back.");
});

test("work done while a slow redo is under way stays, and has its own step", async () => {
  const { roam, ext } = setup();
  await ext.fn.combineCards("c1", "c2", ext.fn.snap());
  await ext.fn.undo();
  const held = slow(roam, "move"), redone = ext.fn.redo();
  await held.started();
  ext.fn.mutate(() => { ext.fn.cardById("c3").y = 700; });
  held.go();
  await redone;
  assert.equal(roam.block("harbor").parent, "market");
  assert.deepEqual(ext.B.layout.cards.map((c) => [c.id, c.y]), [["c2", 0], ["c3", 700]]);
  await ext.fn.undo();
  assert.equal(roam.block("harbor").parent, "page");
  assert.deepEqual(ext.B.layout.cards.map((c) => [c.id, c.y]).sort(), [["c1", 0], ["c2", 0], ["c3", 700]]);
});

test("an undo that went only partway leaves nothing to redo", async () => {
  const { roam, ext } = setup(quiet);
  await VERBS["splitting a card"].run(ext);
  refuse(roam, "move", (a) => a.block.uid === "fish");
  await ext.fn.undo();
  await ext.fn.redo();
  assert.equal(ext.toasts.at(-1), "Nothing to redo");
});

test("a redone block goes to the end if its page has fewer blocks by then", async () => {
  const { roam, ext } = setup();
  await ext.fn.pasteText("Title");
  const uid = lastUid(ext);
  await ext.fn.undo();
  await roam.api.data.block.delete({ block: { uid: "lamp-0001" } });
  await ext.fn.redo();
  assert.deepEqual(roam.block("page").children, ["layout", "harbor", "market", uid]);
  assert.equal(roam.writes.filter(([m]) => m === "data.block.create").at(-1)[1].location.order, 3);
});

test("a redo Roam answers late lets the board go, can't run twice, and still finishes as one step", async () => {
  const said = [], { roam, ext } = setup();
  ext.stub({ toast: (msg) => said.push(msg) });
  await ext.fn.pasteText("Title");
  const uid = lastUid(ext), did = blocks(roam);
  await ext.fn.undo();
  const was = blocks(roam), held = slow(roam, "create"), redone = ext.fn.redo();
  await until(() => said.some((msg) => msg.startsWith("Roam hasn't answered")));
  assert.equal(ext.B.undoBusy, false);
  await ext.fn.redo();
  assert.equal(said.at(-1), "Nothing to redo");
  ext.fn.mutate(() => { ext.fn.cardById("c3").y = 700; });
  held.go();
  await redone;
  assert.equal(said.at(-1), "Roam answered after all, and that change is finished. ⌘Z undoes it.");
  assert.deepEqual(blocks(roam), did);
  assert.deepEqual(ext.B.layout.cards.map((c) => [c.uid, c.uid === uid || c.y]), [["harbor", 0], ["market", 0], ["lamp-0001", 700], [uid, true]]);
  await ext.fn.undo();
  assert.deepEqual(blocks(roam), was);
  assert.equal(ext.fn.cardById("c3").y, 700);
});
