// The board's real interface in a small fake page: what opening and closing leaves behind, and the
// paths from a key, a button or a drop to what it does.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";

const PROP = "workbench-layout", LOST = "The last changes to this board weren't saved.";
const card = (id, uid, x, y, more = {}) => ({ id, uid, x, y, w: 360, h: 100, ...more });
const saved = (cards, more = {}) => ({ [PROP]: JSON.stringify({ v: 1, cards, sections: [], edges: [], ...more }) });
const TOWN = () => [
  { uid: "town", title: "Town", children: [
    { uid: "townWb", string: "{{workbench}}", props: saved([card("c1", "harbor-01", 100, 300), card("c2", "market-01", 600, 300)]) },
    { uid: "harbor-01", string: "The harbor", children: [{ uid: "tide-0001", string: "High tide" }, { uid: "ropes-001", string: "Ropes" }, { uid: "nets-0001", string: "Nets" }] },
    { uid: "market-01", string: "The market" },
    { uid: "lamp-0001", string: "A lamp" },
  ] },
  { uid: "port", title: "Port", children: [{ uid: "portWb", string: "{{workbench}}", props: saved([card("k1", "keel-0001", 100, 300)]) }, { uid: "keel-0001", string: "Keel" }] },
  { uid: "other", title: "Other" },
];

async function open(page = "town") {
  const t = realBoard(TOWN()), { fn } = t.ext;
  fn.onload();
  // The saved view, so that a card's place on the board is its place on screen.
  t.view = (v = { x: 0, y: 0, s: 1 }) => { t.ext.B.view = v; fn.applyView(); };
  t.open = async (uid) => { fn.openBoardFor(uid); await t.clock.advance(1500); };
  t.edit = async (id, at) => { fn.enterEdit(id, at); await t.clock.advance(800); return t.page.document.activeElement; };
  t.stored = (uid = "townWb") => JSON.parse(t.roam.block(uid).props[PROP]);
  t.root = () => t.ext.B.els.root;
  t.slowSave = (ms) => {
    const { block } = t.roam.api.data, { update } = block;
    block.update = (a) => (a.block.props ? new Promise((r) => t.clock.globals.setTimeout(() => r(update(a)), ms)) : update(a));
  };
  if (page) { await t.open(page); t.view(); }
  return t;
}
const move = (t, x) => t.ext.fn.mutate(() => { t.ext.fn.cardById("c1").x = x; });
const paste = (t, text, files = []) => t.page.send(t.page.document.activeElement, "paste", { clipboardData: { files, getData: () => text } });

// ---- what is left behind

test("opening, using and closing a board leaves nothing behind, and neither does unloading", async () => {
  const t = await open(null), { page } = t, { document } = page;
  const left = () => ({ listeners: page.listeners(), watches: t.watched(), sizes: page.observers.size, styles: page.head.children.length, body: page.body.children.length, main: page.main.children.length, open: page.body.classList.contains("wb-open"), timers: t.timers().length });
  const loaded = left();
  assert.equal(loaded.styles, 1);
  for (let i = 0; i < 3; i++) {
    await t.open(i % 2 ? "port" : "town");
    assert.ok(t.watched() > 1 && page.observers.size > 0);
    const { fn } = t.ext, id = t.ext.B.layout.cards[0].id;
    await t.edit(id);
    fn.exitEdit();
    fn.toggleOutline();
    fn.openPalette();
    t.ext.B.palette.close();
    fn.openCompile();
    t.press("Text size, font, theme, compile, layout history, shortcuts", t.root());
    fn.startPresent();
    await t.clock.advance(500);
    fn.newNoteAt(900, 900);
    await t.clock.advance(100);
    fn.closeBoard(); // with all of it open
    await t.clock.advance(12e3);
    assert.deepEqual(left(), loaded, `after ${i + 1}`);
  }
  await t.open("town");
  t.ext.fn.onunload();
  await t.clock.advance(12e3);
  assert.deepEqual(left(), { ...loaded, listeners: 0, styles: 0 });
  assert.equal(page.window.__workbench, undefined);
  assert.equal(t.roam.commands.size, 0);
  assert.equal(document.activeElement, page.body);
  // And it can be loaded again.
  t.ext.fn.onload();
  await t.open("town");
  assert.equal(t.ext.B.pageUid, "town");
});

