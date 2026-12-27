// The board zoomed out: section labels that stay on their sections, cards left as miniatures,
// titles on hover, and arrowheads in proportion.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeRoam, loadExt } from "./helpers.mjs";
import { realBoard } from "./fake-dom.mjs";

const { fn } = loadExt({ roam: fakeRoam({ uid: "page", title: "Board" }) });

test("arrowheads keep 13px until 42%, then shrink, but never below 5px", () => {
  const { arrowSize } = fn;
  assert.deepEqual([arrowSize(1), arrowSize(0.42), arrowSize(0.01)], [13, 13, 5]);
  assert.ok(arrowSize(0.2) < 10 && arrowSize(0.2) > arrowSize(0.1));
});

test("lines keep 2.34px until 42%, then thin, but never below 1.28px", () => {
  const { lineWidth } = fn;
  assert.deepEqual([lineWidth(2), lineWidth(1), lineWidth(0.42), lineWidth(0.01)], [2.34, 2.34, 2.34, 1.28]);
  assert.ok(lineWidth(0.2) < 2.34 && lineWidth(0.2) > lineWidth(0.1));
});

test("the page's own zoom is told from the display's density, also beside a docked panel", () => {
  const { pageZoom } = fn, near = (a, b) => assert.ok(Math.abs(a - b) < 0.001, `${a} is not ${b}`);
  near(pageZoom({ devicePixelRatio: 1.893, outerWidth: 2560, innerWidth: 1352 }), 1.893);
  near(pageZoom({ devicePixelRatio: 1.893, outerWidth: 2560, innerWidth: 1000 }), 1.893);
  near(pageZoom({ devicePixelRatio: 2, outerWidth: 1440, innerWidth: 1440 }), 1);
  near(pageZoom({ devicePixelRatio: 2.4, outerWidth: 1440, innerWidth: 1200 }), 1.2);
  near(pageZoom({ devicePixelRatio: 0.9, outerWidth: 1440, innerWidth: 1600 }), 0.9);
  assert.equal(pageZoom({}), 1);
  assert.equal(pageZoom({ devicePixelRatio: 2, outerWidth: 0, innerWidth: 0 }), 1);
});

// ---- on the board

const card = (id, uid, x, y, more = {}) => ({ id, uid, x, y, w: 800, h: 700, ...more });
async function open(layout, { s = 0.1 } = {}) {
  const t = realBoard([{ uid: "town", title: "Town", children: [
    { uid: "townWb", string: "{{blackboard}}", props: { "workbench-layout": JSON.stringify({ v: 1, cards: [], sections: [], edges: [], ...layout }) } },
    { uid: "harbor-01", string: "The **harbor**", children: [{ uid: "tide-0001", string: "High tide" }] },
    { uid: "market-01", string: "The market" },
    { uid: "empty-001", string: "" },
  ] }]);
  t.ext.fn.onload();
  t.view = async (v) => { t.ext.B.view = v; t.ext.fn.applyView(); await t.clock.advance(300); };
  t.ext.fn.openBoardFor("town");
  await t.clock.advance(1500);
  await t.view({ x: 0, y: 0, s });
  t.root = t.ext.B.els.root;
  t.card = (id) => t.ext.B.cardEls.get(id);
  t.peek = () => { const p = t.root.querySelector(".wb-peek"); return p && !p.classList.contains("wb-off") ? p.textContent : null; };
  t.over = (el) => t.page.send(el, "pointermove", { clientX: 5, clientY: 5 });
  return t;
}
// Three in a row, too close for their labels.
const ROW = () => [sec("a", 0, "The harbor in the morning"), sec("b", 1000, "The market at noon, and after"), sec("c", 2000, "The mill when the light goes")];
const sec = (id, x, title, more = {}) => ({ id, x, y: 1000, w: 900, h: 500, title, color: "blue", ...more });

test("zoomed out, labels stay on their sections and nothing is drawn over cards", async () => {
  const t = await open({ sections: ROW(), cards: [card("c1", "harbor-01", 0, 0)] }, { s: 0.05 });
  assert.ok(t.root.classList.contains("wb-far"));
  for (const el of t.ext.B.secEls.values()) {
    assert.equal(el.children[0].className, "wb-sec-label");
    assert.equal(el.querySelector(".wb-sec-line"), null);
    assert.equal(el.style["--lx"], undefined);
  }
  assert.equal(t.card("c1").querySelector(".wb-farlabel"), null);
});

