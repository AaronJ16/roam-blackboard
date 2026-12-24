// The features demo: a script that plays Blackboard on made-up notes, in Roam itself.
//
// Use an empty local graph (https://roamresearch.com/#/offline/blackboard-demo) with no Blackboard
// loaded and `node dev-server.mjs` up. In that tab's console:
//   const get = async (f) => (await fetch("http://127.0.0.1:8765/demo/" + f)).text()
//   const url = (s) => URL.createObjectURL(new Blob([s], { type: "text/javascript" }))
//   const d = await import(url((await get("demo.js")).replaceAll("./board.js", url(await get("board.js")))))
//   await d.load(); await d.setup(); await d.run()
// It writes real blocks, so it refuses any graph that isn't local.

import { MUSEUM, NOVEL, ARGUMENT, PAGES } from "./board.js";

const A = () => window.roamAlphaAPI, WB = () => window.__workbench, B = () => WB().board, X = () => window.__wbx;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(r));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const soft = (t) => t * t * (3 - 2 * t);
const local = () => { if (A().graph.type !== "offline") throw new Error("Run the demo in a local graph."); };

// Blackboard as it is, plus a handle on its drawing functions for the camera.
export async function load() {
  local();
  if (window.__demoExt) window.__demoExt.onunload();
  const src = await (await fetch("http://127.0.0.1:8765/extension.js", { cache: "no-store" })).text();
  const hooks = "window.__wbx = { renderAll, applyView, boundsOf, viewOf, viewWithLabels, setTheme, setDock, select, clearSel, scheduleSave, cardRect, findLayoutBlock, setFont };\n";
  const at = src.lastIndexOf("export default");
  const mod = await import(URL.createObjectURL(new Blob([src.slice(0, at) + hooks + src.slice(at)], { type: "text/javascript" })));
  window.__demoExt = mod.default;
  mod.default.onload({});
}

// ---------------------------------------------------------------- the boards

const W = 360;
const uidOf = (board, name) => `${board.uid.slice(4, 7)}-${name}`.padEnd(9, "0");
const text = (c) => (Array.isArray(c) ? c : [c]);

async function write(parent, node, order, uid) {
  const [string, kids] = text(node), u = uid || A().util.generateUID();
  await A().data.block.create({ location: { "parent-uid": parent, order }, block: { uid: u, string } });
  for (const [i, k] of (kids || []).entries()) await write(u, k, i);
}

// Places a board's boxes: a name is a card, { row } and { col } line things up, { id, in } is a section.
function place(board, tall) {
  const spots = new Map(), secs = [];
  const box = (n, x, y) => {
    if (typeof n === "string") { spots.set(n, { x, y }); return { w: W, h: tall(n) }; }
    if (n.in) {
      const s = { id: n.id, title: n.title, color: n.color, x, y }, i = secs.push(s) - 1, top = n.top || 40, r = box(n.in, x + 36, y + top);
      secs[i].w = r.w + 72 + (n.wide || 0); secs[i].h = r.h + top + 36;
      return { w: s.w, h: s.h };
    }
    const across = !!n.row, gap = n.gap ?? 26;
    let at = 0, far = 0;
    const made = (n.row || n.col).map((k) => {
      const had = [...spots.keys()], from = secs.length, r = across ? box(k, x + at, y) : box(k, x, y + at);
      at += (across ? r.w : r.h) + gap; far = Math.max(far, across ? r.h : r.w);
      return { r, names: [...spots.keys()].filter((q) => !had.includes(q)), secs: secs.slice(from) };
    });
    if (n.center) for (const m of made) { const d = (far - m.r.w) / 2; m.names.forEach((q) => (spots.get(q).x += d)); m.secs.forEach((s) => (s.x += d)); }
    return across ? { w: at - gap, h: far } : { w: far, h: at - gap };
  };
  box(board.layout, 0, 0);
  for (const [n, [dx, dy]] of Object.entries(board.nudge || {})) { spots.get(n).x += dx; spots.get(n).y += dy; }
  return { spots, secs };
}

function layoutOf(board, tall, idFor = (n) => n) {
  const { spots, secs } = place(board, tall), end = (n) => (n.startsWith("s-") ? n : idFor(n));
  const cards = [...spots].map(([n, p]) => ({ id: idFor(n), uid: uidOf(board, n), ...p, w: W }));
  for (const n of board.notes || []) {
    const [name, side] = n.at, p = spots.get(name), low = p.y + tall(name);
    cards.push({ id: n.id, note: true, text: n.text, w: 270, color: n.color, x: side === "e" ? p.x + W + 150 : p.x + 50, y: side === "e" ? p.y : low + 120 });
  }
  return { v: 1, cards, sections: secs, edges: (board.lines || []).map(([a, b, o], i) => ({ id: "e" + i, from: end(a), to: end(b), ...o })) };
}