test("a second copy of the extension stays idle, and unloading it leaves the first alone", async () => {
  const t = await open(), before = t.page.listeners(), mine = t.page.window.__workbench, second = t.load();
  second.fn.onload();
  assert.deepEqual([t.page.listeners(), t.page.head.children.length, t.roam.commands.size, t.page.window.__workbench], [before, 1, 2, mine]);
  second.fn.onunload();
  assert.deepEqual([t.page.listeners(), t.page.head.children.length, t.page.window.__workbench, !!t.ext.B], [before, 1, mine, true]);
});

// ---- dialogs

test("a Compile dialog left open doesn't take the next board's keys", async () => {
  const t = await open();
  t.ext.fn.openCompile();
  await t.open("port");
  assert.equal(t.ext.B.palette ?? null, null);
  t.page.key("k", { metaKey: true });
  await t.clock.advance(300);
  const box = t.page.document.activeElement;
  assert.equal(box.tagName, "INPUT");
  const e = t.page.key("Enter");
  await t.clock.advance(1000);
  assert.deepEqual([e.prevented, t.roam.writes.filter(([m]) => m === "data.page.create").length], [true, 0]);
  assert.ok(!t.page.key("a").prevented); // typed, not swallowed
});

// ---- presenting

test("a paste while presenting, or during a drag, does nothing", async () => {
  const t = await open();
  t.ext.fn.startPresent();
  await t.clock.advance(500);
  paste(t, "Title\nline");
  paste(t, "", [{ name: "a.pdf", type: "application/pdf" }]);
  await t.clock.advance(1000);
  t.ext.fn.stopPresent();
  t.ext.B.drag = { mode: "marquee" };
  paste(t, "Title\nline");
  t.ext.B.drag = null;
  await t.clock.advance(1000);
  assert.deepEqual(t.roam.writes, []);
  assert.equal(t.ext.B.layout.cards.length, 2);
  paste(t, "Title\nline"); // otherwise it works
  await t.clock.advance(1000);
  assert.equal(t.ext.B.layout.cards.length, 3);
});

test("undo and redo keys don't reach Roam while presenting, and change nothing", async () => {
  const t = await open();
  move(t, 140);
  t.ext.fn.startPresent();
  await t.clock.advance(500);
  for (const [key, more] of [["z", { metaKey: true }], ["Z", { metaKey: true, shiftKey: true }], ["y", { ctrlKey: true }]]) {
    const e = t.page.key(key, more);
    assert.ok(e.prevented && e.stopped, key);
  }
  const tab = t.page.key("Tab", { metaKey: true });
  assert.ok(!tab.prevented && !tab.stopped);
  assert.deepEqual([t.ext.fn.cardById("c1").x, t.ext.B.undo.length], [140, 1]);
});

test("presenting fills the screen and docks the board again, unless it was full screen", async () => {
  const t = await open();
  for (const mode of ["docked", "full"]) {
    t.ext.fn.setDock(mode);
    t.ext.fn.startPresent();
    assert.deepEqual([t.ext.B.dock, t.root().parentElement === t.page.body], ["full", true]);
    await t.clock.advance(500);
    t.page.key("Escape");
    assert.deepEqual([t.ext.B.present, t.ext.B.dock, t.root().parentElement === (mode === "docked" ? t.page.main : t.page.body)], [null, mode, true]);
    assert.equal(t.page.html.querySelector(".wb-present-catch"), null);
  }
});

// ---- opening and closing