test("section labels keep their size on screen during a zoom, not only after it", async () => {
  const t = await open({ sections: ROW() }, { s: 0.5 });
  t.ext.B.view = { x: 0, y: 0, s: 0.25 };
  t.ext.fn.applyView();
  assert.equal(t.ext.B.els.secLayer.style["--linv"], "4.0000");
});

// The board's zoom is a CSS transform, which thins a line's stroke with everything else
// (non-scaling-stroke does not see it), so the lines layer carries the factor that undoes it.
test("lines keep their weight on screen during a zoom, and stay easy to click", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0), card("c2", "market-01", 2000, 0)], edges: [{ id: "e1", from: "c1", to: "c2" }] }, { s: 0.6 });
  const svg = t.ext.B.els.edgesSvg;
  assert.equal(svg.style["--ek"], "1.6667");
  assert.equal(svg.style["--eh"], "1.6667");
  t.ext.B.view = { x: 0, y: 0, s: 0.1 };
  t.ext.fn.applyView();
  assert.equal(svg.style["--ek"], (1.28 / 2.34 / 0.1).toFixed(4));
  assert.equal(svg.style["--eh"], "10.0000");
  t.ext.B.view = { x: 0, y: 0, s: 2 };
  t.ext.fn.applyView();
  assert.equal(svg.style["--ek"], "0.5000");
});

test("line styles are sized by the factor, not by non-scaling-stroke", () => {
  const css = readFileSync(new URL("../extension.js", import.meta.url), "utf8");
  assert.ok(!css.includes("non-scaling-stroke"));
  assert.match(css, /\.wb-edge \{[^}]*stroke-width: calc\(2\.34px \* var\(--ek, 1\)\)/);
  assert.match(css, /\.wb-edge-hit \{[^}]*stroke-width: calc\(16px \* var\(--eh, 1\)\)/);
});

// Back to front: a section's fill, the lines, its label, the cards. The section's own box lets
// clicks through, so a line inside a section can still be clicked.
test("lines run over a section's fill and behind its label", async () => {
  const css = readFileSync(new URL("../extension.js", import.meta.url), "utf8");
  assert.match(css, /svg\.wb-edges \{[^}]*z-index: -1;/);
  assert.match(css, /\.wb-section::before \{[^}]*background: var\(--fill\);[^}]*z-index: -2;[^}]*pointer-events: auto;/);
  assert.match(css, /\n\.wb-section \{[^}]*pointer-events: none;/);
  assert.doesNotMatch(css, /\n\.wb-section \{[^}]*z-index/);
  assert.doesNotMatch(css, /\n\.wb-sec-label \{[^}]*z-index/);
  const t = await open({ sections: ROW() });
  const el = t.ext.B.secEls.get("a");
  assert.ok(el.style["--fill"] && el.style["--frame"]);
  assert.ok(!el.style.background, "a fill on the section itself would cover the lines");
});

test("the zoom bar counts Roam's own zoom, so a board has one size on screen at a given percent", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0)] }, { s: 0.6 });
  const shown = () => t.ext.B.els.zoomLabel.textContent;
  assert.equal(shown(), "50%");
  Object.assign(t.page.window, { devicePixelRatio: 2, outerWidth: 2400 }); // innerWidth 1200: zoomed to 200%
  await t.view({ x: 0, y: 0, s: 0.3 });
  assert.equal(shown(), "50%");
});

test("from 30% down a card shows its title alone, one size on screen, cut to the card", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0), card("e1", "empty-001", 2000, 0)] }, { s: 0.31 * 1.2 });
  const on = () => t.root.classList.contains("wb-titles"), c1 = t.card("c1"), big = () => c1.querySelector(".wb-big");
  assert.equal(on(), false);
  await t.view({ x: 0, y: 0, s: 0.3 * 1.2 });
  assert.equal(on(), true);
  assert.ok(c1.classList.contains("wb-titled"));
  assert.equal(big().firstElementChild.innerHTML, c1.querySelector(".wb-title").innerHTML);
  assert.equal(c1.style["--big"], (16 / 0.3).toFixed(1) + "px");
  assert.equal(c1.style["--lines"], String(Math.floor(700 / ((16 / 0.3) * 1.25))));
  assert.ok(!t.card("e1").classList.contains("wb-titled"), "no title, nothing to show");
  await t.view({ x: 0, y: 0, s: 0.15 * 1.2 });
  assert.equal(c1.style["--big"], (16 / 0.15).toFixed(1) + "px");
  await t.view({ x: 0, y: 0, s: 1.2 });
  assert.equal(on(), false);
});

