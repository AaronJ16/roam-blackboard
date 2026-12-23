// An in-memory stand-in for window.roamAlphaAPI, for Node tests and the mock page.
// It copies the parts of Roam that extension.js relies on, awkward ones included:
//   - pull returns only what the pattern asks for, leaves out empty attributes, gives null when
//     nothing matches, and lists children in creation order (sort them by :block/order)
//   - block props come back with keys as ":key"
//   - a move counts its order before the block leaves its old place
//   - writes take effect at once and return a promise; a bad write rejects
//   - every write, an extension's too, is on Roam's own undo stack: undo() and redo() are its ⌘Z and ⇧⌘Z
// Anything it doesn't know (a query, an attribute) throws, so a gap here is never silent.

const Q = {
  parent: `[:find ?pu ?o :in $ ?u :where [?b :block/uid ?u] [?b :block/order ?o] [?p :block/children ?b] [?p :block/uid ?pu]]`,
  childWithText: `[:find ?u :in $ ?pu ?m :where [?p :block/uid ?pu] [?p :block/children ?b] [?b :block/string ?m] [?b :block/uid ?u]]`,
  pageByTitle: `[:find ?u :in $ ?t :where [?p :node/title ?t] [?p :block/uid ?u]]`,
  ancestors: `[:find ?u :in $ ?d :where [?b :block/uid ?d] [?b :block/parents ?p] [?p :block/uid ?u]]`,
  searchPages: `[:find ?u ?t :in $ ?pat :where [(re-pattern ?pat) ?re] [?p :node/title ?t] [(re-find ?re ?t)] [?p :block/uid ?u]]`,
  refsTo: `[:find ?u :in $ ?t :where [?p :block/uid ?t] [?b :block/refs ?p] [?b :block/uid ?u]]`,
  refCounts: `[:find ?u (count ?b) :in $ [?u ...] :where [?p :block/uid ?u] [?b :block/refs ?p]]`,
  boards: `[:find ?u ?pu ?t :in $ [?m ...] :where [?b :block/string ?m] [?p :block/children ?b] [?p :node/title ?t] [?p :block/uid ?pu] [?b :block/uid ?u]]`,
  searchBlocks: `[:find ?u ?s ?pt :in $ ?pat :where [(re-pattern ?pat) ?re] [?b :block/string ?s] [(re-find ?re ?s)] [?b :block/uid ?u] [?b :block/page ?p] [?p :node/title ?pt]]`,
};

// "[:a {:b [:c]} {:d ...}]" -> [{ attr: ":a" }, { attr: ":b", sub: [...] }, { attr: ":d", sub: "..." }]
function parsePattern(src) {
  const toks = src.match(/\.\.\.|[[\]{}]|:[^\s[\]{}]+/g) || [];
  let i = 0;
  const list = () => {
    const out = [];
    i++; // [
    while (toks[i] !== "]") {
      if (i >= toks.length) throw new Error("fakeRoam: unreadable pull pattern " + src);
      if (toks[i] !== "{") { out.push({ attr: toks[i++] }); continue; }
      i++;
      while (toks[i] !== "}") {
        const attr = toks[i++];
        out.push({ attr, sub: toks[i] === "..." ? toks[i++] : list() });
      }
      i++;
    }
    i++; // ]
    return out;
  };
  return list();
}

// Props are stored as they were written and read back with ":" before every key.
function keyed(v) {
  if (Array.isArray(v)) return v.map(keyed);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [":" + k.replace(/^:/, ""), keyed(x)]));
  return v;
}