const layoutBlock = (board) => X().findLayoutBlock(board.uid);
async function store(board, layout) {
  const b = layoutBlock(board), u = b && (b.uid || b);
  await A().data.block.update({ block: { uid: u, props: { "workbench-layout": JSON.stringify(layout) } } });
  await sleep(350);
}

// Draws every card once, to learn how tall each one is.
async function measure(board) {
  await WB().openBoardFor(board.uid); await sleep(400);
  await WB().closeBoard(); await sleep(300);
  await store(board, layoutOf(board, () => 200));
  await WB().openBoardFor(board.uid); await sleep(500);
  for (let i = 0; i < 40 && [...B().els.root.querySelectorAll("img")].some((m) => !(m.complete && m.naturalWidth)); i++) { B().els.root.querySelectorAll("img").forEach((m) => (m.loading = "eager")); await sleep(100); }
  await sleep(300);
  const tall = new Map(Object.keys(board.cards).map((n) => [n, B().cardEls.get(n).offsetHeight]));
  await WB().closeBoard(); await sleep(300);
  return layoutOf(board, (n) => tall.get(n));
}

let done = null; // the museum's finished board
const START = { v: 1, cards: [], sections: [], edges: [] };

// Puts the demo's pages back as they start.
export async function setup() {
  local();
  if (B()) await WB().closeBoard();
  stage()?.remove();
  const boards = [ARGUMENT, NOVEL, MUSEUM];
  const mine = [...boards.map((b) => b.title), ...PAGES.map((p) => p[1])];
  for (const [u, t] of A().q("[:find ?u ?t :where [?p :node/title ?t] [?p :block/uid ?u]]")) if (mine.some((m) => t === m || t.startsWith(m + " —"))) await A().data.page.delete({ page: { uid: u } });
  for (const k of Object.keys(localStorage)) if (k.startsWith("wb-")) localStorage.removeItem(k);
  localStorage.setItem("wb-theme", "light");
  // Every page first: a block that mentions a page that isn't there would make it.
  for (const [uid, title] of [...boards.map((b) => [b.uid, b.title]), ...PAGES]) await A().data.page.create({ page: { title, uid } });
  for (const [uid, , blocks] of PAGES) for (const [i, k] of blocks.entries()) await write(uid, k, i);
  for (const b of boards) for (const [i, [name, c]] of Object.entries(b.cards).entries()) await write(b.uid, c, i, uidOf(b, name));
  await A().ui.leftSidebar.close(); await closeSide();
  for (const b of boards) { const l = await measure(b); if (b === MUSEUM) done = l; await store(b, l); }
  await A().ui.mainWindow.openPage({ page: { uid: MUSEUM.uid } });
  await sleep(600);
}
async function closeSide() {
  for (const w of A().ui.rightSidebar.getWindows()) await A().ui.rightSidebar.removeWindow({ window: { type: w.type, "block-uid": w["block-uid"] || w["page-uid"] } });
  await A().ui.rightSidebar.close();
}

// ---------------------------------------------------------------- the stage: pointer, captions, title