test("opening the board that is already open keeps it, with its undo and selection", async () => {
  const t = await open(), was = t.ext.B;
  move(t, 140);
  t.ext.fn.select(["c2"]);
  t.ext.B.keys = "roam";
  await t.open("town");
  assert.equal(t.ext.B, was);
  assert.deepEqual([[...was.sel], was.undo.length, was.keys], [["c2"], 1, "board"]);
  // With Roam elsewhere, it is opened as before.
  t.roam.mainUid = "other";
  await t.open("town");
  assert.notEqual(t.ext.B, was);
  assert.equal(t.roam.mainUid, "town");
});

test("a request to open that has been overtaken adds no {{workbench}} block", async () => {
  const t = await open(), { fn } = t.ext;
  t.slowSave(300);
  move(t, 140);
  fn.openBoard("other", "Other");
  await t.clock.advance(50);
  fn.openBoard("port", "Port");
  await t.clock.advance(3000);
  assert.equal(t.ext.B.pageUid, "port");
  assert.deepEqual(t.roam.block("other").children, []);
});

test("closing with the question about another window unanswered says what wasn't saved, and writes nothing", async () => {
  const t = await open();
  t.ext.B.history.ok = false;
  t.ext.B.history.add = async () => false;
  await t.roam.api.data.block.update({ block: { uid: "townWb", props: saved([card("c1", "harbor-01", 7, 300)]) } });
  move(t, 140);
  await t.clock.advance(1000);
  assert.ok(t.toasts().includes("This board was also changed in another window."));
  const writes = t.roam.writes.length;
  t.ext.fn.closeBoard();
  await t.clock.advance(1000);
  assert.deepEqual([t.toasts(), t.roam.writes.length, t.stored().cards[0].x], [[LOST], writes, 7]);
});

const GOING = {
  "Open in Roam": (t) => { t.ext.fn.select(["c1"]); t.press("More", t.root()); t.press("Open in Roam", t.root()); },
  "a link": (t) => { t.ext.fn.openLink({ dataset: { page: "Port" } }); },
  "Compile's Open": async (t) => {
    await t.ext.fn.compile("outline");
    move(t, 150);
    t.press("Open", t.root());
  },
};
for (const [name, go] of Object.entries(GOING)) {
  const start = async () => {
    const t = await open();
    t.went = [];
    for (const n of ["openPage", "openBlock"]) { const run = t.roam.api.ui.mainWindow[n]; t.roam.api.ui.mainWindow[n] = (a) => { t.went.push(a); return run(a); }; }
    t.slowSave(600);
    move(t, 140);
    await go(t);
    return t;
  };
  test(`${name} waits for the save, then goes`, async () => {
    const t = await start();
    await t.clock.advance(500);
    assert.deepEqual([t.ext.B, t.went.length], [null, 0]);
    await t.clock.advance(3000);
    assert.equal(t.went.length, 1);
    assert.ok(t.stored().cards[0].x > 100);
  });
  test(`${name} doesn't pull the user back from where they went during the save`, async () => {
    const away = await start();
    await away.clock.advance(100);
    away.roam.mainUid = "other";
    await away.clock.advance(3000);
    assert.deepEqual([away.went, away.roam.mainUid], [[], "other"]);

    const another = await start();
    await another.clock.advance(100);
    another.ext.fn.openBoard("town", "Town"); // opened again
    await another.clock.advance(3000);
    assert.deepEqual([another.went, another.ext.B.pageUid], [[], "town"]);
  });
}

// ---- drops

test("the canvas takes a dropped file, and nothing else on the board lets one through", async () => {
  const t = await open(), { viewport } = t.ext.B.els;
  const drag = (at, type, files) => t.page.send(at, type, { clientX: 500, clientY: 600, dataTransfer: { types: ["Files"], files, getData: () => "", dropEffect: "copy" } });
  assert.ok(drag(viewport, "dragover", []).prevented);
  assert.ok(drag(viewport, "drop", [{ name: "a.pdf", type: "application/pdf" }]).prevented);
  await t.clock.advance(1000);
  assert.equal(t.ext.B.layout.cards.length, 3);
  t.ext.fn.openPalette();
  const others = [".wb-top", ".wb-outline", ".wb-zoombar", ".wb-pal"].map((s) => t.root().querySelector(s));
  t.ext.B.palette.close();
  for (const at of others.slice(0, 3)) for (const type of ["dragover", "drop"]) {
    const e = drag(at, type, []);
    assert.ok(e.prevented && e.stopped && e.dataTransfer.dropEffect === "none", at.className + " " + type);
  }
  t.ext.fn.startPresent();
  assert.ok(drag(t.root().querySelector(".wb-present-catch"), "drop", []).stopped);
  assert.equal(t.ext.B.layout.cards.length, 3);
});