// What a block's text refers to: page titles, nested ones and tags and "name::" included, and block uids.
function refsIn(text) {
  const titles = new Set(), uids = new Set(), open = [];
  for (let i = 0; i < text.length; i++) {
    if (text.startsWith("[[", i)) { open.push(i + 2); i++; }
    else if (text.startsWith("]]", i) && open.length) { titles.add(text.slice(open.pop(), i)); i++; }
  }
  for (const m of text.matchAll(/(?:^|\s)#([\w:/-]+)|^([^:[\]]+)::/g)) titles.add(m[1] || m[2]);
  for (const m of text.matchAll(/\(\(([^()\s]+)\)\)/g)) uids.add(m[1]);
  return { titles, uids };
}

const searchRe = (pat) => new RegExp(pat.replace(/^\(\?i\)/, ""), "i");
const fail = (msg) => { throw new Error("fakeRoam: " + msg); };

export function fakeRoam(tree) {
  const nodes = new Map(); // uid -> { n, uid, title | string, heading, props, viewType, open, parent, kids }
  const watches = [];
  const writes = [];
  let made = 0, uids = 0;

  const genUid = () => {
    let uid;
    do uid = "fake" + String(++uids).padStart(5, "0"); while (nodes.has(uid)); // 9 characters, as in Roam
    return uid;
  };
  const add = (uid, o) => {
    if (nodes.has(uid)) fail(`uid ${uid} is already used`);
    const x = { n: made++, uid, kids: [], parent: null, ...o };
    nodes.set(uid, x);
    return x;
  };
  const need = (uid) => nodes.get(uid) || fail(`no block or page ${uid}`);
  const needBlock = (uid) => (need(uid).title == null ? need(uid) : fail(`${uid} is a page, not a block`));
  const orderOf = (x) => nodes.get(x.parent).kids.indexOf(x.uid);
  const ancestors = (x) => { const out = []; for (let p = nodes.get(x.parent); p; p = nodes.get(p.parent)) out.push(p); return out; };
  // An order past the end appends. Real Roam's behavior there is unconfirmed.
  const indexIn = (p, order) => {
    if (order === "last") return p.kids.length;
    if (order === "first") return 0;
    if (!Number.isInteger(order) || order < 0) fail("bad order " + order);
    return Math.min(order, p.kids.length);
  };

  const load = (b, parent) => {
    const { uid = genUid(), title, string = "", heading, props, time, children = [] } = b;
    add(uid, parent ? { string, heading, props, time, viewType: b["children-view-type"], parent } : { title: title ?? fail("a page needs a title") });
    if (parent) nodes.get(parent).kids.push(uid);
    for (const k of children) load(k, uid);
  };
  for (const page of [].concat(tree)) load(page, null);

  // ---- reading

  const ATTR = {
    ":block/uid": (x) => x.uid,
    ":block/string": (x) => x.string,
    ":node/title": (x) => x.title,
    ":block/heading": (x) => x.heading,
    ":block/order": (x) => (x.parent ? orderOf(x) : undefined),
    ":block/open": (x) => x.open,
    ":block/text-align": (x) => x.align,
    ":block/props": (x) => (x.props ? keyed(x.props) : undefined),
    ":edit/time": (x) => x.time,
    ":children/view-type": (x) => (x.viewType ? ":" + x.viewType : undefined),
  };
  const REF = {
    ":block/children": (x) => x.kids.map((u) => nodes.get(u)).sort((a, b) => a.n - b.n),
    ":block/_children": (x) => (x.parent ? [nodes.get(x.parent)] : []),
    ":block/page": (x) => ancestors(x).at(-1),
    ":block/refs": (x) => refsOf(x),
    ":block/_refs": (x) => [...nodes.values()].filter((n) => refsOf(n).includes(x)),
  };
  const refsOf = (x) => {
    if (x.string == null) return [];
    const { titles, uids } = refsIn(x.string);
    return [...nodes.values()].filter((n) => (n.title != null ? titles.has(n.title) : uids.has(n.uid)));
  };
  const pullNode = (x, pattern) => {
    const out = {};
    for (const { attr, sub } of pattern) {
      if (!sub) {
        const v = (ATTR[attr] || fail("pull doesn't know " + attr))(x);
        if (v !== undefined) out[attr] = v;
        continue;
      }
      const to = (REF[attr] || fail("pull doesn't know {" + attr + "}"))(x);
      const next = (n) => pullNode(n, sub === "..." ? pattern : sub);
      const v = Array.isArray(to) ? to.map(next).filter(Boolean) : to && next(to);
      if (v && (!Array.isArray(v) || v.length)) out[attr] = v;
    }
    return Object.keys(out).length ? out : null;
  };
  const uidIn = (eid) => (Array.isArray(eid) ? eid[1] : (/^\[:block\/uid "([^"]+)"\]$/.exec(eid) || fail("bad entity " + eid))[1]);
  const pull = (pattern, eid) => {
    const x = nodes.get(uidIn(eid)), p = parsePattern(pattern);
    return x ? pullNode(x, p) : null;
  };

  const q = (query, ...args) => {
    const kind = Object.keys(Q).find((k) => Q[k] === query.replace(/\s+/g, " ").trim());
    const all = [...nodes.values()], [a, b] = args, at = nodes.get(a);
    switch (kind) {
      case "parent": return at && at.parent ? [[at.parent, orderOf(at)]] : [];
      case "childWithText": return at ? at.kids.filter((u) => nodes.get(u).string === b).map((u) => [u]) : [];
      case "pageByTitle": return all.filter((x) => x.title === a).map((x) => [x.uid]);
      case "ancestors": return at ? ancestors(at).map((x) => [x.uid]) : [];
      case "refsTo": return at ? all.filter((x) => refsOf(x).includes(at)).map((x) => [x.uid]) : [];
      case "refCounts": return a.map((u) => [u, all.filter((x) => refsOf(x).includes(nodes.get(u))).length]).filter(([u, n]) => nodes.has(u) && n);
      case "boards": return all.filter((x) => a.includes(x.string) && nodes.get(x.parent)?.title != null).map((x) => [x.uid, x.parent, nodes.get(x.parent).title]);
      case "searchPages": return all.filter((x) => x.title != null && searchRe(a).test(x.title)).map((x) => [x.uid, x.title]);
      case "searchBlocks": return all.filter((x) => x.title == null && searchRe(a).test(x.string)).map((x) => [x.uid, x.string, ancestors(x).at(-1).title]);
      default: return fail("no answer for the query " + query);
    }
  };

  // ---- writing

  const changed = () => {
    for (const w of [...watches]) {
      const now = JSON.stringify(pull(w.pattern, w.eid));
      if (now === w.last) continue;
      const was = w.last;
      w.last = now;
      queueMicrotask(() => watches.includes(w) && w.fn(JSON.parse(was), JSON.parse(now)));
    }
    roam.onChange();
  };
  // Every call is recorded before it runs, whether or not it succeeds.
  const write = (method, run) => async (args) => {
    writes.push([method, structuredClone(args)]);
    const was = copy(), out = run(args);
    undos.push(was);
    if (undos.length > 300) undos.shift();
    redos.length = 0;
    changed();
    return out;
  };
  // Text and props are only ever replaced, so this is enough of a copy.
  const undos = [], redos = [], copy = () => [...nodes].map(([uid, x]) => [uid, { ...x, kids: [...x.kids] }]);
  const goBack = (from, to) => () => {
    if (!from.length) return false;
    to.push(copy());
    nodes.clear();
    for (const [uid, x] of from.pop()) nodes.set(uid, x);
    changed();
    return true;
  };
  const unlink = (x) => { const p = nodes.get(x.parent); p.kids.splice(p.kids.indexOf(x.uid), 1); };
  const drop = (x) => { x.kids.forEach((u) => drop(nodes.get(u))); nodes.delete(x.uid); };

  const block = {
    create: write("data.block.create", ({ location, block: b }) => {
      const p = need(location["parent-uid"]), i = indexIn(p, location.order), uid = b.uid || genUid();
      add(uid, { string: b.string ?? "", heading: b.heading, props: b.props && structuredClone(b.props), viewType: b["children-view-type"], open: b.open, align: b["text-align"], parent: p.uid });
      p.kids.splice(i, 0, uid);
    }),
    update: write("data.block.update", ({ block: b }) => {
      const x = need(b.uid);
      if (x.title != null && b.string != null) fail(`${b.uid} is a page and has no text`);
      if (b.string != null) x.string = b.string;
      if (b.heading != null) x.heading = b.heading;
      if (b.open != null) x.open = b.open;
      if (b.props != null) x.props = structuredClone(b.props); // replaces all of them
      if (b["children-view-type"] != null) x.viewType = b["children-view-type"];
    }),
    move: write("data.block.move", ({ location, block: b }) => {
      const x = needBlock(b.uid), p = need(location["parent-uid"]);
      if (p === x || ancestors(p).includes(x)) fail("a block can't move inside itself");
      let i = indexIn(p, location.order);
      if (x.parent === p.uid && orderOf(x) < i) i--;
      unlink(x);
      x.parent = p.uid;
      p.kids.splice(i, 0, x.uid);
    }),
    delete: write("data.block.delete", ({ block: b }) => { const x = needBlock(b.uid); unlink(x); drop(x); }),
  };
  const page = {
    create: write("data.page.create", ({ page: p }) => {
      if ([...nodes.values()].some((x) => x.title === p.title)) fail(`the page "${p.title}" already exists`);
      add(p.uid || genUid(), { title: p.title });
    }),
  };

  // ---- Roam's own interface

  const sidebar = { open: false, windows: [] };
  const goTo = async (uid) => { roam.mainUid = need(uid).uid; roam.onChange(); };
  // Callers name a window by type and "block-uid", pages too; getWindows answers with "page-uid" for pages.
  const winOf = (w) => sidebar.windows.find((x) => x.type === w.type && x.uid === w["block-uid"]);
  const onWin = (run) => async ({ window: w }) => { const x = winOf(w); if (x) run(x, w); roam.onChange(); };
  const place = (x, order = 0) => { sidebar.windows = sidebar.windows.filter((y) => y !== x); sidebar.windows.splice(order, 0, x); };
  const rightSidebar = {
    open: async () => { sidebar.open = true; roam.onChange(); },
    close: async () => { sidebar.open = false; roam.onChange(); },
    getWindows: () => sidebar.windows.map((x, order) => {
      const node = nodes.get(x.uid) || {}; // the block may have been deleted since
      const about = x.type === "block" ? { "block-uid": x.uid, "block-string": node.string }
        : x.type === "mentions" ? { "mentions-uid": x.uid }
        : { "page-uid": x.uid, title: node.title };
      return { "window-id": x.id, type: x.type, order, "collapsed?": x.collapsed, "pinned?": x.pinned, ...about };
    }),
    // The id is made of the type and uid, as in Roam: the same block opened again has the same one.
    // Adding what is already open adds it again, which Roam doesn't, so a test sees code that forgot to check.
    addWindow: async ({ window: w }) => {
      need(w["block-uid"]);
      place({ id: `sidebar-${w.type}-${w["block-uid"]}`, type: w.type, uid: w["block-uid"], collapsed: false, pinned: false }, w.order);
      sidebar.open = true;
      roam.onChange();
    },
    removeWindow: onWin((x) => { sidebar.windows = sidebar.windows.filter((y) => y !== x); }),
    expandWindow: onWin((x) => { x.collapsed = false; }),
    collapseWindow: onWin((x) => { x.collapsed = true; }),
    pinWindow: onWin((x) => { x.pinned = true; }),
    unpinWindow: onWin((x) => { x.pinned = false; }),
    setWindowOrder: onWin((x, w) => place(x, w.order)),
  };

  const commands = new Map(); // label -> callback
  const roam = {
    writes,
    undo: goBack(undos, redos),
    redo: goBack(redos, undos),
    commands,
    sidebar, // { open, windows }, for what getWindows doesn't say
    mainUid: [].concat(tree)[0].uid, // the page or block open in the main window; null is daily notes
    onChange() {}, // the mock page redraws from here
    // Props read back here as they were written, without Roam's ":" on the keys.
    block(uid) {
      const x = nodes.get(uid);
      if (!x) return null;
      return {
        ...(x.title != null && { title: x.title }),
        string: x.string, heading: x.heading, props: x.props && structuredClone(x.props),
        parent: x.parent, order: x.parent ? orderOf(x) : undefined, children: [...x.kids],
      };
    },
    api: {
      pull,
      q,
      util: { generateUID: genUid },
      data: {
        block,
        page,
        addPullWatch: (pattern, eid, fn) => { watches.push({ pattern, eid, fn, last: JSON.stringify(pull(pattern, eid)) }); return true; },
        removePullWatch: (pattern, eid, fn) => {
          const i = watches.findIndex((w) => w.pattern === pattern && String(w.eid) === String(eid) && w.fn === fn);
          if (i >= 0) watches.splice(i, 1);
          return true;
        },
      },
      file: {
        upload: async ({ file }) => {
          writes.push(["file.upload", { name: file.name }]);
          return `![](https://files.example.com/${encodeURIComponent(file.name)})`;
        },
      },
      ui: {
        mainWindow: {
          getOpenPageOrBlockUid: async () => roam.mainUid,
          getOpenView: async () => (roam.mainUid ? { type: "outline", uid: roam.mainUid } : { type: "log", uids: [] }),
          openPage: async ({ page: p }) => goTo(p.uid ?? (q(Q.pageByTitle, p.title)[0] || fail(`no page "${p.title}"`))[0]),
          openBlock: async ({ block: b }) => goTo(b.uid),
        },
        rightSidebar,
        commandPalette: {
          addCommand: ({ label, callback }) => { commands.set(label, callback); },
          removeCommand: ({ label }) => { commands.delete(label); },
        },
        // Drawing needs a page; test/mock/index.html replaces these.
        components: { renderBlock() {}, renderPage() {}, unmountNode() {} },
        setBlockFocusAndSelection: async () => {},
      },
    },
  };
  return roam;
}
