// Just enough of a page to run the board's real interface in Node: elements with real parents, HTML
// read into them, the selectors extension.js uses, and events that go down and back up.
//   page.listeners()   how many listeners the window, the document and Roam's own elements have
//   page.sizes         the boxes that differ from the default, by class: see `boxOf`
import { fakeClock, fakeRoam, loadExt, memoryBackend, memoryStorage } from "./helpers.mjs";

const VOID = /^(img|br|input|hr|path|circle|rect)$/;
const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());

class Target {
  constructor() { this.heard = []; }
  addEventListener(type, fn, opts) {
    const capture = opts === true || !!(opts && opts.capture);
    if (!this.heard.some((x) => x.type === type && x.fn === fn && x.capture === capture)) this.heard.push({ type, fn, capture, once: !!(opts && opts.once) });
  }
  removeEventListener(type, fn, opts) {
    const capture = opts === true || !!(opts && opts.capture);
    this.heard = this.heard.filter((x) => !(x.type === type && x.fn === fn && x.capture === capture));
  }
}

class El extends Target {
  constructor(page, tag) {
    super();
    Object.assign(this, { page, tagName: tag.toUpperCase(), parentElement: null, nodes: [], attrs: {}, scrollTop: 0, scrollLeft: 0, clientLeft: 0, clientTop: 0, value: "", selectionStart: 0, selectionEnd: 0 });
    const style = {};
    this.style = Object.assign(style, { setProperty: (k, v) => { style[k] = v; }, removeProperty: (k) => { delete style[k]; } });
    const attrs = this.attrs;
    this.dataset = new Proxy({}, {
      get: (_, k) => attrs["data-" + String(k).replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())],
      set: (_, k, v) => { attrs["data-" + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())] = String(v); return true; },
    });
  }
  get id() { return this.attrs.id || ""; }
  set id(v) { this.attrs.id = v; }
  get className() { return this.attrs.class || ""; }
  set className(v) { this.attrs.class = v; }
  get classList() {
    const has = (n) => this.className.split(/\s+/).includes(n), all = () => this.className.split(/\s+/).filter(Boolean);
    return {
      contains: has,
      add: (...ns) => { this.className = [...new Set([...all(), ...ns])].join(" "); },
      remove: (...ns) => { this.className = all().filter((n) => !ns.includes(n)).join(" "); },
      toggle(n, on = !has(n)) { on ? this.add(n) : this.remove(n); return on; },
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "style") for (const [, p, x] of String(v).matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) this.style[camel(p)] = x.trim(); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  get children() { return this.nodes.filter((n) => n instanceof El); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get textContent() { return this.nodes.map((n) => (n instanceof El ? n.textContent : n)).join(""); }
  set textContent(v) { this.replaceChildren(String(v)); }
  get innerHTML() { return this.html || ""; }
  set innerHTML(v) { this.replaceChildren(); this.html = v; this.page.read(v, this); }
  append(...ns) {
    for (const n of ns) {
      if (n instanceof El) { n.remove(); n.parentElement = this; }
      this.nodes.push(n);
    }
  }
  replaceChildren(...ns) { for (const c of this.children) c.parentElement = null; this.nodes = []; this.append(...ns); }
  replaceWith(n) { const p = this.parentElement, i = p.nodes.indexOf(this); this.remove(); p.append(n); p.nodes.splice(i, 0, p.nodes.pop()); }
  remove() {
    const p = this.parentElement;
    if (!p) return;
    if (this.contains(this.page.document.activeElement)) this.page.document.activeElement = this.page.body;
    p.nodes.splice(p.nodes.indexOf(this), 1);
    this.parentElement = null;
  }
  contains(x) { for (; x; x = x.parentElement) if (x === this) return true; return false; }
  get isConnected() { return this.page.html.contains(this); }
  get offsetParent() { return this.parentElement; }
  matches(sel) { return sel.split(",").some((s) => fits(this, s.trim().split(/\s*(>)\s*|\s+/).filter(Boolean), null)); }
  closest(sel) { for (let x = this; x; x = x.parentElement) if (x.matches(sel)) return x; return null; }
  querySelectorAll(sel) {
    const out = [], parts = sel.split(",").map((s) => s.trim().split(/\s*(>)\s*|\s+/).filter(Boolean));
    const walk = (x) => { for (const c of x.children) { if (parts.some((p) => fits(c, p, this))) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getBoundingClientRect() { const { x, y, w, h } = this.page.boxOf(this); return { left: x, top: y, right: x + w, bottom: y + h, x, y, width: w, height: h }; }
  get offsetWidth() { return this.page.boxOf(this).w; }
  get offsetHeight() { return this.page.boxOf(this).h; }
  get clientWidth() { return this.offsetWidth; }
  get clientHeight() { return this.offsetHeight; }
  get scrollHeight() { return this.offsetHeight; }
  get isContentEditable() { return this.attrs.contenteditable === "true"; }
  setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
  setPointerCapture() {}
  releasePointerCapture() {}
  scrollIntoView() {}
  focus() { const d = this.page.document; if (d.activeElement !== this) { d.activeElement = this; this.page.send(this, "focusin"); } }
  blur() { const d = this.page.document; if (d.activeElement === this) { d.activeElement = this.page.body; if (this.onblur) this.onblur(); this.page.send(this, "focusout"); } }
  dispatchEvent(e) { return !this.page.send(this, e.type).prevented; }
  click() { this.page.send(this, "click"); }
}

// Does `el` fit this list of simple selectors and ">" signs, read from its end?
function fits(el, parts, scope) {
  const last = parts.at(-1), rest = parts.slice(0, -1);
  if (last === ":scope") return el === scope;
  if (!simple(el, last)) return false;
  if (!rest.length) return true;
  if (rest.at(-1) === ">") return !!el.parentElement && fits(el.parentElement, rest.slice(0, -1), scope);
  for (let p = el.parentElement; p; p = p.parentElement) if (fits(p, rest, scope)) return true;
  return false;
}
function simple(el, sel) {
  let left = sel;
  const take = (re) => { const m = re.exec(left); if (m) left = left.slice(m[0].length); return m; };
  for (let m; left; ) {
    if ((m = take(/^:not\(([^)]+)\)/))) { if (simple(el, m[1])) return false; }
    else if ((m = take(/^:last-child/))) { if (el.parentElement.lastElementChild !== el) return false; }
    else if ((m = take(/^\.([\w-]+)/))) { if (!el.classList.contains(m[1])) return false; }
    else if ((m = take(/^#([\w-]+)/))) { if (el.id !== m[1]) return false; }
    else if ((m = take(/^\[([\w-]+)(?:="([^"]*)")?\]/))) { if (el.getAttribute(m[1]) == null || (m[2] != null && el.getAttribute(m[1]) !== m[2])) return false; }
    else if ((m = take(/^[\w-]+/))) { if (el.tagName !== m[0].toUpperCase()) return false; }
    else throw new Error("fakeDom: unknown selector " + sel);
  }
  return true;
}

export function fakePage() {
  const window = new Target(), document = new Target(), page = { window, document, sizes: {}, observers: new Set() };
  const make = (tag) => new El(page, tag);
  page.make = (tag, cls, into) => { const el = make(tag); if (cls) el.className = cls; if (into) into.append(el); return el; };
  page.read = (html, into) => {
    let at = into;
    for (const [, close, tag, attrs, self, text] of html.matchAll(/<(\/?)([\w-]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g)) {
      if (text != null) at.append(text);
      else if (close) { if (at !== into) at = at.parentElement; }
      else {
        const el = make(tag);
        for (const [, k, v] of attrs.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) el.setAttribute(k, (v ?? "").replace(/&(quot|lt|gt|amp);/g, (_, n) => ({ quot: '"', lt: "<", gt: ">", amp: "&" })[n]));
        at.append(el);
        if (!self && !VOID.test(tag)) at = el;
      }
    }
  };
  page.html = make("html");
  page.head = page.make("head", "", page.html);
  page.body = page.make("body", "", page.html);
  page.topbar = page.make("div", "rm-topbar", page.body);
  page.main = page.make("div", "roam-main", page.body);
  page.make("div", "roam-body-main", page.main);
  page.sidebar = page.make("div", "", page.body);
  page.sidebar.id = "right-sidebar";

  // Everything is 0 x 0 at the corner, but for these.
  const ALL = { x: 0, y: 0, w: 1200, h: 800 }, SIZES = { "wb-viewport": ALL, "roam-body-main": ALL, "wb-card": { x: 0, y: 0, w: 360, h: 100 }, "wb-seltools": { x: 0, y: 0, w: 200, h: 40 }, "wb-top": { x: 12, y: 12, w: 1176, h: 40 } };
  page.boxOf = (el) => {
    if (el.id === "workbench-root" || el.querySelector(":scope > .wb-viewport")) return ALL;
    for (const n of el.className.split(/\s+/)) if (page.sizes[n] || SIZES[n]) return page.sizes[n] || SIZES[n];
    return { x: 0, y: 0, w: 0, h: 0 };
  };

  Object.assign(document, {
    body: page.body, head: page.head, documentElement: page.html, activeElement: page.body, fullscreenElement: null,
    createElement: make, createElementNS: (_, tag) => make(tag), createTextNode: (t) => t,
    getElementById: (id) => page.html.querySelector("#" + id),
    querySelector: (sel) => page.html.querySelector(sel), querySelectorAll: (sel) => page.html.querySelectorAll(sel),
    elementFromPoint: () => page.under || page.body, getSelection: () => null, contains: (x) => page.html.contains(x),
    execCommand(cmd, ui, text) {
      const ta = document.activeElement, at = ta.selectionStart + (text || "").length;
      ta.value = ta.value.slice(0, ta.selectionStart) + (text || "") + ta.value.slice(ta.selectionEnd);
      ta.setSelectionRange(at, at);
      return true;
    },
  });
  Object.assign(window, { innerWidth: 1200, innerHeight: 800, getSelection: () => null });

  // Sends an event through the window, the document and the elements around `at`, down and back up.
  page.send = (at, type, props = {}) => {
    const path = [];
    for (let x = at instanceof El ? at : null; x; x = x.parentElement) path.push(x);
    if (at !== window) path.push(document);
    path.push(window);
    const e = {
      type, target: at, prevented: false, stopped: false, button: 0, clientX: 0, clientY: 0, pointerId: 1, key: "", code: "", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false,
      preventDefault() { e.prevented = true; }, stopPropagation() { e.stopped = true; }, stopImmediatePropagation() { e.stopped = e.halted = true; }, composedPath: () => path, ...props,
    };
    const run = (x, capture) => {
      for (const l of [...x.heard]) {
        if (l.type !== type || (x !== at && l.capture !== capture) || e.halted) continue;
        if (l.once) x.removeEventListener(type, l.fn, l.capture);
        e.currentTarget = x;
        l.fn.call(x, e);
      }
    };
    for (const x of [...path].reverse()) { if (e.stopped || x === at) break; run(x, true); }
    if (!e.stopped) run(at, false);
    const bubbles = !/^(pointerleave|pointerenter|blur|focus)$/.test(type);
    for (const x of path.slice(path.indexOf(at) + 1)) { if (e.stopped || !bubbles) break; run(x, false); }
    return e;
  };
  page.key = (key, more = {}) => page.send(document.activeElement, "keydown", { key, ...more });
  page.listeners = () => [window, document, page.html, page.body, page.main, page.sidebar, page.topbar].reduce((n, x) => n + x.heard.length, 0);

  class ResizeObserver {
    constructor(fn) { Object.assign(this, { fn, on: new Set() }); }
    observe(el) { this.on.add(el); page.observers.add(this); }
    unobserve(el) { this.on.delete(el); if (!this.on.size) page.observers.delete(this); }
    disconnect() { this.on.clear(); page.observers.delete(this); }
  }
  class MouseEvent { constructor(type) { this.type = type; } }
  page.globals = { window, document, ResizeObserver, MouseEvent, getComputedStyle: () => ({ fontFamily: "", backgroundColor: "rgb(255, 255, 255)" }), matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  return page;
}

// The extension loaded for real in such a page, with Roam's editor played by a text box, and time moved
// by t.clock. `t.timers()` lists what is still waiting to run, `t.watched()` counts pull watches.
export function realBoard(tree, more = {}) {
  const roam = fakeRoam(tree), clock = fakeClock(), page = fakePage(), history = memoryBackend();
  const waiting = new Map(), { setTimeout: set, clearTimeout: clear } = clock.globals;
  const setTimeout = (fn, ms) => { const id = set(() => { waiting.delete(id); fn(); }, ms); waiting.set(id, String(fn).slice(0, 80)); return id; };
  const clearTimeout = (id) => { waiting.delete(id); clear(id); };
  // Frames last 16ms, on the same clock.
  const performance = { now: () => clock.time };
  const requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
  let watched = 0;
  const { addPullWatch, removePullWatch } = roam.api.data;
  roam.api.data.addPullWatch = (...a) => { watched++; return addPullWatch(...a); };
  roam.api.data.removePullWatch = (...a) => { watched--; return removePullWatch(...a); };
  roam.api.ui.components.renderBlock = ({ uid, el }) => {
    const text = page.make("div", "rm-block-text", el);
    text.id = "block-input-wb-" + uid;
    text.addEventListener("click", () => {
      const ta = page.make("textarea", "rm-block-input", el);
      Object.assign(ta, { id: "block-input-wb-" + uid, value: roam.block(uid).string });
      ta.onblur = () => { if (roam.block(uid) && ta.value !== roam.block(uid).string) roam.api.data.block.update({ block: { uid, string: ta.value } }); };
      ta.focus();
    });
  };
  // As Roam draws a page, checked on 2026-12-30: its title, which a click turns into a box that renames
  // the page, then its blocks, or a stand-in on a page without any, then the page's references.
  roam.api.ui.components.renderPage = ({ uid, el }) => {
    const title = page.make("h1", "rm-title-display", el);
    title.addEventListener("click", () => {
      const ta = page.make("textarea", "rm-title-textarea", el);
      ta.value = roam.block(uid).title;
      ta.onblur = () => { if (ta.value !== roam.block(uid).title) roam.api.data.page.update({ page: { uid, title: ta.value } }); };
      ta.focus();
    });
    const { children } = roam.block(uid);
    for (const kid of children) roam.api.ui.components.renderBlock({ uid: kid, el });
    if (!children.length) page.make("div", "roam-block", el).id = "block-input-ghost";
    for (const from of page.referring || []) roam.api.ui.components.renderBlock({ uid: from, el: page.make("div", "rm-reference-main", el) });
  };
  const localStorage = memoryStorage(); // the device's, so it outlasts a reload
  const globals = { ...clock.globals, localStorage, setTimeout, clearTimeout, performance, requestAnimationFrame, ...page.globals, console: { ...console, warn() {}, error() {}, info() {} }, ...more };
  const load = () => {
    const ext = loadExt({ roam, globals });
    const { makeHistory } = ext.fn;
    ext.stub({ makeHistory: () => makeHistory(history) });
    return ext;
  };
  const ext = load();
  return {
    roam, clock, page, history, ext, load, localStorage,
    timers: () => [...waiting.values()],
    watched: () => watched,
    toasts: () => page.html.querySelectorAll(".wb-toast").map((x) => x.querySelector("span").textContent),
    press: (label, el = page.html) => { const b = el.querySelectorAll("button").find((x) => x.textContent === label || x.getAttribute("title") === label); if (!b) throw new Error("no button " + label); b.click(); },
  };
}
