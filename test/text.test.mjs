// How card text looks: the font chosen in the ⋯ menu, and the room it gets in an open card.
import test from "node:test";
import assert from "node:assert/strict";
import { realBoard } from "./fake-dom.mjs";

const MORE = "Text size, font, theme, compile, layout history, shortcuts";
const PROP = "workbench-layout";
const TOWN = () => [{ uid: "town", title: "Town", children: [
  { uid: "townWb", string: "{{workbench}}", props: { [PROP]: JSON.stringify({ v: 1, cards: [{ id: "c1", uid: "harbor-01", x: 100, y: 300, w: 360, h: 100 }], sections: [], edges: [] }) } },
  { uid: "harbor-01", string: "The harbor" },
] }];

async function open(t = realBoard(TOWN())) {
  t.ext.fn.onload();
  t.ext.fn.openBoardFor("town");
  await t.clock.advance(1500);
  return t;
}
const root = (t) => t.ext.B.els.root;
const rows = (t) => root(t).querySelectorAll(".wb-menu-name");
const choose = (t, label) => {
  t.press(MORE, root(t));
  const name = rows(t).find((el) => el.textContent === label);
  assert.ok(name, `${label} is in the menu`);
  t.page.send(name.parentElement, "click");
};

test("Atkinson Hyperlegible can be chosen as the card font, and is kept", async () => {
  const t = await open();
  choose(t, "Atkinson");
  assert.match(root(t).style["--wbf"], /^"Atkinson Hyperlegible"/);
  assert.equal(root(t).querySelector(".wb-menu"), null);
  t.ext.fn.closeBoard();
  await t.clock.advance(12e3);
  t.ext.fn.openBoardFor("town");
  await t.clock.advance(1500);
  assert.match(root(t).style["--wbf"], /^"Atkinson Hyperlegible"/);
});

test("Atkinson Hyperlegible comes with the extension: regular, bold and italics, and nothing to download", async () => {
  const t = await open(), css = t.page.head.children.map((el) => el.textContent).join("\n");
  const faces = css.match(/@font-face\s*\{[^}]*\}/g) || [];
  const kinds = new Set(faces.map((f) => /font-style: ?(\w+)/.exec(f)[1] + " " + /font-weight: ?(\d+)/.exec(f)[1]));
  assert.deepEqual([...kinds].sort(), ["italic 400", "italic 700", "normal 400", "normal 700"]);
  for (const f of faces) {
    assert.match(f, /font-family: ?"Atkinson Hyperlegible"/);
    const data = /url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/.exec(f);
    assert.ok(data, "the font file is in the CSS");
    assert.equal(Buffer.from(data[1], "base64").subarray(0, 4).toString(), "wOF2");
  }
  assert.doesNotMatch(css, /url\(["']?(https?:)?\/\//);
});

test("a board starts in the font Roam itself uses: the first in its list, whatever the backups are", () => {
  const { ext } = realBoard(TOWN());
  const start = (list) => ext.fn.fontFor(list);
  assert.equal(start('"Atkinson Hyperlegible", "iA Writer Quattro V", "IBM Plex Sans"'), "atkinson");
  assert.equal(start('"iA Writer Quattro V", "Atkinson Hyperlegible"'), "ia");
  assert.equal(start('"Fira Code", Inter'), "mono");
  assert.equal(start("Inter, monospace"), "sans");
  assert.equal(start(""), "sans");
});

test("text in an open card runs to the card's edge: Roam's 116px strip beside each line is dropped", async () => {
  const t = await open(), css = t.page.head.children.map((el) => el.textContent).join("\n");
  assert.match(css, /\.wb-card\.wb-editing \.wb-roam \.rm-block-separator \{[^}]*min-width: 0 !important/);
});
