// The features demo: a script that plays Blackboard on made-up notes in a graph of its own.
//
// Use an empty local graph (https://roamresearch.com/#/offline/blackboard-demo) with Blackboard
// running and `node dev-server.mjs` up. In that tab's console:
//   const d = await import(URL.createObjectURL(new Blob([await (await fetch("http://127.0.0.1:8765/demo/demo.js")).text()], { type: "text/javascript" })))
//   await d.setup(); await d.run()
// It writes real blocks, so it refuses any graph that isn't local.

const A = () => window.roamAlphaAPI, WB = () => window.__workbench, B = () => WB().board;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(r));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const local = () => { if (A().graph.type !== "offline") throw new Error("Run the demo in a local graph."); };

const PAGE = "Island ferry", PAGE_UID = "demoferry";
const NOTES = [
  ["bridge", "**The bridge closes in bad weather**", ["Eleven days last winter", "The school bus can't cross"]],
  ["asked", "**What people asked for**", ["A morning boat, before nine", "Room for bicycles", "A fare under four coins"]],
  ["oldboat", "**The old boat ran until 1987**", ["See [[Ferry history]]"]],
  ["routes", "**Two possible routes**", [["North pier to the mill", ["Twelve minutes, out of the wind"]], ["South slip to the market", ["Shorter, but shallow at low tide"]]]],
  ["cost", "**What a boat would cost**", ["{{[[TODO]]}} Ask the harbor board about fuel", "Two crews, six days a week"]],
  ["trial", "**Run a six-week trial**", ["Start in May", "Count every crossing"]],
];
const OTHERS = [
  ["demohistr", "Ferry history", ["Three boats in ninety years"]],
  ["demotownm", "Town meeting", ["Most hands went up for a trial of the [[Island ferry]]", "The school offered its dock to the [[Island ferry]]"]],
];
const uid = (name) => ("demo-" + name).padEnd(9, "0").slice(0, 12);

async function write(parent, string, kids, id, order) {
  const u = id || A().util.generateUID();
  await A().data.block.create({ location: { "parent-uid": parent, order }, block: { uid: u, string } });
  for (const [i, k] of (kids || []).entries()) Array.isArray(k) ? await write(u, k[0], k[1], null, i) : await write(u, k, null, null, i);
}

// Puts the demo's pages back as they start.
export async function setup() {
  local();
  if (B()) await WB().closeBoard();
  stage()?.remove();
  document.querySelectorAll(".wb-notice").forEach((n) => n.remove());
  for (const [u] of A().q("[:find ?u ?t :where [?p :node/title ?t] [?p :block/uid ?u]]").filter(([, t]) => t.startsWith(PAGE) || OTHERS.some((o) => o[1] === t))) await A().data.page.delete({ page: { uid: u } });
  // Every page first: a block that mentions a page that isn't there would make it.
  for (const [u, title] of [[PAGE_UID, PAGE], ...OTHERS]) await A().data.page.create({ page: { title, uid: u } });
  for (const [i, [name, string, kids]] of NOTES.entries()) await write(PAGE_UID, string, kids, uid(name), i);
  for (const [u, , kids] of OTHERS) for (const [i, k] of kids.entries()) await write(u, k, null, null, i);
  for (const k of Object.keys(localStorage)) if (k.startsWith("wb-")) localStorage.removeItem(k);
  localStorage.setItem("wb-theme", "light");
  await A().ui.leftSidebar.close(); await A().ui.rightSidebar.close();
  for (const w of A().ui.rightSidebar.getWindows()) await A().ui.rightSidebar.removeWindow({ window: { type: w.type, "block-uid": w["block-uid"] || w["page-uid"] } });
  await A().ui.mainWindow.openPage({ page: { uid: PAGE_UID } });
  await sleep(800);
}

// ---------------------------------------------------------------- the stage: pointer, captions, title