const stage = () => document.getElementById("bb-stage");
const INK = "position:absolute;font-family:Inter,-apple-system,sans-serif;";
let at = { x: 720, y: 520 }, els = null;
function build() {
  stage()?.remove();
  const s = document.createElement("div");
  s.id = "bb-stage";
  s.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden";
  s.innerHTML = `<div style="${INK}width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #4f7cff;opacity:0"></div>
<svg style="position:absolute;width:28px;height:28px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))" viewBox="0 0 24 24"><path d="M4 2.5 L4 19.5 L8.6 15.4 L11.6 22 L14.6 20.7 L11.7 14.2 L18 14.2 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>
<div class="bb-cap" style="${INK}left:50%;bottom:30px;transform:translateX(-50%);white-space:nowrap;padding:13px 24px;border-radius:14px;background:rgba(17,18,20,.94);color:#fff;font-size:23px;font-weight:600;letter-spacing:-.012em;opacity:0;box-shadow:0 0 0 1px rgba(255,255,255,.14),0 12px 40px rgba(0,0,0,.28)"></div>
<div style="${INK}inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#101216;color:#fff;opacity:0"></div>
<style>.wb-toast,.wb-notice{visibility:hidden}.bb-cap k{display:inline-block;min-width:30px;text-align:center;padding:1px 9px;margin-right:9px;border-radius:7px;background:#fff;color:#111;font-weight:700}.bb-cap i{font-style:normal;color:#9fb6ff}</style>`;
  document.body.append(s);
  const [ring, cur, cap, card] = s.children;
  els = { ring, cur, cap, card };
  put(at.x, at.y);
}
const put = (x, y) => { at = { x, y }; els.cur.style.transform = `translate(${x - 5}px,${y - 3}px)`; };
async function tween(ms, step, curve = ease) {
  const t0 = performance.now();
  for (;;) { const t = Math.min(1, (performance.now() - t0) / ms); step(curve(t), t); if (t >= 1) return; await frame(); }
}
const fade = (el, to, ms = 280) => { const from = +el.style.opacity; return tween(ms, (k) => { el.style.opacity = from + (to - from) * k; }); };
async function say(html, bottom = 30) {
  if (+els.cap.style.opacity) await fade(els.cap, 0, 130);
  els.cap.style.bottom = bottom + "px";
  if (html) { els.cap.innerHTML = html; await fade(els.cap, 1, 200); }
}
const pointer = (on) => { els.cur.style.opacity = on ? 1 : 0; };
const move = (x, y, ms = 520) => { const a = at, d = Math.hypot(x - a.x, y - a.y), bend = Math.min(50, d * 0.1); return tween(Math.max(160, Math.min(ms, 200 + d)), (k) => put(a.x + (x - a.x) * k, a.y + (y - a.y) * k - Math.sin(Math.PI * k) * bend)); };
function ping() {
  els.ring.style.left = at.x + "px"; els.ring.style.top = at.y + "px";
  tween(380, (k, t) => { els.ring.style.opacity = 0.85 * (1 - t); els.ring.style.transform = `scale(${0.4 + t})`; });
}

// ---------------------------------------------------------------- hands

const mid = (el, fx = 0.5, fy = 0.5) => { if (!el) throw new Error("The demo looked for something that isn't there"); const r = el.getBoundingClientRect(); return [r.left + r.width * fx, r.top + r.height * fy]; };
const fire = (el, type, x, y, more = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: "mouse", isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, ...more }));
const viewport = () => B().els.viewport;
async function press(el, ms) { const [x, y] = mid(el); await move(x, y, ms); ping(); await sleep(90); fire(el, "pointerdown", x, y); if (el.isConnected) { fire(el, "pointerup", x, y); el.click(); } await sleep(140); }
async function pickAt(x, y) { await move(x, y); ping(); fire(document.elementFromPoint(x, y), "pointerdown", x, y); await sleep(50); fire(viewport(), "pointerup", x, y); await sleep(200); }
const pick = (el, fx = 0.6, fy = 0.12) => pickAt(...mid(el, fx, fy));
async function drag([x0, y0], [x1, y1], { ms = 900, from, hold = 140, via } = {}) {
  await move(x0, y0); ping();
  fire(from || document.elementFromPoint(x0, y0), "pointerdown", x0, y0);
  await sleep(80);
  let a = [x0, y0];
  for (const b of [...(via || []), [x1, y1]]) {
    await tween(ms, (k) => { const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k; put(x, y); fire(viewport(), "pointermove", x, y); });
    a = b; if (via) await sleep(150);
  }
  await sleep(hold); fire(viewport(), "pointerup", x1, y1); await sleep(220);
}
const key = (k, more = {}, on = window) => on.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: /^[a-z]$/i.test(k) ? "Key" + k.toUpperCase() : more.code || k, bubbles: true, cancelable: true, ...more }));
const button = (t, root = B().els.root) => [...root.querySelectorAll("button")].find((b) => b.offsetParent && (b.textContent.trim().startsWith(t) || b.title.startsWith(t)));
const row = (t, root) => [...root.querySelectorAll(".wb-pal-item")].find((x) => x.textContent.includes(t));
async function choose(el) { const [x, y] = mid(el, 0.25); await move(x, y); ping(); await sleep(110); fire(el, "pointerdown", x, y); await sleep(250); }
async function type(s, ms = 42) { for (const ch of s) { document.execCommand("insertText", false, ch); await sleep(ms * (0.6 + Math.random() * 0.8)); } }
async function fill(input, s, ms = 70) { input.focus(); for (const ch of s) { input.value += ch; input.dispatchEvent(new Event("input", { bubbles: true })); await sleep(ms); } }

