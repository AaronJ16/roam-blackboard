// Links on cards: what md marks as a link, and what a click on one does.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeClock, fakeRoam, loadExt, board } from "./helpers.mjs";

const ODD = ['A "quoted" & <b> title', "**Bold** name", "x__y__z"];
const TREE = [
  { uid: "page", title: "Board", children: [
    { uid: "layout", string: "{{workbench}}" },
    { uid: "harbor", string: "The harbor, see [[Tides]]" },
    { uid: "market", string: "The market" },
  ] },
  { uid: "tides", title: "Tides", children: [
    { uid: "abcdefghi", string: "Low at **six**, see [[Moon]]" },
    { uid: "circle001", string: "[around ((circle001))](https://example.com) ((circle001))" },
    { uid: "control01", string: "a\u00010\u0002b" },
  ] },
  { uid: "moon", title: "Moon" },
  ...ODD.map((title, i) => ({ uid: "odd" + i, title })),
];

const load = (globals) => { const roam = fakeRoam(TREE); return { roam, ext: loadExt({ roam, globals }) }; };
const { ext: { fn: { md, readLinks, safeHref, sourceOffset } } } = load();

const decode = (s) => s.replace(/&#10;/g, "\n").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (name) => (html) => [...html.matchAll(new RegExp(`${name}="([^"]*)"`, "g"))].map((m) => decode(m[1]));
const page = attr("data-page"), tag = attr("data-tag"), ref = attr("data-ref"), href = attr("data-href");
const shown = (html) => decode(html.replace(/<[^>]*>/g, ""));

// ---- md

test("page links open the outermost page, by its exact title", () => {
  assert.deepEqual(page(md("[[[[a]]/b]] and [[c]]")), ["[[a]]/b", "c"]);
  assert.equal(shown(md("[[[[a]]/b]] and [[c]]")), "a/b and c");
  assert.deepEqual(page(md("[[Ruth]](see below)")), ["Ruth"]);
});

// What Roam's renderer does with these, checked on 2026-12-22: source, titles, text shown.
test("a title ends at the first ]] that closes it, as in Roam", () => {
  for (const [src, titles, text] of [
    ["[[Ships [1990]]] here", ["Ships [1990"], "Ships [1990] here"],
    ["[[[Page]]]", ["[Page"], "[Page]"],
    ["[[[draft] plan]] here", ["[draft] plan"], "[draft] plan here"],
    ["[[a]b]]", ["a]b"], "a]b"],
    ["[[a [b] c]]", ["a [b] c"], "a [b] c"],
    ["[[a]]]", ["a"], "a]"],
    ["#[[a]b]]", ["a]b"], "#a]b"],
    ["[[]]", [], "[[]]"],
    ["[[a]] [[b]", ["a"], "a [[b]"],
    ["[[Outer [[Inner]] x]]", ["Outer [[Inner]] x"], "Outer Inner x"],
  ]) assert.deepEqual([page(md(src)), shown(md(src))], [titles, text], src);
});

test("a bare tag starts and ends where Roam's does", () => {
  for (const [src, titles] of [
    ["word#tag", ["tag"]], ["(a)#b", ["b"]], ["a#b#c", ["b", "c"]], ["e.com/#b", ["b"]], ["1#2", ["2"]], ["##a", ["a"]], ["[[a]]#b", ["a", "b"]],
    ["#tag.", ["tag."]], ["#tag:", ["tag:"]], ["#tag's", ["tag's"]], ["#tag’s", ["tag’s"]], ["#a-b/c:d@e\\f_g.h x", ["a-b/c:d@e\\f_g.h"]], ["#café9", ["café9"]],
    ["#a💡b", ["a"]], ["#💡", []], ["# a", []], ["**#a**", ["a"]], ["#a_b_", ["a_b_"]],
    ["https://e.com/a#b", []], ["see https://e.com/a_(c)#b, #d", ["d"]], ["(https://e.com/a#b)#d", ["d"]], ["https://e.com/a[[c]]", ["c"]],
    ...[...",;!?\"()[]{}<>|$%^&+=~`–—…“” "].map((c) => ["#a" + c + "z", ["a"]]),
  ]) {
    assert.deepEqual(page(md(src)), titles, src);
    assert.equal(shown(md(src)), src.replace(/\[\[|\]\]|\*\*/g, ""), src);
  }
  assert.equal(md("#a__b__"), '<span class="wb-tag" data-tag="a" data-page="a">#a</span><em class="rm-italics">b</em>');
  assert.deepEqual(page(md("__#a__ #b___c")), ["a", "b"]);
  assert.equal(md("&#39;"), '&amp;<span class="wb-tag" data-tag="39" data-page="39">#39</span>;');
});

test("color tags and callouts are found just where they were", () => {
  const styled = (src) => { assert.deepEqual(page(md(src)), [], src); return [tag(md(src)), shown(md(src))]; };
  for (const [src, tags] of [
    ["#callout: x", ["callout"]], ["#callout. x", ["callout"]], ["x #callout.", ["callout"]], ["#callout, x", ["callout"]], ["#c:red: ^^x^^", ["c:red"]], ["#c:red. x", ["c:red"]], ["‘#c:red x", ["c:red"]],
    ["word#c:red x", []], ["word#callout x", []], ["https://e.com/#c:red", []],
  ]) assert.deepEqual(styled(src), [tags, src.replace(/\^\^/g, "")], src);
});

// Only #callout itself is a callout; Roam reads the longer ones as tags of their own.
const LONGER = ["callout-box", "callouts", "callout:x", "callout.x", "callout's", "callout’s", "callout/a", "callout@a", "callout_a", "callouté", "callout::"];

test("a tag that only starts with callout is an ordinary tag, shown whole", () => {
  const { bodyHtml, noteLineHtml } = load().ext.fn;
  for (const title of LONGER) {
    const src = `a #${title} b`;
    for (const html of [md(src), bodyHtml([{ ":block/uid": "u", ":block/string": src }]), noteLineHtml(src)]) {
      assert.deepEqual([page(html), shown(html)], [[title], src], title);
      assert.doesNotMatch(html, /wb-li-callout/, title);
    }
  }
  for (const [src, text] of [["#callout a", "a"], ["a #callout", "a"], ["#callout: a", ": a"], ["a #callout.", "a ."], ["#callout\na", "a"], ["#callout-box #callout a", "#callout-box  a"], ["#callout, a", ", a"]])
    for (const html of [bodyHtml([{ ":block/uid": "u", ":block/string": src }]), noteLineHtml(src)]) {
      assert.match(html, /wb-li-callout/, src);
      assert.equal(shown(html), text, src);
    }
});

test("the callout button adds and removes #callout and leaves longer tags alone", async () => {
  const press = async (value, note) => {
    const ta = {
      tagName: "TEXTAREA", value, selectionStart: 0, selectionEnd: 0, classList: { contains: () => note }, closest: () => true, dispatchEvent() {},
      setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
      setRangeText(text, a, b) { this.value = this.value.slice(0, a) + text + this.value.slice(b); },
    };
    const { ext } = load({ document: { activeElement: ta, execCommand: () => false } });
    ext.stub({ placeFmtBar() {} });
    await ext.fn.applyFormat({ kind: "callout" });
    return ta.value;
  };
  for (const note of [false, true])
    for (const [was, now] of [
      ["a", "a #callout"], ["a #callout", "a"], ["#callout: a", ": a"],
      ["a #callout-box", "a #callout-box #callout"], ["a #callout-box #callout", "a #callout-box"], ["https://e.com/#callout", "https://e.com/#callout #callout"],
    ]) assert.equal(await press(was, note), now, was);
});

test("Compile copies a callout as it is written", async () => {
  const kids = ["Mind the step #callout", "#callout: low tide", "see #callout-box"];
  const roam = fakeRoam([{ uid: "page", title: "Pier", children: [
    { uid: "layout", string: "{{workbench}}" },
    { uid: "steps0001", string: "Steps #callout", children: kids.map((string, i) => ({ uid: "kid00000" + i, string })) },
  ] }]);
  const ext = loadExt({ roam });
  for (const shape of ["outline", "document"]) {
    board(ext, { cards: [{ id: "c1", uid: "steps0001", x: 0, y: 0, w: 360, h: 100 }] });
    roam.writes.length = 0;
    await ext.fn.compile(shape);
    const made = roam.writes.filter(([name]) => name === "data.block.create").map(([, a]) => a.block.string);
    assert.deepEqual(made.slice(-4), ["Steps #callout", ...kids], shape);
  }
});

test("a title with markup or quotes in it is kept exactly", () => {
  for (const title of ODD) {
    for (const src of [`[[${title}]]`, `see **[[${title}]]** and ^^more^^`, `[it]([[${title}]])`, `#[[${title}]]`]) assert.deepEqual(page(md(src)), [title], src);
    assert.equal(md(`[[${title}]]`).replace(/^<span class="wb-link" data-page="[^"<>]*">|<\/span>$/g, "").match(/[<>]/), null);
    assert.equal(shown(md(`[[${title}]]`)), title);
  }
});

test("named links go to a page, a block or a web address", () => {
  assert.deepEqual(page(md("[see it]([[Some Page]])")), ["Some Page"]);
  assert.deepEqual(page(md("[see it]([[[[a]]/b]])")), ["[[a]]/b"]);
  assert.match(md("[see it](((abcdefghi)))"), /data-ref="abcdefghi">see it</);
  assert.match(md("[see it](https://example.com/a?b=1&c=2)"), /<span class="wb-link" data-href="https:\/\/example\.com\/a\?b=1&amp;c=2">see it<\/span>/);
  assert.deepEqual(href(md("[boat](https://example.com/Ferry_(boat)) after")), ["https://example.com/Ferry_(boat)"]);
  assert.equal(shown(md("[boat](https://example.com/Ferry_(boat)) after")), "boat after");
  assert.deepEqual(href(md("[mail](mailto:a@example.com)")), ["mailto:a@example.com"]);
});

test("a named link's label is formatted, and links in it give way to the outer one", () => {
  const html = md("[**bold** ((abcdefghi)) #t](https://example.com)");
  assert.match(html, /<b class="rm-bold">bold<\/b> Low at <b class="rm-bold">six<\/b>, see Moon #t/);
  assert.deepEqual([page(html), ref(html), href(html)], [[], [], ["https://example.com"]]);
});

test("brackets with a page link in them don't name a link, as in Roam", () => {
  for (const [src, titles, text] of [
    ["[[[Page]]](https://e.com)", ["[Page"], "[Page](https://e.com)"],
    ["[a [[Page]] b](https://e.com)", ["Page"], "[a Page b](https://e.com)"],
    ["[[Page]](https://e.com)", ["Page"], "Page(https://e.com)"],
    ["[a #[[Page]]]([[Other]])", ["Page", "Other"], "[a #Page](Other)"],
  ]) assert.deepEqual([page(md(src)), href(md(src)), shown(md(src))], [titles, [], text], src);
  assert.deepEqual([page(md("[t #a](https://e.com)")), href(md("[t #a](https://e.com)"))], [[], ["https://e.com"]]);
  assert.match(md("![a [[Page]]](https://e.com/x.png)"), /^<img /);
});

test("block references show the block's text, whose own links work", () => {
  const html = md("As ((abcdefghi)) says");
  assert.deepEqual([ref(html), page(html)], [["abcdefghi"], ["Moon"]]);
  assert.equal(shown(html), "As Low at six, see Moon says");
  assert.match(html, /<b class="rm-bold">six<\/b>/);
  assert.equal(shown(md("((circle001))")), "around … …"); // a block that refers to itself
});

test("tags keep data-tag and gain data-page", () => {
  for (const [src, title] of [["#tag", "tag"], ["#[[two words]]", "two words"], ["#[[a [[b]]]]", "a [[b]]"], ["#שלום", "שלום"]]) {
    assert.deepEqual([page(md(src)), tag(md(src))], [[title], [title]], src);
  }
});

test("color tags and callouts are styling, and a color still reaches the text after its tag", () => {
  for (const src of ["#c:yellow ^^x^^ #callout", "#[[c:yellow]] **x**", "#[[callout]]"]) assert.doesNotMatch(md(src), /data-page/);
  assert.match(md("#c:red ^^x^^"), /data-tag="c:red">#c:red<\/span><mark style="--wbc:var\(--cl-lh-red, #fff0a0\);--wbcd:var\(--cl-dk-red, #c9a227\)" class="wb-c rm-highlight">x</);
  assert.match(md("#c:red\n**[[c]]**"), /<\/span><b style="[^"]*" class="wb-c rm-bold"><span class="wb-link" data-page="c">/);
});

test("a link inside bold or a highlight keeps both", () => {
  assert.equal(md("**[[c]]**"), '<b class="rm-bold"><span class="wb-link" data-page="c">c</span></b>');
  assert.equal(md("^^see [x](https://example.com)^^"), '<mark class="rm-highlight">see <span class="wb-link" data-href="https://example.com">x</span></mark>');
});

test("code, components and images aren't links", () => {
  const F = "`".repeat(3);
  for (const src of [
    "{{[[TODO]]}} go", "{{[[table]]}}", "{{[[query]]: {and: [[a]] {not: #b}}}}", "{{[[embed]]: ((abcdefghi))}}",
    "`[[a]] #b ((abcdefghi)) [x](https://example.com)`", `${F}js\n[[a]]${F}`, `then\n${F}\n[[a]] \`b\` #c\n${F}`,
    "![a [[b]]](https://example.com/x.png)", "![](https://example.com/x.png)",
  ]) assert.doesNotMatch(md(src), /data-(page|ref|href)/, src);
  assert.equal(md("![a __b__](https://example.com/__x__.png)"), '<img src="https://example.com/__x__.png" alt="a __b__" loading="lazy" draggable="false">');
  assert.equal(shown(md("{{[[embed]]: ((abcdefghi))}}")), "embed: Low at six, see Moon");
  assert.deepEqual(href(md("[![a](https://example.com/x.png)](https://example.com)")), ["https://example.com"]);
  assert.equal(shown(md("{{[[TODO]]}} go")), "☐ go");
});

test("only http, https and mailto addresses are links", () => {
  for (const ok of ["http://example.com", "HTTPS://example.com", "mailto:a@example.com"]) assert.equal(safeHref(ok), ok);
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "java\nscript:alert(1)", "java\tscript:x", "\u0001javascript:x",
    "javascript&#58;alert(1)", "&#106;avascript:x", "data:text/html,x", "vbscript:x", "file:///x", "//example.com", "example.com", "https://a b", "https://a\u0000b", "https://[", "", null]) {
    assert.equal(safeHref(bad), null, String(bad));
    assert.doesNotMatch(md(`[x](${bad})`), /data-href/);
    assert.doesNotMatch(md(`![x](${bad})`), /<img/);
  }
  assert.equal(md("[x](javascript:alert(1))"), "x");
});

test("readLinks leaves the rest of the text as it was", () => {
  const { text, links } = readLinks("a [[b]] `[[c]]` #d");
  assert.equal(links.length, 2);
  assert.equal(text, "a \u00010\u0002 `[[c]]` \u00011\u0002");
});

test("text that looks like a placeholder is not taken for one", () => {
  assert.equal(shown(md("\u00010\u0002 [[c]] \u00015\u0002")), "0 c 5");
  assert.equal(shown(md("{{[[embed]]: ((control01))}} [[c]]")), "embed: a0b c");
});

// Nothing but the tags md means to write, whatever the block says.
const ALLOWED = new RegExp([
  `<span class="wb-(?:link|ref|ref wb-ref-gone|tag|chip|file)"(?: data-(?:page|tag|ref|href)="[^"<>]*")*>`, "</(?:span|b|em|mark|s|code|pre)>", "<(?:br|code|pre|b)>",
  `<img src="https?://[^"<>]*" alt="[^"<>]*" loading="lazy" draggable="false">`,
  `<(?:b|em|mark|s)(?: style="--wbc:[^"<>]*")? class="(?:wb-c (?:wb-c-strong )?)?(?:wb-c-strong )?rm-(?:bold|italics|highlight|strikethrough)">`,
].join("|"), "gi");
test("no text produces a tag, a handler or an address that wasn't meant", () => {
  const bits = ["[[", "]]", "[", "]", "(", ")", "((abcdefghi))", "((control01))", "((circle001))", "((gone00000))", "#a'", "https://e.com/", "{{", "}}", "{", "}", "**", "__", "^^", "~~", "`", "`".repeat(3), "#", "#c:red ", "#c:x__y__z", "#[[", "![", "](",
    "](https://example.com/", "](javascript:alert(1))", "\"", "'", "<", ">", "&", "&quot;", "&#34;", "<img src=x onerror=alert(1)>", "\" onclick=\"x", " ", "\n", "a", "\u0001", "\u0002", "0", "1", "\u00010\u0002", "{{[[pdf]]: ", "{{[[TODO]]}}", ":"];
  let seed = 7;
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 20000; i++) {
    const src = Array.from({ length: 1 + next(14) }, () => bits[next(bits.length)]).join("");
    const html = md(src);
    assert.doesNotMatch(html.replace(ALLOWED, ""), /[<>"]/, JSON.stringify([src, html]));
    if (!/[\u0001\u0002]|control01/.test(src)) assert.doesNotMatch(html, /[\u0001\u0002]/, src); // no placeholder left behind
    for (const url of href(html)) assert.match(url, /^(https?|mailto):/i, src);
  }
});

test("a long run of brackets doesn't hang", () => {
  // Up to half a second here, where a hang would be minutes. The best of three, in time on the
  // processor, and a wide margin, as the machine may be busy.
  const quick = (what, run) => {
    let best = Infinity;
    for (let i = 0; i < 3 && best > 3000; i++) {
      const from = process.cpuUsage();
      run();
      best = Math.min(best, process.cpuUsage(from).user / 1000);
    }
    assert.ok(best < 3000, `${what} took ${best} ms`);
  };
  for (const bit of ["[", "[[", "[[a]", "![", "{{", "{", "`", "((", "](", "#[["]) quick(bit, () => md(bit.repeat(40000 / bit.length)));
  quick("unclosed brackets before a link", () => assert.deepEqual(href(md("[".repeat(20000) + "x](https://example.com)")), ["https://example.com"]));
});

test("links nested past counting show as text and don't stop the board drawing", () => {
  for (const n of [1500, 6000]) {
    const html = md("[".repeat(n) + "<b>" + "](https://example.com)".repeat(n));
    assert.equal(href(html).length, 1);
    assert.doesNotMatch(html.replace(ALLOWED, ""), /[<>"]/);
  }
  assert.equal(shown(md("[[ [a](https://example.com/1) b](https://example.com/2) c](https://example.com/3)")), " a b c");
});

test("a reference to a deleted block shows itself, so it can be clicked", () => {
  const src = "See ((gone00000)) HERE", html = md(src);
  assert.deepEqual([shown(html), ref(html)], [src, ["gone00000"]]);
  assert.match(html, /class="wb-ref wb-ref-gone"/);
  assert.doesNotMatch(md("((abcdefghi))"), /wb-ref-gone/);
  assert.equal(sourceOffset(src, src.indexOf("HERE")), src.indexOf("HERE"));
});

test("images load from http and https only", () => {
  for (const bad of ["mailto:a@example.com", "MAILTO:a@example.com", "data:image/png;base64,AA"]) assert.equal(md(`![x](${bad})`), "x");
  assert.match(md("![x](HTTP://example.com/a.png)"), /^<img src="HTTP:/);
});

test("a click beside a link puts the cursor where it landed", () => {
  for (const src of [
    "[[[[a]]/b]] then HERE", "[see it]([[Some Page]]) then HERE", "[see it](((abcdefghi))) then HERE", "[boat](https://example.com/Ferry_(boat)) then HERE",
    "[[**Bold** name]] then HERE", "**b** #[[two words]] then HERE", "#c:red ^^x^^ then HERE", "`[[a]] ((abcdefghi))` then HERE", "As ((abcdefghi)) HERE", "![pic](https://example.com/x.png) then HERE",
    "{{[[TODO]]}} [[a]] then HERE", "[**b** [[c]]](https://example.com) then HERE", "[[[c]]](https://example.com) then HERE", "[[[a](https://e.com/1) b](https://e.com/2) c](https://e.com/3) then HERE", "[**b** `c`](https://example.com) then HERE", "#callout-box then HERE", "#callout:x then HERE", "#callout then HERE", "[[an HERE]]", "[an HERE](https://example.com)", "a [[[c]]] then HERE", "[[Ships [1990]]] then HERE", "[[a]b]] then HERE", "https://e.com/a__b__#c then HERE", "a#x__y__z then HERE",
    "[x](javascript:alert(1)) then HERE", "[[Ruth]](see) then HERE", "an [[open one then HERE",
  ]) assert.equal(sourceOffset(src, shown(md(src)).indexOf("HERE")), src.indexOf("HERE"), src);
});

test("a click in a callout line puts the cursor where it landed", () => {
  const { bodyHtml } = load().ext.fn;
  for (const src of ["#callout then HERE", "then #callout and HERE", "#callout: then HERE", "#callout-box then HERE", "[[a]] #callout HERE", "> quoted #callout HERE"]) {
    const line = shown(bodyHtml([{ ":block/uid": "u", ":block/string": src }]));
    assert.equal(sourceOffset(src, line.indexOf("HERE"), true), src.indexOf("HERE"), src);
  }
});

// ---- opening them

const CARDS = [{ id: "c1", uid: "harbor", x: 0, y: 0, w: 360, h: 100 }, { id: "c2", uid: "market", x: 500, y: 0, w: 360, h: 100 }];

function setup(globals) {
  const opened = [], went = [];
  const window = Object.assign(new EventTarget(), { open: (...a) => { opened.push(a); } });
  const document = { removeEventListener() {}, querySelector: () => null, body: { classList: { add() {}, remove() {} } } };
  const { roam, ext } = load({ window, document, ...globals });
  board(ext, { cards: CARDS });
  ext.B.dock = "docked";
  ext.stub({ enterEdit: () => { went.push("edit"); }, caretTarget: () => ({ uid: "harbor", offset: 0 }), whenSettled: async () => {} });
  const { mainWindow } = roam.api.ui;
  for (const name of ["openPage", "openBlock"]) {
    const real = mainWindow[name];
    mainWindow[name] = (a) => { went.push([name, (a.page || a.block).uid, ext.B ? "board open" : "board closed", roam.writes.length]); return real(a); };
  }
  ext.B.els.root = { remove() {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } };
  for (const c of CARDS) ext.B.cardEls.set(c.id, { classList: { add() {}, remove() {}, toggle() {} }, style: {} });
  return { roam, ext, window, opened, went, windows: () => roam.api.ui.rightSidebar.getWindows().map((w) => [w.type, w["block-uid"] || w["page-uid"], w["collapsed?"]]) };
}
const link = (dataset) => ({ dataset });

test("a page link closes the board, then opens the page", async () => {
  const { ext, went } = setup();
  await ext.fn.openLink(link({ page: "Tides" }), false);
  assert.deepEqual(went, [["openPage", "tides", "board closed", 0]]);
});

test("the board's last change is saved before the page opens", async () => {
  const { roam, ext, went } = setup();
  ext.B.layout.cards[0].x = 40;
  ext.fn.scheduleSave();
  await ext.fn.openLink(link({ page: "Tides" }), false);
  assert.deepEqual(went, [["openPage", "tides", "board closed", 1]]);
  assert.equal(JSON.parse(roam.block("layout").props["workbench-layout"]).cards[0].x, 40);
});

test("a block reference opens the block", async () => {
  const { ext, went } = setup();
  await ext.fn.openLink(link({ ref: "abcdefghi" }), false);
  assert.deepEqual(went, [["openBlock", "abcdefghi", "board closed", 0]]);
});

test("Shift opens it in the sidebar, and the board stays", async () => {
  const { ext, went, windows } = setup();
  const was = ext.B;
  await ext.fn.openLink(link({ page: "Tides" }), true);
  await ext.fn.openLink(link({ ref: "abcdefghi" }), true);
  assert.deepEqual(windows().sort(), [["block", "abcdefghi", false], ["outline", "tides", false]]);
  await ext.fn.openLink(link({ page: "Tides" }), true);
  assert.equal(windows().length, 2);
  assert.equal(ext.B, was);
  assert.deepEqual(went, []);
});

test("without a sidebar beside the board, Shift says so and opens nothing", async () => {
  const { ext, went, windows } = setup();
  ext.B.dock = "fallback";
  await ext.fn.openLink(link({ page: "Tides" }), true);
  await ext.fn.openLink(link({ ref: "abcdefghi" }), true);
  await ext.fn.openLink(link({ page: "Nowhere" }), true); // what is wrong with the link comes first
  await ext.fn.openLink(link({ ref: "gone00000" }), true);
  const no = "The sidebar isn't available here. Use Open in Roam.";
  assert.deepEqual(ext.toasts, [no, no, "That page doesn't exist yet.", "That block no longer exists"]);
  assert.ok(ext.B);
  assert.deepEqual([went, windows()], [[], []]);
});

test("a Shift-click's window is never the card window, even on the block that one shows", async () => {
  const { ext, windows } = setup(), uids = () => windows().map((w) => w[1]);
  await ext.fn.showCard("c1", { open: true });
  await ext.fn.openLink(link({ page: "Tides" }), true);
  assert.deepEqual([uids(), ext.B.cardWin.uid], [["tides", "harbor"], "harbor"]);
  await ext.fn.showCard("c2", { open: true }); // the card window is reused, the link's isn't
  assert.deepEqual([uids(), ext.B.cardWin.uid], [["market", "tides"], "market"]);
  await ext.fn.openLink(link({ ref: "market" }), true);
  assert.deepEqual([uids(), ext.B.cardWin], [["market", "tides"], null]);
  await ext.fn.showCard("c1", { open: true });
  assert.deepEqual(uids(), ["harbor", "market", "tides"]);
  await ext.fn.closeBoard();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(uids(), ["market", "tides"]);
});

test("a link beside the card window closes the board once, saved, and takes that window along", async () => {
  const clock = fakeClock(), { roam, ext, window, went, windows } = setup(clock.globals);
  const { closeBoard, checkLeft, showCard, openLink } = ext.fn, { mainWindow, rightSidebar } = roam.api.ui;
  let closes = 0;
  ext.stub({ closeBoard: () => { closes++; return closeBoard(); } });
  // Roam changes its address before the page and again after, and the leave check looks each time.
  const left = () => window.dispatchEvent(new Event("hashchange")), go = mainWindow.openPage;
  window.addEventListener("hashchange", checkLeft);
  mainWindow.openPage = async (a) => { left(); clock.globals.setTimeout(left, 50); return go(a); };
  await rightSidebar.addWindow({ window: { type: "outline", "block-uid": "moon" } });
  await showCard("c1", { open: true });
  assert.equal(windows().length, 2);
  ext.B.layout.cards[0].x = 40;
  ext.fn.scheduleSave();
  await openLink(TIDES, false);
  assert.deepEqual(went, [["openPage", "tides", "board closed", 1]]);
  assert.equal(JSON.parse(roam.block("layout").props["workbench-layout"]).cards[0].x, 40);
  assert.deepEqual(getThrough(window, MOUSE), []);
  await clock.advance(2000);
  assert.deepEqual(getThrough(window, MOUSE), MOUSE);
  assert.deepEqual(windows(), [["outline", "moon", false]]);
  assert.deepEqual([closes, ext.B, roam.mainUid, roam.writes.length], [1, null, "tides", 1]);
});

test("a page or block that doesn't exist says so and changes nothing", async () => {
  const { roam, ext, went, windows } = setup();
  for (const side of [false, true]) {
    await ext.fn.openLink(link({ page: "Nowhere" }), side);
    await ext.fn.openLink(link({ ref: "gone00000" }), side);
  }
  assert.deepEqual(ext.toasts, ["That page doesn't exist yet.", "That block no longer exists", "That page doesn't exist yet.", "That block no longer exists"]);
  assert.ok(ext.B);
  assert.deepEqual([went, windows(), roam.writes], [[], [], []]);
});

test("a web link opens in the browser, with Shift too", async () => {
  const { ext, opened } = setup();
  await ext.fn.openLink(link({ href: "https://example.com" }), false);
  await ext.fn.openLink(link({ href: "https://example.com" }), true);
  assert.deepEqual(opened, [["https://example.com", "_blank", "noopener"], ["https://example.com", "_blank", "noopener"]]);
  assert.ok(ext.B);
});

// ---- the pointer

const at = (el, id, more) => ({
  button: 0, clientX: 50, clientY: 50, pointerId: 1, type: "pointer", shiftKey: false, detail: 0, ...more,
  target: { closest: (sel) => (sel.includes("[data-page]") ? el : sel === ".wb-card" ? { dataset: { id } } : null) },
});
async function click(ext, el, id, more) {
  ext.fn.onPointerDown(at(el, id, more));
  await ext.fn.onPointerUp(at(el, id, more));
}
const TIDES = link({ page: "Tides" });

test("clicking a link opens it and never edits or changes the selection", async () => {
  const { ext } = setup(), asked = [];
  ext.stub({ openLink: async (el, side) => { asked.push([el, side]); } });
  ext.fn.select(["c1"]);
  const MOON = link({ page: "Moon" });
  await click(ext, TIDES, "c1");
  await click(ext, TIDES, "c2");
  await click(ext, MOON, "c2", { shiftKey: true });
  await click(ext, MOON, "c1", { shiftKey: true });
  assert.deepEqual(asked, [[TIDES, false], [TIDES, false], [MOON, true], [MOON, true]]);
  assert.deepEqual([...ext.B.sel], ["c1"]);
  assert.equal(ext.B.undo.length, 0);
});

test("clicking beside a link still selects, then edits", async () => {
  const { ext, went } = setup();
  await click(ext, null, "c1");
  assert.deepEqual([[...ext.B.sel], went], [["c1"], []]);
  await click(ext, null, "c1");
  assert.deepEqual(went, ["edit"]);
});

test("dragging from a link drags its card", async () => {
  const { ext } = setup(), asked = [];
  ext.stub({ openLink: async () => { asked.push(1); }, edgeScroll() {}, trackCombine() {}, renderEdges() {} });
  ext.fn.select(["c1"]);
  ext.fn.onPointerDown(at(TIDES, "c2", { shiftKey: true }));
  ext.fn.onPointerMove(at(TIDES, "c2", { clientX: 90, altKey: true }));
  assert.deepEqual([...ext.B.sel], ["c2"]);
  await ext.fn.onPointerUp(at(TIDES, "c2", { clientX: 90, altKey: true }));
  assert.deepEqual([ext.fn.cardById("c1").x, ext.fn.cardById("c2").x], [0, 540]);
  assert.deepEqual([asked, ext.B.undo.length], [[], 1]);
});

test("a cancelled press on a link opens nothing", async () => {
  const { ext } = setup(), asked = [];
  ext.stub({ openLink: async () => { asked.push(1); } });
  ext.fn.onPointerDown(at(TIDES, "c1"));
  await ext.fn.onPointerUp(at(TIDES, "c1", { type: "pointercancel" }));
  assert.deepEqual(asked, []);
});

test("zoomed out below 42%, a link is part of the card", async () => {
  const { ext } = setup(), asked = [];
  ext.stub({ openLink: async () => { asked.push(1); } });
  ext.B.view.s = 0.41;
  await click(ext, TIDES, "c2");
  assert.deepEqual([[...ext.B.sel], asked], [["c2"], []]);
});

const CTRL = { ctrlKey: true };
test("a Control-click on a link opens nothing, edits nothing and selects nothing", async () => {
  const { ext, went } = setup(), asked = [];
  ext.stub({ openLink: async () => { asked.push(1); } });
  ext.fn.select(["c1"]);
  await click(ext, TIDES, "c1", CTRL);
  await click(ext, TIDES, "c2", CTRL);
  ext.fn.onPointerDown(at(TIDES, "c1", CTRL)); // Control let go before the button
  await ext.fn.onPointerUp(at(TIDES, "c1"));
  assert.deepEqual([asked, went, [...ext.B.sel]], [[], [], ["c1"]]);
});

test("Shift counts as it was when the link was pressed", async () => {
  const { ext } = setup(), asked = [];
  ext.stub({ openLink: async (el, side) => { asked.push(side); } });
  ext.fn.onPointerDown(at(TIDES, "c1", { shiftKey: true }));
  await ext.fn.onPointerUp(at(TIDES, "c1"));
  ext.fn.onPointerDown(at(TIDES, "c2"));
  await ext.fn.onPointerUp(at(TIDES, "c2", { shiftKey: true }));
  assert.deepEqual(asked, [true, false]);
});

// ---- double-clicks

test("a double-click on a link opens it once", async () => {
  const clock = fakeClock(), { ext, opened, windows } = setup(clock.globals);
  const web = link({ href: "https://example.com" }), other = link({ href: "https://example.com/2" });
  for (let i = 0; i < 3; i++) { await click(ext, web, "c1"); clock.time += 300; } // a triple-click
  assert.equal(opened.length, 1);
  await click(ext, other, "c1"); // another link, straight after
  assert.equal(opened.length, 2);
  clock.time += 600;
  await click(ext, other, "c1");
  assert.equal(opened.length, 3);
  // The card may be drawn again between the clicks, so the second is on a new element.
  await Promise.all([1, 2].map(() => click(ext, link({ page: "Tides" }), "c1", { shiftKey: true })));
  assert.deepEqual(windows(), [["outline", "tides", false]]);
});

const MOUSE = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick"];
// Which of these events, sent now, get past the window.
function getThrough(window, types) {
  return types.filter((type) => {
    const e = new Event(type, { cancelable: true });
    let seen = false;
    const see = () => { seen = true; };
    window.addEventListener(type, see);
    window.dispatchEvent(e);
    window.removeEventListener(type, see);
    assert.equal(e.defaultPrevented, !seen, type);
    return seen;
  });
}
for (const [name, el] of [["page", { page: "Tides" }], ["block", { ref: "abcdefghi" }]])
  test(`the second click on a ${name} link never reaches Roam underneath`, async () => {
    const clock = fakeClock(), { ext, window } = setup(clock.globals);
    const opening = click(ext, link(el), "c1");
    assert.equal(ext.B, null); // closed at once
    assert.deepEqual(getThrough(window, [...MOUSE, "keydown", "keyup"]), ["keydown", "keyup"]);
    await opening;
    await clock.advance(490);
    assert.deepEqual(getThrough(window, MOUSE), []);
    await clock.advance(20);
    assert.deepEqual(getThrough(window, MOUSE), MOUSE);
  });

for (const [release, after] of [["mouseup", ["click", "dblclick"]], ["pointerup", ["click", "dblclick"]], ["pointercancel", []]])
  test(`a press in the last moment is held back until its ${release}`, async () => {
    const clock = fakeClock(), { ext, window } = setup(clock.globals);
    await ext.fn.openLink(TIDES, false);
    await clock.advance(490);
    assert.deepEqual(getThrough(window, ["pointerdown", "mousedown"]), []);
    await clock.advance(200);
    assert.deepEqual(getThrough(window, [release, ...after]), []);
    await clock.advance(100);
    assert.deepEqual(getThrough(window, MOUSE), MOUSE);
  });

test("a press whose release never comes doesn't hold clicks back for good", async () => {
  const clock = fakeClock(), { ext, window } = setup(clock.globals);
  await ext.fn.openLink(TIDES, false);
  await clock.advance(490);
  assert.deepEqual(getThrough(window, ["pointerdown"]), []);
  await clock.advance(10e3);
  assert.deepEqual(getThrough(window, MOUSE), MOUSE);
});

test("clicks get through again when the page fails to open", async () => {
  const clock = fakeClock(), { roam, ext, window } = setup(clock.globals);
  roam.api.ui.mainWindow.openPage = async () => { throw new Error("no"); };
  await assert.rejects(ext.fn.openLink(TIDES, false));
  assert.deepEqual(getThrough(window, MOUSE), []);
  await clock.advance(510);
  assert.deepEqual(getThrough(window, MOUSE), MOUSE);
});

test("clicks aren't held back when the board stays open", async () => {
  const { ext, window } = setup();
  await ext.fn.openLink(TIDES, true);
  await ext.fn.openLink(link({ page: "Nowhere" }), false);
  await ext.fn.openLink(link({ href: "https://example.com" }), false);
  assert.deepEqual(getThrough(window, MOUSE), MOUSE);
});