const stage = () => document.getElementById("bb-stage");
const INK = "position:absolute;font-family:Inter,-apple-system,sans-serif;";
let at = { x: 720, y: 620 }, els = null;
function build() {
  stage()?.remove();
  const s = document.createElement("div");
  s.id = "bb-stage";
  s.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden";
  s.innerHTML = `<div style="${INK}width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #4f7cff;opacity:0"></div>
<svg style="position:absolute;width:28px;height:28px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))" viewBox="0 0 24 24"><path d="M4 2.5 L4 19.5 L8.6 15.4 L11.6 22 L14.6 20.7 L11.7 14.2 L18 14.2 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>
<div style="${INK}left:50%;bottom:34px;transform:translateX(-50%);white-space:nowrap;padding:13px 24px;border-radius:14px;background:rgba(17,18,20,.92);color:#fff;font-size:23px;font-weight:550;letter-spacing:-.01em;opacity:0"></div>
<div style="${INK}inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#14161b;color:#fff;opacity:0"></div>`;
  // Notices come up where the captions are.
  s.insertAdjacentHTML("beforeend", "<style>.wb-toast{visibility:hidden}</style>");
  document.body.append(s);
  const [ring, cur, cap, card] = s.children;
  els = { ring, cur, cap, card };
  put(at.x, at.y);
}
const put = (x, y) => { at = { x, y }; els.cur.style.transform = `translate(${x - 5}px,${y - 3}px)`; };
async function tween(ms, step) {
  const t0 = performance.now();
  for (;;) { const t = Math.min(1, (performance.now() - t0) / ms); step(ease(t), t); if (t >= 1) return; await frame(); }
}
const fade = (el, to, ms = 280) => { const from = +el.style.opacity; return tween(ms, (k) => { el.style.opacity = from + (to - from) * k; }); };
async function say(html) {
  if (+els.cap.style.opacity) await fade(els.cap, 0, 160);
  if (html) { els.cap.innerHTML = html; await fade(els.cap, 1, 240); }
}
async function title(html) { els.card.innerHTML = html; await fade(els.card, 1, 350); }
const move = (x, y, ms = 650) => { const a = at, bend = Math.min(50, Math.hypot(x - a.x, y - a.y) * 0.1); return tween(ms, (k) => put(a.x + (x - a.x) * k, a.y + (y - a.y) * k - Math.sin(Math.PI * k) * bend)); };
function ping() {
  els.ring.style.left = at.x + "px"; els.ring.style.top = at.y + "px";
  tween(420, (k, t) => { els.ring.style.opacity = 0.85 * (1 - t); els.ring.style.transform = `scale(${0.4 + t})`; });
}

// ---------------------------------------------------------------- hands

const mid = (el, fx = 0.5, fy = 0.5) => { const r = el.getBoundingClientRect(); return [r.left + r.width * fx, r.top + r.height * fy]; };
const fire = (el, type, x, y, more = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: "mouse", isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, ...more }));
const viewport = () => B().els.viewport;
async function press(el, ms) { const [x, y] = mid(el); await move(x, y, ms); ping(); await sleep(130); fire(el, "pointerdown", x, y); fire(el, "pointerup", x, y); el.click(); await sleep(160); }
async function pick(el, fx, fy, ms) { const [x, y] = mid(el, fx, fy); await move(x, y, ms); ping(); fire(document.elementFromPoint(x, y), "pointerdown", x, y); await sleep(60); fire(viewport(), "pointerup", x, y); await sleep(260); }
async function drag([x0, y0], [x1, y1], ms = 1000, from) {
  await move(x0, y0, 600); ping();
  fire(from || document.elementFromPoint(x0, y0), "pointerdown", x0, y0);
  await tween(ms, (k) => { const x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k; put(x, y); fire(viewport(), "pointermove", x, y); });
  await sleep(180); fire(viewport(), "pointerup", x1, y1); await sleep(240);
}
const key = (k, more = {}) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: k.length === 1 ? "Key" + k.toUpperCase() : k, bubbles: true, cancelable: true, ...more }));
const button = (text, root = B().els.root) => [...root.querySelectorAll("button")].find((b) => b.offsetParent && (b.textContent.trim().startsWith(text) || b.title.startsWith(text)));
const byUid = (u) => B().layout.cards.find((c) => c.uid === u);
const cardEl = (u) => B().cardEls.get(byUid(u).id);

// ---------------------------------------------------------------- the camera