const U = (name) => uidOf(MUSEUM, name);
const card = (name) => B().layout.cards.find((c) => c.uid === U(name) || c.id === name);
const el = (name) => (name.startsWith("s-") ? B().secEls.get(name) : B().cardEls.get(card(name).id));
const line = (name, words) => [...el(name).querySelectorAll("li")].find((l) => l.textContent.includes(words));

// ---------------------------------------------------------------- the camera

const boxOf = (names) => X().boundsOf(names.map((n) => (B().layout.sections.some((s) => s.id === n) ? n : card(n).id)));
const sees = () => ({ ...B().view });
async function fly(b, ms = 900, curve = ease) {
  const a = sees(), v = viewport().getBoundingClientRect(), cx = v.width / 2, cy = v.height / 2;
  const wa = { x: (cx - a.x) / a.s, y: (cy - a.y) / a.s }, wb = { x: (cx - b.x) / b.s, y: (cy - b.y) / b.s };
  await tween(ms, (k) => {
    if (!B()) return;
    const s = a.s * Math.pow(b.s / a.s, k), f = Math.abs(b.s - a.s) < 1e-4 ? k : (1 / s - 1 / a.s) / (1 / b.s - 1 / a.s); // the middle keeps an even pace on screen
    const x = wa.x + (wb.x - wa.x) * f, y = wa.y + (wb.y - wa.y) * f;
    B().view = { s, x: cx - x * s, y: cy - y * s }; X().applyView();
  }, curve);
}
// Frames a box of the board between its top bar and the caption.
function frameOf(r, { max = 1, pad = 60, top = 84, foot = 100, left = 0 } = {}) {
  const v = viewport().getBoundingClientRect(), s = Math.min(max, (v.width - left - pad * 2) / r.w, (v.height - top - foot) / r.h);
  return { s, x: left + (v.width - left) / 2 - (r.x + r.w / 2) * s, y: top + (v.height - top - foot) / 2 - (r.y + r.h / 2) * s };
}
const look = (names, o = {}) => fly(frameOf(typeof names[0] === "string" ? boxOf(names) : names[0], o), o.ms, o.curve);
const all = () => X().boundsOf([...B().layout.cards, ...B().layout.sections].map((o) => o.id));
const whole = (o = {}) => fly(frameOf(all(), { pad: 50, top: 96, foot: 96, ...o }), o.ms || 1100, o.curve);

// ---------------------------------------------------------------- the scenes