test("the canvas takes blocks from the sidebar, before a card being edited can", async () => {
  const t = await open();
  const el = t.ext.B.cardEls.get("c1").querySelector(".wb-roam");
  const e = t.page.send(el, "drop", { clientX: 500, clientY: 600, dataTransfer: { types: ["roam/block-uid-list"], getData: (k) => (k === "roam/block-uid-list" ? "lamp-0001" : "") } });
  assert.ok(e.prevented && e.stopped);
  await t.clock.advance(500);
  assert.equal(t.ext.B.layout.cards.at(-1).uid, "lamp-0001");
});

// ---- editing

test("Enter puts the cursor at the end of the card's text, a click where it landed", async () => {
  const t = await open();
  t.ext.fn.select(["c1"]);
  t.page.key("Enter");
  await t.clock.advance(800);
  const ta = t.page.document.activeElement;
  assert.deepEqual([ta.id, ta.selectionStart, ta.selectionEnd], ["block-input-wb-harbor-01", 10, 10]);
  t.ext.fn.exitEdit();
  await t.clock.advance(500);
  assert.equal((await t.edit("c1", { uid: "harbor-01", offset: 4 })).selectionStart, 4);
});

test("editing a low card moves the board no further than it needs, and leaves room to grow", async () => {
  const t = await open();
  const at = async (y, h = 100) => {
    t.ext.fn.exitEdit();
    await t.clock.advance(300);
    Object.assign(t.ext.fn.cardById("c1"), { x: 100, y, h });
    t.view();
    await t.edit("c1");
    const { x, y: vy, s } = t.ext.B.view;
    assert.deepEqual([x, s], [0, 1]);
    return vy;
  };
  assert.equal(await at(300), 0); // in sight already
  const low = await at(680); // 20px of the board under it
  assert.ok(680 + 100 + low <= 800 - 90 && low > -140, String(low));
  assert.equal(await at(20), 52 + 24 - 20); // its top was under the board's bar
  assert.equal(await at(400, 1200), 0); // too tall to show whole, and much of it shows
  assert.equal(await at(-600, 1200), 52 + 24 + 600); // its top comes into sight
});

test("the formatting bar ends with the pull-out button", async () => {
  const t = await open(), titles = t.root().querySelectorAll(".wb-fmt-btn").map((b) => b.getAttribute("title"));
  assert.deepEqual(titles.slice(-2), ["Numbered list (this line)", "Pull out as a new card"]);
});

test("the heading button keeps text Roam hasn't saved yet", async () => {
  const t = await open(), ta = await t.edit("c1");
  ta.value = "The harbor at dawn";
  ta.setSelectionRange(4, 10);
  await t.ext.fn.applyFormat({ heading: 2 });
  assert.deepEqual([t.roam.block("harbor-01").string, t.roam.block("harbor-01").heading], ["The harbor at dawn", 2]);
  await t.ext.fn.applyFormat({ heading: 2 });
  assert.deepEqual([t.roam.block("harbor-01").string, t.roam.block("harbor-01").heading], ["The harbor at dawn", 0]);
});

