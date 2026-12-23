// The name is Blackboard. Boards made when it was Workbench keep their {{workbench}} button and their layout.
import test from "node:test";
import assert from "node:assert/strict";
import { board, fakeRoam, loadExt } from "./helpers.mjs";

const PROP = "workbench-layout";
const layout = (uid) => ({ [PROP]: JSON.stringify({ v: 1, cards: [{ id: "c_" + uid, uid, x: 0, y: 0, w: 360 }], sections: [], edges: [] }) });

function open(children) {
  const roam = fakeRoam([{ uid: "page", title: "Lamps", children }]);
  const nothing = Object.fromEntries(["applyTheme", "applyTextSize", "applyFont", "applyView", "renderAll", "renderSelTools", "refreshSelClasses", "fit", "offerPlaceAll", "placeFmtBar"].map((n) => [n, () => {}]));
  const body = { classList: { add() {}, remove() {} } };
  const ext = loadExt({ roam, globals: { document: { body, activeElement: body, removeEventListener() {} } } });
  ext.stub({
    ...nothing, themeIsDark: () => false, defaultFont: () => "sans", toast: (msg) => { ext.toasts.push(msg); return { remove() {} }; },
    buildDom: () => { ext.B.els = { seltools: {}, root: { remove() {}, contains: () => false } }; },
  });
  return { roam, ext, go: () => ext.fn.openBoard("page", "Lamps") };
}
const kidsOf = (roam) => roam.api.pull("[{:block/children [:block/uid :block/string]}]", [":block/uid", "page"])[":block/children"].map((k) => k[":block/string"]);

test("a new board leaves a {{blackboard}} button", async () => {
  const t = open([{ uid: "oil", string: "Oil" }]);
  await t.go();
  assert.deepEqual(kidsOf(t.roam).filter((s) => s.startsWith("{{")), ["{{blackboard}}"]);
});

for (const marker of ["{{workbench}}", "{{blackboard}}"])
  test(`a page with a ${marker} button opens that board and adds no second one`, async () => {
    const t = open([{ uid: "wb", string: marker, props: layout("oil") }, { uid: "oil", string: "Oil" }]);
    await t.go();
    assert.deepEqual([t.ext.B.layoutUid, t.ext.B.layout.cards.map((c) => c.uid)], ["wb", ["oil"]]);
    assert.deepEqual(kidsOf(t.roam), [marker, "Oil"]);
  });

for (const [first, second] of [["{{workbench}}", "{{blackboard}}"], ["{{blackboard}}", "{{workbench}}"]])
  test(`with both buttons on a page, the one that holds a layout opens: ${second}, after an empty ${first}`, async () => {
    const t = open([{ uid: "empty", string: first }, { uid: "full", string: second, props: layout("oil") }, { uid: "oil", string: "Oil" }]);
    await t.go();
    assert.deepEqual([t.ext.B.layoutUid, t.ext.B.layout.cards.length], ["full", 1]);
  });

for (const name of ["workbench", "blackboard"])
  test(`clicking a ${name} button opens its board`, () => {
    const { ext } = open([{ uid: "lampsWb12", string: `{{${name}}}` }]);
    const opened = [];
    ext.stub({ openBoardFor: (uid) => { opened.push(uid); } });
    const button = { textContent: ` ${name} `, closest: (sel) => (sel === "button" ? button : { id: "block-input-x-lampsWb12" }) };
    ext.fn.onDocClick({ target: button, preventDefault() {}, stopPropagation() {} });
    assert.deepEqual(opened, ["lampsWb12"]);
  });

for (const marker of ["{{workbench}}", "{{blackboard}}"])
  test(`a ${marker} line is never a card, an unplaced block or a search result`, () => {
    const roam = fakeRoam({ uid: "page", title: "Lamps", children: [
      { uid: "layout", string: "{{workbench}}" },
      { uid: "other", string: marker },
      { uid: "oil", string: "Oil", children: [{ uid: "inner", string: marker }, { uid: "wick", string: "Wick" }] },
    ] });
    const ext = loadExt({ roam });
    board(ext, { cards: [] });
    assert.deepEqual(ext.fn.unplacedHere().map((u) => u.uid), ["oil"]);
    ext.fn.refreshContent("oil");
    assert.deepEqual(ext.B.content.get("oil").kids.map((k) => k[":block/uid"]), ["wick"]);
    assert.equal(ext.fn.isMarker(marker), true);
    assert.equal(ext.fn.isMarker("Oil"), false);
  });

test("the commands are called Blackboard, and unloading takes them away", () => {
  const roam = fakeRoam([{ uid: "page", title: "Lamps" }]);
  const doc = Object.assign(new EventTarget(), { getElementById: () => ({ remove() {} }), body: {}, activeElement: null });
  const ext = loadExt({ roam, globals: { document: doc } });
  ext.fn.onload();
  assert.deepEqual([...roam.commands.keys()], ["Blackboard: Open board for this page", "Blackboard: Go to board…"]);
  ext.fn.onunload();
  assert.equal(roam.commands.size, 0);
});