test("a card leaves room above its title, less when its set height is too short for it", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0), card("c2", "market-01", 1000, 0, { h: 57 }), { id: "c3", uid: "harbor-01", x: 2000, y: 0, w: 360 }] }, { s: 1.2 });
  assert.deepEqual(["c1", "c2", "c3"].map((id) => t.card(id).style["--pt"]), ["48px", "9px", "48px"]);
});

test("Fit shows the whole board", async () => {
  const sections = Array.from({ length: 8 }, (_, i) => sec("s" + i, i * 5000, "A rather long section title, number " + i, { w: 2500, h: 1500, y: 9000 }));
  const t = await open({ sections });
  t.ext.fn.fit();
  await t.clock.advance(300);
  const { x, y, s } = t.ext.B.view, a = t.ext.fn.sight();
  for (const c of sections) assert.ok(c.x * s + x >= 0 && (c.x + c.w) * s + x <= 1200 && c.y * s + y - 30 >= a.top && (c.y + c.h) * s + y <= 800, `${c.id} and its label are in sight`);
});

test("hovering a card too small to read shows its title, until the pointer or the board moves on", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0), card("c2", "market-01", 1000, 0, { w: 360, h: 100 })] });
  t.over(t.card("c2"));
  assert.equal(t.peek(), "The market");
  t.over(t.card("c1"));
  assert.equal(t.peek(), null, "its large title says it");
  t.over(t.card("c2"));
  assert.equal(t.peek(), "The market");
  t.over(t.ext.B.els.viewport);
  assert.equal(t.peek(), null);
  t.over(t.card("c2"));
  await t.view({ x: 40, y: 0, s: 0.1 });
  assert.equal(t.peek(), null);
  t.over(t.card("c2"));
  t.page.send(t.ext.B.els.viewport, "pointerleave");
  assert.equal(t.peek(), null);
  await t.view({ x: 0, y: 0, s: 1 });
  t.over(t.card("c2"));
  assert.equal(t.peek(), null, "nothing to explain at 100%");
});

test("a note shows the start of its text", async () => {
  const t = await open({ cards: [{ id: "n1", note: true, text: "- Ask the **ferryman**\nabout Sunday", x: 0, y: 0, w: 360, h: 100 }] });
  t.over(t.card("n1"));
  assert.equal(t.peek(), "Ask the ferryman");
});

test("a quote's title has no > in front", () => {
  assert.equal(fn.farTitle({}, { title: "> A town that waits" }), "A town that waits");
  assert.equal(fn.farTitle({}, { title: ">5 boats" }), ">5 boats");
});

test("mouse wheel notches zoom in eased steps that add up; a pinch follows the fingers", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0)] }, { s: 1 });
  const wheel = (deltaY) => t.page.send(t.ext.B.els.viewport, "wheel", { deltaY, ctrlKey: true, clientX: 300, clientY: 300 });
  wheel(100); wheel(100);
  assert.equal(t.ext.B.view.s, 1, "eased, so not there yet");
  await t.clock.advance(400);
  assert.ok(Math.abs(t.ext.B.view.s - 0.64) < 0.001);
  wheel(-4);
  assert.ok(Math.abs(t.ext.B.view.s - 0.64 * Math.exp(0.042)) < 0.001);
});

test("a pinch or a pan during a notch's ease is kept, and no single step zooms more than a notch", async () => {
  const t = await open({ cards: [card("c1", "harbor-01", 0, 0)] }, { s: 1 });
  const vp = t.ext.B.els.viewport;
  const wheel = (deltaY) => t.page.send(vp, "wheel", { deltaY, ctrlKey: true, clientX: 300, clientY: 300 });
  wheel(100);
  await t.clock.advance(60);
  const mid = t.ext.B.view.s;
  assert.ok(mid < 1 && mid > 0.8, "partway");
  wheel(-4);
  const kept = t.ext.B.view.s;
  assert.ok(Math.abs(kept - mid * Math.exp(0.042)) < 0.001);
  await t.clock.advance(400);
  assert.equal(t.ext.B.view.s, kept, "the ease stopped where the pinch took over");
  wheel(100);
  await t.clock.advance(60);
  const x = t.ext.B.view.x;
  t.page.send(vp, "wheel", { deltaX: 30, deltaY: 0, clientX: 300, clientY: 300 });
  const panned = t.ext.B.view.x;
  assert.ok(panned < x);
  await t.clock.advance(400);
  assert.equal(t.ext.B.view.x, panned);
  const before = t.ext.B.view.s;
  wheel(-49);
  assert.ok(Math.abs(t.ext.B.view.s - before * 1.25) < 0.001);
});