const scenes = {
  // Hook: a page, then the same page as a board.
  async hook() {
    pointer(false);
    const page = document.querySelector(".rm-article-wrapper") || document.scrollingElement;
    await say("This is a Roam page"); await sleep(500);
    await tween(2300, (k) => { page.scrollTop = 620 * k; }, soft); await sleep(150);
    localStorage.setItem("wb-dock", "full"); localStorage.setItem("wb-theme", "dark");
    await say("");
    await title("", 260);
    await WB().openBoardFor(MUSEUM.uid); await sleep(700);
    B().els.root.classList.add("wb-chrome-off");
    B().view = frameOf(boxOf(["modem"]), { max: 1.25 }); X().applyView(); await sleep(150);
    fade(els.card, 0, 450);
    await say("So is this");
    await fly(frameOf(boxOf(["s-sounds"]), { max: 0.95, foot: 60, top: 60 }), 2300, soft);
    await fly(frameOf(boxOf(["s-2", "s-3"]), { max: 0.8, foot: 60, top: 60 }), 2000, soft);
    await whole({ ms: 2300, curve: soft, top: 60, foot: 60 }); await sleep(900);
    await say("");
    await title(BRAND("Spatial boards for Roam, made of your real blocks"), 500); await sleep(2100);
  },
  // From an empty board to the whole thing.
  async start() {
    await WB().closeBoard(); await sleep(250);
    localStorage.setItem("wb-dock", "docked"); localStorage.setItem("wb-theme", "light");
    await store(MUSEUM, START); await WB().openBoardFor(MUSEUM.uid); await sleep(500);
    put(900, 600); pointer(true);
    await fade(els.card, 0, 400);
    await say("Open a board on any page");
    await sleep(700);
    await press(button("Place this page"), 700); await sleep(250);
    await say("Every card is the real block, not a copy");
    await whole({ ms: 1000 }); await sleep(1300);
    await say("Then arrange it, your way &nbsp;<i>▸▸ sped up</i>");
    pointer(false); X().clearSel(); await morph(); pointer(true); await sleep(1100);
  },
  async writing() {
    const t4 = boxOf(["t4"]);
    await say("Drag out a line to write the next thought");
    await look([{ x: t4.x - 330, y: t4.y - 130, w: 1300, h: 520 }], { max: 1.1 });
    const dot = el("t4").querySelector(".wb-h-e"), a = mid(dot); dot.style.opacity = 1;
    await drag(a, [a[0] + 130, a[1] + 190], { from: dot, ms: 700 }); await sleep(500);
    await type("**A ticket for the way out**"); await sleep(250);
    const f = document.activeElement;
    key("Enter", { keyCode: 13 }, f); await sleep(260);
    key("Tab", { keyCode: 9 }, document.activeElement); await sleep(200);
    await type("Good for ^^one more listen^^"); await sleep(500);
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true })); await sleep(700);
    const made = B().layout.cards.at(-1), c = B().cardEls.get(made.id);
    if (c) { await say("Drop it in, and the section stretches to hold it"); const p = mid(c, 0.75, 0.2), to = card("t4"), k = B().view.s; await drag(p, [p[0] + (to.x + W + 60 - made.x) * k, p[1] + (to.y - made.y) * k], { ms: 900 }); }
    await sleep(900);
  },
  async reshape() {
    await say("Pull a line out, and it becomes a card");
    const b = boxOf(["s-idea"]);
    await look([{ x: b.x - 470, y: b.y - 40, w: b.w + 500, h: b.h + 60 }], { max: 1 });
    const li = line("who", "Under twenty"), grip = li.querySelector(".wb-pull"), [gx, gy] = mid(li, 0.02, 0.5);
    const [cx, cy] = mid(el("who"), 0, 0.3), s = B().view.s;
    grip.style.opacity = 1;
    await drag([gx, gy], [cx - 250 * s, cy - 40 * s], { from: grip, ms: 900 }); await sleep(900);
    await say("Hold one card over another to combine them");
    const mine = B().cardEls.get(B().layout.cards.at(-1).id);
    await drag(mid(mine, 0.5, 0.35), mid(el("feel"), 0.5, 0.6), { ms: 1000, hold: 900 }); await sleep(900);
    await say("Split a card into its parts");
    const feel = card("feel").id, had = new Set(B().layout.cards.map((c) => c.id));
    if (!B().sel.has(feel)) await pick(el("feel"));
    await press(button("Split", B().els.seltools)); await sleep(500);
    await look(["s-idea", ...B().layout.cards.filter((c) => !had.has(c.id)).map((c) => c.id)], { max: 0.9, ms: 700 }); await sleep(900);
    await say("<k>⌘Z</k>Undo it all, even the changes to your blocks");
    for (let i = 0; i < 3; i++) { key("z", { metaKey: true }); await sleep(850); }
    await sleep(700);
  },
  async sections() {
    await say("Snap cards into line");
    const b = boxOf(["v1", "v2", "v3"]);
    await look([{ x: b.x - 80, y: b.y - 90, w: 1100, h: b.h + 130 }], { max: 0.95, foot: 180 });
    const s = B().view.s, v1 = card("v1");
    for (const n of ["v2", "v3"]) { const p = mid(el(n), 0.6, 0.15), c = card(n); await drag(p, [p[0] + (v1.x - c.x) * s + 3, p[1]], { ms: 620, hold: 260 }); }
    await say("<k>S</k>Wrap them in a section, name it, color it");
    const r = [mid(el("v1"), 0, 0), mid(el("v3"), 1, 1)];
    await drag([r[0][0] - 34, r[0][1] - 26], [r[1][0] + 30, r[1][1] + 24], { ms: 800 });
    key("s"); await sleep(400);
    const label = B().els.root.querySelector('.wb-sec-label[contenteditable="true"]');
    if (label) { label.textContent = ""; for (const ch of "Take it home") { label.textContent += ch; await sleep(55); } label.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); }
    await sleep(250);
    await press(B().els.seltools.querySelector(".wb-colorbtn")); await sleep(200);
    await press(B().els.root.querySelector('.wb-toolmenu [title="yellow"]')); await sleep(700);
  },
  async lines() {
    await say("Connect anything to anything");
    const home = B().layout.sections.at(-1).id;
    await look(["s-build", home], { max: 0.95, top: 110, foot: 110 });
    const todo = el("todo"), dot = todo.querySelector(".wb-h-e"); dot.style.opacity = 1;
    await drag(mid(dot), mid(el("v2"), 0.05, 0.5), { from: dot, ms: 800 }); await sleep(300);
    X().clearSel();
    const e = B().layout.edges.at(-1), hit = () => B().els.edgesSvg.querySelector(`.wb-edge-hit[data-edge="${e.id}"]`);
    const on = (f) => { const p = hit(), q = p.getPointAtLength(p.getTotalLength() * f).matrixTransform(p.getScreenCTM()); return [q.x, q.y]; };
    const [hx, hy] = on(0.5); await move(hx, hy); ping(); fire(hit(), "pointerdown", hx, hy); await sleep(450);
    const tool = (t) => button(t, B().els.seltools);
    await say("Curved, straight, or right-angled"); 
    await press(tool("Straight")); await sleep(550); await press(tool("Right angle")); await sleep(650);
    await say("Arrows, dashes, colors and labels");
    await press(tool("Arrows both ways")); await sleep(350); await press(tool("Solid")); await sleep(350); await press(tool("red")); await sleep(350);
    const input = B().els.seltools.querySelector("input"); await move(...mid(input)); ping(); await fill(input, "pays for", 60); input.dispatchEvent(new Event("change", { bubbles: true })); await sleep(700);
    key("Escape"); await sleep(200);
    await say("Move a card, and its lines follow");
    await look(["s-build", home], { max: 0.75, ms: 500, top: 110, foot: 130 });
    const q = mid(el("v2"), 0.7, 0.2), k = B().view.s;
    await drag(q, [q[0] + 2, q[1] + 2], { ms: 750, via: [[q[0] + 190 * k, q[1] - 240 * k], [q[0] + 210 * k, q[1] + 190 * k]], hold: 200 }); await sleep(300);
    await say("Link cards, sections, or one to the other");
    await look(["s-rooms"], { max: 0.9, ms: 1200 }); await sleep(1300);
    await look(["s-sounds", "s-1", "s-2"], { max: 0.9, ms: 1200 }); await sleep(1200);
  },
  async outline() {
    X().clearSel();
    await say("<k>⇧O</k>The outline writes itself, in reading order");
    await whole({ ms: 900 }); key("O", { shiftKey: true, code: "KeyO" }); await sleep(500);
    await whole({ ms: 700, left: B().els.outline.offsetWidth }); 
    const list = B().els.outline.lastElementChild;
    await move(...mid(list, 0.5, 0.3)); await tween(1500, (k) => { list.scrollTop = (list.scrollHeight - list.clientHeight) * k; }, soft); await sleep(350);
    await tween(700, (k) => { list.scrollTop = (list.scrollHeight - list.clientHeight) * (1 - k); }, soft);
    await say("Click a line to fly there");
    const go = async (t) => { const b = [...list.querySelectorAll("button.wb-ol")].find((x) => x.textContent.includes(t)); b.scrollIntoView({ block: "center" }); await sleep(150); await press(b); await sleep(1100); };
    await go("Dial-up"); await go("The five rooms"); await go("An empty room");
    await say("Move a card, and the outline follows");
    X().clearSel();
    await look([B().layout.sections.at(-1).id], { max: 0.85, top: 110, left: B().els.outline.offsetWidth, ms: 1000 });
    list.scrollTop = list.scrollHeight; await sleep(400);
    const h = B().cardEls.get(card("v1").id).offsetHeight, a = card("v1"), c = card("v2"), z = card("v3"), k = B().view.s, p = mid(el("v3"), 0.7, 0.2);
    await drag(p, [p[0], p[1] + ((a.y + h + c.y - h) / 2 - z.y) * k], { ms: 1100, hold: 100 }); await sleep(1500);
    X().clearSel();
  },
  async compile() {
    await say("Compile the board back into a page");
    key("O", { shiftKey: true, code: "KeyO" }); await whole({ ms: 700 });
    await press(button("Text size, font")); await sleep(250); await press(button("Compile")); await sleep(700);
    await choose(row("Document", B().els.root)); await sleep(1900);
    const made = A().q("[:find ?u ?t :where [?p :node/title ?t] [?p :block/uid ?u]]").find(([, t]) => t.startsWith(MUSEUM.title + " —"));
    if (made && (await A().ui.mainWindow.getOpenPageOrBlockUid()) !== made[0]) await A().ui.mainWindow.openPage({ page: { uid: made[0] } });
    await say("Headings, quotes and tables, ready to write from");
    const page = document.querySelector(".rm-article-wrapper") || document.scrollingElement; page.scrollTop = 0; await sleep(700);
    await tween(2600, (k) => { page.scrollTop = 1300 * k; }, soft); await sleep(700);
    await say(""); await title("", 200);
    await A().ui.mainWindow.openPage({ page: { uid: MUSEUM.uid } }); await sleep(400);
    if (made) await A().data.page.delete({ page: { uid: made[0] } }); // it would turn up among the linked references
    localStorage.setItem("wb-outline", "off");
    await WB().openBoardFor(MUSEUM.uid); await sleep(500);
    B().view = frameOf(all(), { pad: 50, top: 96, foot: 96 }); X().applyView(); await sleep(150); await fade(els.card, 0, 250);
  },
  async find() {
    await say("<k>⌘F</k>Find anything on the board");
    key("f", { metaKey: true }); await sleep(300);
    const input = B().find.input; await fill(input, "silence", 80); await sleep(900);
    for (let i = 0; i < 3; i++) { key("Enter", {}, input); await sleep(850); }
    key("Escape", {}, input); await sleep(200); X().clearSel();
  },
  async bring() {
    await say("<k>R</k>See every block that links here");
    await look(["s-4", "s-5"], { max: 0.9 });
    await pick(el("r4")); key("r"); await sleep(600);
    const tab = [...B().els.root.querySelectorAll(".wb-ref-tab")].find((x) => x.textContent.startsWith("Pier walk"));
    if (!tab.classList.contains("wb-on")) await press(tab);
    await sleep(1300);
    const had = new Set(B().layout.cards.map((c) => c.id));
    await say("Bring them onto the board");
    await choose([...B().els.root.querySelectorAll(".wb-refs .wb-pal-item")].find((x) => /^Place/.test(x.textContent))); await sleep(400);
    const now = B().layout.cards.filter((c) => !had.has(c.id)).map((c) => c.id);
    await look(["r4", ...now], { max: 0.95, ms: 700 }); await sleep(1100);
    await say("<k>⌘K</k>Or pull in any block from your graph");
    key("Escape"); key("k", { metaKey: true }); await sleep(300);
    const input = B().els.root.querySelector(".wb-pal input"); await fill(input, "pinball", 75); await sleep(700);
    key("Enter", {}, input); await sleep(500);
    await look([B().layout.cards.at(-1).id, "r4"], { max: 0.95, ms: 600 }); await sleep(900); key("Escape");
  },
  async sidebar() {
    await say("<k>O</k>Open a card beside the board, in Roam's own editor");
    await look(["s-build"], { max: 0.95 });
    await pick(el("todo")); key("o"); await sleep(1300);
    await look(["todo", "risk"], { max: 1.1, ms: 500 });
    await say("Change it on either side, and both change");
    for (let i = 0; i < 2; i++) {
      const box = [...document.querySelectorAll("#right-sidebar input[type=checkbox]")].find((x) => !x.checked);
      if (box) { const [x, y] = mid(box); await move(x, y); ping(); box.click(); await sleep(750); }
    }
    await sleep(700); key("Escape"); await closeSide(); await sleep(400);
  },
  async dark() {
    await say("Dark mode, full screen");
    await whole({ ms: 800 });
    await press(button("Full screen") || button("Cover")); await sleep(500);
    await press(button("Text size, font")); await sleep(250); await press(button("Dark mode")); await sleep(500);
    await whole({ ms: 600 }); await sleep(900);
    await look(["s-sounds"], { max: 0.95, ms: 1400, curve: soft }); await sleep(700);
    await say("Your font, your text size");
    const menu = async (what) => { if (!button(what)) { await press(button("Text size, font")); await sleep(180); } await press(button(what)); };
    await menu("Mono"); await sleep(900); await menu("Sans"); await sleep(400);
    await menu("Larger text"); await sleep(700); await menu("Smaller text"); await sleep(400);
    if (button("Larger text")) await press(button("Text size, font"));
    await sleep(200);
  },
  async far() {
    await say("Zoom right out, and the titles stay readable");
    await look(["r5"], { max: 1.2, ms: 1000 }); await sleep(300);
    await whole({ ms: 2200, curve: soft }); await sleep(900);
    const v = viewport().getBoundingClientRect(), a = sees(), s = a.s * 0.55;
    await fly({ s, x: v.width / 2 - (v.width / 2 - a.x) * 0.55, y: v.height / 2 - (v.height / 2 - a.y) * 0.55 }, 1100, soft); await sleep(300);
    await say("Hover to read the rest");
    for (const n of ["modem", "q1"]) { const [x, y] = mid(el(n)); await move(x, y); fire(document.elementFromPoint(x, y), "pointermove", x, y, { buttons: 0 }); await sleep(900); }
    await whole({ ms: 700 });
  },
  async boards() {
    await say("<k>B</k>Jump between all your boards");
    const go = async (t, ms) => { key("b"); await sleep(750); const was = B(); choose(row(t, document)); for (let i = 0; i < 400 && (!B() || B() === was); i++) await frame(); for (let i = 0; i < 25; i++) { B().view = frameOf(all(), { max: 0.95, pad: 60, top: 90, foot: 100 }); X().applyView(); await frame(); } await sleep(ms); };
    await go(NOVEL.title, 1900); await go(ARGUMENT.title, 1700); await go(MUSEUM.title, 500);
  },
  async present() {
    await say("<k>P</k>Present it. The board is your slides", 92);
    X().clearSel(); await sleep(300); pointer(false); key("p"); await sleep(1500);
    const n = B().present.slides.length;
    for (let i = 1; i < n - 1; i++) { if (i === 2) say(""); key("ArrowRight"); await sleep(i < 5 ? 1500 : 1150); }
    key("ArrowRight"); await sleep(1700);
  },
  async end() {
    await title(BRAND("Think in space. Keep it in Roam."), 700); await sleep(3000);
  },
};
const BRAND = (t) => `<div style="font-size:92px;font-weight:750;letter-spacing:-.035em">Blackboard</div><div style="font-size:28px;color:#b9c3d9">${t}</div>`;
async function title(html, ms = 350) { els.card.innerHTML = html; await fade(els.card, 1, ms); }