test("the list buttons move a line under the one above it, change its list, and move it out again", async () => {
  const t = await open(), { roam } = t, kids = (uid) => roam.block(uid).children, type = (uid) => t.roam.api.pull("[:children/view-type]", [":block/uid", uid])?.[":children/view-type"];
  const on = async (uid, list) => {
    const ta = await t.edit("c1");
    Object.assign(ta, { id: "block-input-wb-" + uid, value: roam.block(uid).string, onblur: null });
    t.ext.fn.applyFormat({ list });
    await t.clock.advance(300);
    t.ext.fn.exitEdit();
    await t.clock.advance(500);
  };
  await on("nets-0001", "bullet");
  assert.deepEqual([kids("harbor-01"), kids("ropes-001"), type("ropes-001")], [["tide-0001", "ropes-001"], ["nets-0001"], ":bullet"]);
  await on("nets-0001", "numbered"); // stays, in a numbered list
  assert.deepEqual([kids("ropes-001"), type("ropes-001")], [["nets-0001"], ":numbered"]);
  await on("ropes-001", "bullet"); // its own line comes along
  assert.deepEqual([kids("harbor-01"), kids("tide-0001"), kids("ropes-001")], [["tide-0001"], ["ropes-001"], ["nets-0001"]]);
  await on("nets-0001", "numbered"); // the same button again: out, right after the line it hung from
  assert.deepEqual([kids("tide-0001"), kids("ropes-001")], [["ropes-001", "nets-0001"], []]);
  const writes = roam.writes.length;
  await on("tide-0001", "bullet"); // nothing above it to hang from
  assert.equal(roam.writes.length, writes);
});

// ---- the card toolbar

test("the card toolbar goes when what is selected is wholly out of sight, and comes back", async () => {
  const t = await open(), tools = t.ext.B.els.seltools, shown = () => tools.style.display !== "none";
  t.ext.fn.select(["c1"]);
  t.ext.fn.renderSelTools();
  assert.ok(shown());
  for (const [x, y, seen] of [[-470, 0, false], [-450, 0, true], [1110, 0, false], [1090, 0, true], [0, 510, false], [0, 490, true], [0, -350, false], [0, -340, true]]) {
    t.view({ x, y, s: 1 });
    assert.equal(shown(), seen, `${x},${y}`);
  }
  t.view({ x: -2000, y: 0, s: 1 });
  t.ext.fn.select(["c1", "c2"]);
  t.ext.fn.renderSelTools();
  assert.ok(!shown());
  t.view({ x: -800, y: 0, s: 1 }); // the second shows
  await t.clock.advance(50);
  assert.ok(shown() && tools.querySelectorAll("button").length > 0);
});

test("the card toolbar doesn't cover what is selected just under the bar", async () => {
  const t = await open(), { fn } = t.ext, tools = t.ext.B.els.seltools;
  t.page.sizes["wb-top"] = { x: 12, y: 12, w: 1176, h: 80 };
  t.page.sizes["wb-seltools"] = { x: 0, y: 0, w: 400, h: 60 };
  // Where it shows: its style has the place its lower edge is 12px above.
  const at = async (y, h = 100) => {
    Object.assign(fn.cardById("c1"), { y, h });
    fn.select(["c1"]);
    fn.renderAll();
    fn.renderSelTools();
    await t.clock.advance(50);
    const bottom = parseFloat(tools.style.top) - 12;
    return [bottom - 60, bottom];
  };
  assert.deepEqual(await at(400), [328, 388]); // above
  assert.deepEqual(await at(116), [228, 288]); // no room above: below
  assert.deepEqual(await at(60), [172, 232]); // half under the bar
  assert.deepEqual(await at(116, 900), [104, 164]); // no room at either end
});

// ---- what counts as in sight

test("cards aren't put, or brought, under the board's own bar, however many rows it has", async () => {
  for (const h of [40, 90]) {
    const t = await open(), { fn } = t.ext;
    t.page.sizes["wb-top"] = { x: 12, y: 12, w: 1176, h };
    t.ext.B.layout.cards = [];
    assert.equal(fn.sight().top, 12 + h);
    const [id] = fn.placeBlocks(["lamp-0001"], { x: 600, y: 60 });
    assert.ok(fn.cardById(id).y >= 12 + h, String(fn.cardById(id).y));
    assert.equal(fn.panToShow({ x: 300, y: 20, w: 100, h: 50 }).dy, 12 + h + 24 - 20);
    assert.equal(fn.panToShow({ x: 300, y: 12 + h, w: 100, h: 50 }).dy, 0);
    fn.setChrome(false);
    t.page.sizes["wb-top"] = { x: 0, y: 0, w: 0, h: 0 }; // as display: none has it
    assert.equal(fn.sight().top, 0);
  }
});

