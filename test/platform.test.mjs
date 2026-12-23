// Key names and the hand tool away from a Mac, and the commands as Roam Depot wants them.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";
import { fakeRoam, loadExt } from "./helpers.mjs";

const layout = { "workbench-layout": JSON.stringify({ v: 1, cards: [{ id: "c1", uid: "harbor", x: 100, y: 300, w: 360 }], sections: [], edges: [] }) };
const TOWN = () => [{ uid: "town", title: "Town", children: [{ uid: "wb", string: "{{blackboard}}", props: layout }, { uid: "harbor", string: "The harbor", children: [] }] }];
const on = (platform) => loadExt({ roam: fakeRoam(TOWN()), globals: { navigator: { platform } } }).fn;

const all = (el) => [el, ...[...el.children].flatMap(all)];

async function open(platform) {
  const t = realBoard(TOWN(), { navigator: { platform } });
  t.roam.mainUid = "town";
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("town");
  await t.clock.advance(1500);
  return t;
}

test("a Mac's key names stay as they are on a Mac, an iPad and an iPhone", () => {
  for (const platform of ["MacIntel", "iPad", "iPhone"]) assert.equal(on(platform).keyNames("⇧⌘Z, ⌥-drag, ⌫"), "⇧⌘Z, ⌥-drag, ⌫");
});

test("elsewhere they are the keys on that keyboard", () => {
  const { keyNames } = on("Win32");
  for (const [mac, pc] of [
    ["Placed 2 blocks from this page · ⌘Z undoes", "Placed 2 blocks from this page · Ctrl+Z undoes"],
    ["⇧⌘Z", "Ctrl+Shift+Z"],
    ["⇧O", "Shift+O"],
    ["Previous (⇧Enter)", "Previous (Shift+Enter)"],
    ["Hide interface (⌘\\)", "Hide interface (Ctrl+\\)"],
    ["Zoom in (⌘+)", "Zoom in (Ctrl++)"],
    ["Zoom out (⌘−)", "Zoom out (Ctrl+−)"],
    ["Pinch / ⌘+scroll: zoom", "Pinch / Ctrl+scroll: zoom"],
    ["⌘-drag or right-drag", "Ctrl-drag or right-drag"],
    ["N or ⌥-double-click", "N or Alt-double-click"],
    ["⌥ leaves a reference", "Alt leaves a reference"],
    ["⌫", "Backspace"],
    ["Nothing to undo", "Nothing to undo"],
  ]) assert.equal(keyNames(mac), pc);
});

test("nothing the board shows on Windows has a Mac's key in it", async () => {
  const t = await open("Win32"), { fn, B } = t.ext, root = B.els.root;
  fn.select(["c1"]);
  fn.renderSelTools();
  await t.clock.advance(50);
  root.querySelectorAll(".wb-seltools button").find((b) => b.getAttribute("title") === "More").click();
  fn.toast("Combined. ⌘Z to undo");
  const shown = all(root).flatMap((el) => [el.getAttribute("title"), el.children.length ? "" : el.textContent]).filter(Boolean);
  assert.ok(shown.some((s) => s.includes("Ctrl+Z")));
  assert.deepEqual(shown.filter((s) => /[⌘⌥⇧⌫]/.test(s)), []);
});

test("Ctrl is the hand tool's key on Windows, and a right-click's on a Mac", async () => {
  for (const [platform, mode] of [["Win32", "pan"], ["MacIntel", "box"]]) {
    const t = await open(platform), { fn } = t.ext;
    fn.onKeyDown({ key: "Control", code: "ControlLeft", ctrlKey: true, target: null, preventDefault() {}, stopPropagation() {} });
    assert.equal(t.ext.B.els.root.classList.contains("wb-grab"), mode === "pan", platform);
    fn.onKeyUp({ key: "Control", code: "ControlLeft", ctrlKey: false });
    assert.equal(t.ext.B.els.root.classList.contains("wb-grab"), false);
    assert.equal(fn.handKey({ ctrlKey: true, metaKey: false }), mode === "pan");
    assert.equal(fn.handKey({ ctrlKey: false, metaKey: true }), true);
  }
});

test("commands go through the extension's own API when Roam hands one over", () => {
  const roam = fakeRoam(TOWN()), ext = loadExt({ roam, globals: { document: Object.assign(new EventTarget(), { getElementById: () => ({ remove() {} }) }) } });
  const own = new Map(), global = [];
  roam.api.ui.commandPalette.addCommand = (c) => { global.push(c.label); };
  const commandPalette = { addCommand: async (c) => { own.set(c.label, c.callback); }, removeCommand: async ({ label }) => { own.delete(label); } };
  ext.fn.onload({ extensionAPI: { ui: { commandPalette } } });
  assert.deepEqual([...own.keys()], ["Blackboard: Open board for this page", "Blackboard: Go to board…"]);
  assert.deepEqual(global, []);
  ext.fn.onunload();
  assert.equal(own.size, 0);
});

test("a command that Roam refuses to remove doesn't stop the rest of the clean-up", async () => {
  const removed = [], ext = loadExt({ roam: fakeRoam(TOWN()), globals: { document: Object.assign(new EventTarget(), { getElementById: () => ({ remove() { removed.push("style"); } }) }) } });
  const commandPalette = { addCommand: async () => {}, removeCommand: async () => { throw new Error("no such command"); } };
  ext.fn.onload({ extensionAPI: { ui: { commandPalette } } });
  ext.fn.onunload();
  await new Promise((r) => setTimeout(r, 10)); // an unhandled rejection would fail the test
  assert.deepEqual(removed, ["style"]);
});