// The rows fly to where they belong, then the sections and lines come in.
async function morph() {
  const L = B().layout, idFor = (n) => L.cards.find((c) => c.uid === U(n))?.id || n;
  const names = new Map(Object.keys(MUSEUM.cards).map((n) => [n, idFor(n)])), byName = (id) => names.get(id) || id;
  const to = new Map(done.cards.filter((c) => !c.note).map((c) => [byName(c.id), c]));
  const moves = L.cards.map((c, i) => ({ c, x: c.x, y: c.y, t: to.get(c.id), wait: (i % 11) / 11 * 0.35 }));
  const b = X().boundsOf(L.cards.map((c) => c.id)), xs = done.cards.map((c) => c.x), ys = done.cards.map((c) => c.y);
  const mx = b.x + b.w / 2 - (Math.min(...xs) + Math.max(...xs) + W) / 2, my = b.y + b.h / 2 - (Math.min(...ys) + Math.max(...ys) + 200) / 2;
  const shift = (o) => ({ ...o, x: o.x + mx, y: o.y + my });
  const xx = done.sections.map(shift);
  const area = { x: Math.min(...xx.map((s) => s.x)), y: Math.min(...xx.map((s) => s.y)) }; area.w = Math.max(...xx.map((s) => s.x + s.w), ...done.cards.map((c) => c.x + mx + W)) - area.x; area.h = Math.max(...xx.map((s) => s.y + s.h)) - area.y;
  const cam = fly(frameOf(area, { pad: 50, top: 96, foot: 96 }), 2300);
  await tween(2500, (_, t) => {
    for (const m of moves) { const k = ease(Math.max(0, Math.min(1, (t - m.wait) / 0.62))); m.c.x = Math.round(m.x + (m.t.x + mx - m.x) * k); m.c.y = Math.round(m.y + (m.t.y + my - m.y) * k); }
    X().renderAll();
  });
  await cam;
  for (const s of done.sections) { L.sections.push(shift(s)); X().renderAll(); await sleep(95); }
  for (const c of done.cards.filter((c) => c.note)) { L.cards.push(shift(c)); X().renderAll(); await sleep(120); }
  for (const e of done.edges) { L.edges.push({ ...e, from: byName(e.from), to: byName(e.to) }); X().renderAll(); await sleep(70); }
  X().scheduleSave();
}

export const ORDER = Object.keys(scenes);
export async function run({ only, onMark = () => {} } = {}) {
  local(); if (!stage()) build();
  for (const n of only || ORDER) { onMark(n); await scenes[n](); }
  onMark("over");
}
// For rehearsing a scene alone: opens the finished board first.
export async function ready() { if (B()) await WB().closeBoard(); await sleep(200); await store(MUSEUM, done); await WB().openBoardFor(MUSEUM.uid); await sleep(500); }
export const finish = () => stage()?.remove();