test("with the pointer off the canvas, what is pasted takes a free spot; over it, it goes there", async () => {
  const pdf = [{ name: "a.pdf", type: "application/pdf" }];
  const act = { text: (t) => paste(t, "Title"), refs: (t) => paste(t, "((lamp-0001))"), file: (t) => paste(t, "", pdf), cards: (t) => { t.ext.fn.select(["c2"]); t.ext.fn.copySelection(); paste(t, "((market-01))"); }, note: (t) => t.page.key("n") };
  for (const [name, go] of Object.entries(act)) for (const over of [false, true]) {
    const t = await open();
    Object.assign(t.ext.fn.cardById("c1"), { x: 420, y: 350 }); // in the middle of the board
    const { viewport } = t.ext.B.els;
    t.page.send(viewport, "pointermove", { clientX: 600, clientY: 400 });
    if (!over) t.page.send(viewport, "pointerleave");
    go(t);
    await t.clock.advance(1500);
    assert.equal(t.ext.B.layout.cards.length, 3, name);
    const [c1, r] = [t.ext.fn.cardById("c1"), t.ext.B.layout.cards.at(-1)].map(t.ext.fn.cardRect);
    const covers = r.x < c1.x + c1.w && r.x + r.w > c1.x && r.y < c1.y + c1.h && r.y + r.h > c1.y;
    assert.equal(covers, over, `${name}, pointer ${over ? "over" : "off"}`);
  }
});

test("a new card whose edit was called off isn't deleted at once: the cursor may be on its way into its window", async () => {
  const t = await open(), { fn } = t.ext;
  t.view({ x: 0, y: 0, s: 0.5 }); // the board zooms in first
  fn.newCardAt(600, 500);
  await t.clock.advance(50);
  const c = t.ext.B.layout.cards.at(-1);
  t.page.send(t.page.sidebar, "pointerdown");
  await t.clock.advance(300); // the zoom ends
  assert.ok(t.roam.block(c.uid));
  const ta = t.page.make("textarea", "rm-block-input", t.page.sidebar);
  Object.assign(ta, { id: "block-input-side-" + c.uid });
  ta.focus();
  await t.clock.advance(1000);
  assert.ok(t.roam.block(c.uid) && fn.cardById(c.id));

  const left = await open();
  left.view({ x: 0, y: 0, s: 0.5 });
  left.ext.fn.newCardAt(600, 500);
  await left.clock.advance(50);
  const gone = left.ext.B.layout.cards.at(-1);
  left.page.send(left.page.sidebar, "pointerdown");
  await left.clock.advance(1000);
  assert.deepEqual([left.roam.block(gone.uid), left.ext.fn.cardById(gone.id)], [null, undefined]);
});

test("a click at the start of a callout puts the cursor after its hidden tag", async () => {
  const { ext } = await open(), at = (src, seen) => ext.fn.sourceOffset(src, seen, true);
  for (const src of ["#callout Mind the tide", " #callout Mind the tide", "  #callout  Mind the tide"]) {
    const from = src.indexOf("Mind");
    for (const n of [0, 1, 4]) assert.equal(at(src, n), from + n, JSON.stringify([src, n]));
  }
  assert.equal(at("Mind the tide #callout", 0), 0);
  assert.equal(at("Mind #callout the tide", 2), 2);
  assert.equal(ext.fn.sourceOffset("Plain", 0, true), 0);
});