const paint = () => viewport().dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 0, deltaY: 0 }));
function box(ids) {
  const L = B().layout, rs = [...L.cards.map((c) => ({ ...c, h: c.h || B().heights.get(c.id) || 120 })), ...L.sections].filter((o) => !ids || ids.includes(o.id) || ids.includes(o.uid));
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
}
// Frames these between the board's top bar and the caption.
async function look(ids, { max = 1, ms = 900, pad = 60 } = {}) {
  const r = box(ids), v = viewport().getBoundingClientRect(), top = 80, foot = 110, a = { ...B().view };
  const s = Math.min(max, (v.width - pad * 2) / r.w, (v.height - top - foot) / r.h);
  const b = { s, x: v.width / 2 - (r.x + r.w / 2) * s, y: top + (v.height - top - foot) / 2 - (r.y + r.h / 2) * s };
  await tween(ms, (k) => { B().view = { s: a.s * Math.pow(b.s / a.s, k), x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; paint(); });
}

// The board after some arranging: two sections, and the plan still loose.
function arranged() {
  const h = (n) => B().heights.get(byUid(uid(n)).id), id = (n) => byUid(uid(n)).id, W = 330, P = 36, G = 24;
  const at = (n, x, y) => ({ id: id(n), uid: uid(n), x, y, w: W });
  const y2 = P + 24 + h("bridge") + G, left = P, right = left + W + G, wide = 2 * W + G + 2 * P, sx = wide + 110;
  const know = { id: "s-know", title: "What we know", color: "green", x: 0, y: 0, w: wide };
  const cards = [at("bridge", left, P + 24), at("oldboat", left, y2), at("asked", right, P + 24), at("routes", sx + P, P + 24), at("cost", sx + P, P + 24 + h("routes") + G), at("trial", sx + wide + 230, 400)];
  know.h = Math.max(y2 + h("oldboat"), P + 24 + h("asked")) + P;
  const options = { id: "s-opt", title: "Options", color: "blue", x: sx, y: 0, w: wide, h: P + 24 + h("routes") + G + h("cost") + P };
  return { v: 1, cards, sections: [know, options], edges: [] };
}

// ---------------------------------------------------------------- the demo

export async function run({ mark = () => {} } = {}) {
  local(); build();
  els.cur.style.opacity = 0;
  await title(`<div style="font-size:84px;font-weight:750;letter-spacing:-.035em">Blackboard</div><div style="font-size:27px;color:#b9c3d9">Spatial boards for Roam, made of your real blocks</div>`);
  await sleep(1900); mark("title");
  els.cur.style.opacity = 1;
  await fade(els.card, 0, 500);

  await say("Start with any Roam page");
  await move(520, 330, 1100); await sleep(1100);
  await say("Command palette → <b>Blackboard: Open board for this page</b>");
  await sleep(1700);
  await WB().openBoardFor(PAGE_UID); await sleep(500); mark("open");

  await say("Place its blocks as cards");
  await press(button("Place this page"), 900);
  await sleep(300); await look(null, { max: 0.95 });
  await say("They're the same blocks, not copies");
  await sleep(1700); mark("placed");

  // The arranging itself would take a minute, so this says that time has passed.
  await say("");
  await title(`<div style="font-size:34px;font-weight:600">A minute of dragging later</div>`);
  const L = arranged(), had = B().layoutUid;
  await WB().closeBoard();
  await A().data.block.update({ block: { uid: had, props: { "workbench-layout": JSON.stringify(L) } } });
  await sleep(500); await WB().openBoardFor(PAGE_UID); await sleep(500);
  await look(null, { ms: 30, max: 0.9 }); await sleep(350);
  await fade(els.card, 0, 400); mark("arranged");

  await say("Cards snap into line as you drag"); await sleep(600);
  await look(["s-opt", uid("trial")], { ms: 1000, max: 1.05 });
  const z = B().view.s, cost = cardEl(uid("cost")).getBoundingClientRect(), t0 = mid(cardEl(uid("trial")), 0.5, 0.15);
  const tr = cardEl(uid("trial")).getBoundingClientRect(), dx = -110 * z, dy = cost.top - tr.top;
  await drag(t0, [t0[0] + dx, t0[1] + dy + 3], 1300); await sleep(500);

  await say("Group them in sections, in color");
  if (!B().sel.size) await pick(cardEl(uid("trial")), 0.5, 0.15);
  key("s"); await sleep(450);
  const label = B().els.root.querySelector('.wb-sec-label[contenteditable="true"]');
  if (label) {
    label.textContent = "";
    for (const ch of "Decision") { label.textContent += ch; await sleep(70); }
    label.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  }
  await sleep(350);
  const colors = B().els.root.querySelector(".wb-seltools .wb-colorbtn");
  if (colors) { await press(colors, 600); await sleep(250); await press(B().els.root.querySelector('.wb-toolmenu [title="purple"]'), 450); }
  await sleep(500); mark("section");

  await say("Draw lines to connect ideas");
  await look(null, { max: 0.9, ms: 900 });
  for (const [a, b] of [["asked", "routes"], ["cost", "trial"]]) {
    const el = cardEl(uid(a)), dot = el.querySelector(".wb-h-e"), to = cardEl(uid(b));
    dot.style.opacity = 1;
    await drag(mid(dot), mid(to, 0.06, 0.4), 900, dot);
    dot.style.opacity = "";
  }
  await sleep(700); mark("lines");

  await say("Split a card into its parts");
  await look(["s-opt"], { ms: 900, max: 1.05 });
  await pick(cardEl(uid("routes")), 0.6, 0.12, 700);
  await press(button("Split", B().els.seltools), 550); await sleep(700);
  await sleep(1100); mark("split");

  await say("Open a card beside the board, in Roam's own editor");
  key("Escape"); await sleep(150);
  await pick(cardEl(uid("cost")), 0.6, 0.12, 700);
  await press(button("Open", B().els.seltools), 550); await sleep(1300);
  await look([uid("cost"), uid("trial")], { max: 1, ms: 700 });
  const tick = document.querySelector("#right-sidebar input[type=checkbox]");
  if (tick) { const [x, y] = mid(tick); await move(x, y, 700); ping(); tick.click(); }
  await say("Change it in one place, and both change");
  await sleep(1700);
  key("Escape"); await A().ui.rightSidebar.close(); await sleep(500); mark("sidebar");

  await say("<b>R</b> finds the blocks that link here");
  key("Escape"); await look(null, { max: 0.9, ms: 600 });
  key("r"); await sleep(1500);
  const all = [...document.querySelectorAll(".wb-refs .wb-pal-list > *")].find((x) => /^Place/.test(x.textContent)), [ax, ay] = mid(all, 0.2);
  await move(ax, ay, 700); ping(); await sleep(130); fire(all, "pointerdown", ax, ay); await sleep(500);
  await say("Place them on the board too");
  key("Escape"); await look(null, { max: 0.9, ms: 800 }); await sleep(1200); mark("references");

  await say("<b>P</b> presents the board, in reading order");
  await sleep(500); key("Escape"); els.cur.style.opacity = 0; key("p"); await sleep(1700);
  for (let i = 0; i < 6; i++) { key("ArrowRight"); await sleep(1450); if (!B().present) break; }
  key("Escape"); await sleep(700); els.cur.style.opacity = 1; mark("present");

  await say("Compile it back into a page");
  await press(button("Text size, font") || B().els.root.querySelector(".wb-top [title*='ext size']"), 700); await sleep(250);
  await press(button("Compile"), 500); await sleep(500);
  const shape = [...document.querySelectorAll(".wb-pal-list > *")].find((x) => /Outline/.test(x.textContent));
  const [sx, sy] = mid(shape, 0.3); await move(sx, sy, 500); ping(); await sleep(130); fire(shape, "pointerdown", sx, sy);
  await sleep(2000); mark("compiled");
  const made = A().q("[:find ?u ?t :where [?p :node/title ?t] [?p :block/uid ?u]]").find(([, t]) => t.startsWith(PAGE + " —"));
  if (made && (await A().ui.mainWindow.getOpenPageOrBlockUid()) !== made[0]) await A().ui.mainWindow.openPage({ page: { uid: made[0] } });
  await say("Your thinking, in order, in Roam"); await move(900, 420, 700);
  await sleep(2600); mark("page");

  await say(""); els.cur.style.opacity = 0;
  await title(`<div style="font-size:84px;font-weight:750;letter-spacing:-.035em">Blackboard</div><div style="font-size:27px;color:#b9c3d9">Think in space. Keep it in Roam.</div>`);
  await sleep(2400); mark("end");
}

export const finish = () => stage()?.remove();