test("a card a fraction of a pixel too near doesn't send another one down", async () => {
  const { ext } = await open(), near = [{ x: 0, y: 0, w: 360, h: 100.4 }];
  assert.equal(ext.fn.clearBelow(near, 0, 132, 360, 100), 132);
  assert.equal(ext.fn.clearBelow(near, 0, 120, 360, 100), 132);
  assert.equal(ext.fn.clearBelow([{ x: 0, y: 231.6, w: 360, h: 100 }], 0, 100, 360, 100), 100);
});

// ---- prompts, history and lists

test("the board offers to place what isn't on it once for each count", async () => {
  const t = await open();
  const ONE = "1 block on this page isn't on the board", TWO = "2 blocks on this page aren't on the board";
  const offers = async () => { await t.ext.fn.closeBoard(); await t.clock.advance(3000); await t.open("town"); return t.toasts().filter((m) => m === ONE || m === TWO); };
  assert.ok(t.toasts().includes(ONE));
  assert.deepEqual(await offers(), []);
  await t.roam.api.data.block.create({ location: { "parent-uid": "town", order: "last" }, block: { uid: "bench", string: "A bench" } });
  assert.deepEqual(await offers(), [TWO]);
  assert.deepEqual(await offers(), []);
});

test("choosing an entry in Layout history restores it, and ⌘Z undoes that", async () => {
  const t = await open();
  move(t, 140);
  await t.clock.advance(1000);
  await t.ext.fn.openHistory();
  await t.clock.advance(100);
  const rows = t.root().querySelectorAll(".wb-history-list .wb-menu-item");
  assert.equal(rows.length, 1);
  rows[0].click();
  await t.clock.advance(1000);
  assert.deepEqual([t.ext.fn.cardById("c1").x, t.stored().cards[0].x], [100, 100]);
  assert.equal(t.root().querySelector(".wb-menu"), null);
  t.page.key("z", { metaKey: true });
  await t.clock.advance(1000);
  assert.deepEqual([t.ext.fn.cardById("c1").x, t.stored().cards[0].x], [140, 140]);
});

// ---- a file that lands while a note is open

const noteBox = (t) => t.page.document.activeElement;
async function landing({ isNew, before, after }) {
  const t = await open(), { fn } = t.ext;
  if (!isNew) t.ext.B.layout.cards.push({ id: "n1", note: true, text: "Old", x: 100, y: 550, w: 260, h: 80 });
  fn.renderAll();
  const start = structuredClone(t.ext.B.layout);
  let up;
  t.roam.api.file.upload = () => new Promise((r) => { up = () => r("https://files.example.com/a.pdf"); });
  fn.addFiles([{ name: "a.pdf", type: "application/pdf" }], 900, 500);
  isNew ? fn.newNoteAt(200, 600) : fn.enterEdit("n1");
  await t.clock.advance(500);
  const id = t.ext.B.editing, type = (text) => { noteBox(t).value = text; };
  if (before) type(before);
  up();
  await t.clock.advance(500);
  assert.equal(t.ext.B.layout.cards.at(-1).uid.length, 9); // the file's card
  assert.equal(t.ext.B.editing, id); // the note is still open, with what was typed
  if (before) assert.equal(noteBox(t).value, before);
  if (after) type(after);
  t.page.key("Escape");
  await t.clock.advance(500);
  t.state = () => [fn.cardById(id)?.text, t.ext.B.layout.cards.some((c) => c.id !== id && !["c1", "c2"].includes(c.id))];
  t.back = async () => { await Promise.all([fn.undo(), t.clock.advance(500)]); return t.state(); };
  t.same = () => assert.deepEqual(t.ext.B.layout, start);
  return t;
}
test("⌘Z for a file leaves the text of a note that was open when it landed, and the other way round", async () => {
  // Each line: the note's text and whether the file is on the board, first as left, then after every ⌘Z.
  const CASES = [
    [{ isNew: true, before: "Ask Ann" }, ["Ask Ann", true], ["Ask Ann", false], [undefined, false]],
    [{ isNew: true, after: "Ask Ann" }, ["Ask Ann", true], [undefined, true], [undefined, false]],
    [{ isNew: true, before: "Ask", after: "Ask Ann" }, ["Ask Ann", true], ["Ask", true], ["Ask", false], [undefined, false]],
    [{ isNew: false, before: "New" }, ["New", true], ["New", false], ["Old", false]],
    [{ isNew: false, after: "New" }, ["New", true], ["Old", true], ["Old", false]],
    [{ isNew: false, before: "New", after: "Newer" }, ["Newer", true], ["New", true], ["New", false], ["Old", false]],
    [{ isNew: false }, ["Old", true], ["Old", false]],
    [{ isNew: true }, [undefined, true], [undefined, false]], // left empty, so it went
  ];
  for (const [how, left, ...undone] of CASES) {
    const t = await landing(how), what = JSON.stringify(how);
    assert.deepEqual(t.state(), left, what);
    for (const [i, then] of undone.entries()) assert.deepEqual(await t.back(), then, `${what}, ⌘Z ${i + 1}`);
    t.same();
    assert.equal(t.ext.B.undo.length, 0, what);
  }
});

test("text pulled out of a note leaves what was typed before it a step of its own", async () => {
  const t = await open(), { fn } = t.ext;
  t.ext.B.layout.cards.push({ id: "n1", note: true, text: "Old", x: 100, y: 550, w: 260, h: 80 });
  fn.renderAll();
  fn.enterEdit("n1");
  await t.clock.advance(500);
  Object.assign(noteBox(t), { value: "Old and new", selectionStart: 4, selectionEnd: 11 });
  fn.pullSelection(noteBox(t));
  t.page.key("Escape");
  await t.clock.advance(500);
  const texts = () => t.ext.B.layout.cards.filter((c) => c.note).map((c) => c.text);
  assert.deepEqual(texts(), ["Old", "and new"]);
  await fn.undo();
  assert.deepEqual(texts(), ["Old and new"]);
  await fn.undo();
  assert.deepEqual(texts(), ["Old"]);
});

test("a file that lands while a new note is still coming into view is a step of its own too", async () => {
  const t = await open(), { fn } = t.ext, start = structuredClone(t.ext.B.layout);
  let up;
  t.roam.api.file.upload = () => new Promise((r) => { up = () => r("https://files.example.com/a.pdf"); });
  fn.addFiles([{ name: "a.pdf", type: "application/pdf" }], 900, 500);
  fn.newNoteAt(5000, 5000); // out of sight, so the board pans to it
  const id = t.ext.B.entering;
  assert.ok(id);
  up();
  for (let i = 0; i < 20 && t.ext.B.layout.cards.length < start.cards.length + 2; i++) await t.clock.advance(1);
  assert.equal(t.ext.B.entering, id);
  await t.clock.advance(1000);
  assert.equal(t.ext.B.editing, id);
  noteBox(t).value = "Ask Ann";
  t.page.key("Escape");
  await t.clock.advance(500);
  assert.equal(fn.cardById(id).text, "Ask Ann");
  await fn.undo();
  assert.deepEqual([fn.cardById(id), t.ext.B.layout.cards.length], [undefined, start.cards.length + 1]);
  await fn.undo();
  assert.deepEqual([t.ext.B.layout, t.ext.B.undo.length], [start, 0]);
});

test("⌘Z held down stops with the key: its repeats don't wait behind an undo under way", async () => {
  const t = await open(), { fn } = t.ext, press = (more) => t.page.key("z", { metaKey: true, ...more });
  for (const text of ["One", "Two", "Three", "Four"]) { fn.pasteText(text); await t.clock.advance(100); }
  assert.equal(t.ext.B.undo.length, 4);
  press();
  assert.ok(t.ext.B.undoBusy);
  for (let i = 0; i < 5; i++) assert.ok(press({ repeat: true }).prevented); // the browser's own undo stays out of it
  await t.clock.advance(1000);
  assert.equal(t.ext.B.undo.length, 3);
  press({ repeat: true }); // still held, with nothing under way
  await t.clock.advance(1000);
  assert.equal(t.ext.B.undo.length, 2);
});
