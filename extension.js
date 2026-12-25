/*
 * Blackboard — spatial boards for Roam Research
 *
 * Any page can become a board. Cards are real Roam blocks (or pages); the board
 * stores only where they sit. Open with the command palette
 * ("Blackboard: Open board for this page") or the {{blackboard}} button the board
 * leaves at the top of its page.
 *
 * Verbs: build (double-click), move (drag), split (children → cards),
 * combine (hold a dragged card over another), map (sections, lines),
 * compile (walk the board into a new page: outline, document, or live references).
 */

const ROOT_ID = "wb-root";
const STYLE_ID = "wb-style";
const BOARD_MARKER = "{{blackboard}}";
// Blackboard was called Workbench. Boards made then keep that button, and every board keeps
// its layout under the old name, so that nothing already saved has to move.
const MARKERS = [BOARD_MARKER, "{{workbench}}"];
const isMarker = (string) => MARKERS.includes(string);
// Roam keeps a page's comments in a block of its own at the top level.
const isComments = (string) => (string || "").trim() === "[[roam/comments]]";
const isAside = (string) => isMarker(string) || isComments(string);
const PROP_KEY = "workbench-layout";
const ARROW = 13; // arrowhead size in screen px
const FAR = 0.42; // zoomed out below this: labels find free space, titles stay readable, links rest
const CMD_OPEN = "Blackboard: Open board for this page";
const CMD_GO = "Blackboard: Go to board…";
const CARD_W = 360;
const COMBINE_DWELL_MS = 550;
const MIN_ZOOM = 0.008;
// Never write three backticks literally: the roam/js build lives inside a Roam code block.
const FENCE = "`".repeat(3);

const CARD_COLORS = {
  none: "#ffffff",
  yellow: "#fff6d5",
  red: "#ffe5e3",
  blue: "#e4efff",
  green: "#e2f5e8",
  purple: "#efe7ff",
  gray: "#efefed",
};
// Dark theme: charcoal canvas, lifted cards, saturated section labels.
const CARD_COLORS_DARK = {
  none: "#262628",
  yellow: "#3a3322",
  red: "#3d2627",
  blue: "#1f2b3c",
  green: "#1f3328",
  purple: "#2d2640",
  gray: "#2e2e30",
};
const SECTION_COLORS_DARK = {
  gray: { fill: "rgba(255,255,255,0.035)", stroke: "rgba(255,255,255,0.16)", label: "#6f7178" },
  yellow: { fill: "rgba(210,162,58,0.08)", stroke: "rgba(210,162,58,0.42)", label: "#b98a24" },
  blue: { fill: "rgba(70,130,230,0.08)", stroke: "rgba(70,130,230,0.45)", label: "#3a76d6" },
  purple: { fill: "rgba(140,80,240,0.09)", stroke: "rgba(140,80,240,0.45)", label: "#7442d8" },
  green: { fill: "rgba(47,158,91,0.08)", stroke: "rgba(47,158,91,0.42)", label: "#2d8f55" },
  red: { fill: "rgba(220,70,70,0.08)", stroke: "rgba(220,70,70,0.42)", label: "#c64545" },
};
const SECTION_COLORS = {
  gray: { fill: "rgba(110,115,125,0.05)", stroke: "rgba(110,115,125,0.32)", label: "#8a8f98" },
  yellow: { fill: "rgba(234,179,8,0.07)", stroke: "rgba(202,138,4,0.45)", label: "#d4a017" },
  blue: { fill: "rgba(59,130,246,0.06)", stroke: "rgba(59,130,246,0.42)", label: "#4a86e8" },
  purple: { fill: "rgba(139,92,246,0.06)", stroke: "rgba(139,92,246,0.42)", label: "#9471e6" },
  green: { fill: "rgba(34,197,94,0.06)", stroke: "rgba(22,163,74,0.42)", label: "#3fa66a" },
  red: { fill: "rgba(239,68,68,0.06)", stroke: "rgba(220,38,38,0.40)", label: "#de5b5b" },
};

const CSS = `
body.wb-open { overflow: hidden; }
body.wb-open .bp3-portal, body.wb-open .rm-autocomplete__results { z-index: 100000 !important; }
#${ROOT_ID} { position: fixed; inset: 0; z-index: 999; background: #f3f3f1; color: #1f2328;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased; user-select: none; --inv: 1; }
/* Docked in Roam's main area: above the page, below Roam's search results and slide-out sidebar. placeBoard sets the box. */
#${ROOT_ID}.wb-docked { position: absolute; inset: auto; z-index: 20; overflow: clip; }
/* Beside a wide sidebar the toolbars wrap, so that no button is cut off. */
.wb-docked .wb-top > .wb-pill { flex-wrap: wrap; max-width: 100%; }
.wb-docked .wb-seltools { flex-wrap: wrap; width: max-content; max-width: calc(100% - 20px); }
#${ROOT_ID} * { box-sizing: border-box; }
.wb-viewport { position: absolute; inset: 0; overflow: hidden; touch-action: none; cursor: default; }
#${ROOT_ID}.wb-grab .wb-viewport, #${ROOT_ID}.wb-grab .wb-viewport *:not(.wb-roam):not(.wb-roam *) { cursor: grab !important; }
#${ROOT_ID}.wb-panning .wb-viewport, #${ROOT_ID}.wb-panning .wb-viewport * { cursor: grabbing !important; }
.wb-world { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
.wb-layer { position: absolute; left: 0; top: 0; }
/* Grab handles on a selected line's two ends: drag one to reconnect the line. */
.wb-eend { position: absolute; width: calc(14px * var(--inv)); height: calc(14px * var(--inv)); margin: calc(-7px * var(--inv)) 0 0 calc(-7px * var(--inv));
  border-radius: 50%; background: #fff; border: calc(2.5px * var(--inv)) solid #4f7cff; box-sizing: border-box; cursor: grab; z-index: 7; }
.wb-eend:hover { background: #4f7cff; }
.wb-reconnecting .wb-eend, .wb-reconnecting .wb-seltools { display: none !important; }
.wb-reconnecting .wb-edge.wb-sel { opacity: 0.25; }
#${ROOT_ID} svg.wb-edges { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible !important; pointer-events: none; }
.wb-edge { fill: none; stroke: #8f959d; stroke-width: 2.75; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.wb-edge.wb-sel { stroke: #4f7cff; stroke-width: 3.25; }
.wb-edge.wb-temp { stroke: #4f7cff; stroke-dasharray: 6 5; }
.wb-edge.wb-dashed { stroke-dasharray: 7 6; }
.wb-dot-auto { background: conic-gradient(#de5b5b, #d4a017, #3fa66a, #4a86e8, #9471e6, #de5b5b) !important; }
.wb-refline { fill: none; stroke: #8b7bd8; stroke-width: 2; stroke-dasharray: 0.1 6; stroke-linecap: round; vector-effect: non-scaling-stroke; pointer-events: none; }
.wb-edge-hit { fill: none; stroke: transparent; stroke-width: 16; vector-effect: non-scaling-stroke; pointer-events: stroke; cursor: pointer; }
.wb-elabel { position: absolute; transform: translate(-50%, -50%); background: #f3f3f1; padding: 2px 8px;
  border-radius: 6px; font-size: calc(13px * max(1, var(--inv) * 0.7)); color: #5b6068; white-space: nowrap; pointer-events: none; }

.wb-card { position: absolute; background: #fff; border-radius: 8px; border: 1px solid rgba(15,23,42,0.09);
  box-shadow: 0 1px 2px rgba(15,23,42,0.04), 0 6px 18px -8px rgba(15,23,42,0.10); transition: box-shadow .12s; }
.wb-card:hover { box-shadow: 0 1px 2px rgba(15,23,42,0.06), 0 10px 26px -10px rgba(15,23,42,0.18); }
.wb-card.wb-sel { outline: 2px solid #4f7cff; outline-offset: 1px; }
.wb-card.wb-dragging { box-shadow: 0 18px 40px -12px rgba(15,23,42,0.30); z-index: 4; }
.wb-card.wb-combine { outline: 3px dashed #e39b2e; outline-offset: 5px; }
.wb-guide { position: absolute; background: #f0508c; pointer-events: none; z-index: 6; }
.wb-guide-v { width: calc(1px * var(--inv)); margin-left: calc(-0.5px * var(--inv)); }
.wb-guide-h { height: calc(1px * var(--inv)); margin-top: calc(-0.5px * var(--inv)); }
.wb-card.wb-combine::after { content: "Release to combine"; position: absolute; left: 50%; top: -12px; transform: translate(-50%, -100%);
  background: #e39b2e; color: #fff; font-size: calc(12px * var(--inv)); font-weight: 600; padding: 3px 8px; border-radius: 6px; white-space: nowrap; }
.wb-card-inner { padding: 20px 24px 20px; overflow: hidden; }
/* Notes: board-only, not blocks. Dashed edge and a small label set them apart from cards. */
.wb-card.wb-note { background: #fff6cc; border: 1.5px dashed rgba(150,120,30,0.5); box-shadow: 0 1px 2px rgba(15,23,42,0.06); }
/* A small sticky-note mark in the corner; it scales with the card like the text does. */
.wb-card.wb-note::after { content: ""; position: absolute; top: 9px; right: 9px; width: 13px; height: 13px; pointer-events: none;
  background: rgba(150,115,20,0.5);
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 1.5h10A1.5 1.5 0 0 1 14.5 3v6.6L9.6 14.5H3A1.5 1.5 0 0 1 1.5 13V3A1.5 1.5 0 0 1 3 1.5zM9 14v-3.5A1.5 1.5 0 0 1 10.5 9H14' fill='none' stroke='black' stroke-width='1.6' stroke-linejoin='round'/%3E%3C/svg%3E") center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 1.5h10A1.5 1.5 0 0 1 14.5 3v6.6L9.6 14.5H3A1.5 1.5 0 0 1 1.5 13V3A1.5 1.5 0 0 1 3 1.5zM9 14v-3.5A1.5 1.5 0 0 1 10.5 9H14' fill='none' stroke='black' stroke-width='1.6' stroke-linejoin='round'/%3E%3C/svg%3E") center / contain no-repeat; }
.wb-card.wb-note .wb-card-inner { padding: 16px 28px 16px 20px; }
.wb-card.wb-note .wb-title { display: none; }
.wb-card.wb-note .wb-body { margin-top: 0; }
.wb-nline { min-height: 1em; }
.wb-card.wb-note.wb-editing .wb-card-inner { padding: 16px 28px 16px 20px; }
.wb-note-ta { display: block; width: 100%; border: 0; outline: 0; resize: none; background: transparent; color: inherit; font: inherit; font-size: calc(16px * var(--fs, 1) * var(--bb, 1)); line-height: 1.55; padding: 0; overflow: hidden; }
.wb-card.wb-fixedh .wb-card-inner { height: 100%; }
.wb-card.wb-fixedh.wb-overflow:not(.wb-editing) .wb-card-inner { -webkit-mask-image: linear-gradient(#000 82%, transparent); mask-image: linear-gradient(#000 82%, transparent); }
/* Scrolled long cards fade at the top too; at the end, only the top. */
.wb-card.wb-fixedh.wb-overflow.wb-sc-top:not(.wb-editing) .wb-card-inner { -webkit-mask-image: linear-gradient(transparent, #000 10%, #000 82%, transparent); mask-image: linear-gradient(transparent, #000 10%, #000 82%, transparent); }
.wb-card.wb-fixedh.wb-overflow.wb-sc-end:not(.wb-editing) .wb-card-inner { -webkit-mask-image: linear-gradient(transparent, #000 10%); mask-image: linear-gradient(transparent, #000 10%); }
/* While editing, a fixed-height card grows to fit its text (never below its set height); it snaps back on exit. */
.wb-card.wb-fixedh.wb-editing { height: auto !important; }
.wb-card.wb-fixedh.wb-editing .wb-card-inner { height: auto; }
/* --fs: text size chosen with A−/A+. Card text scales with the board (--tb/--bb stay 1). */
.wb-title { font-size: calc(22px * var(--fs, 1) * var(--tb, 1)); font-weight: 700; line-height: 1.25; letter-spacing: -0.01em; word-wrap: break-word; }
.wb-title:empty::before { content: "Untitled"; color: #a3a7ae; }
.wb-pagecard .wb-title::before { content: "▤  "; color: #9aa0a8; font-weight: 400; }
.wb-body { margin-top: 10px; font-size: calc(16px * var(--fs, 1) * var(--bb, 1)); line-height: 1.55; color: #3a3f46; word-wrap: break-word; }
.wb-body:empty { display: none; }
/* Body lines start at the title's left edge, with no guide line. */
.wb-body > ul, .wb-body > ol { margin: 0; }
.wb-body > ul { list-style: none; padding: 0; }
.wb-body > ul > li { margin: 0 0 7px; }
.wb-body li { position: relative; }
/* Grip to drag a line out of a card into a card of its own. */
.wb-pull { position: absolute; left: -17px; top: 0.3em; width: 11px; height: 15px; border-radius: 3px; opacity: 0; cursor: grab;
  background-image: radial-gradient(circle, #8d939b 1.3px, transparent 1.5px); background-size: 5.5px 5px; background-position: center; transition: opacity .12s; }
.wb-card:not(.wb-editing) .wb-body li:hover:not(:has(li:hover)) > .wb-pull { opacity: 0.85; }
.wb-pull:hover { background-color: rgba(15,23,42,0.07); }
.wb-far .wb-pull, .wb-presenting .wb-pull, .wb-dragging .wb-pull { display: none; }
.wb-body li.wb-pulling { opacity: 0.35; }
.wb-pull-ghost { position: absolute; z-index: 60; pointer-events: none; max-width: 300px; padding: 10px 14px; border-radius: 8px; background: #fff;
  box-shadow: 0 8px 28px rgba(15,23,42,0.18), 0 0 0 1px rgba(15,23,42,0.08); font-size: 14px; line-height: 1.4; color: #2a2f36; transform: rotate(-1.5deg); }
.wb-pull-ghost .wb-pg-sub { font-size: 11px; color: #8a8f97; margin-top: 4px; }
.wb-card.wb-pull-into { box-shadow: 0 0 0 2px #4f7cff, 0 6px 20px rgba(79,124,255,0.18) !important; }
.wb-pull-mark { position: absolute; z-index: 59; height: 2px; border-radius: 2px; background: #4f7cff; pointer-events: none; display: none; }
.wb-pull-mark::before { content: ""; position: absolute; left: -4px; top: -3px; width: 8px; height: 8px; border-radius: 50%; background: #4f7cff; }
.wb-body ul ul { list-style: disc; padding-left: 27px; margin: 4px 0 0; }
.wb-body ul.wb-doc { list-style: none; }
/* Lists look the same while editing: top-level lines are paragraphs, indented lines
   get a small dot (Roam Studio hides Roam's own bullets), numbered levels keep Roam's numbers. */
.wb-roam .rm-block-children:not(.rm-level-1):not(.rm-block__children--document) > .roam-block-container > .rm-block-main .rm-bullet__inner:not([class*="--numbered"]):not([class*="--grip"]) {
  border-width: 0 !important; width: 6px !important; height: 6px !important; background-color: #b8bcc3 !important; }
.wb-dark .wb-roam .rm-block-children:not(.rm-level-1):not(.rm-block__children--document) > .roam-block-container > .rm-block-main .rm-bullet__inner:not([class*="--numbered"]):not([class*="--grip"]) { background-color: #6e7178 !important; }
.wb-body li::marker { color: #b8bcc3; }
.wb-body img { max-width: 100%; border-radius: 6px; }
.wb-body pre { white-space: pre-wrap; font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; background: #f4f4f2; padding: 8px; border-radius: 6px; }
.wb-hd1 { display: block; font-size: 1.5em; font-weight: 750; line-height: 1.25; padding-top: 0.15em; }
.wb-hd2 { display: block; font-size: 1.25em; font-weight: 700; line-height: 1.3; padding-top: 0.1em; }
.wb-hd3 { font-size: 1.05em; font-weight: 700; }
/* Headings inside a card's editor: Roam marks the block container with rm-heading-level-N. */
.wb-roam .rm-block-children .rm-heading-level-1 > .rm-block-main :is(.rm-block-text, .rm-block-input) { font-size: 1.5em !important; font-weight: 750 !important; line-height: 1.3 !important; }
.wb-roam .rm-block-children .rm-heading-level-2 > .rm-block-main :is(.rm-block-text, .rm-block-input) { font-size: 1.25em !important; font-weight: 700 !important; line-height: 1.35 !important; }
.wb-roam .rm-block-children .rm-heading-level-3 > .rm-block-main :is(.rm-block-text, .rm-block-input) { font-size: 1.05em !important; font-weight: 700 !important; }
.wb-link { color: #3e63dd; } :is(.wb-tag, .wb-ref-gone) { color: #7a7f88; } .wb-ref { border-bottom: 1px solid #dcc98c; }
.wb-card :is([data-page], [data-ref], [data-href]) { cursor: pointer; }
.wb-card :is([data-page], [data-href]):hover { text-decoration: underline; }
.wb-far .wb-card :is([data-page], [data-ref], [data-href]) { cursor: inherit; text-decoration: none; }
.wb-chip { font-size: 12px; padding: 0 5px; border-radius: 4px; background: #eeeeec; color: #666; }
/* Plain highlights use the board's color; #c:-tagged ones their tag's color (light: the
   extension's shade with dark text; dark mode: a deeper translucent shade with light text). */
#${ROOT_ID} mark { background: #fff0a0; padding: 0 2px; border-radius: 2px; color: inherit; }
#${ROOT_ID} mark.wb-c { background: var(--wbc, #fff0a0) !important; color: #1f2328 !important; margin-left: 0; }
#${ROOT_ID} mark.wb-c.wb-c-strong { color: #fff !important; }
#${ROOT_ID} .wb-body .wb-c { margin-left: 0; }
#${ROOT_ID} code { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; background: #f1f1ef; padding: 1px 4px; border-radius: 4px; }
.wb-missing .wb-title { color: #b4433b; }
/* Zoomed out, cards keep their real text in miniature. On those big enough, the title
   also stays readable: it lies over the miniature, so the card keeps its size. The bottom edge is a
   border because a cut-off line would show through padding. */
.wb-farlabel { display: none; position: absolute; left: 0; right: 0; top: 0; background: inherit; border-radius: inherit;
  padding: calc(5px * var(--inv)) calc(6px * var(--inv)) 0; border-bottom: calc(4px * var(--inv)) solid transparent;
  font-weight: 700; font-size: calc(12px * var(--inv)); line-height: 1.17; color: #23272d; overflow: hidden; pointer-events: none; word-wrap: break-word;
  -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines, 1); }
.wb-far .wb-card.wb-bigtitle:not(.wb-editing) > .wb-farlabel { display: -webkit-box; }
/* The title of a card too small to read, on hover. */
.wb-peek { position: absolute; left: 0; top: 0; z-index: 9; max-width: min(320px, calc(100% - 12px)); padding: 5px 9px; border-radius: 7px; pointer-events: none;
  background: #23272d; color: #fff; font-size: 13px; font-weight: 600; line-height: 1.35; overflow-wrap: break-word; }
.wb-vfar .wb-card { box-shadow: none; }
.wb-far .wb-handle, .wb-far .wb-card .wb-rs { display: none; }

.wb-roam { display: none; }
.wb-card.wb-editing { z-index: 5; outline: 2px solid #4f7cff; outline-offset: 1px; }
.wb-card.wb-editing .wb-title, .wb-card.wb-editing .wb-body { display: none; }
.wb-card.wb-editing .wb-roam { display: block; user-select: text; cursor: text; font-size: calc(16px * var(--fs, 1) * var(--bb, 1)); }
/* Pull Roam's editor left over its hidden root bullet so the title lines up with the preview. */
.wb-card.wb-editing .wb-roam > .rm-api-render--block { margin-left: -26px; width: calc(100% + 26px); }
.wb-card.wb-editing .wb-roam > .rm-api-render--block > .roam-block-container > .rm-block-children > .rm-multibar { transform: translateX(33px); }
.wb-roam :is(.rm-block-text, .rm-block-input) { font-size: calc(16px * var(--fs, 1)) !important; line-height: 1.6 !important; }
.wb-card.wb-editing .wb-handle { display: none; }
.wb-card.wb-editing .wb-card-inner { padding: 20px 24px 20px 10px; }
/* The editor uses the board view's exact metrics (size, line height, spacing, width), so text
   doesn't move when you click into a card. Roam's own padding, minimum heights and Roam Studio's
   heading margins are zeroed; top-level lines get the preview's 7px gap, nested lists 4px. */
.wb-card.wb-editing .wb-roam .rm-block-main { margin: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; min-height: 0 !important; }
.wb-card.wb-editing .wb-roam :is(.rm-block-text, .rm-block-input) { padding-top: 0 !important; padding-bottom: 0 !important; min-height: 0 !important;
  font-size: calc(16px * var(--fs, 1) * var(--bb, 1)) !important; line-height: 1.55 !important; }
.wb-card.wb-editing .wb-roam .rm-level-1 { margin-top: 10px !important; margin-left: var(--wb-l1, 0px) !important; }
.wb-card.wb-editing .wb-roam .rm-level-1 > .rm-multibar { display: none !important; }
.wb-card.wb-editing .wb-roam .rm-level-1 > .roam-block-container { margin-bottom: 7px !important; }
.wb-card.wb-editing .wb-roam .rm-block-children:not(.rm-level-1):has(> .roam-block-container) { margin-top: 4px !important; margin-bottom: 0 !important; }
.wb-card.wb-editing .wb-roam .controls { min-height: 0 !important; margin-top: 0 !important; margin-bottom: 0 !important; height: calc(16px * var(--fs, 1) * var(--bb, 1) * 1.55) !important; }
/* Roam keeps a 24px slot right of each line (reference counts); let text run into it, as on the board. */
.wb-card.wb-editing .wb-roam .rm-block-main > .rm-block-separator + * { margin-right: -24px !important; }
.wb-card.wb-editing .wb-roam .rm-block-children .rm-heading-level-1 > .rm-block-main :is(.rm-block-text, .rm-block-input) { margin-top: 0.15em !important; font-size: calc(24px * var(--fs, 1) * var(--bb, 1)) !important; line-height: 1.25 !important; }
.wb-card.wb-editing .wb-roam .rm-block-children .rm-heading-level-2 > .rm-block-main :is(.rm-block-text, .rm-block-input) { margin-top: 0.1em !important; font-size: calc(20px * var(--fs, 1) * var(--bb, 1)) !important; line-height: 1.3 !important; }
.wb-card.wb-editing .wb-roam .rm-block-children .rm-heading-level-3 > .rm-block-main :is(.rm-block-text, .rm-block-input) { font-size: calc(16.8px * var(--fs, 1) * var(--bb, 1)) !important; line-height: 1.55 !important; }
.wb-roam .roamjs-outline-pin-control { display: none; }
.wb-roam > .rm-api-render--block > .roam-block-container > .rm-block-main > .controls { visibility: hidden; width: 10px; }
.wb-roam > .rm-api-render--block > .roam-block-container > .rm-block-main :is(.rm-block-text, .rm-block-input) { font-weight: 700; font-size: calc(22px * var(--fs, 1) * var(--tb, 1)) !important; line-height: 1.25 !important; }

.wb-handle { position: absolute; width: calc(12px * min(var(--inv), 2.5)); height: calc(12px * min(var(--inv), 2.5));
  border-radius: 50%; background: #fff; border: 2px solid #4f7cff; opacity: 0; transition: opacity .12s; cursor: crosshair; z-index: 2; }
.wb-card:hover .wb-handle, .wb-section:hover > .wb-handle, .wb-connect-target > .wb-handle { opacity: 1; }
.wb-connect-target { box-shadow: 0 0 0 2px rgba(79,124,255,0.55) !important; }
.wb-handle.wb-hot { background: #4f7cff; transform-origin: center; scale: 1.35; }
.wb-section > .wb-handle { z-index: 3; }
.wb-h-n { left: 50%; top: 0; transform: translate(-50%, -50%); }
.wb-h-s { left: 50%; top: 100%; transform: translate(-50%, -50%); }
.wb-h-e { left: 100%; top: 50%; transform: translate(-50%, -50%); }
.wb-h-w { left: 0; top: 50%; transform: translate(-50%, -50%); }
.wb-rs { position: absolute; z-index: 1; }
.wb-rs-e { right: -5px; top: 14px; bottom: 14px; width: 10px; cursor: ew-resize; }
.wb-rs-se { right: -7px; bottom: -7px; width: 16px; height: 16px; cursor: nwse-resize; }

/* Frame: a 1px line at every zoom, small corners. */
.wb-section { position: absolute; border-radius: 8px; border: solid; border-width: max(1px, calc(1px * var(--inv))); }
.wb-section.wb-sel { box-shadow: 0 0 0 2px #4f7cff; }
/* Compact tag above the frame's top-left corner. Everything is in em so the pill keeps its
   shape at any zoom (line-height must be set: Roam's fixed 26px would let big text spill out). */
.wb-sec-label { position: absolute; left: -1px; bottom: 100%; margin-bottom: 0.45em;
  padding: 0.22em 0.55em 0.26em; border-radius: 0.32em; line-height: 1.3; letter-spacing: -0.005em;
  font-weight: 650; color: #fff; white-space: nowrap; cursor: grab;
  font-size: calc(14px * max(1, var(--inv))); max-width: max(calc(100% + 2px), min(calc(260px * max(1, var(--inv))), var(--lmax, 99999px))); overflow: hidden; text-overflow: ellipsis; outline: none; }
/* Zoomed out, labelSpots finds each label a place, in screen px from its section's corner, and one that
   had to move away gets a line back. They lie above the cards. */
.wb-far .wb-sec-label { z-index: 3; left: 0; top: 0; bottom: auto; margin: 0; max-width: calc(var(--lw, 260) * 1px * var(--inv));
  translate: calc((var(--lx, 0) - 1) * 1px * var(--inv)) calc((var(--ly, -31) - 1) * 1px * var(--inv)); }
.wb-sec-line { display: none; position: absolute; z-index: 2; pointer-events: none; left: calc((var(--ox) - 1) * 1px * var(--inv));
  width: calc(1.5px * var(--inv)); height: calc((var(--oh) + 1) * 1px * var(--inv)); }
.wb-far .wb-away > .wb-sec-line { display: block; }
.wb-away > .wb-sec-line { top: 100%; }
.wb-away.wb-up > .wb-sec-line { top: auto; bottom: 100%; }
/* While renaming, show the whole title. */
.wb-sec-label[contenteditable="true"] { max-width: none; text-overflow: clip; }
.wb-sec-label[contenteditable="true"] { cursor: text; user-select: text; box-shadow: 0 0 0 2px #4f7cff; }
.wb-section .wb-rs { --t: calc(14px * var(--inv)); z-index: 1; }
.wb-section .wb-rs-n, .wb-section .wb-rs-s { left: var(--t); right: var(--t); height: var(--t); cursor: ns-resize; }
.wb-section .wb-rs-e, .wb-section .wb-rs-w { top: var(--t); bottom: var(--t); width: var(--t); cursor: ew-resize; }
.wb-section .wb-rs-n { top: calc(var(--t) / -2); } .wb-section .wb-rs-s { bottom: calc(var(--t) / -2); }
.wb-section .wb-rs-e { right: calc(var(--t) / -2); } .wb-section .wb-rs-w { left: calc(var(--t) / -2); }
.wb-section :is(.wb-rs-nw, .wb-rs-ne, .wb-rs-sw, .wb-rs-se) { width: calc(var(--t) * 1.6); height: calc(var(--t) * 1.6); }
.wb-section .wb-rs-nw { left: calc(var(--t) * -0.8); top: calc(var(--t) * -0.8); cursor: nwse-resize; }
.wb-section .wb-rs-se { right: calc(var(--t) * -0.8); bottom: calc(var(--t) * -0.8); cursor: nwse-resize; }
.wb-section .wb-rs-ne { right: calc(var(--t) * -0.8); top: calc(var(--t) * -0.8); cursor: nesw-resize; }
.wb-section .wb-rs-sw { left: calc(var(--t) * -0.8); bottom: calc(var(--t) * -0.8); cursor: nesw-resize; }
.wb-section:hover:not(.wb-sel) { box-shadow: 0 0 0 calc(1px * var(--inv)) rgba(79,124,255,0.35); }

.wb-top { position: absolute; top: 12px; left: 12px; right: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; pointer-events: none; z-index: 10; }
.wb-top > .wb-pill { flex-shrink: 0; }
.wb-top > * { pointer-events: auto; }
.wb-spacer { flex: 1; pointer-events: none !important; }
.wb-pill { background: rgba(255,255,255,0.94); backdrop-filter: blur(8px); border: 1px solid rgba(15,23,42,0.08);
  border-radius: 10px; box-shadow: 0 2px 10px rgba(15,23,42,0.06); display: flex; align-items: center; padding: 4px; gap: 2px; }
.wb-btn { border: 0; background: transparent; padding: 6px 9px; border-radius: 7px; font-weight: 500; font-size: 13px; line-height: 1; font-family: inherit;
  color: #2b2f35; cursor: pointer; white-space: nowrap; }
.wb-btn:hover { background: rgba(15,23,42,0.06); }
.wb-btn.wb-on { background: rgba(79,124,255,0.12); color: #2f5be0; }
.wb-btn.wb-icon { padding: 5px 7px; display: flex; align-items: center; }
.wb-btn.wb-board-title { display: flex; align-items: center; gap: 5px; min-width: 0; max-width: min(320px, 34vw); font-weight: 600; padding: 7px 8px 7px 10px; }
.wb-board-title > span { overflow: hidden; text-overflow: ellipsis; line-height: 1.2; margin: -1px 0; }
.wb-board-title > i { flex: none; display: flex; opacity: 0.45; }
.wb-zoombar { position: absolute; right: 12px; bottom: 12px; z-index: 10; }
.wb-chrome-show { display: none; position: absolute; top: 12px; right: 12px; z-index: 10; padding: 6px; border-radius: 9px; cursor: pointer; opacity: 0.45; transition: opacity .15s; color: #2b2f35; }
.wb-chrome-show:hover { opacity: 1; }
.wb-chrome-off :is(.wb-top, .wb-zoombar, .wb-hints, .wb-outline) { display: none !important; }
.wb-chrome-off .wb-chrome-show { display: flex; }
/* Present mode: no controls but the slide bar; everything off-slide fades back. */
.wb-presenting :is(.wb-find, .wb-top, .wb-zoombar, .wb-hints, .wb-chrome-show, .wb-seltools, .wb-outline, .wb-fmt, .wb-marquee) { display: none !important; }
.wb-presenting :is(.wb-card, .wb-section, .wb-edge, .wb-elabel) { transition: opacity .4s ease; }
.wb-presenting .wb-handle, .wb-presenting .wb-rs { display: none !important; }
.wb-dim { opacity: 0.13; }
.wb-edge.wb-dim { opacity: 0.1; }
.wb-present-catch { position: absolute; inset: 0; z-index: 40; cursor: default; }
.wb-present-bar { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 41; gap: 4px; padding: 4px 6px; max-width: min(720px, calc(100% - 40px)); }
.wb-present-bar .wb-present-title { font-size: 13px; font-weight: 600; padding: 0 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.wb-present-bar .wb-present-count { font-size: 12px; color: #8b9098; font-variant-numeric: tabular-nums; padding: 0 4px; white-space: nowrap; }
.wb-present-bar { opacity: 1; transition: opacity .5s ease; }
.wb-present-idle .wb-present-bar { opacity: 0; }
.wb-present-idle .wb-present-catch { cursor: none; }
.wb-menu-sub { font-size: 11px; font-weight: 600; color: #8b9098; text-transform: uppercase; letter-spacing: 0.04em; padding: 8px 10px 3px; }
.wb-menu-row { display: flex; align-items: center; justify-content: space-between; padding: 4px 4px 4px 10px; font-size: 13px; }
.wb-menu-row .wb-zoom { min-width: 40px; }
.wb-menu-div { height: 1px; background: rgba(15,23,42,0.08); margin: 4px 2px; }
.wb-menu-key { font-size: 11px; color: #8b9098; font-family: Inter, sans-serif; }
.wb-menu-item.wb-plain { align-items: center; font-size: 13px; }
.wb-zoom { font-size: 12px; color: #6b7078; min-width: 44px; text-align: center; font-variant-numeric: tabular-nums; }
.wb-sep { width: 1px; height: 18px; background: rgba(15,23,42,0.1); margin: 0 3px; }

.wb-seltools { position: absolute; z-index: 11; transform: translate(-50%, calc(-100% - 12px)); }
.wb-seltools.wb-free { transform: none; }
.wb-colorbtn .wb-dot { display: block; margin: 0; }
.wb-menu.wb-toolmenu { min-width: 200px; }
.wb-menu.wb-colors { flex-direction: row; min-width: 0; padding: 8px; gap: 4px; }
.wb-colors .wb-dot { width: 22px; height: 22px; }
.wb-colors .wb-dot.wb-on { outline: 2px solid #4f7cff; outline-offset: 1px; }
/* A board with nothing on it. Presses go through to the canvas, but for the buttons. */
.wb-empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 70px 24px 60px; text-align: center; pointer-events: none; }
.wb-outline-open .wb-empty { left: 250px; }
.wb-empty-title { font-size: 20px; font-weight: 600; line-height: 1.3; }
.wb-empty-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.wb-empty .wb-btn { pointer-events: auto; padding: 10px 14px; border: 1px solid rgba(15,23,42,0.14); background: #fff; }
.wb-empty .wb-btn:hover { border-color: #4f7cff; }
.wb-empty-hint { font-size: 13px; line-height: 1.4; color: #6b7078; }
.wb-dark .wb-empty .wb-btn { background: #26272b; border-color: rgba(255,255,255,0.14); }
.wb-dark .wb-empty-hint { color: #9a9ea6; }
/* Fingers and pens have no hover: a selected card shows its dots and grips, with room around them. */
.wb-touch .wb-viewport { -webkit-touch-callout: none; }
.wb-touch .wb-card.wb-sel:not(.wb-editing) .wb-handle, .wb-touch .wb-section.wb-sel > .wb-handle { opacity: 1; }
.wb-touch .wb-card.wb-sel:not(.wb-editing) .wb-pull { opacity: 0.6; }
.wb-touch :is(.wb-handle, .wb-eend)::after { content: ""; position: absolute; inset: calc(-10px * min(var(--inv), 2.5)); border-radius: 50%; }
.wb-touch .wb-pull::after { content: ""; position: absolute; inset: -4px -9px; }
.wb-touch .wb-card > .wb-rs-e { width: 22px; right: -14px; }
.wb-touch .wb-card > .wb-rs-se { width: 32px; height: 32px; right: -16px; bottom: -16px; }
.wb-touch :is(.wb-btn, .wb-menu-item) { min-height: 36px; }
.wb-touch .wb-colors .wb-dot { width: 30px; height: 30px; }
.wb-grip { width: 14px; align-self: stretch; margin: -4px 2px -4px -2px; cursor: grab; border-radius: 6px 0 0 6px; touch-action: none;
  background: radial-gradient(circle, #a3a8b0 1.2px, transparent 1.4px) 50% 50% / 6px 6px; background-clip: content-box; padding: 8px 2px; }
.wb-grip:hover { background-color: rgba(15,23,42,0.05); }
.wb-grip:active { cursor: grabbing; }
.wb-dark .wb-grip { background-image: radial-gradient(circle, #6e7178 1.2px, transparent 1.4px); }
.wb-dark .wb-grip:hover { background-color: rgba(255,255,255,0.06); }
.wb-find { position: absolute; left: 50%; transform: translateX(-50%); z-index: 12; gap: 4px; padding: 4px 4px 4px 10px; }
.wb-find .wb-input { width: 220px; border: 0; padding: 5px 2px; background: transparent !important; }
.wb-find-ico { display: flex; color: #8a8f97; }
.wb-find-none .wb-find-count { color: #d9534f; }
.wb-find-count { font-size: 12px; color: #8a8f97; min-width: 54px; text-align: right; padding-right: 4px; font-variant-numeric: tabular-nums; }
.wb-finding .wb-card:not(.wb-found), .wb-finding .wb-section:not(.wb-found) { opacity: 0.3; }
.wb-finding .wb-card, .wb-finding .wb-section { transition: opacity 0.12s; }
.wb-card.wb-found-cur, .wb-section.wb-found-cur > .wb-sec-label { box-shadow: 0 0 0 2.5px #f5a524 !important; }
mark.wb-hit { background: rgba(255,214,10,0.55); color: inherit; border-radius: 2px; padding: 0; }
.wb-found-cur mark.wb-hit { background: #ffb21a; }
.wb-elabel.wb-found { background: rgba(255,214,10,0.55) !important; color: #1f2328 !important; }
.wb-elabel.wb-found-cur { background: #ffb21a !important; }
.wb-dark mark.wb-hit { background: rgba(255,200,0,0.38); }
.wb-dark .wb-found-cur mark.wb-hit { background: #c98a0c; color: #fff; }
.wb-dot { width: 18px; height: 18px; border-radius: 50%; border: 1px solid rgba(0,0,0,0.14); cursor: pointer; margin: 0 2px; padding: 0; }
.wb-dot:hover { transform: scale(1.15); }
.wb-input { border: 1px solid rgba(15,23,42,0.14); border-radius: 6px; padding: 5px 8px; font-size: 13px; font-family: inherit; width: 150px; outline: none; user-select: text; }
.wb-input:focus { border-color: #4f7cff; }

.wb-marquee { position: absolute; border: 1px solid #4f7cff; background: rgba(79,124,255,0.08); pointer-events: none; z-index: 9; }
.wb-hints { display: none; position: absolute; left: 14px; right: 14px; bottom: 12px; font-size: 11.5px; color: #8b9098; z-index: 10; pointer-events: none; }

.wb-pal-wrap { position: absolute; inset: 0; background: rgba(20,22,26,0.18); display: flex; justify-content: center; align-items: flex-start; padding-top: 13vh; z-index: 20; }
.wb-pal { width: min(640px, 92%); background: #fff; border-radius: 12px; box-shadow: 0 24px 60px -12px rgba(15,23,42,0.35); overflow: hidden; }
.wb-pal input { width: 100%; border: 0; border-bottom: 1px solid rgba(15,23,42,0.08); padding: 16px 18px; font: 16px inherit; font-family: inherit; outline: none; user-select: text; }
.wb-pal-list { max-height: 52vh; overflow-y: auto; padding: 6px; }
.wb-pal-item { padding: 9px 12px; border-radius: 8px; cursor: pointer; font-size: 14px; line-height: 1.35; }
.wb-pal-item.wb-active { background: rgba(79,124,255,0.10); }
.wb-pal-sub { font-size: 12px; color: #8b9098; margin-top: 2px; }
.wb-pal-empty { padding: 14px 16px; color: #8b9098; font-size: 13px; }
.wb-pal-name { font-weight: 550; }
.wb-pal-item:has(> .wb-pal-refs) { position: relative; padding-right: 120px; }
.wb-pal-refs { position: absolute; right: 10px; top: 9px; padding: 3px 8px; border-radius: 6px; font-size: 12px; line-height: 1.2; color: #6b5fc0; background: rgba(139,123,216,0.12); }
.wb-pal-refs:hover { background: rgba(139,123,216,0.24); }
.wb-dark .wb-pal-refs { color: #b9aef5; }
.wb-ref-tabs { display: flex; gap: 4px; padding: 8px 10px; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid rgba(15,23,42,0.08); }
.wb-ref-tabs:empty { display: none; }
.wb-ref-tabs .wb-ref-tab { flex: none; max-width: 240px; overflow: hidden; text-overflow: ellipsis; }
.wb-ref-n { opacity: 0.55; font-weight: 400; }
.wb-refs .wb-pal-text { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.wb-refs .wb-pal-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-dark .wb-ref-tabs { border-bottom-color: rgba(255,255,255,0.08); }
.wb-boards :is(.wb-pal-name, .wb-pal-sub) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-boards.wb-alone { position: fixed; z-index: 1000; color: #1f2328; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; user-select: none; }
.wb-boards.wb-alone * { box-sizing: border-box; }
.wb-boards.wb-alone.wb-dark { background: rgba(0,0,0,0.45); color: #e8e8ea; }
.wb-boards.wb-alone:not(.wb-dark) .wb-pal input { background: #fff !important; color: #1f2328 !important; }

.wb-toast { position: absolute; bottom: 22px; left: 50%; transform: translateX(-50%); background: #22262b; color: #fff; padding: 10px 14px;
  border-radius: 10px; font-size: 13px; display: flex; gap: 12px; align-items: center; z-index: 30; box-shadow: 0 10px 30px rgba(0,0,0,0.25); }
.wb-toast.wb-stay { width: max-content; max-width: calc(100% - 24px); }
.wb-stay button { white-space: nowrap; }
.wb-stay ~ .wb-toast { bottom: 90px; }
.wb-toast.wb-notice { position: fixed; z-index: 1000; }
.wb-toast button { background: rgba(255,255,255,0.14); color: #fff; border: 0; border-radius: 6px; padding: 5px 10px; font: 600 12px inherit; font-family: inherit; cursor: pointer; }
/* ---- outline ---- */
.wb-outline { display: none; position: absolute; left: 0; top: 0; bottom: 0; width: 250px; z-index: 12; flex-direction: column;
  background: #f7f7f5; border-right: 1px solid rgba(15,23,42,0.08); color-scheme: light; }
.wb-outline-open .wb-outline { display: flex; }
.wb-outline-open .wb-top { left: 262px; }
.wb-outline-open .wb-hints { left: 264px; }
#${ROOT_ID}.wb-outline-open .wb-seltools { flex-wrap: wrap; width: max-content; max-width: calc(100% - 270px); }
.wb-ol-head { display: flex; align-items: center; justify-content: space-between; padding: 10px 8px 6px 16px; font-size: 13px; font-weight: 600; line-height: 1; }
.wb-ol-list { position: relative; flex: 1; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; padding: 0 8px 14px; }
/* Titles keep their own direction, but stay on the left, where the indent shows the nesting. */
#${ROOT_ID} .wb-ol { display: block; width: 100%; border: 0; border-radius: 6px; margin: 0; background: transparent; color: #3d4249;
  padding: 5px 8px 5px calc(8px + 14px * min(var(--d, 0), 6)); font: 400 13px/18px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#${ROOT_ID} button.wb-ol { cursor: pointer; }
#${ROOT_ID} button.wb-ol:hover:not(.wb-on) { background: rgba(15,23,42,0.05); }
#${ROOT_ID} .wb-ol:focus-visible { outline: 2px solid #4f7cff; outline-offset: -2px; }
/* A section's color is made for a label with white text; as text itself it is mixed toward the ink to be readable. */
#${ROOT_ID} .wb-ol.wb-ol-section { font-weight: 650; color: color-mix(in srgb, var(--c) 65%, #000); }
#${ROOT_ID} .wb-ol.wb-ol-off { font-weight: 600; color: #6b7078; }
#${ROOT_ID} .wb-ol:not(:first-child):is(.wb-ol-section, .wb-ol-off) { margin-top: 6px; }
#${ROOT_ID} .wb-ol.wb-missing { color: #b4433b; }
#${ROOT_ID} .wb-ol.wb-on { background: rgba(79,124,255,0.14); }
.wb-dark .wb-outline { background: #202022; border-right-color: rgba(255,255,255,0.07); color-scheme: dark; }
#${ROOT_ID}.wb-dark .wb-ol { color: #c4c6cb; }
#${ROOT_ID}.wb-dark button.wb-ol:hover:not(.wb-on) { background: rgba(255,255,255,0.05); }
#${ROOT_ID}.wb-dark .wb-ol.wb-ol-section { color: color-mix(in srgb, var(--c) 70%, #fff); }
#${ROOT_ID}.wb-dark .wb-ol.wb-ol-off { color: #9a9ea6; }
#${ROOT_ID}.wb-dark .wb-ol.wb-missing { color: #f08a80; }
#${ROOT_ID}.wb-dark .wb-ol.wb-on { background: rgba(79,124,255,0.26); }
/* ---- card font (--wbf, chosen in the Font menu) ---- */
#${ROOT_ID} :is(.wb-title, .wb-body) { font-family: var(--wbf); }
#${ROOT_ID} .wb-roam :is(.rm-block-text, .rm-block-input, textarea) { font-family: var(--wbf) !important; }
.wb-menu { position: absolute; z-index: 30; display: flex; flex-direction: column; padding: 6px; min-width: 220px; gap: 2px; line-height: 1.3; }
.wb-menu-item { display: flex; width: 100%; align-items: baseline; justify-content: space-between; gap: 16px; border: 0; background: transparent;
  padding: 9px 12px; border-radius: 7px; cursor: pointer; color: #1f2328; text-align: left; }
.wb-menu-item:hover { background: rgba(15,23,42,0.06); }
.wb-menu-item.wb-on { background: rgba(79,124,255,0.12); }
.wb-menu-name { font-size: 16px; }
.wb-menu-note { font-size: 11px; color: #8b9098; font-family: Inter, sans-serif; }
.wb-menu-item:disabled { opacity: 0.55; cursor: default; background: transparent !important; }
.wb-menu.wb-history { max-width: calc(100% - 16px); }
.wb-history-list { max-height: min(420px, 50vh); overflow-y: auto; overscroll-behavior: contain; color-scheme: light; }
.wb-dark .wb-history-list { color-scheme: dark; }
.wb-history-about { width: 0; min-width: 100%; box-sizing: border-box; padding: 6px 12px 8px; font-size: 12px; line-height: 1.4; color: #6b7078; }
.wb-dark .wb-history-about { color: #9a9ea6; }
.wb-dark .wb-menu-item { color: #e2e3e6 !important; }
.wb-dark .wb-menu-item:hover { background: rgba(255,255,255,0.07); }
.wb-dark .wb-menu-item.wb-on { background: rgba(110,147,255,0.2); }
/* ---- files ---- */
#${ROOT_ID} .wb-title img, #${ROOT_ID} .wb-body img { display: block; max-width: 100%; height: auto; border-radius: 6px; margin: 2px 0; }
.wb-imgcard .wb-card-inner { padding: 6px; }
.wb-imgcard .wb-title img { width: 100%; margin: 0; }
.wb-file { display: inline-flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 8px; background: rgba(15,23,42,0.05); font-size: 0.9em; color: #5b6068; }
.wb-file b { background: #d9453b; color: #fff; font-size: 0.75em; padding: 2px 6px; border-radius: 4px; letter-spacing: 0.04em; }
.wb-dark .wb-file { background: rgba(255,255,255,0.06); color: #a9acb2; }
#${ROOT_ID}.wb-dropping .wb-viewport::after { content: "Drop to add as cards"; position: absolute; inset: 14px; border: 3px dashed #4f7cff;
  border-radius: 18px; display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 600; color: #4f7cff;
  background: rgba(79,124,255,0.06); pointer-events: none; z-index: 8; }
/* ---- formatting bar + block styles ---- */
.wb-fmt { position: absolute; z-index: 40; display: none; }
.wb-fmt.wb-fmt-in { animation: wb-fmt-in 120ms ease-out; }
@keyframes wb-fmt-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.wb-fmt .wb-btn { padding: 6px 8px; font-size: 13px; min-width: 30px; display: flex; align-items: center; justify-content: center; }
.wb-fmt-hl { background: #fff0a0; color: #1f2328; padding: 0 3px; border-radius: 2px; }
.wb-body :is(li, .wb-nline, .wb-nin).wb-li-quote { border-left: 3px solid #c9ccd1; padding-left: 10px; color: #5b6068; font-style: italic; }
.wb-body :is(li, .wb-nline, .wb-nin).wb-li-callout { background: rgba(79,124,255,0.08); border: 1px solid rgba(79,124,255,0.22); border-radius: 8px; padding: 8px 10px; }
.wb-body :is(li, .wb-nline, .wb-nin).wb-li-done { color: #9aa0a8; text-decoration: line-through; }
.wb-nline.wb-li-callout, .wb-nline.wb-li-quote, .wb-nin.wb-li-callout, .wb-nin.wb-li-quote { margin: 4px 0; }
.wb-nline.wb-nbul, .wb-nline.wb-nnum { position: relative; padding-left: 1.3em; }
.wb-nline.wb-nbul::before { content: "•"; position: absolute; left: 0.3em; color: #a8acb3; }
.wb-nnum-n { position: absolute; left: 0; color: #8a8f97; font-variant-numeric: tabular-nums; }
.wb-body li.wb-li-table { list-style: none; }
.wb-body li.wb-li-table::marker { content: ""; }
.wb-body .wb-table-wrap { overflow-x: auto; margin: 6px 0; }
.wb-body table.wb-table { border-collapse: collapse; width: 100%; font-family: inherit !important; font-size: 0.92em; line-height: 1.4; }
.wb-body .wb-table th, .wb-body .wb-table td { font-family: inherit !important; border: 1px solid #e1e3e6; padding: 5px 8px; vertical-align: top; text-align: left; }
.wb-body .wb-table th { font-weight: 650; background: #f6f7f8; }
.wb-body ol { padding-left: 27px; margin: 4px 0 0; }
.wb-body > ol { padding-left: 18px; list-style-position: inside; }
.wb-dark .wb-body :is(li, .wb-nline, .wb-nin).wb-li-quote { border-left-color: #4a4e55; color: #a9acb2; }
.wb-dark .wb-body :is(li, .wb-nline, .wb-nin).wb-li-callout { background: rgba(110,147,255,0.12); border-color: rgba(110,147,255,0.28); }
.wb-dark .wb-body :is(li, .wb-nline, .wb-nin).wb-li-done { color: #6e7178; }
.wb-dark .wb-body .wb-table th, .wb-dark .wb-body .wb-table td { border-color: #3a3c40; }
.wb-dark .wb-body .wb-table th { background: #2c2d30; }
/* Callouts in Roam itself (pages, sidebar, cards being edited) */
.rm-block-main:has(> .rm-block__input .rm-page-ref--tag[data-tag="callout"]),
.rm-block-main:has(> .rm-block-text .rm-page-ref--tag[data-tag="callout"]) {
  background: rgba(79,124,255,0.08); border: 1px solid rgba(79,124,255,0.22); border-radius: 8px; padding: 4px 8px 4px 0; margin: 3px 0; }
.rm-page-ref--tag[data-tag="callout"] { opacity: 0.45; font-size: 0.78em; }
/* ---- light theme: hold our own colors even when Roam (e.g. Roam Studio) is dark ---- */
#${ROOT_ID}:not(.wb-dark) .wb-btn { color: #2b2f35 !important; }
#${ROOT_ID}:not(.wb-dark) .wb-btn.wb-on { color: #2f5be0 !important; }
#${ROOT_ID}:not(.wb-dark) :is(.wb-input, .wb-pal input) { background: #fff !important; color: #1f2328 !important; }
#${ROOT_ID}:not(.wb-dark) .wb-roam, #${ROOT_ID}:not(.wb-dark) .wb-roam :is(.rm-block-text, textarea.rm-block-input) { color: #1f2328 !important; background: transparent !important; caret-color: #1f2328; }
#${ROOT_ID}:not(.wb-dark) .wb-roam :is(.rm-page-ref, .rm-page-ref--link) { color: #3e63dd !important; }
#${ROOT_ID}:not(.wb-dark) .wb-roam .rm-page-ref__brackets { color: #b0b4bb !important; }
#${ROOT_ID}:not(.wb-dark) .wb-roam .rm-bullet__inner { background-color: #9aa0a8 !important; }
#${ROOT_ID}:not(.wb-dark) .wb-roam .rm-block-children { border-left-color: rgba(15,23,42,0.1) !important; }
#${ROOT_ID}:not(.wb-dark) .wb-roam .rm-block-ref { border-bottom-color: #dcc98c !important; color: inherit !important; }
#${ROOT_ID}:not(.wb-dark) .wb-roam :is(.bp3-icon, .rm-caret) { color: #a3a7ae !important; }
#${ROOT_ID}:not(.wb-dark) .wb-roam :is(code, .rm-code-block) { background: #f1f1ef !important; color: #1f2328 !important; }

/* ---- dark theme ---- */
#${ROOT_ID}.wb-dark { background: #1b1b1c; color: #e8e8ea; }
.wb-dark .wb-edge { stroke: #b4b8bf; }
.wb-dark .wb-refline { stroke: #a99bf0; }
.wb-dark .wb-edge.wb-sel, .wb-dark .wb-edge.wb-temp { stroke: #6f93ff; }
.wb-arrowhead { fill: #8f959d; }
.wb-arrowhead-sel { fill: #4f7cff; }
.wb-dark .wb-arrowhead { fill: #b4b8bf; }
.wb-dark .wb-elabel { background: #1b1b1c; color: #a0a4ab; }
.wb-dark .wb-eend { background: #1b1b1c; }
.wb-dark .wb-eend:hover { background: #6f93ff; }
.wb-dark .wb-card { border-color: rgba(255,255,255,0.07); box-shadow: 0 1px 2px rgba(0,0,0,0.35), 0 8px 20px -10px rgba(0,0,0,0.5); }
.wb-dark .wb-card:hover { box-shadow: 0 1px 2px rgba(0,0,0,0.4), 0 12px 28px -10px rgba(0,0,0,0.6); }
.wb-dark .wb-vfar .wb-card, .wb-dark.wb-vfar .wb-card { box-shadow: none; }
.wb-dark .wb-title:empty::before { color: #6e7178; }
.wb-dark .wb-body { color: #c4c6cb; }
.wb-dark .wb-body > ul, .wb-dark .wb-body > ol { border-left-color: #3a3c40; }
.wb-dark .wb-body li::marker { color: #62666d; }
.wb-dark .wb-body pre, .wb-dark code { background: #313134 !important; color: #d6d7da; }
.wb-dark .wb-link { color: #8aa8ff; } .wb-dark :is(.wb-tag, .wb-ref-gone) { color: #9a9ea6; } .wb-dark .wb-ref { border-bottom-color: #8a7a45; }
.wb-dark .wb-chip { background: #343437; color: #b5b7bc; }
.wb-dark mark { background: rgba(250,204,21,0.30) !important; }
#${ROOT_ID}.wb-dark mark.wb-c { background: color-mix(in srgb, var(--wbcd, #c9a227) 48%, transparent) !important; color: inherit !important; }
.wb-dark .wb-missing .wb-title { color: #f08a80; }
.wb-dark .wb-farlabel { color: #ececee; }
.wb-dark .wb-peek { background: #f2f2f3; color: #1f2328; }
.wb-dark .wb-handle { background: #1b1b1c; }
.wb-dark .wb-handle.wb-hot { background: #6f93ff; }
.wb-dark .wb-arrowhead-sel { fill: #6f93ff; }
.wb-dark .wb-pull:hover { background-color: rgba(255,255,255,0.08); }
.wb-dark .wb-pull-ghost { background: #2a2a2c; color: #e4e4e6; box-shadow: 0 8px 28px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.1); }
.wb-dark .wb-card.wb-note { background: #39331f; border-color: rgba(214,180,80,0.45); }
.wb-dark .wb-card.wb-note::after { background: rgba(230,200,110,0.5); }
.wb-dark .wb-pill { background: rgba(38,38,40,0.94); border-color: rgba(255,255,255,0.08); box-shadow: 0 2px 12px rgba(0,0,0,0.4); }
.wb-dark .wb-btn { color: #dcdde0 !important; }
.wb-dark .wb-btn.wb-on { color: #9db4ff !important; }
.wb-dark .wb-btn:hover { background: rgba(255,255,255,0.08); }
.wb-dark .wb-btn.wb-on { background: rgba(79,124,255,0.22); color: #9db4ff; }
.wb-hints-on .wb-hints { display: block; }
.wb-dark .wb-zoom, .wb-dark .wb-hints, .wb-dark .wb-pal-sub, .wb-dark .wb-pal-empty { color: #7d8189; }
.wb-dark .wb-sep { background: rgba(255,255,255,0.12); }
.wb-dark .wb-chrome-show { color: #dcdde0; }
.wb-dark .wb-menu-div { background: rgba(255,255,255,0.08); }
.wb-dark .wb-menu-row { color: #e2e3e6; }
.wb-dark .wb-dot { border-color: rgba(255,255,255,0.18); }
.wb-dot.wb-on { box-shadow: 0 0 0 2px #fff, 0 0 0 3.5px #4f7cff; }
.wb-dark .wb-dot.wb-on { box-shadow: 0 0 0 2px #262628, 0 0 0 3.5px #6f93ff; }
.wb-dark .wb-input { background: #2c2c2f; color: #e8e8ea; border-color: rgba(255,255,255,0.12); }
.wb-dark .wb-marquee { background: rgba(79,124,255,0.14); }
.wb-dark .wb-pal-wrap { background: rgba(0,0,0,0.45); }
.wb-dark .wb-pal { background: #262628; box-shadow: 0 24px 60px -12px rgba(0,0,0,0.7); }
.wb-dark .wb-pal input { background: transparent; color: #e8e8ea; border-bottom-color: rgba(255,255,255,0.08); }
.wb-dark .wb-pal-item.wb-active { background: rgba(79,124,255,0.20); }
.wb-dark .wb-toast { background: #3a3a3d; }
/* Roam's editor inside a card, when Roam itself is in a light theme */
.wb-dark .wb-roam, .wb-dark .wb-roam .rm-block-text, .wb-dark .wb-roam textarea.rm-block-input { color: #e8e8ea !important; background: transparent !important; caret-color: #e8e8ea; }
.wb-dark .wb-roam .rm-page-ref, .wb-dark .wb-roam .rm-page-ref--link { color: #8aa8ff !important; }
.wb-dark .wb-roam .rm-page-ref__brackets { color: #62666d !important; }
.wb-dark .wb-roam .rm-bullet__inner { background-color: #8a8e95 !important; }
.wb-dark .wb-roam .rm-block-children { border-left-color: rgba(255,255,255,0.08) !important; }
.wb-dark .wb-roam .rm-block-ref { border-bottom-color: #8a7a45 !important; color: inherit !important; }
.wb-dark .wb-roam .bp3-icon, .wb-dark .wb-roam .rm-caret { color: #6e7178 !important; }
`;

// ---------------------------------------------------------------- utilities

const api = () => window.roamAlphaAPI;

// ---- theme: "auto" follows Roam's own background; a click on the toggle saves light or dark per device.
const THEME_KEY = "wb-theme";
function roamLooksDark() {
  for (const sel of [ROAM.area, ROAM.main, ".roam-app", "body"]) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
    if (!m || (m.length > 3 && +m[3] === 0)) continue;
    const [r, g, b] = m.map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
  }
  return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
}
function themeIsDark() {
  const t = localStorage.getItem(THEME_KEY);
  return t === "dark" || (t !== "light" && roamLooksDark());
}
const cardPalette = () => (B && B.dark ? CARD_COLORS_DARK : CARD_COLORS);
const sectionPalette = () => (B && B.dark ? SECTION_COLORS_DARK : SECTION_COLORS);
const genUid = () => api().util.generateUID();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Messages and labels are written with a Mac's keys. Elsewhere ⌘ is Ctrl, ⌥ is Alt and ⇧ is Shift.
const onMac = () => /mac|iphone|ipad/i.test(navigator.platform || "");
const KEY_NAMES = [["⌘", "Ctrl"], ["⌥", "Alt"], ["⇧", "Shift"]];
function keyNames(s) {
  if (onMac()) return s;
  return String(s).replace(/⌫/g, "Backspace").replace(/[⌘⌥⇧]+/g, (keys, at, all) => {
    const names = KEY_NAMES.filter(([k]) => keys.includes(k)).map(([, name]) => name).join("+");
    // On its own ("⌥ leaves…"), or already joined ("⌘-drag", "⌘+scroll").
    return names + (/^(?:[\s,.)-]|\+[a-z]|$)/.test(all.slice(at + keys.length)) ? "" : "+");
  });
}
// The key that turns the pointer into a hand. On a Mac, Control with a click is a right-click.
const handKey = (e) => e.metaKey || (e.ctrlKey && !onMac());
const isHandKey = (key) => key === "Meta" || (key === "Control" && !onMac());

function h(tag, cls, attrs) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (attrs) for (const k in attrs) {
    if (k === "text") el.textContent = attrs[k];
    else if (k === "html") el.innerHTML = attrs[k];
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), attrs[k]);
    else el.setAttribute(k, k === "title" ? keyNames(attrs[k]) : attrs[k]);
  }
  return el;
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function plain(s) {
  return String(s || "")
    // Color Highlighter tags (#c:red, #[[c:red]]) are hidden on cards; hide them in titles too.
    .replace(/(^|[^\w&;#/:>"=])#(?:\[\[c:[^\]]+\]\]|c:[\w\-/:]*[\w\-/])[ \t]?/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, a) => a || "Image")
    .replace(/\[([^\]]+)\]\((https?:[^)]*|\(\([\w-]{9}\)\)|\[\[[^()]*\]\])\)/g, "$1")
    .replace(/\(\(([\w-]{9})\)\)/g, (_, u) => refString(u))
    .replace(/#?\[\[|\]\]|\*\*|__|\^\^|~~|`/g, "")
    .replace(/\{\{[^}]*\}\}/g, "")
    .trim();
}

function refString(uid) {
  try {
    const r = api().pull("[:block/string]", [":block/uid", uid]);
    return (r && r[":block/string"]) || "";
  } catch (e) {
    return "";
  }
}

// What a card shows for a block reference: with no text to show, the reference itself.
const refText = (uid) => refString(uid) || `((${uid}))`;

// Colors of the Color Highlighter extension's #c: tags (its CSS variables when present).
// The extension has no pink or purple; those get their own.
const C_EXTRA = { pink: ["#ffc9e3", "#d6337f"], purple: ["#e2d4ff", "#7c4ddb"] };
function cTagVars(name) {
  const n = name.toLowerCase().replace(/[^a-z]/g, "");
  if (!n) return "";
  const [lh, dk] = C_EXTRA[n] || [`var(--cl-lh-${n}, #fff0a0)`, `var(--cl-dk-${n}, #c9a227)`];
  // The extension paints yellow (and every UPPERCASE tag) with the strong shade.
  const strong = name !== name.toLowerCase();
  const bg = strong || n === "yellow" ? dk : lh;
  return `--wbc:${bg};--wbcd:${dk}`;
}

// ---- Links in Roam text. Each function reads from src[i], and gives null if there is none there.

// Code, {{components}} and bare web addresses: nothing inside them is a link. Braces in a
// component may nest.
const COMPONENT = String.raw`\{\{((?:[^{}]|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*|[^}]*)\}\}`;
const ADDRESS = String.raw`https?:\/\/(?:[^\s()[\]{}<>"\x60]|\([^\s()[\]{}<>"\x60]*\))+`;
const OPAQUE_RE = new RegExp("`{3}[^]*?`{3}|`[^`]+`|" + ADDRESS + "|" + COMPONENT, "iy");
const URL_RE = /\(((?:[^()\s]|\([^()\s]*\))+|[^)\s]+)\)/y; // an address may have (a pair) of its own
const NAMED_REF_RE = /\(\(\(([\w-]{9})\)\)\)/y;
const REF_RE = /\(\(([\w-]{9})\)\)/y;
// As Roam has it, less "*", which would break **#tag**. A double underscore starts or ends italics.
const TAG_CHAR = String.raw`(?:[\p{L}\p{Nd}'’\-./:@\\]|_(?!_))`;
const TAG_RE = new RegExp(`#(${TAG_CHAR}+)`, "uy");
// #c:… and #callout style a card's text and don't open anything. A colon or full stop after
// #callout isn't part of it, but "#callout-box" is a tag of its own.
const CALLOUT = `callout(?=[:.]?(?!${TAG_CHAR}))`;
const STYLE_TAG_RE = new RegExp(String.raw`#(c:[\w\-/:]*[\w\-/]|${CALLOUT})`, "uy");
const isStyleTag = (title) => /^c:|^callout$/.test(title);
const matchAt = (re, src, i) => { re.lastIndex = i; return re.exec(src); };
// Whether `s` comes anywhere after i. The answer for the last text is kept: every bracket asks.
let lastIn = {};
function comesLater(src, i, s) {
  if (lastIn.src !== src) lastIn = { src };
  return (lastIn[s] ??= src.lastIndexOf(s)) >= i;
}
// The "]" that closes the "[" at i, counting every bracket. Worked out for the whole text at once.
function closerOf(src, i) {
  if (lastIn.src !== src) lastIn = { src };
  if (!lastIn.closers) {
    lastIn.closers = new Map();
    const open = [];
    for (const m of src.matchAll(/[[\]]/g)) {
      if (m[0] === "[") open.push(m.index);
      else if (open.length) lastIn.closers.set(open.pop(), m.index);
    }
  }
  return lastIn.closers.get(i);
}
const opaqueAt = (src, i) => /[`h{]/i.test(src[i]) && (src[i] !== "{" || comesLater(src, i, "}}")) ? matchAt(OPAQUE_RE, src, i) : null;

// [[Page]], where the title may hold [[other pages]]. As in Roam, single brackets don't count.
function pageAt(src, i) {
  if (!src.startsWith("[[", i) || !comesLater(src, i, "]]")) return null;
  const re = /\[\[|\]\]/g;
  re.lastIndex = i;
  let depth = 0, m;
  do {
    if (!(m = re.exec(src))) return null;
    depth += m[0] === "[[" ? 1 : -1;
  } while (depth);
  const end = re.lastIndex;
  return end > i + 4 ? { kind: "page", title: src.slice(i + 2, end - 2), end } : null;
}

// What a name in brackets points to, from its "(".
function targetAt(src, i) {
  if (src[i] !== "(") return null;
  const page = pageAt(src, i + 1), ref = matchAt(NAMED_REF_RE, src, i);
  if (page && src[page.end] === ")") return { ...page, end: page.end + 1 };
  if (ref) return { kind: "ref", uid: ref[1], end: i + ref[0].length };
  const url = matchAt(URL_RE, src, i);
  return url && { kind: "web", href: safeHref(url[1]), end: i + url[0].length };
}

// [label](target)
function namedAt(src, i) {
  if (src[i] !== "[" || !comesLater(src, i, "](")) return null;
  const end = closerOf(src, i), to = end && targetAt(src, end + 1);
  return to ? { ...to, label: src.slice(i + 1, end) } : null;
}

function linkAt(src, i) {
  const c = src[i];
  if (c === "[") {
    const page = pageAt(src, i), named = !page && namedAt(src, i);
    // As in Roam, brackets with a [[page link]] in them don't name anything.
    const at = named ? named.label.indexOf("[[") : -1;
    return page || (named && named.label && !(at >= 0 && named.label.lastIndexOf("]]") > at + 2) ? named : null);
  }
  if (c === "!") {
    const img = namedAt(src, i + 1);
    return img && img.kind === "web" ? { ...img, kind: "image" } : null;
  }
  if (c === "(") {
    const ref = matchAt(REF_RE, src, i);
    return ref && { kind: "ref", uid: ref[1], end: i + ref[0].length };
  }
  if (c === "#") {
    const page = pageAt(src, i + 1);
    if (page) return { ...page, kind: "tag" };
    // A tag may start anywhere, but the styling ones only after a space or punctuation (e.g. an
    // opening quote: ‘#c:purple).
    const style = matchAt(STYLE_TAG_RE, src, i);
    if (style && i > 0 && /[\w&;#/:<>"=]/.test(src[i - 1])) return null;
    const tag = style || matchAt(TAG_RE, src, i);
    return tag && { kind: "tag", title: tag[1], end: i + tag[0].length };
  }
  return null;
}

// Takes links and images out of the text, so formatting can't reach inside their attributes.
// Link n leaves "\u0001n\u0002"; those two characters are dropped from the text itself.
const unmarked = (s) => s.replace(/[\u0001\u0002]/g, "");
function readLinks(src) {
  const links = [];
  let text = "";
  for (let i = 0; i < src.length; ) {
    const skip = opaqueAt(src, i), link = !skip && linkAt(src, i);
    if (link) text += `\u0001${links.push(link) - 1}\u0002`;
    else text += unmarked(skip ? skip[0] : src[i]);
    i = link ? link.end : i + (skip ? skip[0].length : 1);
  }
  return { text, links };
}

// The address if a card may link to it, else null.
function safeHref(url) {
  try {
    return !/[\s\u0000-\u001f\u007f]/.test(url) && ["http:", "https:", "mailto:"].includes(new URL(url).protocol) ? url : null;
  } catch (e) {
    return null;
  }
}

const attr = (s) => esc(s).replace(/\n/g, "&#10;");
const MAX_NESTED = 20; // links in the labels of links; past this they are shown as typed
// `inLink`: this is the label of a link, which is the one to open. `inRef`: this is a referenced
// block's text, where further references aren't followed.
function linkHtml(l, inLink, inRef, depth) {
  if (l.kind === "image") return /^http/i.test(l.href) ? `<img src="${attr(l.href)}" alt="${attr(l.label)}" loading="lazy" draggable="false">` : esc(l.label || "Image");
  const name = l.title && l.title.replace(/\[\[|\]\]/g, "");
  if (l.kind === "tag") {
    const go = isStyleTag(l.title) ? "" : ` data-page="${attr(l.title)}"`;
    return inLink && go ? esc("#" + name) : `<span class="wb-tag" data-tag="${attr(l.title)}"${go}>${esc("#" + name)}</span>`;
  }
  const gone = l.kind === "ref" && l.label == null && !inRef && !refString(l.uid);
  const text = gone ? refText(l.uid)
    : l.label != null ? inlineMd(l.label, true, inRef, depth + 1)
    : l.kind === "page" ? esc(name)
    : inRef ? "…" : inlineMd(refString(l.uid), inLink, true, depth + 1);
  if (inLink || (l.kind === "web" && !l.href)) return text;
  if (l.kind === "ref") return `<span class="wb-ref${gone ? " wb-ref-gone" : ""}" data-ref="${l.uid}">${text}</span>`;
  return `<span class="wb-link" data-${l.kind === "page" ? "page" : "href"}="${attr(l.kind === "page" ? l.title : l.href)}">${text}</span>`;
}

// Roam markdown → small, safe HTML for card previews.
function md(src) {
  if (!src) return "";
  let s = String(src);
  if (/^`{3}/.test(s.trim())) {
    return `<pre>${esc(s.trim().replace(/^`{3}\w*\n?/, "").replace(/`{3}$/, ""))}</pre>`;
  }
  return inlineMd(s);
}

function inlineMd(src, inLink, inRef, depth = 0) {
  if (depth > MAX_NESTED) return esc(src);
  const { text, links } = readLinks(src);
  let o = esc(text);
  o = o.replace(/\{\{\[\[TODO\]\]\}\}/g, "☐").replace(/\{\{\[\[DONE\]\]\}\}/g, "☑");
  o = o.replace(/\{\{\[\[pdf\]\]:[^}]*\}\}/g, '<span class="wb-file"><b>PDF</b> Open the card (O) to read it</span>');
  if (o.includes("}}")) o = o.replace(new RegExp(COMPONENT, "g"), (_, x) => `<span class="wb-chip">${x.replace(/\(\(([\w-]{9})\)\)/g, (_, u) => esc(unmarked(refText(u)))).replace(/\[\[|\]\]/g, "")}</span>`);
  // Tags carry data-tag and inline styles carry Roam's classes, so CSS written for Roam
  // (e.g. the Color Highlighter extension's "#c:yellow ^^word^^") styles cards the same way.
  o = o.replace(/\*\*(.+?)\*\*/g, '<b class="rm-bold">$1</b>')
    .replace(/__(.+?)__/g, '<em class="rm-italics">$1</em>')
    .replace(/\^\^(.+?)\^\^/g, '<mark class="rm-highlight">$1</mark>')
    .replace(/~~(.+?)~~/g, '<s class="rm-strikethrough">$1</s>')
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\u0001(\d+)\u0002/g, (_, n) => linkHtml(links[n], inLink, inRef, depth));
  // What a color tag styles gets its color as CSS variables (see the mark.wb-c rules).
  // The tag itself is hidden, so the space typed after it goes too (no gap after a quote mark).
  o = o.replace(/(data-tag="c:([^"]+)">[^<]*<\/span>)\s*(<(?:mark|b|em|s)) class="/g, (_, tag, name, open) => `${tag}${open} style="${cTagVars(name)}" class="wb-c${name !== name.toLowerCase() ? " wb-c-strong" : ""} `);
  return o.replace(/\n/g, "<br>");
}

function sortKids(kids) {
  return [...(kids || [])].sort((a, b) => (a[":block/order"] || 0) - (b[":block/order"] || 0));
}

// Block styles shared by previews and the formatting bar:
// "> " quote (Roam's own), #callout tag, {{[[TODO]]}}/{{[[DONE]]}} checkbox, numbered children.
const CALLOUT_RE = new RegExp(String.raw`(^|\s)#${CALLOUT}`, "u");
const CALLOUT_OFF_RE = new RegExp(String.raw`(^|\s+)#${CALLOUT}`, "u"); // with the space before it, to take it out
function blockKind(str) {
  const s = str || "";
  if (/^>\s?/.test(s)) return "quote";
  if (CALLOUT_RE.test(s)) return "callout";
  return "";
}
// Roam {{[[table]]}}: each child is a row; a row's cells run down its first-child chain.
const TABLE_RE = /^\s*\{\{(?:\[\[)?table(?:\]\])?\}\}\s*$/i;
function tableHtml(rows) {
  const trs = sortKids(rows || []).map((r, i) => {
    const cells = [];
    for (let n = r, g = 0; n && g < 40; g++) { cells.push(n); n = sortKids(n[":block/children"] || [])[0]; }
    const t = i === 0 ? "th" : "td";
    return `<tr>${cells.map((c) => `<${t} data-uid="${c[":block/uid"]}">${md(c[":block/string"] || "")}</${t}>`).join("")}</tr>`;
  });
  return `<div class="wb-table-wrap"><table class="wb-table">${trs.join("")}</table></div>`;
}

function bodyHtml(kids, depth = 0, viewType) {
  if (!kids || !kids.length || depth > 6) return "";
  const vt = String(viewType || "").replace(/^:/, "");
  const tag = vt === "numbered" ? "ol" : "ul";
  return (
    `<${tag}${vt === "document" ? ' class="wb-doc"' : ""}>` +
    sortKids(kids)
      .map((k) => {
        const hd = k[":block/heading"];
        let str = k[":block/string"] || "";
        if (TABLE_RE.test(str)) return `<li class="wb-li-table" data-uid="${k[":block/uid"]}">${tableHtml(k[":block/children"])}</li>`;
        const kind = blockKind(str);
        if (kind === "quote") str = str.replace(/^>\s?/, "");
        if (kind === "callout") str = str.replace(CALLOUT_RE, "$1").trim();
        const done = /\{\{\[\[DONE\]\]\}\}/.test(str);
        const t = md(str);
        const inner = hd ? `<span class="wb-hd${hd}">${t}</span>` : t;
        const cls = [kind && "wb-li-" + kind, done && "wb-li-done"].filter(Boolean).join(" ");
        return `<li data-uid="${k[":block/uid"]}"${cls ? ` class="${cls}"` : ""}><span class="wb-pull" title="Drag out to make this line a card"></span>${inner}${bodyHtml(k[":block/children"], depth + 1, k[":children/view-type"])}</li>`;
      })
      .join("") +
    `</${tag}>`
  );
}

// ---------------------------------------------------------------- Roam data

const PULL_TREE =
  "[:block/uid :block/string :node/title :block/heading :block/order :children/view-type {:block/refs [:block/uid :node/title]} {:block/children ...}]";

function pullTree(uid) {
  try {
    return api().pull(PULL_TREE, [":block/uid", uid]);
  } catch (e) {
    return null;
  }
}

function pageOf(uid) {
  const r = api().pull("[:node/title :block/uid {:block/page [:block/uid :node/title]}]", [":block/uid", uid]);
  if (!r) return null;
  if (r[":node/title"] != null) return { uid, title: r[":node/title"] };
  const p = r[":block/page"];
  return p ? { uid: p[":block/uid"], title: p[":node/title"] } : null;
}

function parentInfo(uid) {
  const r = api().q(
    `[:find ?pu ?o :in $ ?u :where [?b :block/uid ?u] [?b :block/order ?o] [?p :block/children ?b] [?p :block/uid ?pu]]`,
    uid
  );
  return r && r[0] ? { parent: r[0][0], order: r[0][1] } : null;
}

function findLayoutBlock(pageUid) {
  const uids = MARKERS.flatMap((marker) => api().q(
    `[:find ?u :in $ ?pu ?m :where [?p :block/uid ?pu] [?p :block/children ?b] [?b :block/string ?m] [?b :block/uid ?u]]`,
    pageUid,
    marker
  ) || []).map((r) => r[0]);
  // A copy of the extension from before the new name can leave a second, empty button.
  const holds = (uid) => {
    const r = api().pull("[:block/props {:block/children [:block/uid]}]", [":block/uid", uid]) || {}, p = r[":block/props"] || {};
    return p[":" + PROP_KEY] != null || p[PROP_KEY] != null || !!(r[":block/children"] || []).length;
  };
  return (uids.length > 1 && uids.find(holds)) || uids[0] || null;
}

function pageUidByTitle(title) {
  const r = api().q(`[:find ?u :in $ ?t :where [?p :node/title ?t] [?p :block/uid ?u]]`, title);
  return r && r[0] ? r[0][0] : null;
}

async function createBlock(parent, order, block) {
  await api().data.block.create({ location: { "parent-uid": parent, order }, block });
}
async function moveBlock(uid, parent, order) {
  await api().data.block.move({ location: { "parent-uid": parent, order }, block: { uid } });
}

// Layout lives in the {{blackboard}} block's props; falls back to a collapsed
// JSON code block child if this Roam build does not round-trip props.
// A number that stands for a text, to know it again without keeping it.
function hashOf(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

// The layouts this window has loaded, saved or written over, as hashes, newest last, by layout block.
// They outlast the board: Roam can undo a save after the board was closed and opened again.
const knownLayouts = new Map();
function layoutsKnown(layoutUid) {
  const had = knownLayouts.get(layoutUid) || [];
  knownLayouts.delete(layoutUid);
  knownLayouts.set(layoutUid, had); // the board used last goes last
  if (knownLayouts.size > 50) knownLayouts.delete(knownLayouts.keys().next().value);
  return had;
}

// Where a board's block keeps its layout: in its props or, failing that, in a code block under it.
const LAYOUT_PULL = "[:block/props {:block/children [:block/uid :block/string]}]";
const inProps = (r) => {
  const p = (r && r[":block/props"]) || {};
  const raw = p[":" + PROP_KEY] ?? p[PROP_KEY];
  return typeof raw === "string" ? raw : null;
};
const jsonChild = (r) => ((r && r[":block/children"]) || []).find((k) => (k[":block/string"] || "").startsWith(FENCE + "json"));
const inChild = (kid) => (kid ? kid[":block/string"].replace(/^`{3}json\s*/, "").replace(/\s*`{3}\s*$/, "") : null);

function makeStore(layoutUid) {
  // S.last is the layout text in Roam that this window knows: read here, or written here and seen
  // to arrive. S.writes are the texts sent since that Roam hasn't shown, oldest first. S.bad is text
  // that couldn't be read, which S.corrupt keeps from being written over.
  const S = { mode: null, childUid: null, last: null, writes: [], had: layoutsKnown(layoutUid) };
  S.note = (raw) => {
    if (raw == null) return;
    const k = hashOf(raw);
    if (S.had.at(-1) !== k) S.had.push(k);
    if (S.had.length > 200) S.had.shift();
  };
  // No layout at all counts too: no window saves that, so it is an undo of the first save.
  S.knows = (raw) => raw == null || S.had.includes(hashOf(raw));
  // True if the block itself is no longer in Roam.
  S.gone = () => {
    try { return !api().pull("[:block/uid]", [":block/uid", layoutUid]); } catch (e) { return false; }
  };
  // The block has been made again, and is empty.
  S.renew = () => { S.mode = S.childUid = S.last = null; S.writes = []; };
  const pullBlock = () => api().pull(LAYOUT_PULL, [":block/uid", layoutUid]);
  const parse = (raw) => {
    try {
      const parsed = JSON.parse(raw);
      S.last = raw;
      S.note(raw);
      return parsed;
    } catch (e) {
      // A layout we can't read must never be saved over: it may still be recoverable.
      S.corrupt = true;
      S.bad = raw;
      console.warn("[blackboard] saved layout is not valid JSON; this board will not be saved", e);
      return null;
    }
  };
  S.read = () => {
    const r = pullBlock();
    const raw = inProps(r);
    if (raw != null) {
      S.mode = "props";
      const parsed = parse(raw);
      if (parsed) return parsed;
    }
    const kid = jsonChild(r);
    if (!kid) return null;
    // Unreadable props are still where this board is kept: they are read first, so a layout saved
    // to the child block would never be seen again.
    if (S.corrupt) return parseLayout(inChild(kid));
    S.mode = "child";
    S.childUid = kid[":block/uid"];
    return parse(inChild(kid));
  };
  // Lets the next write replace the unreadable text. Only for when that text is safe, or gone from Roam.
  S.unlock = () => {
    if (!S.corrupt) return;
    S.corrupt = false;
    S.last = S.bad; // seen, so it isn't taken for another window's
    S.bad = null;
  };
  // The layout text in Roam right now, wherever this board keeps it. If it is a write of ours, that
  // one has arrived, and nothing older counts as ours any more.
  S.peek = () => {
    const r = pullBlock(), props = S.mode === "child" ? null : inProps(r);
    const raw = S.mode === "props" ? props : props ?? inChild(jsonChild(r));
    const i = S.writes.lastIndexOf(raw);
    if (i >= 0) {
      S.last = raw;
      S.writes.splice(0, i + 1);
      if (!S.mode && props != null) S.mode = "props";
    }
    return raw;
  };
  // Waits up to `ms` for Roam to show a write, or a newer one. That takes some milliseconds, and
  // the write's promise may settle before then, or never.
  S.shown = async (json, ms) => {
    for (let t = 0; ; t += 20) {
      S.peek();
      if (!S.writes.includes(json)) return true;
      if (t >= ms) return false;
      await sleep(20);
    }
  };
  const put = async (json) => {
    if (S.mode !== "child") {
      try {
        await api().data.block.update({ block: { uid: layoutUid, props: { [PROP_KEY]: json } } });
        if (await S.shown(json, 200) || S.mode === "props") return;
      } catch (e) {
        // Props work on this board, so only this save failed. A child block wouldn't be read next time.
        if (S.mode === "props") throw e;
        console.warn("[blackboard] props write failed, using child block", e);
      }
    }
    const str = FENCE + "json\n" + json + "\n" + FENCE;
    if (S.childUid) await api().data.block.update({ block: { uid: S.childUid, string: str } });
    else {
      S.childUid = genUid();
      try {
        await createBlock(layoutUid, 0, { uid: S.childUid, string: str });
      } catch (e) {
        S.childUid = null;
        throw e;
      }
      await api().data.block.update({ block: { uid: layoutUid, open: false } }).catch(() => {}); // only tidiness
    }
    S.mode = "child";
    await S.shown(json, 200);
  };
  // Rejects if the layout didn't reach Roam. saveBoard is the only caller: it checks what would be written over.
  S.write = async (layout) => {
    if (S.corrupt) return;
    const json = JSON.stringify(layout);
    S.writes.push(json);
    if (S.writes.length > 10) S.writes.shift();
    await put(json);
  };
  return S;
}

const validLayout = (x) => !!x && [x.cards, x.sections, x.edges].every((a) => Array.isArray(a));

// The layout in `raw`, or null if it isn't one.
function parseLayout(raw) {
  try {
    const x = JSON.parse(raw);
    return validLayout(x) ? x : null;
  } catch (e) {
    return null;
  }
}

// The same, or null too if a card, section or line in it is too broken to draw.
function soundLayout(raw) {
  const x = parseLayout(raw), has = (o) => !!o && !!o.id;
  return x && x.cards.every((c) => has(c) && (c.uid || c.note === true)) && x.sections.every(has) && x.edges.every(has) ? x : null;
}

// ---------------------------------------------------------------- layout history

const HISTORY_KEEP = 20; // layouts per board
const HISTORY_ROOM = 40; // the same while restoring, so that looking around doesn't cost any
const HISTORY_BAD = 5; // unreadable copies per board, on top of those
const HISTORY_EVERY = 10 * 60e3; // the most often a layout is recorded while changes continue
const HISTORY_WAIT = 3000; // storage that hasn't answered by then counts as off

// Earlier layouts of each board, kept on this device. An entry is { id, board, t, why, raw }: `board`
// is the layout block's uid, `raw` the layout text word for word, and `why` one of "auto",
// "other-window", "replaced", "restore", "unreadable". `used`, if set, is when a listed layout was
// recorded again or restored: it ages from then on, without moving in the list. `added` is set on one
// that went to the top, to the time it was new. Nothing here throws. After a failure `ok` is false and
// nothing more is added until the board is opened again.
function makeHistory(backend) {
  const H = { ok: true };
  let tail = Promise.resolve(); // one add at a time, so each sees the one before
  const off = (e) => {
    if (H.ok) console.warn("[blackboard] layout history is off", e);
    H.ok = false;
  };
  const inTime = (p) => {
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("no answer from storage")), HISTORY_WAIT); });
    return Promise.race([p, late]).finally(() => clearTimeout(timer));
  };
  const newestFirst = async (board) => [...(await backend.all(board))].sort((a, b) => b.t - a.t);
  const since = (e) => Math.max(e.t, e.used || 0); // when it began to age
  const added = (e) => e.added ?? e.t;
  // Always later than the others, so a clock set back can't make this the first to be dropped.
  const timeAfter = (old) => Math.max(Date.now(), ...old.map((e) => since(e) + 1));
  // Under a new id: another window may be about to delete the old one, having read it as due.
  const renew = (e, changes) => backend.swap({ ...e, ...changes, id: crypto.randomUUID() }, e.id);
  const isBad = (e) => e.why === "unreadable";
  const put = async (board, raw, why, asNew) => {
    const old = await newestFirst(board), same = old.find((e) => e.raw === raw), now = timeAfter(old);
    if (same) {
      // No second copy. It stays where it is in the list, unless this is another window's layout, or
      // one replaced by it: that is looked for at the top.
      const up = same !== old[0] && (why === "other-window" || why === "replaced");
      if (asNew) await renew(same, up ? { t: now, why, added: added(same) } : { used: now });
      return;
    }
    await backend.put({ id: crypto.randomUUID(), board, t: now, why, raw });
    // An entry is dropped once 20 newer ones have been added since it was added, or since `used`. So a
    // layout that was used again costs no other its place: the list runs a little past 20 instead.
    // Unreadable copies are apart from this: the newest 5 stay.
    const room = why === "restore" ? HISTORY_ROOM : HISTORY_KEEP, good = old.filter((e) => !isBad(e));
    const due = why === "unreadable"
      ? old.filter(isBad).sort((a, b) => since(b) - since(a)).slice(HISTORY_BAD - 1)
      : good.filter((e) => 1 + good.filter((x) => added(x) > since(e)).length >= room);
    try {
      for (const e of due) await backend.del(e.id);
    } catch (e) {
      console.warn("[blackboard] an old layout couldn't be removed from history", e);
    }
  };
  const use = async (entry) => {
    const old = await newestFirst(entry.board), same = old.find((e) => e.raw === entry.raw) || entry;
    await renew(same, { used: timeAfter(old) });
    return { ...entry, used: same.used };
  };
  const release = async (was) => {
    const same = (await newestFirst(was.board)).find((e) => e.raw === was.raw);
    if (same) await renew(same, { used: was.used });
  };
  const inTurn = (work) => {
    const added = tail.then(async () => {
      if (!H.ok) return false;
      try {
        return (await inTime(work())) || true;
      } catch (e) {
        off(e);
        return false;
      }
    });
    tail = added;
    return added;
  };
  // True once the layout is safely kept (or already was). One already listed ages as if it were new,
  // unless `asNew` is false.
  H.add = (board, raw, why, asNew = true) => inTurn(() => put(board, raw, why, asNew));
  // `entry`, from the list, is being restored: it ages as if it were new, and is put back if it was
  // dropped meanwhile. Resolves to what release() needs to undo that, or false.
  H.use = (entry) => inTurn(() => use(entry));
  H.release = (was) => inTurn(() => release(was));
  H.list = async (board) => {
    try {
      return await inTime(newestFirst(board));
    } catch (e) {
      off(e);
      return [];
    }
  };
  return H;
}

function idbBackend() {
  let opening = null;
  const open = () => (opening ??= new Promise((ok, no) => {
    const r = indexedDB.open("workbench", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("layouts", { keyPath: "id" }).createIndex("board", "board");
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const db = r.result;
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { opening = null; db.close(); };
      ok(db);
    };
  }).catch((e) => { opening = null; throw e; }));
  // Settles when the transaction does: a full disk shows up only then.
  const run = async (mode, ask) => {
    const db = await open();
    return new Promise((ok, no) => {
      const tx = db.transaction("layouts", mode);
      const r = ask(tx.objectStore("layouts"));
      tx.oncomplete = () => ok(r.result);
      tx.onabort = () => no(tx.error || new Error("storage gave up"));
    });
  };
  return {
    all: (board) => run("readonly", (s) => s.index("board").getAll(board)),
    put: (entry) => run("readwrite", (s) => s.put(entry)),
    del: (id) => run("readwrite", (s) => s.delete(id)),
    swap: (entry, id) => run("readwrite", (s) => { s.delete(id); return s.put(entry); }), // both or neither
  };
}

const HISTORY_OFF = "Layout history is off on this device";
const RESTORE_BUSY = "The board was busy, so nothing was restored. Try again.";

// Puts an earlier layout on the board as one undoable step, once what it replaces is in history.
// False if nothing was restored.
async function restoreLayout(entry) {
  const board = B, S = B.store, uid = B.layoutUid, next = entry.board === uid ? soundLayout(entry.raw) : null;
  const refuse = (msg) => { if (B === board) toast(msg); return false; };
  if (!next) return false;
  if (B.undoBusy || B.drag || B.present) return refuse(RESTORE_BUSY);
  const hold = holdBoard(board, () => refuse(RESTORE_BUSY)); // until this is done, no undo and no layout from another window
  try {
    exitEdit();
    await B.roamSaved; // a new card left empty is off the board by then
    if (B !== board || hold.late) return false;
    if (S.corrupt) {
      // Undo can't bring this text back, so without a copy it stays where it is.
      if (!(await board.history.add(uid, S.bad, "unreadable"))) return refuse("This board's unreadable layout couldn't be copied to Layout history, so nothing was restored.");
    }
    // The board can change while a copy is being kept, so look again after each one. If a copy
    // can't be kept, undo still has the layout.
    let before, copied = null, was = null;
    for (;;) {
      if (hold.late) return false; // it has said so, and the user may have gone on
      if (B !== board || B.drag || B.editing || B.present) return refuse(RESTORE_BUSY);
      before = startStep();
      if (before === copied) break;
      if (!isStandIn()) await board.history.add(uid, before, "restore", !isTried(board, before));
      const had = await board.history.use(entry); // after the copy, so that one doesn't count as newer
      was ??= had;
      copied = before;
    }
    // Restoring one after another is one run. The layout it began from and the last one restored are
    // kept as if new; one only tried on the way ages as it did before.
    if (!inRun(board, before)) board.run = { from: before, tried: new Set() };
    const { run } = board;
    if (!run.last || run.last.raw !== entry.raw) {
      if (run.last) board.history.release(run.last);
      run.last = was;
    }
    unlockBoard();
    B.layout = next;
    run.tried.add(snap());
    pushUndo(before);
    B.failed = before === snap();
    refreshAllContent();
    renderAll();
    scheduleSave();
    toast(before === snap() ? "Layout restored" : "Layout restored · ⌘Z undoes");
    return true;
  } finally {
    hold.free();
  }
}

const isTried = (board, raw) => !!board.run && board.run.tried.has(raw);
const inRun = (board, raw) => isTried(board, raw) || (!!board.run && board.run.from === raw);

// True if the board shows only the empty layout that stands in for one that can't be read.
const isStandIn = () => !!B.store.corrupt && !B.layout.cards.length && !B.layout.sections.length && !B.layout.edges.length;

// Saving works again from here on, so the warning goes.
function unlockBoard() {
  B.store.unlock();
  if (B.warning) B.warning.remove();
  B.warning = null;
}

// It stays until dismissed. Looking at the history doesn't dismiss it: the board still isn't being saved.
function warnUnreadable() {
  B.warning = toast("This board's saved layout can't be read. Nothing will be saved over it; check the block with the board's button.",
    [["Layout history", () => { warnUnreadable(); openHistory(); }], ["OK", () => {}]], { stay: true });
}

// What the list says about an entry. `ok` is false if it can't be restored.
function historyRow({ t, raw }) {
  const x = soundLayout(raw), n = (list, one) => `${list.length} ${one}${list.length === 1 ? "" : "s"}`;
  return {
    when: new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
    what: x ? [n(x.cards, "card"), n(x.sections, "section"), n(x.edges, "line")].join(" · ") : "Unreadable copy",
    ok: !!x,
  };
}

// The list of this board's earlier layouts, where the ⋯ menu opens. `anchor` is the ⋯ button if the
// list was opened from there: pressing it again closes the list.
async function openHistory(anchor) {
  const board = B, entries = await B.history.list(B.layoutUid);
  if (B !== board || B.present) return;
  closeFontMenu();
  if (!B.history.ok) return toast(HISTORY_OFF);
  const { root } = B.els, menu = h("div", "wb-menu wb-pill wb-history");
  if (entries.length) {
    const list = h("div", "wb-history-list");
    for (const e of entries) {
      const row = historyRow(e), b = h("button", "wb-menu-item wb-plain", { onclick: () => { closeFontMenu(); restoreLayout(e); } });
      b.disabled = !row.ok;
      b.append(h("span", "", { text: row.when }), h("span", "wb-menu-note", { text: row.what }));
      list.append(b);
    }
    menu.append(h("div", "wb-menu-sub", { text: "Layout history" }), list, h("div", "wb-menu-div"),
      h("div", "wb-history-about", { text: "Restores positions, lines, sections and notes. It doesn't bring back block text or deleted blocks." }));
  } else menu.append(h("div", "wb-history-about", { text: "No earlier layouts on this device yet." }));
  root.append(menu);
  // With the interface hidden, only the button that brings it back is there to open under.
  const under = [root.querySelector(".wb-top > .wb-pill:last-child"), root.querySelector(".wb-chrome-show")].find((x) => x.offsetWidth) || root;
  const r = under.getBoundingClientRect(), rr = root.getBoundingClientRect(), at = menu.getBoundingClientRect();
  menu.style.top = r.bottom - at.top + 6 + "px";
  menu.style.left = clamp(r.right - at.width, rr.left + 8, Math.max(rr.left + 8, rr.right - at.width - 8)) - at.left + "px";
  // A docked board clips what runs past it, so on a short one the list scrolls sooner.
  const rows = menu.querySelector(".wb-history-list"), over = r.bottom + 6 + at.height - (rr.bottom - 8);
  if (rows && over > 0) rows.style.maxHeight = Math.max(80, rows.offsetHeight - over) + "px";
  closeOnPressOutside(menu, anchor);
}

// ---------------------------------------------------------------- board state

let B = null; // the open board session
let listeners = [];

function listen(target, type, fn, opts) {
  target.addEventListener(type, fn, opts);
  listeners.push(() => target.removeEventListener(type, fn, opts));
}

const emptyLayout = () => ({ v: 1, cards: [], sections: [], edges: [] });

const cardById = (id) => B.layout.cards.find((c) => c.id === id);
const secById = (id) => B.layout.sections.find((s) => s.id === id);
const objById = (id) => cardById(id) || secById(id);

function cardRect(c) {
  return { x: c.x, y: c.y, w: c.w || CARD_W, h: c.h || B.heights.get(c.id) || 120 };
}
function objRect(id) {
  const c = cardById(id);
  if (c) return cardRect(c);
  const s = secById(id);
  return s ? { x: s.x, y: s.y, w: s.w, h: s.h } : null;
}

const snap = () => JSON.stringify(B.layout);

function pushUndo(before) {
  flushNudge(); // a pending arrow-key nudge goes on the stack first, so steps undo in order
  if (before === snap()) return;
  pushStep({ layout: before, ops: null });
}
function pushStep(step) {
  B.undo.push(step);
  if (B.undo.length > 200) B.undo.shift();
  B.redo = [];
  if (openNote()) B.noteBefore = noteStart(); // leaving the note undoes only what is typed from here on
}

// The layout before a step that will change Roam. A pending nudge, and what has been typed in an
// open note, become steps of their own first: once this step has changed the layout, they can't be
// told apart.
function startStep() {
  flushNudge();
  const c = openNote();
  if (!c) return snap();
  const val = noteText(c), isNew = B.newCards.has(c.id);
  if (isNew && !val.trim()) {
    // A new note with nothing in it yet becomes a step when it is left, above this one.
    const i = B.undo.indexOf(B.noteStep);
    if (i >= 0) {
      B.undo.splice(i, 1);
      for (const s of B.undo.slice(i)) s.layout = withoutCard(s.layout, c.id);
    }
    B.noteLater = c.id;
    return (B.noteBefore = noteStart());
  }
  if (B.noteKept || val !== (c.text || "")) {
    c.text = val;
    if (!isNew || B.noteLater === c.id) pushUndo(B.noteBefore);
  }
  B.newCards.delete(c.id);
  B.noteKept = false;
  B.noteLater = null;
  return (B.noteBefore = snap());
}

// The note being edited, or on its way to that.
function openNote() {
  const c = cardById(B.editing || B.entering);
  return c && c.note ? c : null;
}
function noteText(c) {
  const el = B.cardEls.get(c.id), ta = el && el.querySelector(".wb-note-ta");
  return ta ? ta.value.replace(/\s+$/, "") : c.text || "";
}
// What ⌘Z goes back to for the text typed in the open note, or for all of a note that isn't a step yet.
const noteStart = () => (B.noteLater && B.noteLater === (B.editing || B.entering) ? withoutCard(snap(), B.noteLater) : snap());
function withoutCard(raw, id) {
  const l = JSON.parse(raw);
  l.cards = l.cards.filter((c) => c.id !== id);
  l.edges = l.edges.filter((e) => e.from !== id && e.to !== id);
  return JSON.stringify(l);
}

// A block and everything under it as one string, to tell whether any of it has changed.
// null if the block is gone.
function blockPrint(uid) {
  const print = (b) => [b[":block/string"] || "", b[":block/heading"] || 0, viewType(b[":children/view-type"]), sortKids(b[":block/children"]).map(print)];
  const r = pullTree(uid);
  return r ? JSON.stringify(print(r)) : null;
}

// What undoing `op` would write over, as Roam has it now: all of a block it deletes, the text
// it replaces, or the parent it moves a block out of. null if that can't be read, or if the
// block, or the parent it would go back to, is gone. For a redo that makes a block again: null
// if that block is there already.
function undoTarget(op) {
  const read = (uid) => api().pull("[:block/uid :block/string]", [":block/uid", uid]);
  try {
    if (op.make) return read(op.parent) && !read(op.uid) ? "gone" : null;
    if (op.del) return blockPrint(op.uid);
    if (op.str != null) {
      const r = read(op.uid);
      return r ? r[":block/string"] || "" : null;
    }
    const at = parentInfo(op.uid);
    return at && read(op.parent) ? at.parent : null;
  } catch (e) {
    console.warn("[blackboard] a block couldn't be read for undo", e);
    return null;
  }
}

// A step that changed Roam. Call it once those changes are made: it records how they left
// each block, and undo refuses if that no longer holds. `known` maps a uid to its text when
// Roam hasn't saved that text yet.
function pushRoamUndo(before, ops, known = {}) {
  // A new block is expected as it was written: it may have been written in since.
  const expect = ops && ops.map((op) => (op.made ? JSON.stringify(op.made) : op.str != null && known[op.uid] != null ? known[op.uid] : undoTarget(op)));
  const removed = JSON.parse(before).cards.map((c) => c.id).filter((id) => !cardById(id));
  pushStep({ layout: before, ops, expect, added: changedSince(before), removed });
}

// Ids of the cards added or changed since `before`, and of the sections added.
function changedSince(before) {
  const was = JSON.parse(before), old = new Map([...was.cards, ...was.sections].map((x) => [x.id, JSON.stringify(x)]));
  return [...B.layout.cards.filter((c) => old.get(c.id) !== JSON.stringify(c)), ...B.layout.sections.filter((s) => !old.has(s.id))].map((x) => x.id);
}

// `step` couldn't be undone, or not all of it. The older steps hold layouts from before its cards,
// which would take what is written in them off the board, so those cards now stay through all of them.
// And a card it took off doesn't come back while its block is still inside another card's.
function keepCardsOf(step) {
  for (const s of B.undo) {
    s.keep = new Set([...(s.keep || []), ...step.added]);
    s.drop = new Set([...(s.drop || []), ...step.removed]);
  }
}

// Goes back to `step`'s layout, but for the cards it has to keep: they stay as they are now, with
// their lines, in their sections. `deleted` holds the blocks this undo has just deleted.
function loadStep(step, deleted) {
  const now = B.layout, old = JSON.parse(step.layout), keep = step.keep || new Set(), drop = step.drop || new Set();
  const shown = old.cards.filter((c) => drop.has(c.id) && c.uid && !now.cards.some((n) => n.id === c.id) && old.cards.some((o) => o.uid && o.uid !== c.uid && isInside(c.uid, o.uid)));
  if (shown.length) {
    old.cards = old.cards.filter((c) => !shown.includes(c));
    const there = (id) => old.cards.some((c) => c.id === id) || old.sections.some((x) => x.id === id);
    // Its lines stay as they are now, on the card that took its block.
    old.edges = old.edges.map((e) => (there(e.from) && there(e.to) ? e : now.edges.find((n) => n.id === e.id && there(n.from) && there(n.to)))).filter(Boolean);
  }
  // Not a card whose block another card shows in the older layout.
  const kept = now.cards.filter((c) => keep.has(c.id) && !deleted.has(c.uid) && !old.cards.some((o) => o.id !== c.id && !!c.uid && o.uid === c.uid));
  const homes = kept.map((c) => sectionAt(cardRect(c))), fresh = kept.filter((c) => !old.cards.some((o) => o.id === c.id));
  const has = (list, id) => list.some((x) => x.id === id);
  for (const c of kept) {
    const i = old.cards.findIndex((o) => o.id === c.id);
    i < 0 ? old.cards.push(c) : (old.cards[i] = c); // one or the other: never a note beside the block made from it
  }
  for (const s of new Set(homes)) if (s && keep.has(s.id) && !has(old.sections, s.id)) old.sections.push(s);
  for (const e of now.edges) {
    const mine = has(fresh, e.from) || has(fresh, e.to), ends = has(old.cards, e.from) && has(old.cards, e.to);
    if (mine && ends && !has(old.edges, e.id)) old.edges.push(e);
  }
  B.layout = old;
  kept.forEach((c, i) => {
    const home = homes[i], sec = home && secById(home.id);
    if (!sec || sec === home) return;
    // Its section may have been elsewhere.
    if ((sec.w === home.w && sec.h === home.h) || !centerIn(cardRect(c), sec)) {
      c.x += sec.x - home.x;
      c.y += sec.y - home.y;
    }
    if (!centerIn(cardRect(c), sec)) growSectionsFor([c.id], sec);
  });
}

// True if a block this step would change isn't as the step left it. A block that is gone,
// or couldn't be read when the step was recorded, counts as changed.
function undoBlocked(step) {
  return !!step.ops && step.ops.some((op, i) => {
    const now = undoTarget(op);
    return now == null || now !== step.expect[i];
  });
}

// Changes Roam back, last op first, and stops at the first one Roam doesn't accept, or `ready` turns
// down: a later one may delete what it was meant to save. Returns the ops that went through.
// `again` gets the reverse of each, as it was just before.
async function runUndoOps(ops, ask = (run) => run(), ready = () => true, again = []) {
  const done = [];
  try {
    for (const op of [...ops].reverse()) {
      if (!ready(op)) break;
      const back = reverseOf(op);
      if (op.del) await ask(() => api().data.block.delete({ block: { uid: op.uid } }));
      else if (op.str != null) await ask(() => api().data.block.update({ block: { uid: op.uid, string: op.str } }));
      else await ask(() => moveBlock(op.uid, op.parent, orderFor(op)));
      done.push(op);
      again.push(back);
    }
  } catch (e) {
    console.warn("[blackboard] undo stopped partway", e);
  }
  return done;
}

// Roam counts a move's order before taking the block out, so moving down a parent it is
// already in needs one more to land on the index in `op`.
function orderFor({ uid, parent, order }) {
  const now = parentInfo(uid);
  return now && now.parent === parent && typeof order === "number" && now.order < order ? order + 1 : order;
}

// What does again what undoing `op` is about to take back: { make, uid, parent, order } for a block
// it deletes, { uid, str } for text, { uid, parent, order } for a move.
function reverseOf(op) {
  if (op.del) return { make: wholeBlock(op.uid), uid: op.uid, ...parentInfo(op.uid) };
  if (op.str != null) return { uid: op.uid, str: undoTarget(op) };
  return { uid: op.uid, ...parentInfo(op.uid) };
}

// A block and everything under it, as changeRoam's `create` takes it.
function wholeBlock(uid) {
  // Roam gives props back with ":" before every key.
  const bare = (v) => (Array.isArray(v) ? v.map(bare) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/^:/, ""), bare(x)])) : v);
  const read = (b) => ({
    uid: b[":block/uid"], string: b[":block/string"] || "", heading: b[":block/heading"], type: viewType(b[":children/view-type"]),
    more: {
      ...(b[":block/open"] === false && { open: false }),
      ...(b[":block/text-align"] && { "text-align": b[":block/text-align"] }),
      ...(b[":block/props"] && { props: bare(b[":block/props"]) }),
    },
    kids: sortKids(b[":block/children"]).map(read),
  });
  return read(api().pull("[:block/uid :block/string :block/heading :block/order :block/open :block/text-align :block/props :children/view-type {:block/children ...}]", [":block/uid", uid]));
}

async function undo() {
  // One at a time: an undo that changes Roam is async, and a second one must not overtake it.
  if (mustWait() && !(await myTurn(true))) return;
  flushNudge();
  const u = B.undo.pop();
  if (!u) return toast("Nothing to undo");
  exitEdit();
  const board = B;
  const again = [];
  let done = [], was, older, marks = [], late = false;
  if (u.ops) {
    was = snap();
    older = new Set(B.undo);
    // Each block is looked at again just before it is changed: an answer can take seconds, and the
    // user may write in the next one, or move it, meanwhile.
    let changed = false;
    const seen = [];
    const ready = (op) => {
      changed = undoTarget(op) !== u.expect[u.ops.indexOf(op)] || ((op.del || op.str != null) && cursorUnder(op.uid, seen));
      return !changed;
    };
    const hold = holdBoard(board, () => {
      // It may have gone partway, so until Roam answers this counts as refused.
      if (B === board) {
        marks = B.undo.map((s) => [s, s.keep, s.drop]);
        keepCardsOf(u);
      }
      sayOn(board, `Roam hasn't answered, so that undo didn't finish. Check the page “${board.pageTitle}”.`);
    });
    try {
      await B.roamSaved; // the check below has to see what was just typed
      if (B !== board) return;
      if (undoBlocked(u)) {
        keepCardsOf(u);
        return toast("Those blocks have changed since, so this can't be undone.");
      }
      cursorWatch.add(seen);
      done = await runUndoOps(u.ops, hold.ask, ready, again);
    } finally {
      cursorWatch.delete(seen);
      hold.free();
      late = hold.late;
    }
    if (B !== board) return undoClosed(board, u, was, done, changed, late);
    if (done.length < u.ops.length) {
      B.redo = [];
      return keepCardsOf(u), undoStopped(done, changed);
    }
    B.failed = false;
    // Steps taken meanwhile end the redo. So does a late answer: other steps may have been undone since.
    const ops = again.reverse();
    if (late || B.undo.some((s) => !older.has(s))) B.redo = [];
    else B.redo.push({ layout: snap(), ops, expect: ops.map(undoTarget) });
  } else {
    B.redo.push({ layout: snap(), ops: null });
  }
  for (const [s, keep, drop] of marks) Object.assign(s, { keep, drop });
  if (u.ops && snap() !== was) undoAround(u, was, deletedBy(done), older); // work went on meanwhile
  else loadStep(u, deletedBy(done));
  refreshAllContent();
  renderAll();
  scheduleSave();
  if (late) toast(UNDO_LATE);
}

const UNDO_LATE = "Roam answered after all, and that undo is finished.";

// The board closed while Roam was changing back, so its layout has to follow: whatever of `u` went
// through is taken out of the board as it is now, opened again or not, and that is saved.
function undoClosed(board, u, was, done, changed, late) {
  const uid = board.layoutUid, all = done.length === u.ops.length, from = JSON.parse(was);
  const to = all ? layoutAfter(board, u, was, deletedBy(done)) : withoutBlocks(JSON.parse(was), deletedBy(done));
  if (!all) sayOn(board, stoppedWhy(done, changed));
  else if (late) sayOn(board, UNDO_LATE);
  if (JSON.stringify(to) === was) return;
  const now = ownerOf(board);
  if (now !== B && closed.get(uid) !== now) {
    // Closed with nothing left to save, so Roam has the latest: another window or session may have saved since.
    const raw = now.store.peek(), latest = parseLayout(raw);
    if (!latest) return;
    now.store.last = raw;
    now.layout = latest;
    now.conflict = false;
  }
  applyChange(now.layout, from, to);
  if (now !== B) {
    saveBoard(now);
    keepClosed(now);
    return;
  }
  for (const s of B.undo) changeStep(s, from, to);
  B.redo = [];
  refreshAllContent();
  renderAll();
  scheduleSave();
}

// What undoing `u` makes of the layout `was` on `board`, which may have closed. The board stays as it is.
function layoutAfter(board, u, was, deleted) {
  const open = B, live = board.layout;
  B = board; // loadStep works on the open board
  try {
    B.layout = JSON.parse(was);
    loadStep(u, deleted);
    return B.layout;
  } finally {
    board.layout = live;
    B = open;
  }
}

function withoutBlocks(l, uids) {
  const gone = new Set(l.cards.filter((c) => uids.has(c.uid)).map((c) => c.id));
  l.cards = l.cards.filter((c) => !gone.has(c.id));
  l.edges = l.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to));
  return l;
}

function changeStep(step, from, to) {
  const l = JSON.parse(step.layout);
  applyChange(l, from, to);
  step.layout = JSON.stringify(l);
}

// Undoes `u` on a board that has changed since, from `was`: only what that undo changes, here and in
// the steps taken since, so that no newer work goes with it.
function undoAround(u, was, deleted, older) {
  const from = JSON.parse(was), to = layoutAfter(B, u, was, deleted);
  applyChange(B.layout, from, to);
  for (const s of B.undo) if (!older.has(s)) changeStep(s, from, to);
}

// Makes in layout `l` the changes that lead from one layout to another. What `l` has changed itself stays.
function applyChange(l, from, to) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const k of ["cards", "sections", "edges"]) {
    const was = new Map(from[k].map((x) => [x.id, x])), will = new Set(to[k].map((x) => x.id));
    l[k] = l[k].filter((x) => !was.has(x.id) || will.has(x.id));
    for (const x of to[k]) {
      const old = was.get(x.id), now = l[k].find((o) => o.id === x.id);
      if (!old && !now) l[k].push(JSON.parse(JSON.stringify(x)));
      if (!old || !now) continue;
      for (const p of new Set([...Object.keys(old), ...Object.keys(x)])) {
        if (same(old[p], x[p]) || !same(now[p], old[p])) continue;
        if (p in x) now[p] = x[p];
        else delete now[p];
      }
    }
  }
  const ids = new Set([...l.cards, ...l.sections].map((x) => x.id));
  l.edges = l.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
}

const deletedBy = (ops) => new Set(ops.filter((op) => op.del).map((op) => op.uid));

// Only the `done` part of an undo went through: Roam refused the rest, or a block had `changed`. The
// board stays as it is, except for cards whose block that part deleted, and shows what Roam now has.
function undoStopped(done, changed) {
  const deleted = deletedBy(done);
  const gone = new Set(B.layout.cards.filter((c) => deleted.has(c.uid)).map((c) => c.id));
  if (gone.size) {
    withoutBlocks(B.layout, deleted);
    for (const s of B.undo) for (const id of gone) s.layout = withoutCard(s.layout, id); // steps taken meanwhile have them
    scheduleSave();
  }
  refreshAllContent();
  renderAll();
  toast(stoppedWhy(done, changed), [], { ms: 9000 });
}

const stoppedWhy = (done, changed) => (!changed ? "Roam didn't accept that undo. Check the cards it touched."
  : done.length ? "Some of those blocks have changed since, so only part of that was undone. Check the cards it touched."
  : "Those blocks have changed since, so this can't be undone.");

async function redo() {
  if (mustWait() && !(await myTurn(true))) return;
  flushNudge(); // this, or a note that was open, may be new work, and then nothing is left to redo
  exitEdit();
  const board = B, rest = B.redo, r = rest.pop(), left = rest.length;
  if (!r) return toast("Nothing to redo");
  const show = () => {
    refreshAllContent();
    renderAll();
    scheduleSave();
  };
  if (!r.ops) {
    B.undo.push({ layout: snap(), ops: null });
    B.layout = JSON.parse(r.layout);
    return show();
  }
  const was = snap(), untouched = () => B.redo === rest && rest.length === left;
  const done = await changeRoam((job) => redoOps(job, r, board), (ops) => {
    const before = startStep(), clean = untouched();
    if (snap() === was) B.layout = JSON.parse(r.layout);
    else applyChange(B.layout, JSON.parse(was), JSON.parse(r.layout)); // work went on meanwhile
    pushRoamUndo(before, ops);
    if (clean) B.redo = rest;
    show();
  });
  if (!done && B === board && untouched()) rest.push(r); // nothing was changed, so it can be tried again
}

// The part of a redo that changes Roam. Each block has to be as the undo left it.
async function redoOps(job, r, board) {
  await board.roamSaved; // the check has to see what was just typed
  if (B !== board) return;
  const check = (op, i) => {
    const now = undoTarget(op);
    if (now == null || now !== r.expect[i] || (op.str != null && cursorUnder(op.uid, []))) job.stop("Those blocks have changed since");
  };
  // Never past the end: the parent may have fewer blocks by now.
  const within = (parent, order) => Math.min(order, (api().pull("[{:block/children [:block/uid]}]", [":block/uid", parent])?.[":block/children"] || []).length);
  r.ops.forEach(check);
  for (const [i, op] of r.ops.entries()) {
    check(op, i);
    if (op.make) await job.create(op.parent, within(op.parent, op.order), op.make);
    else if (op.str != null) await job.write(op.uid, op.str);
    else await job.move(op.uid, parentInfo(op.uid), op.parent, within(op.parent, orderFor(op)));
  }
}

// ---- verbs that change Roam

const BUSY = "The board was busy, so nothing was changed. Try again.";
const TYPED_WAIT = 170; // by then Roam has saved what was typed before the cursor left

// For the open board, or if it has closed, for the page.
const sayOn = (board, msg) => (B === board ? toast(msg, [], { ms: 9000 }) : notice(msg));

// Holds the board while Roam is being changed: ⌘Z, other verbs and other windows' layouts wait.
// Each write goes through `ask`. Roam may never answer one, so after 5 seconds the board is let go
// and `over` says so. If the answer still comes, the rest waits until the board is free and holds it again.
function holdBoard(board, over) {
  const hold = { late: false };
  let timer = 0, out = false;
  const start = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      out = hold.late = true;
      if (board.undoBusy === hold) board.undoBusy = false;
      over();
    }, SAVE_WAIT);
  };
  hold.ask = async (run) => {
    start();
    try {
      return await run();
    } finally {
      clearTimeout(timer);
      if (out && (await boardFree(board))) board.undoBusy = hold;
      out = false;
      start();
    }
  };
  hold.free = () => {
    clearTimeout(timer);
    if (board.undoBusy === hold) board.undoBusy = false;
  };
  board.undoBusy = hold;
  board.failed = true; // until it is done
  start();
  return hold;
}

// For writes that don't hold the board: `over` is called, once, if Roam goes 5 seconds without
// answering any of them. `ask` waits for the answer all the same.
function watchWrites(over) {
  const w = { late: false };
  let timer = 0, waiting = 0;
  const start = () => {
    clearTimeout(timer);
    if (waiting && !w.late) timer = setTimeout(() => { w.late = true; over(); }, SAVE_WAIT);
  };
  w.ask = async (run) => {
    waiting++;
    start();
    try {
      return await run();
    } finally {
      waiting--;
      start();
    }
  };
  return w;
}

// Verbs asked for while another is under way run after it, in order. Each begins with
//   if (mustWait() && !(await myTurn())) return;
// and looks at the board only then. False if the board has closed, or is still busy after 5 seconds.
//
// ⌘Z and ⇧⌘Z (`press`) wait in the same line, three at most. One is dropped if what it was pressed
// after came to nothing (B.failed): it would undo an older step that nobody meant.
const mustWait = () => !!B.undoBusy || !!(B.turns && B.turns.length);
async function myTurn(press) {
  const board = B, me = { press }, turns = (board.turns ||= []);
  const until = Date.now() + SAVE_WAIT + 200; // past the limit of the write it waits for, whose message comes first
  if (press && turns.filter((t) => t.press).length >= 3) return false;
  turns.push(me);
  if (!press) renderAll(); // a dragged card may have to go back
  try {
    while (B === board && (board.undoBusy || turns[0] !== me)) {
      if (me.dropped) return false;
      if (Date.now() >= until) {
        for (const t of turns.slice(turns.indexOf(me) + 1)) {
          if (!t.press) break;
          t.dropped = true;
        }
        return toast(BUSY), false;
      }
      await sleep(25);
    }
    if (B !== board || me.dropped) return false;
    if (press) return !board.failed && !B.present && !B.drag && !B.editing && !B.entering;
    board.failed = true; // until it is done
    return true;
  } finally {
    turns.splice(turns.indexOf(me), 1);
  }
}

// Runs a verb that changes Roam: `write` makes the changes, then `place` puts the result on the board
// as one undo step. If Roam refuses a change, or the board closes before the last is made, those
// already made are taken back, and a message says so. If Roam doesn't answer, a message says that,
// and a late answer still finishes the verb or takes it back.
// "done" if all of it was done, "late" if only after that message, or false.
//
// `write` gets { page, create, move, write, stop }, and `place` the ops that undo what they did:
//   { del: true, uid, made, was }     a new block. `made` is as much of it as has been written, as blockPrint
//                                     has it; `was` the same without the last write, which may have failed
//   { uid, parent, order, to, done }  a move, and the parent it went to
//   { uid, str, to }                  the text a block had, and what it was given
async function changeRoam(write, place) {
  const board = B, ops = [];
  const hold = holdBoard(board, () => sayOn(board, `Roam hasn't answered, so that change didn't finish. Check the page “${board.pageTitle}”.`));
  const still = () => { if (B !== board) throw new Error("the board closed"); };
  const make = async (op, parent, order, { string, heading, type = "bullet", kids = [], more }, uid, add) => {
    const print = [string, heading || 0, "bullet", []];
    const change = async (note, run) => {
      op.was = JSON.stringify(op.made);
      note();
      await hold.ask(run);
      still();
    };
    await change(() => add(print), () => createBlock(parent, order, { uid, string, ...(heading && { heading }), ...more }));
    if (type !== "bullet") await change(() => { print[2] = type; }, () => api().data.block.update({ block: { uid, "children-view-type": type } }));
    for (let i = 0; i < kids.length; i++) await make(op, uid, i, kids[i], kids[i].uid || genUid(), (p) => print[3].push(p));
  };
  const job = {
    page: board.pageUid,
    // Makes a block { string, heading, type, kids }, and returns its uid. For a redo also `uid`, the one
    // it had, and `more`, what else Roam's create takes.
    async create(parent, order, block) {
      const op = { del: true, uid: block.uid || genUid(), made: null, was: "null" };
      ops.push(op);
      await make(op, parent, order, block, op.uid, (print) => { op.made = print; });
      return op.uid;
    },
    // `from` is where the block was. Ops are undone last one first, so `first` makes this the last to go back.
    async move(uid, from, to, order, first) {
      const op = { uid, parent: from.parent, order: from.order, to, done: false };
      first ? ops.unshift(op) : ops.push(op);
      await hold.ask(() => moveBlock(uid, to, order));
      op.done = true;
      still();
    },
    async write(uid, string) {
      ops.push({ uid, str: undoTarget({ uid, str: "" }), to: string });
      await hold.ask(() => api().data.block.update({ block: { uid, string } }));
      still();
    },
    stop(why) { throw Object.assign(new Error(why), { why }); },
  };
  try {
    let made;
    try {
      made = await write(job);
      still();
    } catch (e) {
      if (!e.why) console.warn("[blackboard] a change was stopped partway", e);
      const all = await takeBack(ops, hold.ask), open = B === board;
      const what = open ? e.why || "Roam didn't accept that" : "The board closed before that was finished";
      const end = !all ? `, and part of it couldn't be taken back. Check the page “${board.pageTitle}”.` : open ? ", so nothing was changed." : ", so it was taken back.";
      if (open) {
        refreshAllContent();
        renderAll();
      }
      sayOn(board, what + end);
      return false;
    }
    const top = B.undo.at(-1);
    place(ops, made);
    B.failed = B.undo.at(-1) === top;
    if (hold.late) toast("Roam answered after all, and that change is finished. ⌘Z undoes it.");
    return hold.late ? "late" : "done";
  } finally {
    hold.free();
  }
}

// Takes back the part of a verb that was done. This deletes blocks, so each one has to read exactly as
// it was written, and the cursor must not have been in it since this began: when in doubt it stays.
// Roam may do what it reports as failed, so only what the page shows counts. False if something was left.
async function takeBack(ops, ask) {
  if (!ops.length) return true;
  const isGone = (uid) => !api().pull("[:block/uid]", [":block/uid", uid]);
  // A move inside one parent shows only in the order.
  const isBack = (op) => {
    if (op.str != null) return undoTarget(op) === op.str;
    const at = parentInfo(op.uid);
    return !!at && at.parent === op.parent && (op.to !== op.parent || at.order === op.order);
  };
  const at = document.activeElement, seen = isTextField(at) ? [blockUidOf(at)] : [];
  cursorWatch.add(seen);
  try {
    await sleep(TYPED_WAIT);
    let all = true;
    for (const op of [...ops].reverse()) {
      const undone = () => (op.del ? isGone(op.uid) : isBack(op));
      try {
        if (undone()) continue; // never made, or gone again
        const now = undoTarget(op);
        const same = op.del
          ? (now === JSON.stringify(op.made) || now === op.was) && !cursorUnder(op.uid, seen)
          : now === op.to && !(op.str != null && cursorUnder(op.uid, seen));
        if (same) await runUndoOps([op], ask);
        if (same && undone()) continue;
      } catch (e) {
        console.warn("[blackboard] a change couldn't be checked, so it stays", e);
      }
      all = false;
      if (!op.del) break; // the next block's place counts on this one being back
    }
    return all;
  } finally {
    cursorWatch.delete(seen);
  }
}

const cursorWatch = new Set(); // for each take-back under way, the blocks the cursor has been in since it began

// Is the cursor in this block, or in one under it, or was it in one of `seen`? Roam may not have
// saved what is typed there.
function cursorUnder(uid, seen) {
  const at = document.activeElement;
  return [...seen, isTextField(at) && blockUidOf(at)].some((on) => !!on && (on === uid || isInside(on, uid)));
}

// Waits for an undo or a verb under way, so that neither one's layout replaces the other's.
// False if the board has closed.
async function boardFree(board) {
  while (B === board && board.undoBusy) await sleep(25);
  return B === board;
}

// B.dirty: the board has changes that aren't in Roam yet.
function scheduleSave() {
  clearTimeout(B.saveTimer);
  const board = B;
  B.dirty = true;
  if (B.undone && snap() !== B.undone.shown) endUndone(B); // work goes on from here
  B.saveTimer = setTimeout(() => saveBoard(board), 450);
}

// Saves under way, by layout block. A board closed and opened again goes through the same queue.
const saving = new Map(); // layoutUid -> { board, done }

// Boards that were closed with work Roam hasn't shown, by layout block. Opening one again carries
// on from here, not from the older layout Roam has.
const closed = new Map(); // layoutUid -> board
const NOT_KEPT = "The last changes to this board weren't saved.";
async function keepClosed(board) {
  const uid = board.layoutUid;
  closed.set(uid, board);
  while (saving.has(uid)) await saving.get(uid).done;
  if (closed.get(uid) !== board) return; // saved, or opened again
  if (!board.dirty) forgetClosed(board);
  else if (!board.notice) board.notice = notice(NOT_KEPT);
}
function forgetClosed(board) {
  if (closed.get(board.layoutUid) === board) closed.delete(board.layoutUid);
  if (board.layoutWatch) board.layoutWatch();
}

const SAVE_WAIT = 5000; // a write Roam hasn't shown by then is reported, and no longer waited for
const SAVE_WAIT_AGAIN = 1000; // the same, once a write has already failed

// Every save goes through here. It never writes over a layout this window hasn't seen unless a copy
// is in history or the user has said to. Saves of one board run one after another. `leaving` is for
// pagehide, where nothing can be waited for: the write goes out before this returns.
function saveBoard(board, { leaving = false } = {}) {
  const uid = board.layoutUid;
  const failed = (e) => {
    console.error("[blackboard] save failed", e);
    notSaved(board);
  };
  board.dirty = true; // until the write goes out
  if (board.run && !inRun(board, JSON.stringify(board.layout))) board.run = null; // work has begun on what was restored
  const job = { board }, before = saving.has(uid) ? saving.get(uid).done : Promise.resolve();
  job.done = (leaving ? Promise.all([saveLeaving(board), before]) : before.then(() => saveInTurn(board)))
    .catch(failed)
    .then(() => { if (saving.get(uid) === job) saving.delete(uid); });
  saving.set(uid, job);
  return job.done;
}

// Who has this board's layout now: a write can outlast the session that sent it.
function ownerOf(board) {
  const uid = board.layoutUid;
  return B && B.layoutUid === uid ? B : closed.get(uid) || board;
}

// The next change tries again, and so does closing. keepClosed speaks up if the board is gone.
function notSaved(board) {
  const now = ownerOf(board);
  now.dirty = true;
  if (now === B && !now.failing) toast("This board isn't saving. Your changes are still on screen.", [], { ms: 9000 });
  now.failing = true;
}

function saved(board) {
  board.failing = false;
  if (board.dirty) return; // changed since, with a save of its own to come
  if (board.notice) board.notice.remove();
  board.notice = null;
  if (B !== board) forgetClosed(board);
}

async function saveInTurn(board) {
  const S = board.store;
  let copied = null, triedAuto = false, undone = false;
  // The board and Roam can both change while a copy is being kept, so look again after each one.
  for (;;) {
    if (S.corrupt) return;
    if (S.gone()) return layoutGone(board);
    if (board.conflict) {
      // Another lasting message may have taken the question's place.
      if (B === board && board.asked && !board.asked.isConnected) askWhichLayout(board);
      return;
    }
    const stored = S.peek();
    if (alreadySaved(board, stored)) break;
    if (isTheirs(board, stored)) {
      if (stored === copied) { await writeLayout(board); break; }
      undone = S.knows(stored);
      if (await board.history.add(board.layoutUid, stored, whyTheirs(stored))) copied = stored;
      else if (S.peek() === stored && isTheirs(board, stored)) return askWhichLayout(board);
    } else {
      if (triedAuto || !autoDue(board)) { await writeLayout(board); break; }
      triedAuto = true;
      await recordAuto(board);
    }
  }
  if (copied != null && B === board)
    toast(undone ? "Roam's undo changed this board. Your changes since were kept, and that version is in Layout history."
      : "This board was also changed in another window. That version is in Layout history.");
}

async function saveLeaving(board) {
  if (board.store.corrupt || board.conflict) return;
  if (board.store.gone()) return keepCopy(board);
  const stored = board.store.peek();
  if (alreadySaved(board, stored)) return;
  if (isTheirs(board, stored)) {
    // A copy may not be stored in time. That is worth risking for the last half second of the open
    // board, not for a closed one, whose work can be far older than theirs.
    if (B !== board || !board.history.ok) return;
    board.history.add(board.layoutUid, stored, whyTheirs(stored));
  } else if (autoDue(board)) recordAuto(board);
  await writeLayout(board);
}

const whyTheirs = (stored) => (soundLayout(stored) ? "other-window" : "unreadable");
const isTheirs = (board, stored) => stored != null && stored !== board.store.last;
const autoDue = (board) => board.store.last != null && (board.histAt == null || Date.now() - board.histAt > HISTORY_EVERY);

function alreadySaved(board, stored) {
  if (stored !== JSON.stringify(board.layout)) return false;
  if (board.store.writes.length) return false; // a write still on its way would replace it
  board.store.last = stored;
  board.dirty = false;
  saved(board);
  return true;
}

async function recordAuto(board) {
  if (await board.history.add(board.layoutUid, board.store.last, "auto", !isTried(board, board.store.last))) board.histAt = Date.now();
}

async function writeLayout(board) {
  const S = board.store, json = JSON.stringify(board.layout);
  let late = false;
  S.note(S.peek()); // Roam's undo would bring this back
  S.note(json);
  board.dirty = false; // now, not after: changes made during the write need a save of their own
  const sent = S.write(board.layout).then(() => {
    // Landed after we stopped waiting, or on top of newer work: compare it with the board as it is now.
    if (S.peek() !== json || (!late && S.last === json)) return;
    const now = ownerOf(board);
    now.store.last = json;
    saveBoard(now);
    if (now !== B) keepClosed(now);
  });
  sent.catch(() => {}); // if it fails after we stopped waiting, that has been reported
  const seen = S.shown(json, board.failing ? SAVE_WAIT_AGAIN : SAVE_WAIT).then((ok) => {
    if (ok) return;
    late = true;
    throw new Error("Roam hasn't shown the write");
  });
  await Promise.race([sent, seen]);
  saved(board);
}

// Another window saved this board and its layout can't be copied to history, so the user
// picks. Saves wait until then; if the board closes first, the stored layout stays.
function askWhichLayout(board) {
  board.conflict = true;
  if (B !== board) return console.warn("[blackboard] board not saved: it was also changed in another window, and layout history is off");
  board.asked = toast("This board was also changed in another window.", [["Keep mine", () => keepMine(board)], ["Use theirs", () => useTheirs(board)]], { stay: true });
}

function keepMine(board) {
  board.conflict = false;
  board.store.last = board.store.peek(); // seen, and given up
  return saveBoard(board);
}

function useTheirs(board) {
  const raw = board.store.peek(), next = parseLayout(raw);
  if (!next) {
    askWhichLayout(board);
    return toast("That version can't be read.");
  }
  exitEdit();
  takeLayout(raw, next);
  clearTimeout(board.saveTimer);
  board.dirty = board.conflict = false;
}

// Shows a layout another window saved in place of this one's.
function takeLayout(raw, next) {
  flushNudge();
  B.store.last = raw;
  B.store.note(raw);
  B.store.writes = [];
  B.layout = next;
  B.taken = snap();
  B.undo = []; B.redo = [];
  refreshAllContent();
  renderAll();
}

// ---- ⌘Z in Roam

// Roam's undo covers what an extension writes, so ⌘Z in Roam, or in a card with no typing left to undo,
// takes back the board's last save. The board follows, and offers the layout it had. It never writes
// that back by itself: Roam would undo that too, and ⌘Z could get no further.
//
// B.undone, during a run of such undos: { raw, shown, note }, the layout from before the first of them,
// the one on the board since, and the message with the button. B.gone: the board's own block isn't in Roam.
function startUndone(board) {
  if (board.undone) return;
  const raw = JSON.stringify(board.layout);
  board.undone = { raw, shown: raw, note: null };
  if (!board.layout.cards.length && !board.layout.sections.length) return;
  // One copy for the whole run, however lately another was recorded.
  board.history.add(board.layoutUid, raw, "replaced").then((ok) => { if (ok) board.histAt = Date.now(); });
}

function endUndone(board) {
  if (board.undone && board.undone.note) board.undone.note.remove();
  board.undone = null;
}

function showUndone(board) {
  const { undone } = board;
  undone.shown = snap();
  if (undone.note) undone.note.remove();
  if (undone.shown !== undone.raw) undone.note = toast("Roam's undo changed this board.", [["Put it back", () => putBack(board)], ["OK", () => {}]], { stay: true });
  else {
    endUndone(board); // Roam's redo went all the way
    toast("Roam put this board back.");
  }
}

// The board's block isn't in Roam: its making was undone, or it was deleted. The layout stays on screen.
function layoutGone(board) {
  if (B !== board || board.gone) return;
  startUndone(board);
  board.gone = askGone(board);
}
const askGone = (board) => toast("The block with this board's button is gone from the page, so this board isn't being saved.",
  [["Put it back", () => putBack(board)], ["OK", () => {}]], { stay: true }) || true;

async function putBack(board) {
  if (B !== board) return;
  const S = board.store, raw = board.undone && board.undone.raw;
  const again = (msg) => {
    if (board.gone) board.gone = askGone(board);
    else if (board.undone) showUndone(board);
    toast(msg);
  };
  if (B.undoBusy || B.drag || B.present) return again(BUSY);
  exitEdit();
  if (S.gone()) {
    try {
      await createBlock(board.pageUid, 0, { uid: board.layoutUid, string: BOARD_MARKER });
    } catch (e) {
      console.warn("[blackboard] the board's block couldn't be made again", e);
      return B === board && again("Roam didn't accept that, so nothing was changed.");
    }
    if (B !== board) return;
    S.renew();
    board.conflict = false; // the other layout went with the block
  }
  blockBack(board);
  const before = startStep();
  endUndone(board);
  if (raw) B.layout = JSON.parse(raw);
  pushUndo(before);
  refreshAllContent();
  renderAll();
  scheduleSave();
}
function blockBack(board) {
  if (board.gone && board.gone.remove) board.gone.remove();
  board.gone = null;
}

// For closing: the board on screen may be in Roam no longer, and not have shown that yet.
function keepUndone() {
  const S = B.store;
  if (S.corrupt || (!S.last && !B.dirty && !B.undone)) return;
  if (S.gone()) {
    if (B.undone) B.layout = JSON.parse(B.undone.raw);
    B.dirty = true; // opening the board again brings it back
    keepCopy(B); // and if it isn't opened, or not in this window
  } else if (!B.dirty && S.mode === "props") {
    const raw = S.peek();
    if (raw !== S.last && S.knows(raw)) startUndone(B);
  }
}

function keepCopy(board) {
  if (board.layout.cards.length || board.layout.sections.length) board.history.add(board.layoutUid, JSON.stringify(board.layout), "replaced");
}

// Another window or device saved this board: take its layout, unless we have unsaved work.
function watchLayout() {
  const board = B, S = B.store, uid = B.layoutUid, eid = `[:block/uid "${uid}"]`;
  const seen = "[:block/uid :block/props]"; // the uid shows when a block with no props is gone
  const inUse = () => B.nudge || B.drag || B.editing || B.present || B.undoBusy;
  const busy = () => B !== board || B.dirty || inUse();
  const fn = () => {
    // Looks at every change, so a write of ours is seen to arrive even if another window's follows at
    // once, or we had given up on it. A board closed unsaved keeps watching until its work arrives.
    const now = S.peek();
    if (board.dirty) alreadySaved(board, now);
    clearTimeout(fn.t);
    fn.t = setTimeout(async () => {
      // A change that arrives during our own save, or an undo, waits for it.
      if (B === board && (saving.has(uid) || board.undoBusy)) return fn();
      if (B === board && S.corrupt) return takeRepaired();
      if (B !== board) return;
      if (S.gone()) {
        layoutGone(board);
        fn.t = setTimeout(fn, 2000); // the watch may not see the block come back
        return;
      }
      const wasGone = board.gone;
      if (wasGone) {
        blockBack(board);
        if (B.dirty) return saveBoard(board);
      }
      if (S.mode !== "props") return;
      const raw = S.peek(), ours = S.knows(raw);
      if (raw === S.last) return wasGone && board.undone && showUndone(board);
      const next = raw == null ? emptyLayout() : parseLayout(raw);
      if (!next) return;
      if (ours && !B.dirty) {
        if (inUse()) return fn(); // nothing else would look again
        startUndone(board);
        takeLayout(raw, next);
        return showUndone(board);
      }
      if (busy()) return;
      // Only a layout made here is worth a copy: one taken from the other window would fill the
      // history while this one sits idle.
      // But cards never give way to an empty board without one.
      if (snap() !== B.taken || (B.layout.cards.length && !next.cards.length)) await B.history.add(uid, snap(), "replaced");
      if (B === board && board.undoBusy) return fn(); // it may end without a save
      // Work started meanwhile isn't thrown away: saving it will find their layout.
      if (busy() || S.peek() !== raw) return;
      endUndone(board);
      takeLayout(raw, next);
      toast("Board updated from another window");
    }, 250);
  };
  // This board's unreadable layout may have been repaired in the other window. Nothing done here since
  // can be saved, so the repair wins, with a copy of this window's work in history first. If that copy
  // can't be kept both stay as they are. No save will look again later, so this has to.
  const takeRepaired = async () => {
    const raw = S.mode === "props" ? S.peek() : null, next = raw && parseLayout(raw);
    if (!next) return;
    if (inUse()) return fn();
    const mine = snap();
    if (!isStandIn() && !(await B.history.add(uid, mine, "replaced")) && board.dirty) return;
    if (B !== board) return;
    if (inUse() || snap() !== mine || S.peek() !== raw) return fn();
    clearTimeout(B.saveTimer);
    unlockBoard();
    takeLayout(raw, next);
    B.dirty = false;
    toast("Board updated from another window");
  };
  try {
    api().data.addPullWatch(seen, eid, fn);
    B.layoutWatch = () => { clearTimeout(fn.t); try { api().data.removePullWatch(seen, eid, fn); } catch (e) {} };
  } catch (e) {
    console.warn("[blackboard] layout watch failed", e);
  }
}

function flushSave() {
  flushNudge();
  // Only when something changed: an idle board must not overwrite newer work from another window.
  if (!B || !B.dirty) return;
  clearTimeout(B.saveTimer);
  return saveBoard(B);
}

// Quitting or reloading: don't lose the last half second, a note being typed, or a board that
// closed but hasn't been saved.
function saveOnLeave() {
  flushNudge();
  keepNoteText();
  for (const board of [...closed.values(), B]) {
    if (!board || !board.dirty) continue;
    clearTimeout(board.saveTimer);
    saveBoard(board, { leaving: true });
  }
}

// Puts what has been typed into the open note in the layout, leaving the note open.
function keepNoteText() {
  const c = B && B.editing && openNote(), val = c && noteText(c);
  if (!c || val === (c.text || "")) return;
  c.text = val;
  B.dirty = B.noteKept = true;
}

// ---------------------------------------------------------------- open / close

async function openBoardFor(uid) {
  const page = pageOf(uid);
  if (!page) return;
  const turn = ++opening, isOpen = () => !!B && B.pageUid === page.uid;
  // Open already, with Roam on its page: opening it again would lose undo and the selection.
  if (isOpen() && !going && (await mainIsOn(page.uid)) && turn === opening && isOpen()) return keysToBoard();
  if (turn !== opening) return;
  const there = await goToBoardPage(page.uid);
  if (turn !== opening) return;
  if (there === "elsewhere") return;
  if (there === false) {
    const t = notice("Roam didn't go to the board's page, so the board wasn't opened.");
    setTimeout(() => t.remove(), 9000);
    return;
  }
  await openBoard(page.uid, page.title);
  if (B) keysToBoard(); // the cursor may still be in Roam
  checkLeft(); // the user may have gone on while it was opening
}

let opening = 0; // counts requests to open a board, so that the last one wins
const layoutDb = idbBackend();

async function openBoard(pageUid, pageTitle) {
  const turn = ++opening;
  if (boardList) boardList.close();
  if (B) await closeBoard();
  if (turn !== opening) return; // before a block is made for a board nobody is waiting for
  let layoutUid = findLayoutBlock(pageUid);
  if (!layoutUid) {
    // One closed while its block was gone still has its layout: it gets the same block again.
    const left = [...closed.values()].find((b) => b.pageUid === pageUid && b.dirty);
    if (left) left.store.renew();
    layoutUid = left ? left.layoutUid : genUid();
    await createBlock(pageUid, 0, { uid: layoutUid, string: BOARD_MARKER });
  }
  // Closed a moment ago and still saving: wait, or the layout read here would be the old one.
  while (saving.has(layoutUid)) await saving.get(layoutUid).done;
  if (turn !== opening) return;
  const prev = closed.get(layoutUid), resume = prev && prev.dirty && !prev.conflict;
  if (prev) forgetClosed(prev);
  if (prev && prev.notice) prev.notice.remove();
  const store = resume ? prev.store : makeStore(layoutUid);
  const layout = resume ? prev.layout : store.read() || emptyLayout();

  B = {
    pageUid,
    pageTitle,
    layoutUid,
    store,
    history: makeHistory(layoutDb),
    layout,
    view: { x: 0, y: 0, s: 1 },
    content: new Map(),
    heights: new Map(),
    cardEls: new Map(),
    secEls: new Map(),
    sel: new Set(),
    selEdge: null,
    editing: null,
    newCards: new Set(),
    watches: new Map(),
    undo: [],
    redo: [],
    drag: null,
    fingers: new Map(),
    pinch: null,
    space: false,
    keys: "board",
  };
  wasOpened(pageUid);
  B.refLines = localStorage.getItem(REF_LINES_KEY) === "on";
  B.dark = themeIsDark();
  B.fs = TEXT_STEPS.includes(+localStorage.getItem(TEXT_KEY)) ? +localStorage.getItem(TEXT_KEY) : 1;
  B.font = FONTS.some((f) => f.key === localStorage.getItem(FONT_KEY)) ? localStorage.getItem(FONT_KEY) : defaultFont();
  buildDom();
  applyTheme();
  applyTextSize();
  applyFont();
  refreshAllContent();
  renderAll();
  const saved = localStorage.getItem("wb-view-" + pageUid);
  if (saved) {
    try {
      B.view = JSON.parse(saved);
    } catch (e) {}
    applyView();
  } else fit(false);
  document.body.classList.add("wb-open");
  watchLayout();
  if (resume) scheduleSave();
  B.history.list(layoutUid); // opens the database now, and finds out whether history works, before a save needs it
  if (store.corrupt) return warnUnreadable();
  offerPlaceAll();
}

// Opening a board on a page with blocks not on it yet offers to place them all. It asks once
// per device for a given count, so a page that keeps some blocks off the board isn't nagged.
function offerPlaceAll() {
  if (isBare()) return; // the guide offers it there
  const n = unplacedHere().filter((it) => !it.empty).length;
  const key = "wb-placeall-" + B.pageUid;
  if (!n || localStorage.getItem(key) === String(n)) return;
  localStorage.setItem(key, String(n));
  toast(`${n} block${n === 1 ? "" : "s"} on this page ${n === 1 ? "isn't" : "aren't"} on the board`, [["Place all", placeAllHere]]);
}

// Places every unplaced top-level block of the page as a card (the same blocks, not copies),
// in page order, in rows below what is already on the board.
async function placeAllHere() {
  const items = unplacedHere().filter((it) => !it.empty);
  if (!items.length) return toast("Every block on this page is already on the board");
  if (!(await placeInRows(items.map((it) => it.uid)))) return;
  fit(true);
  toast(`Placed ${items.length} block${items.length === 1 ? "" : "s"} from this page · ⌘Z undoes`);
}

// Resolves to the new cards' ids once they are in place, or to nothing if the board closed or
// they were all moved or taken off meanwhile.
async function placeInRows(uids) {
  exitEdit();
  const board = B, before = startStep();
  const GAP = 40, cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(uids.length))));
  const others = [...B.layout.cards.map((c) => c.id), ...B.layout.sections.map((x) => x.id)];
  const b = others.length ? boundsOf(others) : null;
  const c0 = viewCenterWorld();
  const x0 = b ? b.x : Math.round(c0.x - (cols * (CARD_W + GAP) - GAP) / 2);
  const y0 = b ? Math.round(b.y + b.h + 120) : Math.round(c0.y - 200);
  const made = uids.map((uid, i) => {
    const c = { id: "c_" + genUid(), uid, x: x0 + (i % cols) * (CARD_W + GAP), y: y0 + Math.floor(i / cols) * (120 + GAP), w: CARD_W };
    B.layout.cards.push(c);
    refreshContent(uid);
    return { id: c.id, at: `${c.x},${c.y}` };
  });
  // Already a step, and saved, should the board close now.
  pushUndo(before);
  select(made.map((c) => c.id));
  renderAll();
  scheduleSave();
  // Rows stack by the cards' real heights, once the browser has measured them.
  await sleep(150);
  if (B !== board) return;
  // Not the ones moved since, or taken off by an undo.
  const still = made.map(({ id, at }) => { const c = cardById(id); return c && at === `${c.x},${c.y}` ? c : null; });
  if (!still.some(Boolean)) return;
  let y = y0;
  for (let r = 0; r * cols < still.length; r++) {
    const row = still.slice(r * cols, r * cols + cols).filter(Boolean);
    if (!row.length) continue;
    for (const c of row) c.y = y;
    y += Math.max(...row.map((c) => cardRect(c).h)) + GAP;
  }
  renderAll();
  scheduleSave();
  return made.map((c) => c.id);
}

// Text size (A−/A+), saved per device. Scales card and editor text together.
const TEXT_KEY = "wb-text";
const TEXT_STEPS = [0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.7];
function applyTextSize() {
  B.els.root.style.setProperty("--fs", String(B.fs));
  refreshOverflow();
}
function stepTextSize(dir) {
  const i = TEXT_STEPS.indexOf(B.fs);
  B.fs = TEXT_STEPS[clamp((i < 0 ? 1 : i) + dir, 0, TEXT_STEPS.length - 1)];
  localStorage.setItem(TEXT_KEY, String(B.fs));
  applyTextSize();
  toast(`Text size ${Math.round(B.fs * 100)}%`);
}
// Fixed-height cards fade at the bottom only when their text actually overflows.
function refreshOverflow() {
  requestAnimationFrame(() => {
    if (!B) return;
    for (const el of B.cardEls.values()) {
      const inner = el.firstElementChild;
      el.classList.toggle("wb-overflow", !!inner && inner.scrollHeight > inner.clientHeight + 2);
    }
  });
}

// Card font, saved per device. Applies to card text on the board and the card editor.
const FONT_KEY = "wb-font";
const FONTS = [
  { key: "sans", label: "Sans", note: "Inter", stack: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
  { key: "ia", label: "iA Writer", note: "Roam Studio", stack: '"iA Writer Quattro S", "iA Writer Quattro V", "iA Writer Quattro", "IBM Plex Sans", Inter, sans-serif' },
  { key: "mono", label: "Mono", note: "Fira Code", stack: '"Fira Code", "iA Writer Mono S", "SF Mono", ui-monospace, Menlo, monospace' },
];
function defaultFont() {
  const el = document.querySelector(".rm-block-text");
  const fam = el ? getComputedStyle(el).fontFamily : "";
  if (/iA Writer Quattro/i.test(fam)) return "ia";
  if (/mono|Fira Code|Menlo|Courier/i.test(fam)) return "mono";
  return "sans";
}
function applyFont() {
  const f = FONTS.find((x) => x.key === B.font) || FONTS[0];
  B.els.root.style.setProperty("--wbf", f.stack);
  const fb = B.els.root.querySelector(".wb-font-btn");
  if (fb) fb.textContent = "Font: " + f.label;
  refreshOverflow();
}
function setFont(key) {
  B.font = key;
  localStorage.setItem(FONT_KEY, key);
  closeFontMenu();
  applyFont();
}
function closeFontMenu() {
  const m = B && B.els.root.querySelector(".wb-menu");
  if (m) m.remove();
}

// Icons for the toolbar (stroke = currentColor, 16px).
const svg16 = (d) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON_MORE = svg16('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>');
const ICON_CLOSE = svg16('<path d="M6 6l12 12M18 6L6 18"/>');
const ICON_SEARCH = svg16('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>');
const ICON_UP = svg16('<path d="M6 15l6-6 6 6"/>');
const ICON_DOWN = svg16('<path d="M6 9l6 6 6-6"/>');
const ICON_HIDE = svg16('<path d="M4 4h16v16H4z" stroke-dasharray="3 3"/><path d="M9 12h6"/>');
const ICON_PLAY = svg16('<path d="M8 5.5v13l10.5-6.5z"/>');
const ICON_FULL = svg16('<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>');
const ICON_DOCK = svg16('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M14.5 4.5v15"/>');
const ICON_SHOW = svg16('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 9h16"/>');

// Show / hide all board controls (saved on this device).
const CHROME_KEY = "wb-chrome";
function setChrome(on) {
  closeFontMenu();
  B.els.root.classList.toggle("wb-chrome-off", !on);
  localStorage.setItem(CHROME_KEY, on ? "on" : "off");
  refreshOutline();
  if (!on) toast("Interface hidden. ⌘\\ or the button at top-right brings it back.");
}

// A press outside the menu closes it. By then it may be gone, with another menu in its place.
function closeOnPressOutside(menu, anchor) {
  const away = (e) => {
    if (menu.isConnected && (menu.contains(e.target) || (anchor && anchor.contains(e.target)))) return;
    menu.remove();
    letGo();
  };
  const letGo = () => window.removeEventListener("pointerdown", away, true);
  window.addEventListener("pointerdown", away, true);
  if (B.leaveMenu) B.leaveMenu();
  B.leaveMenu = letGo; // for a board closed with the menu open
}

// The ⋯ menu: text size, font, theme, compile, layout history, shortcuts.
function toggleMoreMenu(anchor) {
  if (B.els.root.querySelector(".wb-menu")) return closeFontMenu();
  const menu = h("div", "wb-menu wb-pill");
  const item = (label, key, fn, extra = "") => {
    const b = h("button", "wb-menu-item wb-plain" + extra, { onclick: fn });
    b.append(h("span", "", { text: label }), h("span", "wb-menu-key", { text: keyNames(key || "") }));
    return b;
  };
  const history = item(B.history.ok ? "Layout history…" : HISTORY_OFF, "", () => { closeFontMenu(); openHistory(anchor); });
  history.disabled = !B.history.ok;
  const sizeLabel = h("div", "wb-zoom", { text: Math.round(B.fs * 100) + "%" });
  const sizeRow = h("div", "wb-menu-row");
  const step = (d) => () => { stepTextSize(d); sizeLabel.textContent = Math.round(B.fs * 100) + "%"; };
  const ctl = h("div", "");
  ctl.style.display = "flex"; ctl.style.alignItems = "center";
  ctl.append(h("button", "wb-btn", { text: "A−", title: "Smaller text", onclick: step(-1) }), sizeLabel, h("button", "wb-btn", { text: "A+", title: "Larger text", onclick: step(1) }));
  sizeRow.append(h("span", "", { text: "Text size" }), ctl);
  menu.append(sizeRow, h("div", "wb-menu-div"), h("div", "wb-menu-sub", { text: "Card font" }));
  for (const f of FONTS) {
    const it = h("button", "wb-menu-item" + (f.key === B.font ? " wb-on" : ""), { onclick: () => setFont(f.key) });
    const name = h("span", "wb-menu-name", { text: f.label });
    name.style.fontFamily = f.stack;
    it.append(name, h("span", "wb-menu-note", { text: f.note }));
    menu.append(it);
  }
  menu.append(
    h("div", "wb-menu-div"),
    item(B.dark ? "Light mode" : "Dark mode", "", () => { closeFontMenu(); setTheme(B.dark ? "light" : "dark"); }),
    item("Present", "P", () => { closeFontMenu(); startPresent(); }),
    item("Compile…", "", () => { closeFontMenu(); openCompile(); }),
    item("Linked references…", "R", () => { closeFontMenu(); openRefs(); }),
    item(B.refLines ? "Hide reference lines" : "Show all reference lines", "⇧R", () => { closeFontMenu(); toggleRefLines(); }),
    history,
    item("Keyboard & mouse shortcuts", "", () => { closeFontMenu(); B.els.root.classList.toggle("wb-hints-on"); }, B.els.root.classList.contains("wb-hints-on") ? " wb-on" : ""),
    item("Hide interface", "⌘\\", () => setChrome(false))
  );
  B.els.root.append(menu);
  const r = anchor.getBoundingClientRect(), br = B.els.root.getBoundingClientRect();
  menu.style.top = r.bottom - br.top + 6 + "px";
  menu.style.left = clamp(r.right - br.left - menu.offsetWidth, 8, br.width - menu.offsetWidth - 8) + "px";
  closeOnPressOutside(menu, anchor);
}

function applyTheme() {
  B.els.root.classList.toggle("wb-dark", B.dark);
  const tb = B.els.root.querySelector(".wb-theme-btn");
  if (tb) tb.textContent = B.dark ? "Light" : "Dark";
}
function setTheme(mode) {
  localStorage.setItem(THEME_KEY, mode);
  B.dark = mode === "dark";
  applyTheme();
  renderAll();
  renderSelTools();
}

async function closeBoard() {
  if (!B) return;
  if (B.present) stopPresent(true);
  if (B.palette) B.palette.close();
  if (B.leaveMenu) B.leaveMenu();
  onPointerUp({ type: "pointercancel" }); // keeps a card move under way
  exitEdit();
  leaveField();
  dropEntering();
  const board = B, asked = B.conflict;
  keepUndone();
  flushSave(); // carries on by itself once the board is gone
  B.ro && B.ro.disconnect();
  B.dockRO && B.dockRO.disconnect();
  document.removeEventListener("selectionchange", B.onSelChange);
  dropWatches();
  B.els.root.remove();
  document.body.classList.remove("wb-open");
  B = null;
  leaveSidebar(board);
  if (asked) notice(NOT_KEPT); // the question went unanswered, so what is in Roam stays
  if (board.store.corrupt || asked) return forgetClosed(board);
  await keepClosed(board);
}

// ---------------------------------------------------------------- DOM

function buildDom() {
  const root = h("div", "", { id: ROOT_ID });
  const viewport = h("div", "wb-viewport");
  const world = h("div", "wb-world");
  const secLayer = h("div", "wb-layer");
  const edgesSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  edgesSvg.setAttribute("class", "wb-edges");
  edgesSvg.innerHTML = `<defs><marker id="wb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="13" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="wb-arrowhead" d="M0,0 L10,5 L0,10 z"/></marker><marker id="wb-arrow-sel" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="13" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="wb-arrowhead-sel" d="M0,0 L10,5 L0,10 z"/></marker></defs><g class="wb-edge-g"></g><path class="wb-edge wb-temp" style="display:none"/>`;
  const labelLayer = h("div", "wb-layer");
  const cardLayer = h("div", "wb-layer");
  const guideLayer = h("div", "wb-layer");
  const endLayer = h("div", "wb-layer");
  world.append(secLayer, edgesSvg, labelLayer, cardLayer, endLayer, guideLayer);
  viewport.append(world);

  // Canvas-app layout: title top-left, actions top-right with
  // settings in a ⋯ menu, zoom bottom-right. ⌘\ hides all of it.
  const top = h("div", "wb-top");
  const titlePill = h("div", "wb-pill");
  const name = boardName(B.pageTitle);
  const title = h("button", "wb-btn wb-board-title", { title: name.full + "\nGo to another board (B)", onclick: () => openBoards() });
  title.append(h("span", "", { text: name.short }), h("i", "", { html: ICON_DOWN }));
  titlePill.append(title);
  const btn = (label, title, fn) => h("button", "wb-btn", { text: label, title, onclick: fn });
  const ibtn = (svg, title, fn) => h("button", "wb-btn wb-icon", { html: svg, title, onclick: fn });
  const dockBtn = ibtn("", "", () => setDock(B.dock === "docked" ? "full" : "docked")); // mountBoard labels it
  const outlineBtn = btn("Outline", "Every card in reading order (⇧O)", () => toggleOutline());
  const tools = h("div", "wb-pill");
  tools.append(
    btn("+ Card", "New card (or double-click the canvas)", () => {
      const c = viewCenterWorld();
      newCardAt(c.x, c.y, { free: true });
    }),
    btn("Note", "Board-only note: stays out of Roam until you make it a block (N, or ⌥-double-click)", () => {
      const c = viewCenterWorld();
      newNoteAt(c.x, c.y, { free: true });
    }),
    btn("Add", "Place an existing block or page (⌘K)", openPalette),
    btn("Section", "Wrap selected cards in a section (S)", wrapSection),
    outlineBtn,
    h("div", "wb-sep"),
    ibtn(ICON_SEARCH, "Find on board (⌘F)", () => openFind()),
    ibtn(ICON_PLAY, "Present: step through the board (P)", () => startPresent()),
    ibtn(ICON_MORE, "Text size, font, theme, compile, layout history, shortcuts", (e) => toggleMoreMenu(e.currentTarget)),
    dockBtn,
    ibtn(ICON_HIDE, "Hide interface (⌘\\)", () => setChrome(false)),
    ibtn(ICON_CLOSE, "Close board, back to Roam", () => closeBoard())
  );
  top.append(titlePill, h("div", "wb-spacer"), tools);

  const zoomLabel = h("div", "wb-zoom");
  const zoomBar = h("div", "wb-zoombar wb-pill");
  zoomBar.append(
    btn("−", "Zoom out (⌘−)", () => zoomBy(1 / 1.25)),
    zoomLabel,
    btn("+", "Zoom in (⌘+)", () => zoomBy(1.25)),
    h("div", "wb-sep"),
    btn("Fit", "Fit board (Shift+1)", () => fit(true))
  );
  const showChrome = h("button", "wb-chrome-show wb-pill", { html: ICON_SHOW, title: "Show interface (⌘\\)", onclick: () => setChrome(true) });

  const hints = h("div", "wb-hints", {
    text: keyNames("Double-click: new card · Drag empty: select · Scroll, ⌘-drag or right-drag: pan · Pinch / ⌘+scroll: zoom · N or ⌥-double-click: note (board only) · B: go to another board · R: linked references · S: section · ⇧O: outline · P: present · ⌘K: add · ⌘Enter: to-do, done · Arrows: nudge · ⌘D: duplicate · ⌘C/⌘V: copy, paste · ⌥-drag: no snapping · Hold a dragged card over another to combine"),
  });
  const seltools = h("div", "wb-seltools wb-pill");
  seltools.style.display = "none";
  const marquee = h("div", "wb-marquee");
  marquee.style.display = "none";

  const outline = buildOutline();
  const fmt = buildFmtBar();
  const empty = h("div", "wb-empty");
  empty.style.display = "none";
  root.append(viewport, empty, top, zoomBar, showChrome, seltools, marquee, hints, outline, fmt);
  // Anywhere else on the board, a block drop would carry on into Roam's page and move the block, and
  // the browser would open a file in place of Roam.
  root.addEventListener("dragstart", onDragStart, true);
  root.addEventListener("dragover", guardDrag, true);
  root.addEventListener("drop", guardDrag, true);
  // Formatting bar follows whichever block is being edited.
  const refreshFmt = () => requestAnimationFrame(placeFmtBar);
  root.addEventListener("focusin", refreshFmt);
  root.addEventListener("focusout", () => setTimeout(placeFmtBar, 0));
  root.addEventListener("input", refreshFmt);
  root.addEventListener("keyup", refreshFmt);
  // Selecting text with the mouse or keyboard shows the bar; the textarea reports it here.
  B.onSelChange = refreshFmt;
  document.addEventListener("selectionchange", B.onSelChange);
  root.addEventListener("mouseup", () => setTimeout(placeFmtBar, 0));
  if (localStorage.getItem(CHROME_KEY) === "off") root.classList.add("wb-chrome-off");
  if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) root.classList.add("wb-touch");

  B.els = { endLayer, root, top, dockBtn, outlineBtn, viewport, world, secLayer, edgesSvg, labelLayer, cardLayer, guideLayer, zoomLabel, seltools, marquee, outline, fmt, empty };
  mountBoard(savedDock());

  B.ro = new ResizeObserver((entries) => {
    let changed = false;
    for (const en of entries) {
      const id = en.target.dataset.id;
      const hgt = en.target.offsetHeight;
      const inner = en.target.firstElementChild;
      if (inner) en.target.classList.toggle("wb-overflow", inner.scrollHeight > inner.clientHeight + 2);
      if (id && B.heights.get(id) !== hgt) {
        B.heights.set(id, hgt);
        changed = true;
      }
    }
    if (changed) { scheduleEdges(); scheduleFar(); refreshOutline(); }
  });

  viewport.addEventListener("pointerdown", onPointerDown);
  viewport.addEventListener("pointermove", onPointerMove);
  viewport.addEventListener("pointerup", onPointerUp);
  viewport.addEventListener("pointercancel", onPointerUp);
  viewport.addEventListener("pointerleave", () => { if (B) B.pointer = null; hidePeek(); });
  viewport.addEventListener("dblclick", onDblClick);
  viewport.addEventListener("wheel", onWheel, { passive: false });
  viewport.addEventListener("dragover", onDragOver);
  viewport.addEventListener("drop", onDrop);
  // Block drags are taken on the way down, before the blocks inside a card can accept them.
  viewport.addEventListener("dragover", onBlockDragOver, true);
  viewport.addEventListener("drop", onBlockDrop, true);
  // Right button pans; keep Roam's own menus inside a card being edited.
  viewport.addEventListener("contextmenu", (e) => { if (!e.target.closest(".wb-roam")) e.preventDefault(); });
}

// ---------------------------------------------------------------- content

function refreshContent(uid) {
  const r = pullTree(uid);
  B.refPairs = null;
  if (!r || (r[":block/string"] == null && r[":node/title"] == null)) {
    B.content.set(uid, { missing: true, title: "Missing block", titleHtml: "Missing block", bodyHtml: "", kids: [] });
    return;
  }
  const isPage = r[":node/title"] != null;
  const kids = sortKids(r[":block/children"]).filter((k) => !isAside(k[":block/string"]));
  const title = isPage ? r[":node/title"] : r[":block/string"] || "";
  B.content.set(uid, { isPage, title, titleHtml: md(title), bodyHtml: bodyHtml(kids, 0, r[":children/view-type"]), kids, ...refsInside(r) });
}

// The blocks in a card, and what they refer to: uid -> a page's title, or null for a block. What
// comments refer to doesn't count.
function refsInside(r) {
  const uids = new Set(), refs = new Map();
  const walk = (n, aside) => {
    uids.add(n[":block/uid"]);
    if (!aside) for (const to of n[":block/refs"] || []) refs.set(to[":block/uid"], to[":node/title"] ?? null);
    for (const k of n[":block/children"] || []) walk(k, aside || isComments(k[":block/string"]));
  };
  walk(r, false);
  return { uids, refs };
}

function refreshAllContent() {
  B.content.clear();
  for (const c of B.layout.cards) if (!c.note && !B.content.has(c.uid)) refreshContent(c.uid);
}

// Notes live only in the board's layout (c.note, c.text); each line renders like a block's text.
const NOTE_W = 260;
const noteCache = new Map();
function noteContent(c) {
  const text = c.text || "";
  let ct = noteCache.get(text);
  if (!ct) {
    const lines = text.split("\n");
    ct = { note: true, title: lines.find((l) => l.trim()) || "Note", titleHtml: "", bodyHtml: lines.map(noteLineHtml).join(""), kids: [] };
    if (noteCache.size > 500) noteCache.clear();
    noteCache.set(text, ct);
  }
  return ct;
}
const contentOf = (c) => (c.note ? noteContent(c) : B.content.get(c.uid));
// A note line is plain Roam text with a few line prefixes of its own (blocks keep these as
// properties): "- " bullet, "1. " numbered, "# " / "## " / "### " heading.
function noteLineParts(l) {
  const m1 = l.match(/^\s*(?:([-*•])|(\d+)[.)])\s+/);
  const list = m1 ? m1[0] : "";
  const after = l.slice(list.length);
  const m2 = after.match(/^(#{1,3})\s+/);
  const hdStr = m2 ? m2[0] : "";
  return { list, bul: !!(m1 && m1[1]), num: m1 && m1[2] ? m1[2] : null, hd: m2 ? m2[1].length : 0, hdStr, rest: after.slice(hdStr.length) };
}
function noteLineHtml(l) {
  if (!l.trim()) return `<div class="wb-nline"></div>`;
  const P = noteLineParts(l);
  let s = P.rest;
  const kind = blockKind(s);
  if (kind === "quote") s = s.replace(/^>\s?/, "");
  if (kind === "callout") s = s.replace(CALLOUT_RE, "$1").trim();
  const style = [kind && "wb-li-" + kind, /\{\{\[\[DONE\]\]\}\}/.test(s) && "wb-li-done"].filter(Boolean).join(" ");
  let t = md(s);
  if (P.hd) t = `<span class="wb-hd${P.hd}">${t}</span>`;
  const pre = P.num ? `<span class="wb-nnum-n">${P.num}.</span>` : "";
  // On a list line the quote or callout box sits right of the bullet or number.
  if (P.list) return `<div class="wb-nline ${P.bul ? "wb-nbul" : "wb-nnum"}">${pre}${style ? `<div class="wb-nin ${style}">${t}</div>` : t}</div>`;
  return `<div class="wb-nline ${style}">${t}</div>`;
}

// ---------------------------------------------------------------- render

// Keep previews live: one Roam pull watch per distinct card block.
function syncWatches() {
  const want = new Set(B.layout.cards.filter((c) => !c.note).map((c) => c.uid));
  for (const [uid, w] of B.watches) {
    if (want.has(uid)) continue;
    try { api().data.removePullWatch(PULL_TREE, w.eid, w.fn); } catch (e) {}
    B.watches.delete(uid);
  }
  for (const uid of want) {
    if (B.watches.has(uid)) continue;
    const eid = `[:block/uid "${uid}"]`;
    const board = B;
    const fn = () => {
      clearTimeout(fn.t);
      fn.t = setTimeout(() => {
        if (B !== board) return;
        const editingUid = B.editing && cardById(B.editing) && cardById(B.editing).uid;
        if (editingUid === uid) return;
        refreshContent(uid);
        renderAll();
      }, 150);
    };
    try {
      api().data.addPullWatch(PULL_TREE, eid, fn);
      B.watches.set(uid, { eid, fn });
    } catch (e) {
      console.warn("[blackboard] pull watch failed", e);
    }
  }
}

function dropWatches() {
  for (const [, w] of B.watches) try { api().data.removePullWatch(PULL_TREE, w.eid, w.fn); } catch (e) {}
  B.watches.clear();
}

function renderAll() {
  B.refPairs = null;
  syncWatches();
  hidePeek();
  const keepC = new Set(B.layout.cards.map((c) => c.id));
  for (const [id, el] of B.cardEls) if (!keepC.has(id)) { B.ro.unobserve(el); el.remove(); B.cardEls.delete(id); B.heights.delete(id); }
  const keepS = new Set(B.layout.sections.map((s) => s.id));
  for (const [id, el] of B.secEls) if (!keepS.has(id)) { el.remove(); B.secEls.delete(id); }
  for (const s of B.layout.sections) renderSection(s);
  for (const c of B.layout.cards) renderCard(c);
  for (const id of [...B.sel]) if (!objById(id)) B.sel.delete(id);
  if (B.selEdge && !B.layout.edges.find((e) => e.id === B.selEdge)) B.selEdge = null;
  renderEdges();
  renderSelTools();
  if (B.find && B.find.q) scheduleFind();
  refreshOutline();
  renderEmpty();
}

// A board with nothing on it says how to start.
const isBare = () => !B.store.corrupt && !B.layout.cards.length && !B.layout.sections.length;
function renderEmpty() {
  const box = B.els.empty;
  box.style.display = isBare() ? "" : "none";
  box.replaceChildren();
  if (!isBare()) return;
  const n = unplacedHere().filter((it) => !it.empty).length, row = h("div", "wb-empty-row");
  const btn = (label, title, onclick) => row.append(h("button", "wb-btn", { text: label, title, onclick }));
  if (n) btn(n === 1 ? "Place this page's block" : `Place this page's ${n} blocks`, "The same blocks, not copies", placeAllHere);
  btn("New card", "A new block on this page", () => { const c = viewCenterWorld(); newCardAt(c.x, c.y, { free: true }); });
  btn("Add a page or block", "Find one anywhere in the graph (⌘K)", openPalette);
  box.append(
    h("div", "wb-empty-title", { text: "Nothing on this board yet" }),
    row,
    h("div", "wb-empty-hint", { text: "Or double-click anywhere to write a card there." })
  );
}

function renderCard(c) {
  let el = B.cardEls.get(c.id);
  if (!el) {
    el = h("div", "wb-card");
    el.dataset.id = c.id;
    el.innerHTML = `<div class="wb-card-inner"><div class="wb-title"></div><div class="wb-body"></div><div class="wb-roam"></div></div><div class="wb-farlabel"></div><div class="wb-handle wb-h-n" data-side="n"></div><div class="wb-handle wb-h-e" data-side="e"></div><div class="wb-handle wb-h-s" data-side="s"></div><div class="wb-handle wb-h-w" data-side="w"></div><div class="wb-rs wb-rs-e" data-rs="e"></div><div class="wb-rs wb-rs-se" data-rs="se"></div>`;
    B.els.cardLayer.append(el);
    B.cardEls.set(c.id, el);
    B.ro.observe(el);
    el._uid = null;
  }
  const ct = contentOf(c) || { titleHtml: "", bodyHtml: "" };
  if (el._ct !== ct && B.editing !== c.id) {
    el.querySelector(".wb-title").innerHTML = ct.titleHtml;
    el.querySelector(".wb-body").innerHTML = ct.bodyHtml;
    el.querySelector(".wb-farlabel").textContent = farTitle(c, ct);
    el._ct = ct;
    requestAnimationFrame(() => {
      const inner = el.firstElementChild;
      el.classList.toggle("wb-overflow", !!inner && inner.scrollHeight > inner.clientHeight + 2);
    });
  }
  el.classList.toggle("wb-pagecard", !!ct.isPage);
  el.classList.toggle("wb-imgcard", /^!\[[^\]]*\]\([^)\s]+\)$/.test((ct.title || "").trim()) && !(ct.kids || []).length);
  el.classList.toggle("wb-missing", !!ct.missing);
  el.classList.toggle("wb-sel", B.sel.has(c.id));
  el.classList.toggle("wb-fixedh", !!c.h);
  el.classList.toggle("wb-dim", isDim(c.id));
  el.classList.toggle("wb-note", !!c.note);
  el.style.left = c.x + "px";
  el.style.top = c.y + "px";
  el.style.width = (c.w || CARD_W) + "px";
  el.style.height = c.h ? c.h + "px" : "";
  el.style.minHeight = c.h ? c.h + "px" : "";
  el.style.background = c.note && !c.color ? "" : cardPalette()[c.color || "none"] || cardPalette().none;
  scheduleFar();
}

function renderSection(s) {
  let el = B.secEls.get(s.id);
  if (!el) {
    el = h("div", "wb-section");
    el.dataset.id = s.id;
    el.innerHTML = `<div class="wb-sec-line"></div><div class="wb-sec-label"></div>` + ["n", "s", "e", "w", "nw", "ne", "sw", "se"].map((k) => `<div class="wb-rs wb-rs-${k}" data-rs="${k}"></div>`).join("") + ["n", "e", "s", "w"].map((k) => `<div class="wb-handle wb-h-${k}" data-side="${k}"></div>`).join("");
    B.els.secLayer.append(el);
    B.secEls.set(s.id, el);
  }
  const col = sectionPalette()[s.color || "gray"] || sectionPalette().gray;
  const label = el.querySelector(".wb-sec-label");
  if (label.getAttribute("contenteditable") !== "true") label.textContent = s.title || "Untitled section";
  // Every label is the same on-screen size. It may run past a narrow
  // section up to 260px on screen, then is cut with an ellipsis; hover shows the full title.
  label.title = s.title || "Untitled section";
  // ...but stop short of the next section to the right whose label sits at about the same height.
  let lmax = Infinity;
  for (const t of B.layout.sections) {
    if (t.id !== s.id && t.x > s.x && Math.abs(t.y - s.y) < 300) lmax = Math.min(lmax, t.x - s.x - 24);
  }
  el.style.setProperty("--lmax", (isFinite(lmax) ? Math.max(lmax, 0) : 99999) + "px");
  label.style.background = el.querySelector(".wb-sec-line").style.background = col.label;
  el.style.left = s.x + "px";
  el.style.top = s.y + "px";
  el.style.width = s.w + "px";
  el.style.height = s.h + "px";
  el.style.background = col.fill;
  el.style.borderColor = col.stroke;
  el.classList.toggle("wb-sel", B.sel.has(s.id));
  el.classList.toggle("wb-dim", isDim(s.id));
  scheduleFar();
}

function jagPath(a, b) {
  let pts;
  const ah = a.nx !== 0, bh = b.nx !== 0;
  if (ah && bh) { const mx = (a.x + b.x) / 2; pts = [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b]; }
  else if (!ah && !bh) { const my = (a.y + b.y) / 2; pts = [a, { x: a.x, y: my }, { x: b.x, y: my }, b]; }
  else if (ah) pts = [a, { x: b.x, y: a.y }, b];
  else pts = [a, { x: a.x, y: b.y }, b];
  // Round each elbow slightly.
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i - 1], n = pts[i + 1];
    const r = Math.min(14, Math.hypot(p.x - q.x, p.y - q.y) / 2, Math.hypot(n.x - p.x, n.y - p.y) / 2);
    const ux = Math.sign(p.x - q.x), uy = Math.sign(p.y - q.y), vx = Math.sign(n.x - p.x), vy = Math.sign(n.y - p.y);
    d += ` L${p.x - ux * r},${p.y - uy * r} Q${p.x},${p.y} ${p.x + vx * r},${p.y + vy * r}`;
  }
  const last = pts[pts.length - 1];
  d += ` L${last.x},${last.y}`;
  const m = pts.length === 4 ? { x: (pts[1].x + pts[2].x) / 2, y: (pts[1].y + pts[2].y) / 2 } : pts[1];
  return { d, mid: m };
}
const arrowsOf = (e) => e.arrows || (e.arrow ? "end" : "none");
const EDGE_STYLE_KEY = "wb-edge-style";
function edgeStyle() {
  try { return JSON.parse(localStorage.getItem(EDGE_STYLE_KEY)) || {}; } catch (x) { return {}; }
}
const newEdge = (from, to) => ({ id: "e_" + genUid(), from, to, ...edgeStyle() });
function anchor(r, o) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const dx = o.x + o.w / 2 - cx, dy = o.y + o.h / 2 - cy;
  if (Math.abs(dx) * r.h > Math.abs(dy) * r.w)
    return dx > 0 ? { x: r.x + r.w, y: cy, nx: 1, ny: 0 } : { x: r.x, y: cy, nx: -1, ny: 0 };
  return dy > 0 ? { x: cx, y: r.y + r.h, nx: 0, ny: 1 } : { x: cx, y: r.y, nx: 0, ny: -1 };
}

// While drawing a line: the card or section under the pointer, and the side whose dot the
// pointer is near (within 30 screen pixels), which pins where the line ends.
// Line toolbar: which side the line ends on. Click to step Auto → top → right → bottom → left.
function endSideBtn(e) {
  const order = [undefined, "n", "e", "s", "w"], names = { n: "top", e: "right", s: "bottom", w: "left" };
  const cur = e.toSide && names[e.toSide] ? e.toSide : undefined;
  const arrow = { n: "M12 19V5M7 10l5-5 5 5", e: "M5 12h14M14 7l5 5-5 5", s: "M12 5v14M7 14l5 5 5-5", w: "M19 12H5M10 7l-5 5 5 5" };
  const b = h("button", "wb-btn" + (cur ? " wb-on" : ""), {
    title: cur ? `Ends on the ${names[cur]} side (click for the next side)` : "End side: auto (click to pin a side; or drop the line on a dot)",
    html: cur ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${arrow[cur]}"/></svg>` : "End: auto",
  });
  b.onclick = () => mutate(() => { const nx = order[(order.indexOf(cur) + 1) % order.length]; if (nx) e.toSide = nx; else delete e.toSide; });
  return b;
}

function connectTarget(e, d) {
  const under = document.elementFromPoint(e.clientX, e.clientY);
  let el = under && under.closest(".wb-card, .wb-section");
  if (el && el.dataset.id === d.from) el = null;
  const t = el ? { id: el.dataset.id, el, side: null } : null;
  if (t) {
    const r = objRect(t.id), p = toWorld(e.clientX, e.clientY);
    let best = null;
    for (const sd of ["n", "e", "s", "w"]) {
      const q = sidePoint(r, sd), dd = Math.hypot(q.x - p.x, q.y - p.y) * B.view.s;
      if (dd < 30 && (!best || dd < best.dd)) best = { sd, dd };
    }
    if (best) t.side = best.sd;
  }
  showConnectTarget(t);
  return t;
}
function showConnectTarget(t) {
  const root = B.els.root;
  root.querySelectorAll(".wb-connect-target").forEach((x) => { if (!t || x !== t.el) x.classList.remove("wb-connect-target"); });
  root.querySelectorAll(".wb-handle.wb-hot").forEach((x) => x.classList.remove("wb-hot"));
  if (!t) return;
  t.el.classList.add("wb-connect-target");
  if (t.side) { const hd = t.el.querySelector(`:scope > .wb-handle[data-side="${t.side}"]`); hd && hd.classList.add("wb-hot"); }
}

// ---- Routing. The side a line ends on can be pinned (e.toSide: n/e/s/w, set by dropping on a
// dot); the side it starts from is chosen to keep the line clear of cards.
// Right-angle lines are routed around cards on a grid of channels between them.
const ROUTE_M = 22, ROUTE_BEND = 70;
const SIDE_N = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
function sidePoint(r, side) {
  const [nx, ny] = SIDE_N[side];
  return { x: side === "w" ? r.x : side === "e" ? r.x + r.w : r.x + r.w / 2, y: side === "n" ? r.y : side === "s" ? r.y + r.h : r.y + r.h / 2, nx, ny, side };
}
let frameRects = null, frameById = null; // card rects, shared by every line in one renderEdges pass
function routeObstacles(ra, rb) {
  const pad = 420, M = ROUTE_M;
  const x0 = Math.min(ra.x, rb.x) - pad, y0 = Math.min(ra.y, rb.y) - pad;
  const x1 = Math.max(ra.x + ra.w, rb.x + rb.w) + pad, y1 = Math.max(ra.y + ra.h, rb.y + rb.h) + pad;
  const out = [];
  for (const r of frameRects || B.layout.cards.map(cardRect)) {
    if (r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0) out.push({ x: r.x - M, y: r.y - M, w: r.w + 2 * M, h: r.h + 2 * M });
  }
  return out;
}
const insideRect = (o, x, y) => x > o.x + 0.5 && x < o.x + o.w - 0.5 && y > o.y + 0.5 && y < o.y + o.h - 0.5;
function segBlocked(obs, x1, y1, x2, y2) {
  for (const o of obs) {
    if (y1 === y2) { if (y1 > o.y + 0.5 && y1 < o.y + o.h - 0.5 && Math.max(x1, x2) > o.x + 0.5 && Math.min(x1, x2) < o.x + o.w - 0.5) return true; }
    else if (x1 > o.x + 0.5 && x1 < o.x + o.w - 0.5 && Math.max(y1, y2) > o.y + 0.5 && Math.min(y1, y2) < o.y + o.h - 0.5) return true;
  }
  return false;
}

// Cheapest right-angle route from any allowed start side of ra to any allowed end side of rb.
// Cost is length plus a charge per bend; lines hugging a card's clearance edge cost a little
// more, so a line between two cards runs down the middle of the gap.
function routeEdge(ra, rb, fromSides, toSides, obsAll) {
  const M = ROUTE_M;
  const starts = fromSides.map((sd) => { const p = sidePoint(ra, sd); return { p, q: { x: p.x + p.nx * M, y: p.y + p.ny * M } }; });
  const ends = toSides.map((sd) => { const p = sidePoint(rb, sd); return { p, q: { x: p.x + p.nx * M, y: p.y + p.ny * M } }; });
  const pts = [...starts, ...ends].map((t) => t.q);
  const obs = obsAll.filter((o) => !pts.some((q) => insideRect(o, q.x, q.y)));
  // A line with a clear path takes a simple shape that depends only on its own two cards, so
  // moving some other card nearby never nudges it. Only a blocked line searches the grid.
  const easy = simpleRoute(starts, ends, obs);
  if (easy) return easy;
  const uniq = (a) => [...new Set(a.map((v) => Math.round(v * 10) / 10))].sort((u, v) => u - v);
  const edgeX = new Set(), edgeY = new Set();
  const bx = [], by = [];
  for (const o of obs) { bx.push(o.x, o.x + o.w); by.push(o.y, o.y + o.h); }
  bx.forEach((v) => edgeX.add(Math.round(v * 10) / 10)); by.forEach((v) => edgeY.add(Math.round(v * 10) / 10));
  const withMids = (a) => { const u = uniq(a), r = [...u]; for (let i = 0; i + 1 < u.length; i++) r.push((u[i] + u[i + 1]) / 2); return uniq(r); };
  const xs = withMids([...bx, ...pts.map((q) => q.x)]), ys = withMids([...by, ...pts.map((q) => q.y)]);
  if (xs.length * ys.length > 9000) return null;
  const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]));
  const key = (i, j, d) => (i * ys.length + j) * 4 + d;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const dirOf = (nx, ny) => (nx === 1 ? 0 : ny === 1 ? 1 : nx === -1 ? 2 : 3);
  const R = (v) => Math.round(v * 10) / 10;
  const dist = new Map(), prev = new Map(), heap = [];
  const push = (k, c) => { heap.push([c, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  for (const st of starts) {
    const i = xi.get(R(st.q.x)), j = yi.get(R(st.q.y));
    if (i == null || j == null) continue;
    const k = key(i, j, dirOf(st.p.nx, st.p.ny));
    dist.set(k, 0); prev.set(k, null); push(k, 0);
  }
  while (heap.length) {
    const [c, k] = pop();
    if (c > dist.get(k)) continue;
    const d = k % 4, cell = (k - d) / 4, j = cell % ys.length, i = (cell - j) / ys.length;
    for (let nd = 0; nd < 4; nd++) {
      if ((nd + 2) % 4 === d) continue;
      const ni = i + DX[nd], nj = j + DY[nd];
      if (ni < 0 || nj < 0 || ni >= xs.length || nj >= ys.length) continue;
      const x1 = xs[i], y1 = ys[j], x2 = xs[ni], y2 = ys[nj];
      if (obs.some((o) => insideRect(o, x2, y2)) || segBlocked(obs, x1, y1, x2, y2)) continue;
      const len = Math.abs(x2 - x1) + Math.abs(y2 - y1);
      const hug = nd % 2 === 0 ? edgeY.has(y1) : edgeX.has(x1);
      const nc = c + len * (hug ? 1.15 : 1) + (nd !== d ? ROUTE_BEND : 0);
      const nk = key(ni, nj, nd);
      if (nc < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, nc); prev.set(nk, k); push(nk, nc); }
    }
  }
  let best = null;
  for (const en of ends) {
    const i = xi.get(R(en.q.x)), j = yi.get(R(en.q.y));
    if (i == null || j == null) continue;
    const want = dirOf(-en.p.nx, -en.p.ny);
    for (let d = 0; d < 4; d++) {
      const k = key(i, j, d);
      if (!dist.has(k)) continue;
      const c = dist.get(k) + (d !== want ? ROUTE_BEND : 0);
      if (!best || c < best.c) best = { c, k, en };
    }
  }
  if (!best) return null;
  const path = [];
  for (let k = best.k; k != null; k = prev.get(k)) { const d = k % 4, cell = (k - d) / 4, j = cell % ys.length, i = (cell - j) / ys.length; path.push({ x: xs[i], y: ys[j] }); }
  path.reverse();
  const st = starts.find((t) => R(t.q.x) === path[0].x && R(t.q.y) === path[0].y) || starts[0];
  const full = [st.p, ...path, best.en.p];
  const simple = [];
  for (const q of full) {
    const n = simple.length;
    if (n && simple[n - 1].x === q.x && simple[n - 1].y === q.y) continue;
    if (n >= 2) { const a = simple[n - 2], b = simple[n - 1]; if ((a.x === b.x && b.x === q.x) || (a.y === b.y && b.y === q.y)) simple.pop(); }
    simple.push(q);
  }
  return { pts: simple, a: st.p, b: best.en.p };
}

// Cheapest clear route among the plain shapes: an L, a Z through the middle of the gap, or a U
// around the far side, for every allowed pair of sides. Null when every one of them is blocked.
function simpleRoute(starts, ends, obs) {
  let best = null;
  for (const st of starts) for (const en of ends) {
    const a = st.p, a1 = st.q, b = en.p, b1 = en.q;
    const mx = (a1.x + b1.x) / 2, my = (a1.y + b1.y) / 2;
    const hx = a.nx > 0 || b.nx > 0 ? Math.max(a1.x, b1.x) : Math.min(a1.x, b1.x);
    const hy = a.ny > 0 || b.ny > 0 ? Math.max(a1.y, b1.y) : Math.min(a1.y, b1.y);
    // Middle-of-the-gap shapes first, so they win ties with an L that hugs a card.
    const shapes = [
      [{ x: mx, y: a1.y }, { x: mx, y: b1.y }],
      [{ x: a1.x, y: my }, { x: b1.x, y: my }],
      [{ x: b1.x, y: a1.y }],
      [{ x: a1.x, y: b1.y }],
      [{ x: hx, y: a1.y }, { x: hx, y: b1.y }],
      [{ x: a1.x, y: hy }, { x: b1.x, y: hy }],
    ];
    for (const mid of shapes) {
      const raw = [a, a1, ...mid, b1, b], line = [];
      for (const q of raw) {
        const n = line.length;
        if (n && Math.abs(line[n - 1].x - q.x) < 0.01 && Math.abs(line[n - 1].y - q.y) < 0.01) continue;
        if (n >= 2) { const u = line[n - 2], v = line[n - 1]; if ((Math.abs(u.x - v.x) < 0.01 && Math.abs(v.x - q.x) < 0.01) || (Math.abs(u.y - v.y) < 0.01 && Math.abs(v.y - q.y) < 0.01)) line.pop(); }
        line.push({ x: q.x, y: q.y });
      }
      let ok = true, len = 0, bends = 0, pd = null;
      for (let i = 1; i < line.length && ok; i++) {
        const p = line[i - 1], q = line[i];
        if (Math.abs(p.x - q.x) > 0.01 && Math.abs(p.y - q.y) > 0.01) { ok = false; break; }
        const d = Math.abs(p.x - q.x) > 0.01 ? (q.x > p.x ? 0 : 2) : (q.y > p.y ? 1 : 3);
        if (pd != null && (d + 2) % 4 === pd) ok = false;
        if (pd != null && d !== pd) bends++;
        pd = d;
        len += Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
        // The stubs sit inside their own card's clearance, so check from the stub's outer end.
        const s0 = i === 1 ? a1 : p, s1 = i === line.length - 1 ? b1 : q;
        if (segBlocked(obs, s0.x, s0.y, s1.x, s1.y)) ok = false;
      }
      // The last stretch must arrive head-on into the end side.
      if (ok && pd !== (b.nx === 1 ? 2 : b.ny === 1 ? 3 : b.nx === -1 ? 0 : 1)) ok = false;
      if (!ok) continue;
      const c = len + bends * ROUTE_BEND;
      if (!best || c < best.c - 0.5) best = { c, pts: line, a, b };
    }
  }
  return best && { pts: best.pts, a: best.a, b: best.b };
}

function polyPath(pts, rad) {
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i - 1], n = pts[i + 1];
    const r = Math.min(rad, Math.hypot(p.x - q.x, p.y - q.y) / 2, Math.hypot(n.x - p.x, n.y - p.y) / 2);
    const ux = Math.sign(p.x - q.x), uy = Math.sign(p.y - q.y), vx = Math.sign(n.x - p.x), vy = Math.sign(n.y - p.y);
    d += ` L${p.x - ux * r},${p.y - uy * r} Q${p.x},${p.y} ${p.x + vx * r},${p.y + vy * r}`;
  }
  const last = pts[pts.length - 1];
  d += ` L${last.x},${last.y}`;
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
  let half = total / 2, mid = pts[0];
  for (let i = 1; i < pts.length; i++) {
    const L = Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
    if (half <= L) { const t = L ? half / L : 0; mid = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t }; break; }
    half -= L;
  }
  return { d, mid };
}

// The sides a line may start from. Drawn from a top or bottom dot, it may switch between top and
// bottom to stay clear; from a left or right dot, between left and right. Older lines: any side.
function fromSidesOf(e) {
  if (e.fromSide === "n" || e.fromSide === "s") return ["n", "s"];
  if (e.fromSide === "e" || e.fromSide === "w") return ["e", "w"];
  return ["n", "e", "s", "w"];
}

// Path for a board line, cached until its cards or the cards near them move.
function linePath(e, ra, rb) {
  const shape = e.shape || "arc";
  const pinned = e.toSide && SIDE_N[e.toSide];
  if (shape !== "jag" && !pinned && !SIDE_N[e.fromSide]) return edgePath(ra, rb, shape);
  const obs = routeObstacles(ra, rb);
  const k = [shape, e.toSide || "", e.fromSide || "", ra.x, ra.y, ra.w, ra.h, rb.x, rb.y, rb.w, rb.h, obs.map((o) => `${o.x},${o.y},${o.w},${o.h}`).join(";")].join("|");
  B.routeCache = B.routeCache || new Map();
  const hit = B.routeCache.get(e.id);
  if (hit && hit.k === k) return hit.v;
  const r = routeEdge(ra, rb, fromSidesOf(e), pinned ? [e.toSide] : ["n", "e", "s", "w"], obs);
  let v;
  if (!r) v = pinned ? edgeBetween(anchor(ra, rb), sidePoint(rb, e.toSide), shape) : edgePath(ra, rb, shape);
  else if (shape === "jag") v = polyPath(r.pts, 6);
  else v = edgeBetween(r.a, r.b, shape);
  B.routeCache.set(e.id, { k, v });
  return v;
}

function edgeBetween(a, b, shape) {
  if (shape === "straight") return { d: `M${a.x},${a.y} L${b.x},${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  if (shape === "jag") return jagPath(a, b);
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const k = clamp(d * 0.4, 24, 220);
  const c1 = { x: a.x + a.nx * k, y: a.y + a.ny * k }, c2 = { x: b.x + b.nx * k, y: b.y + b.ny * k };
  const mid = { x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 };
  return { d: `M${a.x},${a.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`, mid };
}

// Line shapes: "arc" (curve, default), "straight", "jag" (right-angle elbows).
function edgePath(ra, rb, shape) {
  const a = anchor(ra, rb), b = anchor(rb, ra);
  if (shape === "straight") return { d: `M${a.x},${a.y} L${b.x},${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  if (shape === "jag") return jagPath(a, b);
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const k = clamp(d * 0.4, 24, 220);
  const c1 = { x: a.x + a.nx * k, y: a.y + a.ny * k }, c2 = { x: b.x + b.nx * k, y: b.y + b.ny * k };
  const mid = { x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 };
  return { d: `M${a.x},${a.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`, mid };
}

let edgesQueued = false;
function scheduleEdges() {
  if (edgesQueued) return;
  edgesQueued = true;
  requestAnimationFrame(() => {
    edgesQueued = false;
    if (B) { renderEdges(); renderSelTools(); }
  });
}

// A line takes the color of the section it starts in, so a
// board's movements read at a glance. e.color overrides; "auto" or none means follow.
function edgeColorName(e) {
  if (e.color && e.color !== "auto") return e.color;
  const own = secById(e.from);
  if (own) return own.color || "gray";
  const c = cardById(e.from);
  if (!c) return null;
  const s = sectionAt(cardRect(c));
  return s ? s.color || "gray" : null;
}

// The smallest section the middle of `r` is in.
function sectionAt(r) {
  let best = null;
  for (const s of B.layout.sections) if (centerIn(r, s) && (!best || s.w * s.h < best.w * best.h)) best = s;
  return best;
}

// Section label colors, except yellow lines go a shade deeper to hold up on a yellow section.
const edgeTone = (n, pal) => (n === "yellow" && !B.dark ? "#b8860b" : pal[n].label);

function renderEdges() {
  const g = B.els.edgesSvg.querySelector(".wb-edge-g");
  // Each line keeps its own <g>, rewritten only when its markup changes: replacing the
  // whole layer on every pointer move costs a full repaint of every line.
  if (B.edgeG !== g) { B.edgeG = g; B.edgeDom = new Map(); B.edgeDefs = null; g.innerHTML = "<defs></defs>"; }
  const dom = B.edgeDom, live = new Set();
  let labels = "", ends = "";
  const pal = sectionPalette(), used = new Set();
  frameRects = []; frameById = new Map();
  for (const c of B.layout.cards) { const r = cardRect(c); frameRects.push(r); frameById.set(c.id, r); }
  try {
  for (const e of B.layout.edges) {
    const ra = frameById.get(e.from) || objRect(e.from), rb = frameById.get(e.to) || objRect(e.to);
    if (!ra || !rb) continue;
    const { d, mid } = linePath(e, ra, rb);
    const sel = B.selEdge === e.id;
    const cn = sel ? null : edgeColorName(e), col = cn && pal[cn] && edgeTone(cn, pal);
    if (col) used.add(cn);
    const mk = `url(#${sel ? "wb-arrow-sel" : col ? "wb-arrow-" + cn : "wb-arrow"})`, am = arrowsOf(e);
    const marker = (am !== "none" ? ` marker-end="${mk}"` : "") + (am === "both" ? ` marker-start="${mk}"` : "");
    const dim = isDim(e.from) || isDim(e.to) ? " wb-dim" : "";
    const html = `<path class="wb-edge${sel ? " wb-sel" : ""}${e.dash ? " wb-dashed" : ""}${dim}" d="${d}"${marker}${col ? ` style="stroke:${col}"` : ""}/><path class="wb-edge-hit" data-edge="${e.id}" d="${d}"/>`;
    let it = dom.get(e.id);
    if (!it) { it = { el: document.createElementNS("http://www.w3.org/2000/svg", "g"), html: "" }; g.append(it.el); dom.set(e.id, it); }
    if (it.html !== html) { it.el.innerHTML = html; it.html = html; }
    live.add(e.id);
    const fd = B.find && B.find.edges.has(e.id) ? (B.find.cur === "e:" + e.id ? " wb-found wb-found-cur" : " wb-found") : "";
    if (e.label) labels += `<div class="wb-elabel${dim}${fd}" data-edge="${e.id}" style="left:${mid.x}px;top:${mid.y}px">${esc(e.label)}</div>`;
    if (sel) {
      const m0 = d.match(/^M\s*([-\d.e]+)[ ,]([-\d.e]+)/), m1 = d.match(/([-\d.e]+)[ ,]([-\d.e]+)\s*$/);
      if (m0 && m1) ends = `<div class="wb-eend" data-edge="${e.id}" data-end="from" title="Drag to another card or dot" style="left:${m0[1]}px;top:${m0[2]}px"></div><div class="wb-eend" data-edge="${e.id}" data-end="to" title="Drag to another card or dot" style="left:${m1[1]}px;top:${m1[2]}px"></div>`;
    }
  }
  for (const [a, b] of refLinesShown()) {
    const id = `ref:${a}|${b}`, html = `<path class="wb-refline" d="${edgePath(frameById.get(a), frameById.get(b), "arc").d}"/>`;
    let it = dom.get(id);
    if (!it) { it = { el: document.createElementNS("http://www.w3.org/2000/svg", "g"), html: "" }; g.append(it.el); dom.set(id, it); }
    if (it.html !== html) { it.el.innerHTML = html; it.html = html; }
    live.add(id);
  }
  } finally { frameRects = frameById = null; }
  // One arrowhead per line color in use (markers can't take the line's color in every Chromium).
  const defs = [...used].map((n) => `<marker id="wb-arrow-${n}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${arrowSize(B.view.s) / B.view.s}" markerHeight="${arrowSize(B.view.s) / B.view.s}" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${edgeTone(n, pal)}"/></marker>`).join("");
  for (const [id, it] of dom) if (!live.has(id)) { it.el.remove(); dom.delete(id); }
  if (B.edgeDefs !== defs) { g.firstElementChild.innerHTML = defs; B.edgeDefs = defs; }
  if (B.edgeLabels !== labels) { B.els.labelLayer.innerHTML = labels; B.edgeLabels = labels; }
  if (B.edgeEnds !== ends) { B.els.endLayer.innerHTML = ends; B.edgeEnds = ends; }
}

// ---- reference lines: dotted, between cards where one refers to the other. Never saved.

const REF_LINES_KEY = "wb-ref-lines"; // "on" shows them all, per device; otherwise the selected cards'

// Pairs of card ids, worked out again when a card or its text changes.
function refPairs() {
  if (B.refPairs) return B.refPairs;
  const holders = new Map(), pairs = new Map(), cards = B.layout.cards.filter((c) => !c.note && (B.content.get(c.uid) || {}).uids);
  for (const c of cards) for (const uid of B.content.get(c.uid).uids) holders.has(uid) ? holders.get(uid).push(c) : holders.set(uid, [c]);
  for (const c of cards) for (const uid of B.content.get(c.uid).refs.keys()) {
    const to = holders.get(uid) || [];
    if (to.includes(c)) continue; // to something inside itself
    for (const d of to) pairs.set([c.id, d.id].sort().join("|"), [c.id, d.id]);
  }
  return (B.refPairs = [...pairs].map(([key, [a, b]]) => ({ key, a, b })));
}
function refLinesShown() {
  if (B.present || (!B.refLines && !B.sel.size)) return [];
  const pairs = refPairs().filter((p) => B.refLines || B.sel.has(p.a) || B.sel.has(p.b));
  if (!pairs.length) return [];
  const own = new Set(B.layout.edges.map((e) => [e.from, e.to].sort().join("|")));
  return pairs.filter((p) => !own.has(p.key)).map((p) => [p.a, p.b]);
}
function toggleRefLines() {
  B.refLines = !B.refLines;
  localStorage.setItem(REF_LINES_KEY, B.refLines ? "on" : "off");
  renderEdges();
  toast(!B.refLines ? "Reference lines show for selected cards" : refPairs().length ? "Showing all reference lines" : "No cards on this board refer to each other yet");
}

// ---------------------------------------------------------------- view

function applyView() {
  const { x, y, s } = B.view;
  hidePeek();
  B.els.world.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  // Restyling ~all elements on every frame is the expensive part of zooming, so
  // label scaling (--inv) settles after the gesture; level changes apply at once.
  const root = B.els.root;
  const far = s < FAR, vfar = s < 0.11;
  const levelChanged = far !== root.classList.contains("wb-far") || vfar !== root.classList.contains("wb-vfar");
  const setInv = () => {
    if (!B) return;
    root.style.setProperty("--inv", (1 / B.view.s).toFixed(4));
    // Card text scales with the board, so a zoomed-out board stays a
    // true miniature. --tb/--bb stay 1; they remain in the CSS as hooks.
    refreshOverflow();
    // Arrowheads keep one on-screen size, like the lines' non-scaling stroke, until zoomed out.
    const mk = String(arrowSize(B.view.s) / B.view.s);
    B.els.edgesSvg.querySelectorAll("marker").forEach((m) => { m.setAttribute("markerWidth", mk); m.setAttribute("markerHeight", mk); });
    root.classList.toggle("wb-far", B.view.s < FAR);
    root.classList.toggle("wb-vfar", B.view.s < 0.11);
    scheduleFar();
  };
  clearTimeout(B.invTimer);
  if (levelChanged || !B.invSet) { setInv(); B.invSet = true; }
  else B.invTimer = setTimeout(setInv, 90);
  B.els.zoomLabel.textContent = Math.round(s * 100) + "%";
  renderSelTools();
  clearTimeout(B.viewTimer);
  const key = "wb-view-" + B.pageUid, v = { ...B.view };
  B.viewTimer = setTimeout(() => localStorage.setItem(key, JSON.stringify(v)), 300);
}

// ---------------------------------------------------------------- zoomed out
// Below FAR, section labels take free space instead of covering each other, and card titles stay
// readable. Places depend on the zoom and the layout, never on where the board is panned to.

const LABEL_H = 25, LABEL_MAX = 260; // a section label on screen, in px
const TITLE_PX = 12; // a card title's size on screen
const arrowSize = (s) => clamp(ARROW * Math.sqrt(s / FAR), 5, ARROW);

// A place for each section's label, by id: { x, y, w } in screen px from the section's top left
// corner, and `line` ({ x, h, up }, or null) back to the section from a label that had to move away.
//   secs    [{ id, x, y, w, h, lw }]: board units, and `lw` the width on screen its title needs
//   cards   rects to keep clear of if that costs little
function labelSpots(secs, s, cards) {
  const px = (r) => ({ x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s });
  const meet = (a, b, gap) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
  const items = secs.map((c) => ({ c, r: px(c), w: Math.min(c.lw, Math.max(LABEL_MAX, c.w * s)) }));
  const loose = cards.map(px), all = [...items.map((i) => i.r), ...loose];
  const x0 = Math.min(...all.map((r) => r.x)), x1 = Math.max(...all.map((r) => r.x + r.w));
  // A section this one is inside, or overlaps, can't be avoided.
  for (const i of items) i.others = items.filter((o) => o !== i && !meet(i.r, o.r, 0)).map((o) => o.r);

  // The cheapest place for one label, given those already placed.
  const place = ({ r, w, others }, placed) => {
    const sides = [[r.x, 0], [r.x + r.w - w, 3], [r.x + (r.w - w) / 2, 5]];
    let best = null;
    for (let row = 0; row < 16; row++) {
      const away = 28 * row + 7 * row * row; // two short lines are better than one long one
      if (best && away >= best.cost) break;
      for (const up of [true, false]) for (const [x, extra] of sides) {
        const box = { x, y: up ? r.y - 6 - LABEL_H - row * 28 : r.y + r.h + 6 + row * 28, w, h: LABEL_H };
        let cost = away + extra + (up ? 0 : 10) + Math.max(0, x0 - x) + Math.max(0, x + w - x1);
        const worse = () => best && cost >= best.cost;
        if (worse()) continue;
        for (const p of placed) if (meet(box, p.box, 3)) cost += 3000;
        // Against another section it would pass for that section's label, unless a line says otherwise.
        for (const o of others) if (meet(box, o, 3)) cost += 1000; else if (meet({ ...box, y: box.y - 11, h: LABEL_H + 22 }, o, 0)) cost += row ? 10 : 150;
        if (worse()) continue;
        let line = null;
        if (row) {
          const at = clamp(r.x + r.w / 2, x + 5, x + w - 5);
          line = { x: clamp(at, r.x, r.x + r.w), y: up ? box.y + LABEL_H : r.y + r.h, w: 0, h: row * 28 + 6 };
          for (const p of placed) if (meet(line, p.box, 0) || (p.line && meet(p.line, box, 0))) cost += 40;
          for (const o of others) if (meet(line, o, 0)) cost += 40;
          if (worse()) continue;
        }
        let covered = 0;
        for (const c of loose) if (covered < 3 && meet(box, c, 0)) covered++;
        cost += covered * 12;
        if (!worse()) best = { cost, box, line, up };
      }
    }
    return best;
  };

  // Whoever chooses first gets the best spot. Start from the left; after each try, those that did
  // badly choose earlier in the next. The cheapest try wins.
  for (const i of items) i.turn = -i.r.x / 1e6;
  let won = null;
  for (let tries = clamp(Math.ceil(600 / (items.length || 1)), 6, 40); tries && !(won && won.cost < 1); tries--) {
    const placed = [];
    let cost = 0;
    for (const i of [...items].sort((a, b) => b.turn - a.turn)) {
      const p = place(i, placed);
      placed.push({ ...p, i });
      cost += p.cost;
      i.turn += p.cost;
    }
    if (!won || cost < won.cost) won = { cost, placed };
  }
  return new Map(won.placed.map(({ i, box, line, up }) => [i.c.id, {
    x: box.x - i.r.x, y: box.y - i.r.y, w: box.w,
    line: line && { x: line.x - i.r.x, h: line.h, up },
  }]));
}

// How many lines of a readable title fit on a card, or 0 if it has no room or needs none.
function titleLines(r, s, fs) {
  if (s >= FAR || 22 * fs * s >= TITLE_PX || r.w * s < 64 || r.h * s < 18) return 0;
  return clamp(Math.floor((r.h * s - 6) / 14), 1, 4);
}
// A card's title in plain text; for a note, its first line.
function farTitle(c, ct) {
  if (c.note) return (c.text || "").trim() ? plain(noteLineParts(ct.title).rest) : "";
  return plain((ct.title || "").replace(/^\s*>\s+/, ""));
}

const labelWidths = new Map(); // title -> px on screen
let labelPen = null;
function labelWidth(title) {
  if (labelWidths.has(title)) return labelWidths.get(title);
  if (!labelPen) {
    const c = document.createElement("canvas");
    labelPen = (c.getContext && c.getContext("2d")) || { measureText: (t) => ({ width: t.length * 7.5 }) };
    labelPen.font = '650 14px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  }
  const w = Math.ceil(labelPen.measureText(title).width) + 17; // and the padding
  if (labelWidths.size > 500) labelWidths.clear();
  labelWidths.set(title, w);
  return w;
}
const labelledSections = () => B.layout.sections.map((c) => ({ id: c.id, x: c.x, y: c.y, w: c.w, h: c.h, lw: labelWidth(c.title || "Untitled section") }));
// Places at a zoom, kept until the zoom or the layout changes, so that panning costs nothing.
function spotsAt(s) {
  const secs = labelledSections(), cards = B.layout.cards.map(cardRect), key = JSON.stringify([s, secs, cards]);
  if (!B.spots || B.spots.key !== key) B.spots = { key, at: labelSpots(secs, s, cards) };
  return B.spots.at;
}

let farQueued = false;
function scheduleFar() {
  if (farQueued) return;
  farQueued = true;
  requestAnimationFrame(() => {
    farQueued = false;
    if (B) arrangeFar();
  });
}
function arrangeFar() {
  const board = B, { s } = B.view, far = s < FAR;
  if (!far && !B.farOn) return;
  clearTimeout(B.farTimer);
  // Labels hold still while something is dragged.
  if (B.drag && B.drag.moved && B.drag.mode !== "pan") {
    B.farTimer = setTimeout(() => { if (B === board) scheduleFar(); }, 200);
    return;
  }
  B.farOn = far;
  for (const c of B.layout.cards) {
    const el = B.cardEls.get(c.id);
    if (!el) continue;
    const lines = far && !el.classList.contains("wb-imgcard") && el.querySelector(".wb-farlabel").textContent ? titleLines(cardRect(c), s, B.fs) : 0;
    el.classList.toggle("wb-bigtitle", lines > 0);
    if (lines) el.style.setProperty("--lines", String(lines));
  }
  const spots = far && B.layout.sections.length ? spotsAt(s) : new Map();
  for (const [id, el] of B.secEls) {
    const p = spots.get(id), line = p && p.line;
    el.classList.toggle("wb-away", !!line);
    el.classList.toggle("wb-up", !!line && line.up);
    if (!p) continue;
    const put = (k, v) => el.style.setProperty(k, v.toFixed(2));
    put("--lx", p.x); put("--ly", p.y); put("--lw", p.w);
    if (line) { put("--ox", line.x); put("--oh", line.h); }
  }
}

// Shows the title of the card at `target` if it can't be read there, or not all of it.
function peekAt(target) {
  const el = B.view.s < FAR && !B.present && target.closest && target.closest(".wb-card");
  const c = el && !el.classList.contains("wb-editing") && cardById(el.dataset.id), label = c && el.querySelector(".wb-farlabel");
  const whole = c && el.classList.contains("wb-bigtitle") && label.scrollHeight <= label.clientHeight + 2; // not cut off
  const text = c && !whole && 22 * B.fs * B.view.s < TITLE_PX && label.textContent;
  if (!text) return hidePeek();
  if (B.peek && B.peek.id === c.id) return;
  hidePeek();
  const tip = h("div", "wb-peek", { text }), { x, y, s } = B.view, r = cardRect(c), { width, height } = B.els.viewport.getBoundingClientRect();
  B.els.root.append(tip);
  B.peek = { id: c.id, tip };
  const tw = tip.offsetWidth, th = tip.offsetHeight, below = (r.y + r.h) * s + y + 7;
  tip.style.left = clamp((r.x + r.w / 2) * s + x - tw / 2, 6, Math.max(6, width - tw - 6)) + "px";
  tip.style.top = clamp(below + th > height - 6 ? r.y * s + y - th - 7 : below, 6, Math.max(6, height - th - 6)) + "px";
}
function hidePeek() {
  if (!B || !B.peek) return;
  B.peek.tip.remove();
  B.peek = null;
}

function toWorld(cx, cy) {
  const r = B.els.viewport.getBoundingClientRect();
  return { x: (cx - r.left - B.view.x) / B.view.s, y: (cy - r.top - B.view.y) / B.view.s };
}

// The middle of the open space, in window px.
function openCenter() {
  const r = B.els.viewport.getBoundingClientRect(), a = openSpace();
  return [r.left + a.left + a.width / 2, r.top + a.height / 2];
}
const viewCenterWorld = () => toWorld(...openCenter());

function zoomAt(cx, cy, factor) {
  const r = B.els.viewport.getBoundingClientRect();
  const px = cx - r.left, py = cy - r.top;
  const s0 = B.view.s, s1 = clamp(s0 * factor, MIN_ZOOM, 2.5);
  B.view.x = px - ((px - B.view.x) * s1) / s0;
  B.view.y = py - ((py - B.view.y) * s1) / s0;
  B.view.s = s1;
  applyView();
}

function zoomBy(f) {
  animateZoomAt(...openCenter(), f);
}

function animateZoomAt(cx, cy, f) {
  const r = B.els.viewport.getBoundingClientRect();
  const px = cx - r.left, py = cy - r.top;
  const s0 = B.view.s, s1 = clamp(s0 * f, MIN_ZOOM, 2.5);
  animateTo({ x: px - ((px - B.view.x) * s1) / s0, y: py - ((py - B.view.y) * s1) / s0, s: s1 });
}

function animateTo(target, ms = 260) {
  return new Promise((resolve) => {
    const from = { ...B.view }, t0 = performance.now();
    const board = B, tok = (B.animTok = (B.animTok || 0) + 1); // a newer animation takes over
    const step = (now) => {
      if (B !== board || B.animTok !== tok) return resolve();
      const t = clamp((now - t0) / ms, 0, 1), k = 1 - Math.pow(1 - t, 3);
      B.view = { x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k, s: from.s + (target.s - from.s) * k };
      applyView();
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

function boundsOf(ids) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) {
    const r = objRect(id);
    if (!r) continue;
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// The part of the board the outline leaves free, in px from the board's left edge.
function openSpace() {
  const { width, height } = B.els.viewport.getBoundingClientRect(), left = B.outline ? B.els.outline.offsetWidth : 0;
  return { left, width: width - left, height };
}

// The part of that space in plain sight: not under the board's own top bar, however many rows it wraps to.
function sight() {
  const a = openSpace(), bar = B.els.top;
  const top = bar ? Math.max(0, bar.getBoundingClientRect().bottom - B.els.viewport.getBoundingClientRect().top) : 0;
  return { ...a, top, height: a.height - top };
}
// Is any of `r` (board units) in sight?
function inSight(r, a) {
  const { x, y, s } = B.view, x0 = r.x * s + x, y0 = r.y * s + y;
  return x0 < a.left + a.width && x0 + r.w * s > a.left && y0 < a.top + a.height && y0 + r.h * s > a.top;
}

// The view with all of `b` in the middle of that space, at up to 100%.
function viewOf(b, pad) {
  const a = openSpace();
  const s = clamp(Math.min((a.width - pad * 2) / b.w, (a.height - pad * 2 - 50) / b.h), MIN_ZOOM, 1);
  return { s, x: a.left + a.width / 2 - (b.x + b.w / 2) * s, y: a.height / 2 + 25 - (b.y + b.h / 2) * s };
}

// The same for the whole board, with its section labels in sight too when it is zoomed out.
function viewWithLabels(b) {
  let v = viewOf(b, 90);
  if (!B.layout.sections.length) return v;
  const a = sight();
  for (let left = 6; v.s < FAR && left; left--) {
    let x0 = b.x * v.s, y0 = b.y * v.s, x1 = (b.x + b.w) * v.s, y1 = (b.y + b.h) * v.s;
    const spots = spotsAt(v.s);
    for (const c of B.layout.sections) {
      const p = spots.get(c.id), x = c.x * v.s + p.x, y = c.y * v.s + p.y;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + p.w); y0 = Math.min(y0, y); y1 = Math.max(y1, y + LABEL_H);
    }
    v = { s: v.s, x: a.left + a.width / 2 - (x0 + x1) / 2, y: a.top + a.height / 2 - (y0 + y1) / 2 };
    const room = Math.min((a.width - 40) / (x1 - x0), (a.height - 40) / (y1 - y0));
    if (room >= 1 || v.s === MIN_ZOOM) break;
    if (left > 1) v.s = Math.max(MIN_ZOOM, v.s * room * 0.97);
  }
  return v;
}

function fit(animate) {
  const ids = [...B.layout.cards.map((c) => c.id), ...B.layout.sections.map((s) => s.id)];
  const b = boundsOf(ids), a = openSpace();
  const target = b ? viewWithLabels(b) : { x: a.left + a.width / 2, y: a.height / 2, s: 1 };
  if (animate) animateTo(target);
  else { B.view = target; applyView(); }
}

// ---------------------------------------------------------------- Roam's layout
// Where the board sits. Roam's page structure is undocumented, so its selectors are here and
// nowhere else, and a board that can't be docked covers the window instead.
//   B.dock  "docked", "full", or "fallback": covering the window because docking failed

const ROAM = { main: ".roam-main", area: ".roam-body-main", topbar: ".rm-topbar", right: "#right-sidebar", left: ".roam-sidebar-container" };
const DOCK_KEY = "wb-dock";
const savedDock = () => (localStorage.getItem(DOCK_KEY) === "full" ? "full" : "docked");

// The main area below the top bar, relative to `parent`. All three are client rects; `top` may be null.
function dockBox(main, top, parent) {
  const y = top ? Math.max(main.top, top.bottom) : main.top; // the top bar overlaps the main area
  return { left: main.left - parent.left, top: y - parent.top, width: main.right - main.left, height: Math.max(0, main.bottom - y) };
}

function setDock(mode) {
  localStorage.setItem(DOCK_KEY, mode);
  mountBoard(mode);
}

// Moves the board without saving the choice.
function mountBoard(mode) {
  if (B.dock === mode) return;
  onPointerUp({ type: "pointercancel" }); // moving the board loses the pointer, so end any drag here
  exitEdit();
  closeFontMenu();
  const { root, dockBtn } = B.els, docked = mode === "docked";
  const host = docked ? document.querySelector(ROAM.main) : document.body;
  if (!host) return fallBack("no " + ROAM.main);
  B.dock = mode;
  host.append(root);
  if (B.outline) B.els.outline.lastElementChild.scrollTop = B.olAt || 0; // moving the board loses it
  root.classList.toggle("wb-docked", docked);
  dockBtn.innerHTML = docked ? ICON_FULL : ICON_DOCK;
  dockBtn.title = docked ? "Full screen" : "Dock beside Roam's sidebar";
  placeBoard();
}

function fallBack(why) {
  console.warn("[blackboard] docking unavailable: " + why);
  // If Roam took the board off the page mid-edit, the cursor went with it. Put it back, so that
  // ending the edit saves the text.
  const { root } = B.els, ta = !root.isConnected && root.querySelector(".wb-editing textarea");
  if (ta) { document.body.append(root); ta.focus(); }
  mountBoard("fallback");
}

// Sizes the board. If its corner moved, the view shifts the other way, so cards hold still on screen.
function placeBoard() {
  if (!B) return;
  const { root } = B.els;
  let box = null;
  if (B.dock === "docked") {
    const area = document.querySelector(ROAM.area), bar = document.querySelector(ROAM.topbar);
    if (!root.isConnected) return fallBack("Roam removed the board");
    if (!area) return fallBack("no " + ROAM.area);
    const p = root.offsetParent || document.body, pr = p.getBoundingClientRect();
    const parent = { left: pr.left + p.clientLeft - p.scrollLeft, top: pr.top + p.clientTop - p.scrollTop };
    box = dockBox(area.getBoundingClientRect(), bar && bar.getBoundingClientRect(), parent);
    followRoam([root, area, bar]);
  } else followRoam([root]);
  for (const k of ["left", "top", "width", "height"]) root.style[k] = box ? box[k] + "px" : "";
  const was = B.at, at = (B.at = root.getBoundingClientRect());
  fitOutline();
  if (!was || sameBox(was, at)) return;
  closeFontMenu(); // it was placed for the old size
  const dx = was.left - at.left, dy = was.top - at.top, d = B.drag;
  if (d) d.vr = null;
  if (dx || dy) {
    B.view.x += dx;
    B.view.y += dy;
    if (d && d.mode === "pan") { d.vx += dx; d.vy += dy; }
    applyView();
  } else renderSelTools();
  placeFmtBar();
}
const sameBox = (a, b) => ["left", "top", "width", "height"].every((k) => a[k] === b[k]);

// Watches the sizes the box depends on. An element taken off the page reports a size of 0, so
// this also notices Roam removing the board or replacing its main area.
function followRoam(els) {
  if (B.follows && els.length === B.follows.length && els.every((el, i) => el === B.follows[i])) return;
  B.follows = els;
  B.dockRO = B.dockRO || new ResizeObserver(() => placeBoard());
  B.dockRO.disconnect();
  for (const el of els) if (el) B.dockRO.observe(el);
}

// Resolves once the box has held for 150ms (Roam's sidebar slides open), or after a second.
async function whenSettled() {
  const board = B, start = Date.now();
  let at = B && B.at, since = start;
  while (B && B === board && Date.now() - start < 1000) {
    await sleep(25);
    if (B !== board) return;
    placeBoard();
    if (!sameBox(at, B.at)) { at = B.at; since = Date.now(); }
    else if (Date.now() - since >= 150) return;
  }
}

// During a drag: is the pointer over Roam's sidebar or top bar, the outline, or outside the
// window (null)? Nothing can be dropped there.
const offBoard = (under) => !under || !B.els.root.contains(under) || !!under.closest(".wb-outline");

// The parts of Roam in use beside a docked board: its sidebars and top bar.
const inRoamChrome = (target) => !!(target && target.closest && target.closest([ROAM.right, ROAM.topbar, ROAM.left].join()));
const inTopBar = (target) => !!(target && target.closest && target.closest(ROAM.topbar));
const inSidebar = (target) => !!(target && target.closest && target.closest(ROAM.right));

// Is Roam's right sidebar open? Its API doesn't say. True if it can't be found.
function sidebarShown() {
  const side = document.querySelector(ROAM.right), r = side && side.getBoundingClientRect();
  return !r || (r.width > 0 && r.left < window.innerWidth);
}

// ---------------------------------------------------------------- find
// ⌘F: a bar under the top bar. Matches cards (title and everything shown on them,
// notes included), section names and line labels; every word must appear.
function openFind() {
  if (!B || B.present) return;
  if (B.find) { B.find.input.focus(); B.find.input.select(); return; }
  const bar = h("div", "wb-find wb-pill");
  const input = h("input", "wb-input", { placeholder: "Find on board" });
  input.spellcheck = false;
  const count = h("span", "wb-find-count");
  const ib = (svg, title, fn) => h("button", "wb-btn wb-icon", { html: svg, title, onclick: fn });
  bar.append(h("span", "wb-find-ico", { html: ICON_SEARCH }), input, count,
    ib(ICON_UP, "Previous (⇧Enter)", () => stepFind(-1)),
    ib(ICON_DOWN, "Next (Enter)", () => stepFind(1)),
    ib(ICON_CLOSE, "Close (Esc)", () => closeFind(true)));
  const top = B.els.root.classList.contains("wb-chrome-off") ? 0 : B.els.root.querySelector(".wb-top").getBoundingClientRect().bottom - B.els.root.getBoundingClientRect().top;
  bar.style.top = top + 10 + "px";
  B.els.root.append(bar);
  B.find = { bar, input, count, q: "", hits: [], cur: null, edges: new Set(), marked: [] };
  input.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Enter") { ev.preventDefault(); clearTimeout(B.find.t); runFind(); stepFind(ev.shiftKey ? -1 : 1); }
    else if (ev.key === "Escape") { ev.preventDefault(); closeFind(true); }
    else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "g") { ev.preventDefault(); stepFind(ev.shiftKey ? -1 : 1); }
    else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "f") { ev.preventDefault(); input.select(); }
  });
  input.addEventListener("input", () => { clearTimeout(B.find.t); B.find.t = setTimeout(() => runFind(true), 80); });
  // Start from the selected text, if any.
  const pre = String(window.getSelection() || "").trim();
  if (pre && pre.length < 80 && !pre.includes("\n")) { input.value = pre; runFind(true); }
  input.focus();
  input.select();
}

function scheduleFind() {
  if (!B.find || B.find.pending) return;
  B.find.pending = true;
  requestAnimationFrame(() => { if (B && B.find) { B.find.pending = false; runFind(false); } });
}

function findTerms(q) {
  return q.toLowerCase().split(/\s+/).filter(Boolean);
}

function clearMarks() {
  for (const el of B.find.marked) {
    for (const m of [...el.querySelectorAll("mark.wb-hit")]) m.replaceWith(document.createTextNode(m.textContent));
    el.normalize();
  }
  B.find.marked = [];
}

// Wrap each occurrence of the terms in el's text with <mark>.
function markText(el, terms) {
  if (!el) return;
  const re = new RegExp(terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let any = false;
  for (const n of nodes) {
    const t = n.nodeValue;
    re.lastIndex = 0;
    if (!re.test(t)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0, m;
    while ((m = re.exec(t))) {
      if (!m[0]) { re.lastIndex++; continue; }
      frag.append(t.slice(last, m.index), h("mark", "wb-hit", { text: m[0] }));
      last = m.index + m[0].length;
    }
    frag.append(t.slice(last));
    n.replaceWith(frag);
    any = true;
  }
  if (any) B.find.marked.push(el);
}

// Recompute the matches. jump: bring the first one into view if none is showing.
function runFind(jump) {
  const F = B.find;
  F.q = F.input.value.trim();
  const terms = findTerms(F.q);
  clearMarks();
  for (const el of B.els.root.querySelectorAll(".wb-found, .wb-found-cur")) el.classList.remove("wb-found", "wb-found-cur");
  F.edges = new Set();
  const hits = [];
  if (terms.length) {
    const has = (txt) => { const l = txt.toLowerCase(); return terms.every((t) => l.includes(t)); };
    for (const c of B.layout.cards) {
      const el = B.cardEls.get(c.id);
      if (!el) continue;
      const tEl = el.querySelector(".wb-title"), bEl = el.querySelector(".wb-body");
      if (!has(tEl.textContent + "\n" + bEl.textContent)) continue;
      const r = cardRect(c);
      hits.push({ key: "c:" + c.id, id: c.id, el, x: r.x, y: r.y, w: r.w, h: r.h });
      el.classList.add("wb-found");
      markText(tEl, terms); markText(bEl, terms);
    }
    for (const sc of B.layout.sections) {
      const el = B.secEls.get(sc.id);
      if (!el || !has(sc.title || "")) continue;
      hits.push({ key: "s:" + sc.id, id: sc.id, el, x: sc.x, y: sc.y - 30, w: Math.min(sc.w, 400), h: 30 });
      el.classList.add("wb-found");
      markText(el.querySelector(".wb-sec-label"), terms);
    }
    for (const e of B.layout.edges) {
      if (!e.label || !has(e.label)) continue;
      const ra = objRect(e.from), rb = objRect(e.to);
      if (!ra || !rb) continue;
      const { mid } = linePath(e, ra, rb);
      hits.push({ key: "e:" + e.id, id: e.id, edge: true, x: mid.x - 40, y: mid.y - 12, w: 80, h: 24 });
      F.edges.add(e.id);
    }
  }
  // Reading order on the page: rows top to bottom, then left to right.
  hits.sort((a, b) => Math.round(a.y / 60) - Math.round(b.y / 60) || a.x - b.x);
  F.hits = hits;
  if (!hits.some((x) => x.key === F.cur)) F.cur = null;
  B.els.root.classList.toggle("wb-finding", !!terms.length);
  if (jump && hits.length && !F.cur) {
    const vis = hits.find(onScreen);
    F.cur = (vis || hits[0]).key;
    if (!vis) goToHit(hits[0]);
  }
  showFindState();
}

function onScreen(hit) {
  const a = openSpace(), s = B.view.s;
  const x = hit.x * s + B.view.x - a.left, y = hit.y * s + B.view.y;
  return x > 0 && y > 60 && x + Math.min(hit.w * s, 200) < a.width && y + Math.min(hit.h * s, 80) < a.height;
}

function showFindState() {
  const F = B.find, i = F.hits.findIndex((x) => x.key === F.cur);
  F.count.textContent = !F.q ? "" : !F.hits.length ? "No matches" : `${i < 0 ? "–" : i + 1} of ${F.hits.length}`;
  F.bar.classList.toggle("wb-find-none", !!F.q && !F.hits.length);
  for (const x of F.hits) if (x.el) x.el.classList.toggle("wb-found-cur", x.key === F.cur);
  renderEdges();
}

function stepFind(d) {
  const F = B && B.find;
  if (!F || !F.hits.length) return;
  const i = F.hits.findIndex((x) => x.key === F.cur);
  const hit = F.hits[i < 0 ? (d > 0 ? 0 : F.hits.length - 1) : (i + d + F.hits.length) % F.hits.length];
  F.cur = hit.key;
  showFindState();
  goToHit(hit);
}

// Center the match; zoom in to a readable size if the board is far out.
function goToHit(hit) {
  const vr = openSpace();
  let s = B.view.s < 0.55 ? 0.9 : B.view.s;
  s = Math.min(s, Math.max(MIN_ZOOM, (vr.width - 120) / hit.w), Math.max(MIN_ZOOM, (vr.height - 200) / hit.h));
  const cx = hit.x + hit.w / 2, cy = hit.y + Math.min(hit.h, (vr.height - 200) / s) / 2;
  animateTo({ s, x: vr.left + vr.width / 2 - cx * s, y: vr.height / 2 + 20 - cy * s }, 320);
  // Scroll a tall card's text to the first highlighted word.
  const m = hit.el && hit.el.querySelector("mark.wb-hit"), inner = hit.el && hit.el.firstElementChild;
  if (m && inner && inner.scrollHeight > inner.clientHeight + 2) {
    const top = m.getBoundingClientRect().top - inner.getBoundingClientRect().top + inner.scrollTop;
    inner.scrollTop = Math.max(0, top - inner.clientHeight / 3);
  }
}

// keepSel: leave the current match selected, ready to act on.
function closeFind(keepSel) {
  const F = B && B.find;
  if (!F) return;
  clearTimeout(F.t);
  clearMarks();
  for (const el of B.els.root.querySelectorAll(".wb-found, .wb-found-cur")) el.classList.remove("wb-found", "wb-found-cur");
  B.els.root.classList.remove("wb-finding");
  F.bar.remove();
  const cur = keepSel && F.hits.find((x) => x.key === F.cur);
  B.find = null;
  if (cur && cur.edge) { B.sel.clear(); B.selEdge = cur.id; refreshSelClasses(); }
  else if (cur) select([cur.id]);
  else renderEdges();
}

// ---------------------------------------------------------------- selection

function select(ids, additive) {
  if (!additive) B.sel.clear();
  for (const id of ids) B.sel.add(id);
  B.selEdge = null;
  refreshSelClasses();
}
function toggleSel(id) {
  B.sel.has(id) ? B.sel.delete(id) : B.sel.add(id);
  B.selEdge = null;
  refreshSelClasses();
}
function clearSel() {
  B.sel.clear();
  B.selEdge = null;
  refreshSelClasses();
}
function refreshSelClasses() {
  for (const [id, el] of B.cardEls) el.classList.toggle("wb-sel", B.sel.has(id));
  for (const [id, el] of B.secEls) el.classList.toggle("wb-sel", B.sel.has(id));
  renderEdges();
  renderSelTools();
  markOutline();
}

function inside(r, s) {
  return r.x >= s.x && r.y >= s.y && r.x + r.w <= s.x + s.w && r.y + r.h <= s.y + s.h;
}
function centerIn(r, s) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h;
}

// Cards and sections that travel with a section when it moves.
function sectionMembers(sec) {
  const out = [];
  for (const c of B.layout.cards) if (centerIn(cardRect(c), sec)) out.push(c.id);
  for (const s of B.layout.sections) if (s.id !== sec.id && inside(s, sec)) out.push(s.id);
  return out;
}

// The toolbar as a free box at (x, y) in the board window, kept on screen and off the outline.
function placeFree(box, x, y) {
  box.classList.add("wb-free");
  const vr = B.els.viewport.getBoundingClientRect(), x0 = openSpace().left + 6;
  box.style.left = clamp(x, x0, Math.max(x0, vr.width - box.offsetWidth - 6)) + "px";
  box.style.top = clamp(y, 6, Math.max(6, vr.height - box.offsetHeight - 6)) + "px";
}
// A line's toolbar goes beside the spot that was clicked, on whichever side covers
// the least of the line (sampled along its real, routed path).
function placeLineTools(box) {
  const id = B.selEdge, path = B.els.edgesSvg.querySelector(`.wb-edge-hit[data-edge="${id}"]`);
  const vr = B.els.viewport.getBoundingClientRect();
  if (!path) return placeFree(box, 20, 80);
  const m = path.getScreenCTM(), len = path.getTotalLength();
  const toScr = (p) => ({ x: p.x * m.a + p.y * m.c + m.e - vr.left, y: p.x * m.b + p.y * m.d + m.f - vr.top });
  const pts = [], step = Math.max(4, len / 240);
  for (let l = 0; l <= len; l += step) pts.push(toScr(path.getPointAtLength(l)));
  let at = B.edgeAt && B.edgeAt.id === id ? { x: B.edgeAt.x * B.view.s + B.view.x, y: B.edgeAt.y * B.view.s + B.view.y } : toScr(path.getPointAtLength(len / 2));
  const W = box.offsetWidth, H = box.offsetHeight, g = 16;
  const topBar = B.els.root.querySelector(".wb-top").getBoundingClientRect().bottom - vr.top + 8;
  const fit = (x, y) => ({ x: clamp(x, 6, Math.max(6, vr.width - W - 6)), y: clamp(y, topBar, Math.max(topBar, vr.height - H - 6)) });
  const cands = [];
  for (const d of [1, 2.5, 5]) {
    cands.push(fit(at.x - W / 2, at.y - g * d - H), fit(at.x - W / 2, at.y + g * d));
    cands.push(fit(at.x + g * d, at.y - H / 2), fit(at.x - g * d - W, at.y - H / 2));
  }
  // Clear of the whole line: just above or below it.
  const ys = pts.map((p) => p.y);
  cands.push(fit(at.x - W / 2, Math.min(...ys) - g - H), fit(at.x - W / 2, Math.max(...ys) + g));
  // Lightly prefer not covering the two things the line joins.
  const e = B.layout.edges.find((x) => x.id === id);
  const ends = [e && objRect(e.from), e && objRect(e.to)].filter(Boolean).map((r) => ({ x: r.x * B.view.s + B.view.x, y: r.y * B.view.s + B.view.y, w: r.w * B.view.s, h: r.h * B.view.s }));
  const pad = 6;
  let best = null;
  cands.forEach((c, i) => {
    let n = 0;
    for (const p of pts) if (p.x > c.x - pad && p.x < c.x + W + pad && p.y > c.y - pad && p.y < c.y + H + pad) n++;
    let cover = 0;
    for (const r of ends) cover += Math.max(0, Math.min(c.x + W, r.x + r.w) - Math.max(c.x, r.x)) * Math.max(0, Math.min(c.y + H, r.y + r.h) - Math.max(c.y, r.y));
    const score = n * 1e6 + cover + i * 50; // near the click first, all else equal
    if (!best || score < best.score) best = { ...c, score };
  });
  placeFree(box, best.x, best.y);
}
// A grip at the toolbar's left end: drag it anywhere; it stays there while the selection does.
function toolGrip(box, key) {
  const grip = h("div", "wb-grip", { title: "Drag to move this toolbar" });
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const vr = B.els.viewport.getBoundingClientRect(), br = box.getBoundingClientRect();
    const ox = e.clientX - br.left, oy = e.clientY - br.top;
    const move = (ev) => {
      if (!B) return;
      B.toolPin = { key, x: ev.clientX - vr.left - ox, y: ev.clientY - vr.top - oy };
      placeFree(box, B.toolPin.x, B.toolPin.y);
    };
    const up = () => { window.removeEventListener("pointermove", move, true); window.removeEventListener("pointerup", up, true); };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
  });
  return grip;
}

function renderSelTools() {
  const box = B.els.seltools;
  const ids = [...B.sel];
  const hide = () => { box.style.display = "none"; dropToolMenu(); };
  if ((!ids.length && !B.selEdge) || B.drag || B.editing) { box._key = null; return hide(); }
  const cards = ids.filter((id) => cardById(id)), secs = ids.filter((id) => secById(id));
  let anchorPt;
  if (B.selEdge) {
    const e = B.layout.edges.find((x) => x.id === B.selEdge);
    const ra = e && objRect(e.from), rb = e && objRect(e.to);
    if (!ra || !rb) return hide();
    anchorPt = { x: 0, y: 0 }; // placed beside the line below, by placeLineTools
  } else {
    const b = boundsOf(ids);
    if (!b) return hide();
    anchorPt = { x: b.x + b.w / 2, y: b.y - (secs.length ? 40 / B.view.s : 0) };
  }
  const vr = B.els.viewport.getBoundingClientRect(), seen = sight();
  if (!B.selEdge && !inSight(boundsOf(ids), seen)) return hide();
  const sx = anchorPt.x * B.view.s + B.view.x, sy = anchorPt.y * B.view.s + B.view.y;
  const all = boundsOf(ids), low = all ? (all.y + all.h) * B.view.s + B.view.y : 0;
  box.style.display = "flex";
  const key = (B.selEdge || "") + "|" + ids.join(",");
  if (B.toolPin && B.toolPin.key !== key) B.toolPin = null;
  const place = () => {
    if (!B || B.els.seltools !== box) return; // the board closed before this frame
    if (B.toolPin) return placeFree(box, B.toolPin.x, B.toolPin.y);
    if (B.selEdge) return placeLineTools(box);
    box.classList.remove("wb-free");
    const half = box.offsetWidth / 2 + 10, x0 = openSpace().left + half;
    box.style.left = clamp(sx, x0, Math.max(x0, vr.width - half)) + "px";
    // Above what is selected, or if the bar leaves no room there, below it.
    const least = seen.top + box.offsetHeight + 24, under = low + box.offsetHeight + 24;
    box.style.top = (sy < least && under >= least && under <= vr.height ? under : clamp(sy, least, vr.height)) + "px";
    placeToolMenu();
  };
  if (box._key === key) return place();
  requestAnimationFrame(place);
  dropToolMenu();
  box._key = key;
  box.innerHTML = "";
  box.append(toolGrip(box, key));
  const btn = (label, title, fn) => h("button", "wb-btn", { text: label, title, onclick: fn });
  if (B.selEdge) {
    const e = B.layout.edges.find((x) => x.id === B.selEdge);
    // Icon buttons; the chosen style also becomes the default for new lines on this device.
    const icon = (svg, title, on, fn) => {
      const b = h("button", "wb-btn wb-icon" + (on ? " wb-on" : ""), { title, html: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>` });
      b.onclick = fn;
      return b;
    };
    const setStyle = (k, v) => mutate(() => {
      e[k] = v;
      if (k === "arrows") delete e.arrow;
      const st = edgeStyle();
      st[k] = v;
      localStorage.setItem(EDGE_STYLE_KEY, JSON.stringify(st));
    });
    const am = arrowsOf(e), sh = e.shape || "arc";
    // Color: Auto follows the section the line starts in; a dot pins a color.
    const auto = h("button", "wb-dot wb-dot-auto" + (!e.color || e.color === "auto" ? " wb-on" : ""), { title: "Auto: color of the section the line starts in" });
    auto.onclick = () => mutate(() => delete e.color);
    box.append(auto);
    const spal = sectionPalette();
    for (const name of Object.keys(spal)) {
      const dot = h("button", "wb-dot" + (e.color === name ? " wb-on" : ""), { title: name });
      dot.style.background = spal[name].label;
      dot.onclick = () => mutate(() => (e.color = name));
      box.append(dot);
    }
    box.append(h("div", "wb-sep"));
    const head = (x, y, dir) => `<path d="M${x - 5 * dir},${y - 4.5} L${x},${y} L${x - 5 * dir},${y + 4.5}"/>`;
    box.append(
      icon(`<path d="M4 12h16"/>`, "No arrow", am === "none", () => setStyle("arrows", "none")),
      icon(`<path d="M4 12h15"/>${head(20, 12, 1)}`, "Arrow", am === "end", () => setStyle("arrows", "end")),
      icon(`<path d="M5 12h14"/>${head(20, 12, 1)}${head(4, 12, -1)}`, "Arrows both ways", am === "both", () => setStyle("arrows", "both")),
      h("div", "wb-sep"),
      icon(`<path d="M5 19 C5 9 10 5 19 5"/>`, "Arc", sh === "arc", () => setStyle("shape", "arc")),
      icon(`<path d="M5 19 L19 5"/>`, "Straight", sh === "straight", () => setStyle("shape", "straight")),
      icon(`<path d="M4 18h6.5a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 1 13.5 6H20"/>`, "Right angle", sh === "jag", () => setStyle("shape", "jag")),
      h("div", "wb-sep"),
      icon(`<path d="M4 12h3M10.5 12h3M17 12h3"/>`, e.dash ? "Dashed (click for solid)" : "Solid (click for dashed)", !!e.dash, () => mutate(() => (e.dash ? delete e.dash : (e.dash = true)))),
      h("div", "wb-sep")
    );
    const input = h("input", "wb-input", { placeholder: "Label…" });
    input.value = e.label || "";
    input.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter" || ev.key === "Escape") input.blur();
    });
    input.addEventListener("change", () => mutate(() => (e.label = input.value.trim())));
    box.append(
      endSideBtn(e),
      btn("Flip", "Reverse direction", () => mutate(() => { [e.from, e.to] = [e.to, e.from]; delete e.toSide; delete e.fromSide; })),
      input,
      btn("Delete", "Delete line", () => mutate(() => (B.layout.edges = B.layout.edges.filter((x) => x.id !== e.id))))
    );
    return;
  }
  const one = cards.length === 1 && !secs.length && cardById(cards[0]);
  box.append(colorButton(cards, secs), h("div", "wb-sep"));
  if (one) {
    box.append(btn("Edit", one.note ? "Edit note (Enter or double-click)" : "Edit card (Enter or double-click)", () => enterEdit(one.id)));
    if (one.note) box.append(btn("Make block", "Turn this note into a real block on this page", () => noteToBlock(one.id)));
    else box.append(
      btn("Open", "Open in Roam's sidebar (O)", () => showCard(one.id, { open: true })),
      btn("Split", "Turn this card's top-level children into cards", () => splitCard(one.id)),
      ...refsButton(one)
    );
    const more = h("button", "wb-btn wb-icon", { html: ICON_MORE, title: "More", onclick: () => toggleToolMenu(more, "", (menu) => {
      const item = (label, key, fn) => {
        const b = h("button", "wb-menu-item wb-plain", { onclick: () => { dropToolMenu(); fn(); } });
        b.append(h("span", "", { text: label }), h("span", "wb-menu-key", { text: keyNames(key) }));
        menu.append(b);
      };
      item("Wrap in a section", "S", wrapSection);
      const box = pickedBlock() && (B.content.get(one.uid).title.match(CHECKBOX_RE) || [])[2];
      if (pickedBlock()) item(box === "TODO" ? "Mark as done" : box ? "Remove the checkbox" : "Make a to-do", "⌘Enter", () => cycleTask(one.id));
      if (one.h) item("Auto height", "", () => mutate(() => delete one.h));
      if (!one.note) item("Open in Roam", "", () => openInRoam(one.uid));
      item("Remove from board", "⌫", removeSelection);
    }) });
    box.append(more);
    return;
  }
  if (cards.length && !secs.length) box.append(btn("Section", "Wrap in a section (S)", wrapSection));
  if (secs.length === 1 && !cards.length) box.append(btn("Rename", "Rename section", () => renameSection(secs[0])));
  box.append(btn("Remove", "Remove from board (blocks are kept)", removeSelection));
}

// Shows the color of what is selected (the first of several), and opens the choices.
function colorButton(cards, secs) {
  const palette = cards.length ? cardPalette() : sectionPalette(), paint = (name) => (cards.length ? palette[name] : palette[name].label);
  const now = cards.length ? cardById(cards[0]).color || "none" : secById(secs[0]).color;
  const dot = (tag, name, attrs) => { const d = h(tag, "wb-dot", attrs); if (palette[name]) d.style.background = paint(name); return d; };
  const pick = (name) => {
    dropToolMenu();
    mutate(() => {
      for (const id of cards) cardById(id).color = name === "none" ? undefined : name;
      if (!cards.length) for (const id of secs) secById(id).color = name;
    });
  };
  const b = h("button", "wb-btn wb-icon wb-colorbtn", { title: "Color", onclick: () => toggleToolMenu(b, " wb-colors", (menu) => {
    for (const name of Object.keys(palette)) {
      const d = dot("button", name, { title: name, onclick: () => pick(name) });
      if (name === now) d.classList.add("wb-on");
      menu.append(d);
    }
  }) });
  b.append(dot("span", now));
  return b;
}

// A small menu under one of the toolbar's buttons. It moves with the toolbar, and goes with it.
function toggleToolMenu(anchor, cls, fill) {
  const open = B.toolMenu, mine = open && open.menu.isConnected && open.anchor === anchor;
  closeFontMenu();
  B.toolMenu = null;
  if (mine) return;
  const menu = h("div", "wb-menu wb-pill wb-toolmenu" + cls);
  fill(menu);
  B.els.root.append(menu);
  B.toolMenu = { menu, anchor };
  placeToolMenu();
  closeOnPressOutside(menu, anchor);
}
function dropToolMenu() {
  if (B.toolMenu) B.toolMenu.menu.remove();
  B.toolMenu = null;
}
function placeToolMenu() {
  if (!B.toolMenu) return;
  const { menu, anchor } = B.toolMenu, r = anchor.getBoundingClientRect(), br = B.els.root.getBoundingClientRect();
  const under = r.bottom - br.top + 8, over = r.top - br.top - menu.offsetHeight - 8;
  menu.style.top = (under + menu.offsetHeight > br.height - 8 && over > 8 ? over : under) + "px";
  menu.style.left = clamp(r.left - br.left - 6, 8, Math.max(8, br.width - menu.offsetWidth - 8)) + "px";
}

function mutate(fn) {
  const before = snap();
  fn();
  pushUndo(before);
  renderAll();
  scheduleSave();
  B.els.seltools._key = null;
  renderSelTools();
}

// ---------------------------------------------------------------- pointer

function hitInfo(target) {
  const roam = target.closest(".wb-roam");
  if (roam) return { kind: "roam" };
  const grip = target.closest(".wb-pull");
  if (grip && grip.closest(".wb-card")) return { kind: "pull", id: grip.closest(".wb-card").dataset.id, uid: grip.parentElement.dataset.uid };
  const eend = target.closest(".wb-eend");
  if (eend) return { kind: "eend", id: eend.dataset.edge, end: eend.dataset.end };
  const handle = target.closest(".wb-handle");
  if (handle) return { kind: "handle", id: handle.closest(".wb-card, .wb-section").dataset.id, side: handle.dataset.side };
  const rs = target.closest(".wb-rs");
  if (rs) {
    const host = rs.closest(".wb-card, .wb-section");
    return { kind: "resize", id: host.dataset.id, edge: rs.dataset.rs };
  }
  const card = target.closest(".wb-card");
  // Zoomed out to miniatures, a link is only part of its card.
  if (card) return { kind: "card", id: card.dataset.id, link: B.view.s < FAR ? null : target.closest("[data-page], [data-ref], [data-href]") };
  const label = target.closest(".wb-sec-label");
  if (label) return { kind: "seclabel", id: label.closest(".wb-section").dataset.id, editing: label.getAttribute("contenteditable") === "true" };
  const edge = target.closest("[data-edge]");
  if (edge) return { kind: "edge", id: edge.dataset.edge };
  const sec = target.closest(".wb-section");
  if (sec) return { kind: "secbody", id: sec.dataset.id };
  return { kind: "empty" };
}

// ---- fingers
// One finger pans, or moves what is selected; a tap selects. Two pan and zoom. Held still, a finger
// selects one more card, or draws a box from open canvas. A pen works like a mouse.
//   B.fingers  pointer id -> where that finger is
//   B.pinch    the point between two fingers, and how far apart they are
const HOLD_MS = 450, TAP_SLOP = 8, TWICE_NEAR = 30; // px

function betweenFingers() {
  const [a, b] = [...B.fingers.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
}
// These say whether the press, move or release has been dealt with.
function fingerDown(e) {
  if (e.isPrimary) { B.fingers.clear(); B.pinch = null; } // one whose release never came
  B.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (B.fingers.size === 1) return false;
  if (B.fingers.size > 2) return true;
  const d = B.drag;
  if (d && d.mode === "move" && d.moved) {
    // The first finger was only on its way to this.
    for (const it of d.items) { it.o.x = it.x0; it.o.y = it.y0; }
    d.moved = false;
  }
  onPointerUp({ type: "pointercancel" });
  renderAll();
  B.pinch = betweenFingers();
  try { B.els.viewport.setPointerCapture(e.pointerId); } catch (x) {}
  return true;
}
function fingerMove(e) {
  if (!B.fingers.has(e.pointerId)) return true; // in Roam's editor
  B.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!B.pinch) return false;
  const was = B.pinch, now = (B.pinch = betweenFingers());
  B.view.x += now.x - was.x;
  B.view.y += now.y - was.y;
  zoomAt(now.x, now.y, now.d / was.d);
  return true;
}
function fingerUp(e) {
  if (!B.fingers.delete(e.pointerId)) return true;
  if (!B.pinch) return false;
  B.pinch = B.fingers.size > 1 ? betweenFingers() : null;
  const [left] = B.fingers.values();
  if (!B.pinch && left) B.drag = { mode: "pan", sx: left.x, sy: left.y, vx: B.view.x, vy: B.view.y, moved: true };
  return true;
}
function onHold(d) {
  if (!B || B.drag !== d || d.moved) return;
  d.held = true;
  if (d.grab) toggleSel(d.grab);
  else d.mode = "marquee";
}

function onPointerDown(e) {
  if (!B || B.palette) return;
  const finger = e.pointerType === "touch", noHover = finger || e.pointerType === "pen";
  B.els.root.classList.toggle("wb-touch", noHover);
  setTimeout(placeFmtBar, 0);
  let hit = hitInfo(e.target);
  if (hit.kind === "roam" || (hit.kind === "seclabel" && hit.editing)) return;
  if (finger && fingerDown(e)) return;
  // Without a hover to show them, a card's dots, grips and edges can be used once it is selected.
  if (noHover && /^(handle|resize|pull)$/.test(hit.kind) && !B.sel.has(hit.id)) hit = { kind: cardById(hit.id) ? "card" : "secbody", id: hit.id };
  const onThing = hit.kind === "card" || hit.kind === "seclabel";
  const vp = B.els.viewport;
  const p = toWorld(e.clientX, e.clientY);
  const base = { sx: e.clientX, sy: e.clientY, wx: p.x, wy: p.y, moved: false };

  // Hand tool: hold Space or ⌘, or drag with the right or middle button, anywhere on the board.
  if (e.button === 1 || e.button === 2 || B.space || handKey(e)) {
    B.drag = { ...base, mode: "pan", vx: B.view.x, vy: B.view.y };
    B.els.root.classList.add("wb-panning");
  } else if (hit.kind === "eend") {
    exitEdit();
    const ed = B.layout.edges.find((x) => x.id === hit.id);
    if (ed) B.drag = { ...base, mode: "reconnect", edge: ed, end: hit.end, from: hit.end === "to" ? ed.from : ed.to };
  } else if (hit.kind === "handle") {
    exitEdit();
    B.drag = { ...base, mode: "connect", from: hit.id, side: hit.side };
  } else if (hit.kind === "pull") {
    exitEdit();
    B.drag = { ...base, mode: "pull", from: hit.id, uid: hit.uid };
  } else if (hit.kind === "resize") {
    const o = objById(hit.id), r = objRect(hit.id);
    B.drag = { ...base, mode: "resize", id: hit.id, edge: hit.edge, x0: r.x, y0: r.y, w0: r.w, h0: r.h, before: snap(), isCard: !!cardById(hit.id) };
    if (!o) B.drag = null;
  } else if (finger && hit.kind !== "edge" && !(onThing && (B.sel.has(hit.id) || B.editing === hit.id))) {
    exitEdit();
    const d = (B.drag = { ...base, mode: "pan", vx: B.view.x, vy: B.view.y, tap: true, grab: onThing ? hit.id : null, link: hit.link });
    setTimeout(() => onHold(d), HOLD_MS);
  } else if (hit.link && B.editing !== hit.id) {
    // Opens on release, unless it's a Mac's right-click (Control). The card is selected only if
    // this turns into a drag.
    exitEdit();
    B.drag = { ...base, mode: "move", before: startStep(), grab: hit.id, link: hit.link, side: e.shiftKey, menu: e.ctrlKey };
  } else if (hit.kind === "card" || hit.kind === "seclabel") {
    if (B.editing && B.editing !== hit.id) exitEdit();
    if (B.editing === hit.id) return;
    const wasOnly = hit.kind === "card" && B.sel.size === 1 && B.sel.has(hit.id) && !e.shiftKey && e.detail < 2;
    if (e.shiftKey) toggleSel(hit.id);
    else if (!B.sel.has(hit.id)) select([hit.id]);
    if (!B.sel.has(hit.id)) return;
    B.drag = { ...base, mode: "move", before: startStep(), grab: hit.id, editOnClick: wasOnly };
  } else if (hit.kind === "edge") {
    exitEdit();
    B.sel.clear();
    B.selEdge = hit.id;
    B.edgeAt = { id: hit.id, ...toWorld(e.clientX, e.clientY) };
    refreshSelClasses();
    return;
  } else {
    exitEdit();
    B.drag = { ...base, mode: "marquee", additive: e.shiftKey };
  }
  if (B.drag) try { vp.setPointerCapture(e.pointerId); } catch (x) {}
}

function startMove() {
  const d = B.drag;
  if (d.link && !B.sel.has(d.grab)) select([d.grab]);
  const ids = new Set(B.sel);
  for (const id of B.sel) {
    const s = secById(id);
    if (s) for (const m of sectionMembers(s)) ids.add(m);
  }
  d.items = [...ids].map((id) => {
    const o = objById(id);
    return { id, o, x0: o.x, y0: o.y };
  });
  d.single = d.items.length === 1 && cardById(d.items[0].id) ? d.items[0].id : null;
  // Snap targets: other cards (and sections, when a section is moving), fixed for the drag.
  d.box = boundsOf([...ids]);
  d.targets = snapTargets(ids, d.items.some((it) => secById(it.id)));
  d.tx = d.targets.flatMap(xsOf);
  d.ty = d.targets.flatMap(ysOf);
  for (const it of d.items) {
    const el = B.cardEls.get(it.id);
    if (el) el.classList.add("wb-dragging");
  }
  if (d.single) B.cardEls.get(d.single).style.pointerEvents = "none";
  renderSelTools();
}

// Dragging near the board's edge scrolls it, faster the closer you get; the drag
// follows along. Stops when the pointer moves back in or the drag ends.
const EDGE_ZONE = 56, EDGE_SPEED = 1100; // px per second at the very edge
function edgeVelocity(cx, cy) {
  const vr = B.els.viewport.getBoundingClientRect();
  const left = vr.left + openSpace().left;
  const top = vr.top + (B.els.root.classList.contains("wb-chrome-off") ? 0 : 8);
  const f = (dist) => (dist >= EDGE_ZONE ? 0 : Math.pow((EDGE_ZONE - Math.max(0, dist)) / EDGE_ZONE, 2) * EDGE_SPEED);
  return { x: f(cx - left) - f(vr.right - cx), y: f(cy - top) - f(vr.bottom - cy) };
}
function edgeScroll(e, d) {
  d.lastEv = e;
  if (!d.moved || d.scrolling) return;
  const v0 = edgeVelocity(e.clientX, e.clientY);
  if (!v0.x && !v0.y) return;
  d.scrolling = true;
  const t0 = performance.now();
  let last = t0;
  const step = (now) => {
    if (!B || B.drag !== d || !B.els.root.isConnected) return; // off the page, its corner reads as 0,0
    const v = edgeVelocity(d.lastEv.clientX, d.lastEv.clientY);
    if (!v.x && !v.y) { d.scrolling = false; return; }
    const ramp = Math.min(1, 0.35 + (now - t0) / 500); // ease in, so a brush past the edge barely moves
    const dt = Math.min(0.05, (now - last) / 1000); // by time, so 60 Hz and 120 Hz screens match
    last = now;
    B.view.x += v.x * ramp * dt;
    B.view.y += v.y * ramp * dt;
    applyView();
    onPointerMove(d.lastEv);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function onPointerMove(e) {
  if (B) B.pointer = { cx: e.clientX, cy: e.clientY };
  const finger = e.pointerType === "touch";
  if (B && finger && fingerMove(e)) return;
  const d = B && B.drag;
  if (!d) { if (B && !finger) peekAt(e.target); return; }
  hidePeek();
  const dxs = e.clientX - d.sx, dys = e.clientY - d.sy;
  if (!d.moved && Math.hypot(dxs, dys) < (finger ? TAP_SLOP : 3)) return;
  if (!d.moved) {
    d.moved = true;
    if (d.mode === "move") startMove();
  }
  // Offsets in board space, so a drag keeps up when the board scrolls under it.
  const s = B.view.s, pw = toWorld(e.clientX, e.clientY), dx = pw.x - d.wx, dy = pw.y - d.wy;
  if (d.mode !== "pan") edgeScroll(e, d);

  if (d.mode === "pan") {
    B.view.x = d.vx + dxs;
    B.view.y = d.vy + dys;
    applyView();
  } else if (d.mode === "move") {
    // Snap the group's edges or center to other cards' (Option/Alt held: no snapping).
    let ox = dx, oy = dy, box = null;
    if (d.box && !e.altKey) {
      const T = SNAP_PX / s;
      const r = { x: d.box.x + dx, y: d.box.y + dy, w: d.box.w, h: d.box.h };
      const kx = bestSnap(xsOf(r), d.tx, T), ky = bestSnap(ysOf(r), d.ty, T);
      if (kx != null) ox += kx;
      if (ky != null) oy += ky;
      ox = Math.round(ox); oy = Math.round(oy);
      box = { x: d.box.x + ox, y: d.box.y + oy, w: d.box.w, h: d.box.h };
    }
    drawGuides(box, d.targets, box && xsOf(box), box && ysOf(box));
    for (const it of d.items) {
      it.o.x = Math.round(it.x0 + ox);
      it.o.y = Math.round(it.y0 + oy);
      const el = B.cardEls.get(it.id) || B.secEls.get(it.id);
      el.style.left = it.o.x + "px";
      el.style.top = it.o.y + "px";
    }
    renderEdges();
    if (d.single) trackCombine(e);
  } else if (d.mode === "resize") {
    // Any edge or corner: east/south grow from the far side, west/north move the near side.
    const o = objById(d.id), minW = d.isCard ? 180 : 200, minH = d.isCard ? 70 : 120, ed = d.edge;
    if (ed.includes("e")) o.w = Math.max(minW, Math.round(d.w0 + dx));
    if (ed.includes("w")) { o.w = Math.max(minW, Math.round(d.w0 - dx)); o.x = Math.round(d.x0 + d.w0 - o.w); }
    if (ed.includes("s")) o.h = Math.max(minH, Math.round(d.h0 + dy));
    if (ed.includes("n")) { o.h = Math.max(minH, Math.round(d.h0 - dy)); o.y = Math.round(d.y0 + d.h0 - o.h); }
    // Snap the edges being dragged to other cards' edges.
    if (!e.altKey) {
      if (!d.targets) {
        d.targets = snapTargets(new Set([d.id]), !d.isCard);
        d.ex = d.targets.flatMap((t) => [t.x, t.x + t.w]);
        d.ey = d.targets.flatMap((t) => [t.y, t.y + t.h]);
      }
      const T = SNAP_PX / s, gx = [], gy = [];
      let k;
      if (ed.includes("e") && (k = bestSnap([o.x + o.w], d.ex, T)) != null && o.w + k >= minW) { o.w += k; gx.push(o.x + o.w); }
      if (ed.includes("w") && (k = bestSnap([o.x], d.ex, T)) != null && o.w - k >= minW) { o.x += k; o.w -= k; gx.push(o.x); }
      if (ed.includes("s") && o.h != null && (k = bestSnap([o.y + o.h], d.ey, T)) != null && o.h + k >= minH) { o.h += k; gy.push(o.y + o.h); }
      if (ed.includes("n") && o.h != null && (k = bestSnap([o.y], d.ey, T)) != null && o.h - k >= minH) { o.y += k; o.h -= k; gy.push(o.y); }
      drawGuides(objRect(d.id), d.targets, gx, gy);
    } else drawGuides(null);
    d.isCard ? renderCard(o) : renderSection(o);
    renderEdges();
  } else if (d.mode === "pull") {
    if (!d.ghost) {
      const li = B.cardEls.get(d.from) && B.cardEls.get(d.from).querySelector(`li[data-uid="${d.uid}"]`);
      li && li.classList.add("wb-pulling");
      d.li = li;
      const str = (api().pull("[:block/string]", [":block/uid", d.uid]) || {})[":block/string"] || "";
      d.ghost = h("div", "wb-pull-ghost");
      d.sub = h("div", "wb-pg-sub");
      d.ghost.append(h("div", "", { text: plain(str).slice(0, 140) || "Empty line" }), d.sub);
      d.mark = h("div", "wb-pull-mark");
      B.els.root.append(d.ghost, d.mark);
    }
    const br = B.els.root.getBoundingClientRect();
    d.ghost.style.left = e.clientX - br.left + 14 + "px";
    d.ghost.style.top = e.clientY - br.top + 10 + "px";
    showPullDrop(d, pullDrop(e, d));
  } else if (d.mode === "reconnect") {
    // d.from is the end that stays put; the dragged end follows the pointer.
    B.els.root.classList.add("wb-reconnecting");
    const ed = d.edge, fixed = objRect(d.from), p = toWorld(e.clientX, e.clientY), t = connectTarget(e, d);
    const shape = ed.shape || "arc", pt = { x: p.x, y: p.y, w: 1, h: 1 };
    let path;
    if (d.end === "to") path = t ? linePath({ id: "__temp", shape, fromSide: ed.fromSide, toSide: t.side || undefined }, fixed, objRect(t.id)).d : edgePath(fixed, pt).d;
    else path = t ? linePath({ id: "__temp", shape, fromSide: t.side || undefined, toSide: ed.toSide }, objRect(t.id), fixed).d : edgePath(pt, fixed).d;
    const temp = B.els.edgesSvg.querySelector(".wb-temp");
    temp.setAttribute("d", path);
    temp.style.display = "";
  } else if (d.mode === "connect") {
    const from = objRect(d.from), p = toWorld(e.clientX, e.clientY);
    const t = connectTarget(e, d);
    d.target = t;
    let path;
    if (t) path = linePath({ id: "__temp", shape: edgeStyle().shape || "arc", fromSide: d.side, toSide: t.side || undefined }, from, objRect(t.id)).d;
    else path = edgePath(from, { x: p.x, y: p.y, w: 1, h: 1 }).d;
    const temp = B.els.edgesSvg.querySelector(".wb-temp");
    temp.setAttribute("d", path);
    temp.style.display = "";
  } else if (d.mode === "marquee") {
    const vr = B.els.viewport.getBoundingClientRect();
    const m = B.els.marquee;
    // The start corner stays pinned to the board, which may have scrolled since.
    const ax = d.wx * s + B.view.x + vr.left, ay = d.wy * s + B.view.y + vr.top;
    const x = Math.min(e.clientX, ax), y = Math.min(e.clientY, ay);
    Object.assign(m.style, { display: "block", left: x - vr.left + "px", top: y - vr.top + "px", width: Math.abs(e.clientX - ax) + "px", height: Math.abs(e.clientY - ay) + "px" });
    const p = toWorld(e.clientX, e.clientY);
    const r = { x: Math.min(p.x, d.wx), y: Math.min(p.y, d.wy), w: Math.abs(p.x - d.wx), h: Math.abs(p.y - d.wy) };
    const ids = [];
    for (const c of B.layout.cards) {
      const cr = cardRect(c);
      if (cr.x < r.x + r.w && cr.x + cr.w > r.x && cr.y < r.y + r.h && cr.y + cr.h > r.y) ids.push(c.id);
    }
    for (const sc of B.layout.sections) if (inside(sc, r)) ids.push(sc.id);
    if (!d.additive) B.sel.clear();
    if (d.additive) { d.base = d.base || new Set(B.sel); B.sel = new Set(d.base); }
    for (const id of ids) B.sel.add(id);
    for (const [id, el] of B.cardEls) el.classList.toggle("wb-sel", B.sel.has(id));
    for (const [id, el] of B.secEls) el.classList.toggle("wb-sel", B.sel.has(id));
  }
}

function trackCombine(e) {
  const d = B.drag;
  // Hit-test by geometry: asking the DOM here would force a layout on every move.
  const vr = d.vr || (d.vr = B.els.viewport.getBoundingClientRect());
  const p = { x: (e.clientX - vr.left - B.view.x) / B.view.s, y: (e.clientY - vr.top - B.view.y) / B.view.s }, me = cardById(d.single);
  const inView = e.clientX >= vr.left && e.clientX < vr.right && e.clientY >= vr.top && e.clientY < vr.bottom;
  let tid = null;
  if (me && !me.note && inView) {
    for (let i = B.layout.cards.length - 1; i >= 0; i--) {
      const c = B.layout.cards[i];
      if (c.id === d.single) continue;
      const r = cardRect(c);
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) { tid = c.note ? null : c.id; break; }
    }
  }
  if (tid !== (d.dwell && d.dwell.id)) {
    if (d.dwell) { clearTimeout(d.dwell.timer); const old = B.cardEls.get(d.dwell.id); old && old.classList.remove("wb-combine"); }
    d.combineTarget = null;
    d.dwell = tid
      ? { id: tid, timer: setTimeout(() => { if (!B) return; d.combineTarget = tid; const el = B.cardEls.get(tid); el && el.classList.add("wb-combine"); }, COMBINE_DWELL_MS) }
      : null;
  }
}

// Is this tap the second of two in one place?
function tappedTwice(e) {
  const last = B.lastTap, now = Date.now();
  const twice = !!last && now - last.at < DOUBLE_CLICK_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < TWICE_NEAR;
  B.lastTap = twice ? null : { x: e.clientX, y: e.clientY, at: now };
  return twice;
}

async function onPointerUp(e) {
  if (B && e.pointerType === "touch" && fingerUp(e)) return;
  const d = B && B.drag;
  if (!d) return;
  B.drag = null;
  refreshOutline(); // it waits while something is dragged
  drawGuides(null);
  B.els.root.classList.remove("wb-panning");
  try { B.els.viewport.releasePointerCapture(e.pointerId); } catch (x) {}
  // A cancelled gesture (system interruption, or the board changing places) must not move blocks or
  // draw lines. Cards already moved stay where they are, as a step of their own.
  const cancelled = e.type === "pointercancel";
  if (cancelled && (d.mode === "pull" || d.mode === "connect" || d.mode === "reconnect")) d.moved = false;

  const twice = e.pointerType === "touch" && !cancelled && !d.moved && !d.held && !d.link && tappedTwice(e);

  if (d.link && !d.moved && !d.held) {
    renderSelTools();
    if (e.type === "pointercancel" || d.menu) return;
    // The second half of a double-click opens nothing more. The card may have been drawn again
    // since the first, so links are compared by where they are and go.
    const { page, ref, href } = d.link.dataset, key = JSON.stringify([d.grab, page, ref, href]), last = B.lastLink;
    B.lastLink = { key, at: Date.now() };
    if (!last || last.key !== key || Date.now() - last.at > DOUBLE_CLICK_MS) await openLink(d.link, d.side);
    return;
  }
  if (d.mode === "move") {
    if (d.dwell) clearTimeout(d.dwell.timer);
    for (const it of d.items || []) {
      const el = B.cardEls.get(it.id);
      if (el) { el.classList.remove("wb-dragging", "wb-combine"); el.style.pointerEvents = ""; }
    }
    if (d.combineTarget) {
      const el = B.cardEls.get(d.combineTarget);
      el && el.classList.remove("wb-combine");
    }
    if (d.combineTarget && !cancelled && !offBoard(document.elementFromPoint(e.clientX, e.clientY))) {
      const it = d.items[0];
      it.o.x = it.x0; it.o.y = it.y0;
      await combineCards(d.single, d.combineTarget, d.before);
      return;
    }
    if (cancelled && !d.moved) return renderSelTools();
    if (d.moved) {
      growSectionsFor((d.items || []).map((i) => i.id));
      pushUndo(d.before);
      renderAll();
      scheduleSave();
    } else if (!e.shiftKey && B.sel.size > 1 && cardById(d.grab)) {
      select([d.grab]);
    }
    // With the card window open, a click shows the card there.
    if (!d.moved && !e.shiftKey && clickShows(cardById(d.grab))) showCard(d.grab, { open: false });
    // A click on the card that was already selected starts editing right where it landed.
    else if (!d.moved && d.editOnClick && cardById(d.grab)) {
      const at = caretTarget(e.clientX, e.clientY, d.grab);
      if (at) enterEdit(d.grab, at);
    }
  } else if (d.mode === "resize") {
    pushUndo(d.before);
    scheduleSave();
  } else if (d.mode === "pull") {
    d.ghost && d.ghost.remove();
    d.mark && d.mark.remove();
    d.li && d.li.classList.remove("wb-pulling");
    showPullDrop(d, { none: true });
    if (!d.moved) return;
    const t = pullDrop(e, d);
    if (!t) await pullOut(d.from, d.uid, toWorld(e.clientX, e.clientY), e.altKey);
    else if (t.none) t.why && toast(t.why);
    else await pullInto(d.from, d.uid, t, e.altKey);
  } else if (d.mode === "reconnect") {
    B.els.edgesSvg.querySelector(".wb-temp").style.display = "none";
    const t = d.moved ? connectTarget(e, d) : null; // while the line's toolbar is still hidden
    B.els.root.classList.remove("wb-reconnecting");
    showConnectTarget(null);
    if (!d.moved) return;
    if (!t) return toast("Drop the end on a card, a section or a dot to reconnect");
    const ed = d.edge, other = d.from;
    const dup = B.layout.edges.find((x) => x !== ed && ((x.from === other && x.to === t.id) || (x.from === t.id && x.to === other)));
    if (dup) return toast("Those two are already connected");
    mutate(() => {
      if (d.end === "to") { ed.to = t.id; if (t.side) ed.toSide = t.side; else delete ed.toSide; }
      else { ed.from = t.id; if (t.side) ed.fromSide = t.side; else delete ed.fromSide; }
    });
    B.selEdge = ed.id;
    refreshSelClasses();
    renderEdges();
  } else if (d.mode === "connect") {
    B.els.edgesSvg.querySelector(".wb-temp").style.display = "none";
    if (!d.moved) return showConnectTarget(null);
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const tEl = under && under.closest(".wb-card, .wb-section");
    const before = snap();
    const t = connectTarget(e, d);
    showConnectTarget(null);
    if (tEl && tEl.dataset.id !== d.from) {
      const to = tEl.dataset.id;
      const dup = B.layout.edges.find((x) => (x.from === d.from && x.to === to) || (x.from === to && x.to === d.from));
      if (!dup) { const ne = newEdge(d.from, to); if (d.side) ne.fromSide = d.side; if (t && t.id === to && t.side) ne.toSide = t.side; B.layout.edges.push(ne); }
      else if (dup.to === to && t && t.side) dup.toSide = t.side;
      pushUndo(before);
      renderAll();
      scheduleSave();
    } else if (!offBoard(under) && (!tEl || secById(d.from))) {
      // From a section, a drop on open space (its own inside included) makes a new card.
      const p = toWorld(e.clientX, e.clientY);
      return newCardAt(p.x, p.y, { connectFrom: d.from, connectSide: d.side });
    }
  } else if (d.mode === "marquee") {
    B.els.marquee.style.display = "none";
    if (!d.moved && !d.additive) clearSel();
    else refreshSelClasses();
  } else if (d.tap && !d.moved && !d.held && !cancelled) {
    d.grab ? select([d.grab]) : clearSel();
    if (clickShows(cardById(d.grab))) showCard(d.grab, { open: false });
  }
  renderSelTools();
  // Not every browser makes a double-click of two taps.
  if (twice) { onDblClick(e); B.twiceAt = Date.now(); }
}

// A card dropped into a section stretches the section to hold it.
function growSectionsFor(ids, into) {
  const pad = 40;
  for (const id of ids) {
    const c = cardById(id);
    if (!c) continue;
    const r = cardRect(c);
    const best = into || sectionAt(r);
    if (!best) continue;
    const x1 = Math.max(best.x + best.w, r.x + r.w + pad), y1 = Math.max(best.y + best.h, r.y + r.h + pad);
    best.x = Math.min(best.x, r.x - pad);
    best.y = Math.min(best.y, r.y - pad);
    best.w = x1 - best.x;
    best.h = y1 - best.y;
  }
}

// ---------------------------------------------------------------- snapping
// Alignment: while moving or resizing, edges and centers within a few
// screen pixels of another card's lock to it, and a thin guide shows the line.
const SNAP_PX = 6;
const xsOf = (r) => [r.x, r.x + r.w / 2, r.x + r.w];
const ysOf = (r) => [r.y, r.y + r.h / 2, r.y + r.h];
function snapTargets(exclude, withSections) {
  const out = [];
  for (const c of B.layout.cards) if (!exclude.has(c.id)) out.push(cardRect(c));
  if (withSections) for (const sc of B.layout.sections) if (!exclude.has(sc.id)) out.push({ x: sc.x, y: sc.y, w: sc.w, h: sc.h });
  return out;
}
// Smallest offset (within T) that puts one of `mine` on one of `theirs`, or null.
function bestSnap(mine, theirs, T) {
  let best = null;
  for (const a of mine) for (const b of theirs) {
    const d = b - a;
    if (Math.abs(d) <= T && (best == null || Math.abs(d) < Math.abs(best))) best = d;
  }
  return best;
}
// Guides for the lines in gx / gy that some target shares, spanning both shapes.
function drawGuides(r, targets, gx, gy) {
  const layer = B && B.els.guideLayer;
  if (!layer) return;
  let html = "";
  if (r && targets) {
    const near = (a, b) => Math.abs(a - b) < 1;
    for (const X of new Set(gx || [])) {
      const hits = targets.filter((t) => xsOf(t).some((v) => near(v, X)));
      if (!hits.length) continue;
      const y1 = Math.min(r.y, ...hits.map((t) => t.y)), y2 = Math.max(r.y + r.h, ...hits.map((t) => t.y + t.h));
      html += `<div class="wb-guide wb-guide-v" style="left:${X}px;top:${y1}px;height:${y2 - y1}px"></div>`;
    }
    for (const Y of new Set(gy || [])) {
      const hits = targets.filter((t) => ysOf(t).some((v) => near(v, Y)));
      if (!hits.length) continue;
      const x1 = Math.min(r.x, ...hits.map((t) => t.x)), x2 = Math.max(r.x + r.w, ...hits.map((t) => t.x + t.w));
      html += `<div class="wb-guide wb-guide-h" style="top:${Y}px;left:${x1}px;width:${x2 - x1}px"></div>`;
    }
  }
  if (layer._html !== html) { layer.innerHTML = html; layer._html = html; }
}

// ---------------------------------------------------------------- arrange
// The selection plus everything inside selected sections (they travel together).
function selectionItems() {
  const ids = new Set(B.sel);
  for (const id of B.sel) {
    const sc = secById(id);
    if (sc) for (const m of sectionMembers(sc)) ids.add(m);
  }
  return [...ids].filter((id) => objById(id));
}

// Arrow keys nudge the selection (Shift: farther). A burst of presses is one undo step.
const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function nudge(key, step) {
  if (B.undoBusy) return; // it would end up inside the step under way
  const ids = selectionItems();
  if (!ids.length) return;
  const [ux, uy] = NUDGE[key];
  if (!B.nudge) B.nudge = { before: snap(), ids: new Set() };
  for (const id of ids) {
    const o = objById(id);
    o.x += ux * step;
    o.y += uy * step;
    B.nudge.ids.add(id);
  }
  renderAll();
  clearTimeout(B.nudge.timer);
  B.nudge.timer = setTimeout(flushNudge, 600);
}
// Ends a burst and returns the layout from before it, or null if there is none.
function endNudge() {
  if (!B || !B.nudge) return null;
  const n = B.nudge;
  B.nudge = null;
  clearTimeout(n.timer);
  growSectionsFor([...n.ids].filter((id) => cardById(id)));
  return n.before;
}
function flushNudge() {
  const before = endNudge();
  if (before == null) return;
  pushUndo(before);
  renderAll();
  scheduleSave();
}

// A group of cards/sections/lines with positions relative to its top-left corner:
// what ⌘C keeps and ⌘D / ⌘V place.
function groupOf(ids) {
  const b = boundsOf(ids);
  if (!b) return null;
  const set = new Set(ids);
  const cards = ids.filter((id) => cardById(id)).map((id) => {
    const { id: _i, uid, x, y, ...data } = cardById(id);
    return { id, uid, rx: x - b.x, ry: y - b.y, data, isPage: !!(B.content.get(uid) || {}).isPage };
  });
  const secs = ids.filter((id) => secById(id)).map((id) => {
    const { id: _i, x, y, ...data } = secById(id);
    return { id, rx: x - b.x, ry: y - b.y, data };
  });
  const edges = B.layout.edges.filter((e) => set.has(e.from) && set.has(e.to)).map((e) => ({ ...e }));
  return { cards, secs, edges, w: b.w, h: b.h };
}

// A copy of a block (text, heading, list style, children) for changeRoam to make.
function copyOf(src) {
  const kids = sortKids(src[":block/children"]).filter((k) => !isMarker(k[":block/string"]));
  return { string: src[":block/string"] || "", heading: src[":block/heading"], type: viewType(src[":children/view-type"]), kids: kids.map(copyOf) };
}

// Places a group with its top-left at `at`. A block already on this board (or every
// block, when `copyAll`) is copied into a new block; otherwise the same block is placed,
// so a card pasted onto another board stays one card in two places.
// `free`: in the free spot nearest `spot` instead, inside the section `home` if it has room.
// `show`: the board moves there if need be.
async function placeGroup(G, spot, { copyAll, free, home, show } = {}) {
  const onBoard = new Set(B.layout.cards.map((c) => c.uid)), blockOf = new Map(); // item id -> the block its card shows
  let skipped = 0;
  await changeRoam(async ({ page, create }) => {
    for (const it of G.cards) {
      if (it.data.note) continue;
      let uid = it.uid;
      if (copyAll || onBoard.has(uid)) {
        const src = it.isPage ? null : pullTree(uid);
        if (!src || src[":block/string"] == null) { skipped++; continue; }
        uid = await create(page, "last", copyOf(src));
      }
      onBoard.add(uid);
      blockOf.set(it.id, uid);
    }
  }, (ops) => {
    const before = startStep(), map = new Map(), at = free ? freeSpot(spot.x, spot.y, G.w, G.h, undefined, home) : spot;
    for (const sc of G.secs) {
      const id = "s_" + genUid();
      map.set(sc.id, id);
      B.layout.sections.push({ ...sc.data, id, x: Math.round(at.x + sc.rx), y: Math.round(at.y + sc.ry) });
    }
    for (const it of G.cards) {
      const uid = blockOf.get(it.id);
      if (!uid && !it.data.note) continue;
      const id = "c_" + genUid();
      map.set(it.id, id);
      B.layout.cards.push({ ...it.data, id, ...(uid && { uid }), x: Math.round(at.x + it.rx), y: Math.round(at.y + it.ry) });
      if (uid) refreshContent(uid);
    }
    for (const e of G.edges)
      if (map.has(e.from) && map.has(e.to)) B.layout.edges.push({ ...e, id: "e_" + genUid(), from: map.get(e.from), to: map.get(e.to) });
    if (!map.size) return toast("Nothing to place");
    pushRoamUndo(before, ops.length ? ops : null);
    select([...map.values()]);
    renderAll();
    scheduleSave();
    if (show) bringToSight({ ...at, w: G.w, h: G.h });
    if (skipped) toast(`${skipped} page card${skipped > 1 ? "s" : ""} left out (a page can't be copied)`);
  });
}

async function duplicateSelection() {
  if (mustWait() && !(await myTurn())) return;
  const ids = selectionItems();
  const G = ids.length && groupOf(ids);
  if (!G) return;
  const b = boundsOf(ids);
  await placeGroup(G, { x: b.x + b.w + 40, y: b.y }, { copyAll: true, free: true, home: G.secs.length ? null : sectionAt(b), show: true });
}

// ⌘C keeps the group for ⌘V on any board, and puts block refs on the clipboard
// so the same copy pastes into Roam as ((refs)).
let CLIP = null;
function copySelection() {
  const ids = selectionItems();
  const G = ids.length && groupOf(ids);
  if (!G) return;
  G.text = G.cards.map((c) => (c.data.note ? c.data.text || "" : c.isPage ? `[[${(B.content.get(c.uid) || {}).title || ""}]]` : `((${c.uid}))`)).join("\n");
  CLIP = G;
  try { navigator.clipboard.writeText(G.text).catch(() => {}); } catch (e) {}
  const n = G.cards.length;
  toast(`Copied ${n} card${n === 1 ? "" : "s"} · ⌘V on any board`);
}

// Where the pointer was last seen on the canvas, or the middle of the open space.
function pasteAt() {
  const p = B.pointer, vr = B.els.viewport.getBoundingClientRect(); // B.pointer: over the canvas, or null
  if (p && p.cx > vr.left + openSpace().left && p.cx < vr.right && p.cy > vr.top && p.cy < vr.bottom) return toWorld(p.cx, p.cy);
  return { ...viewCenterWorld(), free: true };
}
// `x` for something's left side, moved right if the outline would cover it.
function besideOutline(x) {
  const { left } = openSpace();
  return left ? Math.max(x, (left + 24 - B.view.x) / B.view.s) : x;
}
async function pasteText(text) {
  const at = pasteAt(), left = (w) => besideOutline(at.x - w / 2), x = Math.round(left(CARD_W));
  if (mustWait() && !(await myTurn())) return;
  if (CLIP && text === CLIP.text) return placeGroup(CLIP, { x: left(CLIP.w), y: at.y - CLIP.h / 2 }, { free: at.free });
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Block refs copied in Roam: place those blocks.
  if (lines.every((l) => /^\(\([\w-]{9}\)\)$/.test(l))) {
    const uids = lines.map((l) => l.slice(2, 11)).filter((u) => api().pull("[:block/uid]", [":block/uid", u]));
    if (!uids.length) return toast("Those blocks weren't found");
    const G = { cards: uids.map((uid, i) => ({ id: "p" + i, uid, rx: i * (CARD_W + 40), ry: 0, data: { w: CARD_W } })), secs: [], edges: [], w: uids.length * (CARD_W + 40) - 40, h: 160 };
    return placeGroup(G, { x: left(G.w), y: at.y - 80 }, { free: at.free });
  }
  // Plain text: one new card, first line as its title, the rest as lines under it.
  const clean = lines.map((l) => l.replace(/^[-*•]\s+/, ""));
  await changeRoam(({ page, create }) => create(page, "last", { string: clean[0], kids: clean.slice(1).map((string) => ({ string })) }), (ops, uid) => {
    const before = startStep(), id = "c_" + genUid();
    const y = Math.round(at.y - 40), tall = Math.max(120, 60 + 28 * clean.length); // about
    B.layout.cards.push({ id, uid, ...(at.free ? freeSpot(x, y, CARD_W, tall) : { x, y }), w: CARD_W });
    refreshContent(uid);
    pushRoamUndo(before, ops);
    select([id]);
    renderAll();
    scheduleSave();
  });
}

function onDblClick(e) {
  if (!B || (e.type === "dblclick" && Date.now() - B.twiceAt < DOUBLE_CLICK_MS)) return;
  // Pointer capture retargets click events to the viewport; find what is really under the pointer.
  const under = document.elementFromPoint(e.clientX, e.clientY) || e.target;
  const hit = hitInfo(under);
  if (hit.kind === "roam" || hit.link) return;
  if (hit.kind === "card") enterEdit(hit.id, caretTarget(e.clientX, e.clientY, hit.id));
  else if (hit.kind === "seclabel") renameSection(hit.id);
  else if (hit.kind === "empty" || hit.kind === "secbody") {
    const p = toWorld(e.clientX, e.clientY);
    e.altKey ? newNoteAt(p.x, p.y) : newCardAt(p.x, p.y);
  }
}

// Scrolling over a long card (one with a set height and more text than fits) scrolls the
// card; anywhere else it pans. One gesture keeps one target, so a pan that drifts over a
// card keeps panning, and a card scrolled to its end doesn't start the board moving.
const canScroll = (el, dy) => (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0);
function updateScrollFade(cardEl) {
  const inner = cardEl && cardEl.firstElementChild;
  if (!inner) return;
  cardEl.classList.toggle("wb-sc-top", inner.scrollTop > 1);
  cardEl.classList.toggle("wb-sc-end", inner.scrollTop > 1 && inner.scrollTop + inner.clientHeight >= inner.scrollHeight - 2);
}
function onWheel(e) {
  if (!B || B.palette) return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    B.wheelLock = null;
    const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0105));
    zoomAt(e.clientX, e.clientY, f);
    return;
  }
  const k = e.deltaMode === 1 ? 16 : 1;
  const now = performance.now(), L = B.wheelLock;
  let cardEl = null;
  if (L && now - L.t < 180) cardEl = L.cardEl;
  else if (!B.els.root.classList.contains("wb-far") && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    const el = e.target.closest && e.target.closest(".wb-card.wb-overflow:not(.wb-editing)");
    if (el && canScroll(el.firstElementChild, e.deltaY)) cardEl = el;
  }
  B.wheelLock = { t: now, cardEl };
  if (cardEl) {
    cardEl.firstElementChild.scrollTop += (e.deltaY * k) / B.view.s;
    updateScrollFade(cardEl);
    return;
  }
  B.view.x -= e.deltaX * k;
  B.view.y -= e.deltaY * k;
  applyView();
}

// ---------------------------------------------------------------- keyboard
// Beside a docked board Roam is in use too, so keys and pastes go to whichever was pressed last.
//   B.keys  "board" or "roam"

const isTextField = (t) => !!t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || !!t.isContentEditable);

function boardHasKeys(target) {
  if (isTextField(target) && !B.els.root.contains(target)) return false; // being typed into Roam
  return B.dock !== "docked" || B.keys !== "roam"; // otherwise the board covers Roam
}

function onPress(e) {
  if (!B) return;
  checkCardWin();
  B.tabbing = B.searching = false;
  if (B.els.root.contains(e.target)) keysToBoard();
  else if (inRoamChrome(e.target)) keysToRoam();
}
// Focus can reach Roam without a press: Tab, or Roam's search shortcut. Without Tab only text
// counts, as Roam also puts focus back on a button when its menu closes.
function onFocusIn(e) {
  if (isTextField(e.target)) for (const seen of cursorWatch) seen.push(blockUidOf(e.target));
  checkCardWin();
  if (!B || !(B.tabbing || isTextField(e.target)) || !inRoamChrome(e.target)) return;
  // Roam put it in a window we just opened.
  if (B.sideBusy && !B.tabbing && B.keys !== "roam" && inSidebar(e.target)) return keysToBoard();
  B.searching = inTopBar(e.target) && (B.searching || B.keys !== "roam"); // the board was pressed last
  keysToRoam();
}
// Text leaving the cursor in Roam may be a new card's, open in its card window.
function onFocusOut(e) {
  if (B && isTextField(e.target) && !B.els.root.contains(e.target)) B.textLeft = Date.now();
}
// Escape out of a search that took the keys from the board gives them back.
function endSearch() {
  const at = document.activeElement;
  if (B && B.searching && B.keys === "roam" && (!at || at === document.body)) keysToBoard();
}

function keysToRoam() {
  if (B.dock !== "docked") return;
  B.keys = "roam";
  exitEdit();
  leaveField();
}
// Ends typing in a board field other than a card, which commits a section's name or a line's label.
function leaveField() {
  const at = document.activeElement;
  if (at && B.els.root.contains(at)) at.blur();
}

function keysToBoard() {
  const at = document.activeElement, inRoam = at && at !== document.body && !B.els.root.contains(at);
  if (B.keys !== "roam" && !inRoam) return;
  B.keys = "board";
  if (inRoam) at.blur();
  B.textLeft = Date.now();
  B.roamSaved = sleep(150); // undo waits for Roam to save what was typed there
}

function onKeyDown(e) {
  if (!B) return;
  checkCardWin();
  const t = e.target;
  const typing = isTextField(t);
  B.tabbing = e.key === "Tab";
  if (typing && t.classList.contains("wb-note-ta")) {
    if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); exitEdit(); }
    const wrap = (e.metaKey || e.ctrlKey) && !e.altKey && { b: "**", i: "__", h: "^^" }[e.key.toLowerCase()];
    if (wrap) { e.preventDefault(); e.stopPropagation(); applyFormat({ wrap }); }
    return;
  }
  if (typing) {
    if (cursorDue() && t.closest && t.closest(".wb-roam")) landCursor(t); // before this key goes in
    // One Escape leaves the card: let Roam commit and blur first, then close the editor.
    if (e.key === "Escape" && B.editing && t.closest && t.closest(".wb-roam")) {
      const id = B.editing;
      setTimeout(() => { if (B && B.editing === id && !document.querySelector(".wb-roam textarea")) exitEdit(); }, 80);
    }
    if (e.key === "Escape" && inTopBar(t)) setTimeout(endSearch, 80); // once Roam has let go of the cursor
    return;
  }
  if (!boardHasKeys(t)) return;
  if (B.present) { presentKey(e); return; }
  if (B.palette) return;
  if ((e.key === "Enter" || e.code === "Space") && t && t.closest && t.closest(".wb-outline")) return; // presses the row that Tab went to
  if (typeAhead(e)) { e.preventDefault(); e.stopPropagation(); return; }
  if (isHandKey(e.key)) { setGrab(); return; }
  // Mid-drag, shortcuts would pull the dragged things out from under the pointer.
  if (B.drag && B.drag.mode !== "pan" && e.key !== " ") { e.preventDefault(); return; }
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  let handled = true;
  if (mod && (k === "z" || k === "y") && e.repeat && mustWait()) { e.preventDefault(); return; } // a held key must not run on after its release
  if (mod && k === "f") { e.preventDefault(); e.stopPropagation(); openFind(); return; }
  if (B.find && mod && k === "g") { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); return; }
  if (e.key === "Escape" && B.find && !B.editing) { closeFind(true); e.preventDefault(); return; }
  if (e.key === "Escape" && B.toolMenu && B.toolMenu.menu.isConnected) { dropToolMenu(); e.preventDefault(); return; }
  if (e.key === "Escape") {
    if (B.editing) exitEdit();
    else if (B.sel.size || B.selEdge) clearSel();
    else handled = false;
  } else if (mod && k === "z") e.shiftKey ? redo() : undo();
  else if (mod && k === "y") redo();
  else if (mod && k === "k") openPalette();
  else if (mod && (e.key === "\\" || e.key === ".")) setChrome(B.els.root.classList.contains("wb-chrome-off"));
  else if (mod && k === "a") select([...B.layout.cards.map((c) => c.id)]);
  else if (mod && k === "d" && B.sel.size) duplicateSelection();
  else if (mod && k === "c" && B.sel.size) copySelection();
  else if (!mod && NUDGE[e.key] && B.sel.size && !B.editing) nudge(e.key, e.shiftKey ? 50 : 10);
  else if (!mod && (e.key === "Backspace" || e.key === "Delete")) removeSelection();
  else if (!mod && e.key === "Enter" && B.sel.size === 1 && cardById([...B.sel][0])) enterEdit([...B.sel][0]);
  else if (mod && e.key === "Enter" && !e.shiftKey && !e.altKey && !B.editing && pickedBlock()) {
    if (!e.repeat) cycleTask([...B.sel][0]);
  }
  else if (!mod && k === "o" && e.shiftKey) toggleOutline();
  else if (!mod && k === "o" && B.sel.size === 1 && cardById([...B.sel][0]) && !cardById([...B.sel][0]).note) showCard([...B.sel][0], { open: true });
  else if (!mod && k === "s" && [...B.sel].some((id) => cardById(id))) wrapSection();
  else if (!mod && k === "p" && !e.shiftKey && !e.altKey) startPresent();
  else if (!mod && k === "b" && !e.shiftKey && !e.altKey) openBoards();
  else if (!mod && k === "r" && !e.altKey) e.shiftKey ? toggleRefLines() : openRefs();
  else if (!mod && k === "n" && !e.shiftKey && !e.altKey) {
    const p = pasteAt();
    newNoteAt(p.x, p.y, { free: p.free });
  }
  else if (e.shiftKey && e.code === "Digit1") fit(true);
  else if (e.shiftKey && e.code === "Digit0") { const c = viewCenterWorld(), a = openSpace(); animateTo({ s: 1, x: a.left + a.width / 2 - c.x, y: a.height / 2 - c.y }); }
  else if (e.code === "Space" && !mod) {
    if (!B.space) { B.space = true; setGrab(); }
  } else if (mod && (k === "=" || k === "+")) zoomBy(1.25);
  else if (mod && k === "-") zoomBy(0.8);
  else handled = false;
  if (handled) { e.preventDefault(); e.stopPropagation(); }
}

function setGrab() {
  B.els.root.classList.add("wb-grab");
}
function onKeyUp(e) {
  if (!B) return;
  B.tabbing = false;
  if (e.code === "Space") B.space = false;
  if (!B.space && !handKey(e)) B.els.root.classList.remove("wb-grab");
}
// ⌘-Tab away leaves no keyup; drop the hand when the window loses focus.
function onBlur() {
  if (!B) return;
  B.space = false;
  B.els.root.classList.remove("wb-grab");
}

// ---------------------------------------------------------------- files
// Drop (or paste) images, PDFs and other files onto the board. Each uploads through
// Roam's own file storage and becomes a card at the drop point:
//   image -> block "![name](url)"      pdf -> block "name" + child "{{[[pdf]]: url}}"
//   other -> block "name" + child "[file.ext](url)"
const IMG_W_MAX = 560;
const urlOf = (m) => {
  const s = String(m || "");
  const r = s.match(/\]\((https?:[^)\s]+)\)/) || s.match(/(https?:\/\/[^\s})]+)/);
  return r ? r[1] : null;
};
const isFileDrag = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files");
function imageWidth(url) {
  return new Promise((res) => {
    const im = new Image();
    const t = setTimeout(() => res(0), 4000);
    im.onload = () => { clearTimeout(t); res(im.naturalWidth); };
    im.onerror = () => { clearTimeout(t); res(0); };
    im.src = url;
  });
}
function onDragOver(e) {
  if (!B || !isFileDrag(e)) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = "copy";
  showDropHint();
}
// dragover repeats while the drag is over the board, so the highlight lapses soon after the
// drag leaves or is cancelled.
function showDropHint() {
  B.els.root.classList.add("wb-dropping");
  clearTimeout(B.dropTimer);
  B.dropTimer = setTimeout(() => B && B.els.root.classList.remove("wb-dropping"), 160);
}
async function onDrop(e) {
  if (!B || !isFileDrag(e)) return;
  e.preventDefault();
  e.stopPropagation();
  B.els.root.classList.remove("wb-dropping");
  const p = toWorld(e.clientX, e.clientY);
  await addFiles([...e.dataTransfer.files], p.x, p.y);
}
function onPaste(e) {
  if (!B || B.palette || B.editing || B.present || B.drag) return;
  const t = e.target;
  if (isTextField(t) || !boardHasKeys(t)) return;
  const files = [...((e.clipboardData && e.clipboardData.files) || [])];
  if (files.length) {
    e.preventDefault();
    e.stopPropagation();
    const c = pasteAt();
    return addFiles(files, c.x, c.y, c.free);
  }
  const text = e.clipboardData && e.clipboardData.getData("text/plain");
  if (!text || !text.trim()) return;
  e.preventDefault();
  e.stopPropagation();
  pasteText(text);
}
// An upload can take minutes, so the board stays free meanwhile, and each file is an undo step of its
// own. If the board has closed by then, the block still goes on its page.
async function addFiles(files, wx, wy, free) {
  if (!files.length) return;
  const board = B, page = board.pageUid;
  const say = (msg, ...more) => (B === board ? toast(msg, ...more) : notice(msg));
  toast(`Uploading ${files.length} file${files.length > 1 ? "s" : ""}…`);
  const leftOut = (n) => notice(`The board closed during the upload. ${n} file${n > 1 ? "s are" : " is"} on the page “${board.pageTitle}”, but not on its board.`);
  const made = [], least = besideOutline(-Infinity); // as the board is now, not once the files are up
  let x = null, left = 0;
  for (const f of files) {
    let res;
    try { res = await api().file.upload({ file: f, toast: { hide: true } }); }
    catch (err) { console.error("[blackboard] upload failed", err); say(`Couldn't upload ${f.name}`); continue; }
    const url = urlOf(res);
    if (!url) { say(`Couldn't upload ${f.name}`); continue; }
    const name = f.name.replace(/\.[^.]+$/, "").replace(/[\[\]]/g, "");
    const isImg = (f.type || "").startsWith("image/");
    const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
    const w = isImg ? clamp(await imageWidth(url) || CARD_W, 220, IMG_W_MAX) : CARD_W;
    const uid = genUid(), op = { del: true, uid, made: null }, string = isImg ? `![${name}](${url})` : name;
    const kid = isPdf ? `{{[[pdf]]: ${url}}}` : isImg ? "" : `[${f.name.replace(/[\[\]]/g, "")}](${url})`;
    let goOn;
    const late = new Promise((r) => { goOn = r; });
    const writes = watchWrites(() => {
      say(`Roam hasn't answered, so ${f.name} isn't finished. Check the page “${board.pageTitle}”.`, [], { ms: 9000 });
      goOn();
    });
    const add = async () => {
      try {
        op.made = [string, 0, "bullet", []];
        await writes.ask(() => createBlock(page, "last", { uid, string }));
        if (kid) {
          op.was = JSON.stringify(op.made);
          op.made[3].push([kid, 0, "bullet", []]);
          await writes.ask(() => createBlock(uid, 0, { string: kid }));
        }
      } catch (err) {
        console.error("[blackboard] a file's block failed", err);
        await takeBack([op], writes.ask); // a name without its file would only mislead
        return say(`Couldn't add ${f.name}`);
      }
      if (!(await boardFree(board))) return writes.late ? leftOut(1) : left++;
      if (x === null) x = Math.max(wx - w / 2, least);
      const before = startStep(), id = "c_" + genUid(), at = { x: Math.round(x), y: Math.round(wy - 40) };
      B.layout.cards.push({ id, uid, ...(free ? freeSpot(at.x, at.y, w, 120) : at), w });
      pushUndo(before);
      x += w + 40;
      refreshContent(uid);
      renderAll();
      scheduleSave();
      if (writes.late) toast(`Roam answered after all, and ${f.name} is on the board.`);
      else made.push(id);
    };
    await Promise.race([add(), late]); // the next file doesn't wait for one Roam doesn't answer for
  }
  if (left) leftOut(left);
  if (B !== board || !made.length) return;
  select(made.filter(cardById));
  toast(`Added ${made.length} card${made.length > 1 ? "s" : ""}`);
}

// ---------------------------------------------------------------- formatting bar
// Shown only while text is selected in a block being edited on the board,
// floating just above that line. Typing keeps it out of the way.
// Inline styles edit the textarea the way typing would, so Roam saves them normally.
const FMT = [
  ["b", "Bold (⌘B)", "<b>B</b>", { wrap: "**" }],
  ["i", "Italic (⌘I)", "<i>I</i>", { wrap: "__" }],
  ["h", "Highlight (⌘H)", '<span class="wb-fmt-hl">H</span>', { wrap: "^^" }],
  ["s", "Strikethrough", "<s>S</s>", { wrap: "~~" }],
  ["sep"],
  ["h1", "Heading 1", "H1", { heading: 1 }],
  ["h2", "Heading 2", "H2", { heading: 2 }],
  ["h3", "Heading 3", "H3", { heading: 3 }],
  ["sep"],
  ["quote", "Quote", '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M5 17h4l2-4V7H5v6h3zm8 0h4l2-4V7h-6v6h3z"/></svg>', { kind: "quote" }],
  ["callout", "Callout", '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M7.5 10h9M7.5 14h6"/></svg>', { kind: "callout" }],
  ["todo", "Checkbox", '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/></svg>', { todo: true }],
  ["bul", "Bulleted list (this line)", '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6h10M10 12h10M10 18h10"/><circle cx="4.5" cy="6" r="1.6" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.6" fill="currentColor" stroke="none"/></svg>', { list: "bullet" }],
  ["num", "Numbered list (this line)", '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6h10M10 12h10M10 18h10"/><text x="2.5" y="9" font-size="7" fill="currentColor" stroke="none">1</text><text x="2.5" y="21" font-size="7" fill="currentColor" stroke="none">2</text></svg>', { list: "numbered" }],
  ["sep"],
  ["card", "Pull out as a new card", '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="11" height="12" rx="2"/><path d="M12 4h7a2 2 0 0 1 2 2v7"/><path d="M14 10l7-6M16 4h5v5"/></svg>', { pull: true }],
];
function buildFmtBar() {
  const bar = h("div", "wb-fmt wb-pill");
  // Roam closes the editor on any click outside the block; keep the bar's clicks to ourselves.
  for (const type of ["pointerdown", "mousedown", "mouseup", "pointerup", "click"])
    bar.addEventListener(type, (e) => { e.stopPropagation(); if (type !== "click") e.preventDefault(); });
  for (const [key, title, html, act] of FMT) {
    if (key === "sep") { bar.append(h("div", "wb-sep")); continue; }
    const b = h("button", "wb-btn wb-fmt-btn", { title, html });
    b.dataset.key = key;
    b.addEventListener("click", () => applyFormat(act));
    bar.append(b);
  }
  return bar;
}
const editingTextarea = () => {
  const t = document.activeElement;
  return t && t.tagName === "TEXTAREA" && t.closest && t.closest(".wb-roam") ? t : null;
};
const blockUidOf = (ta) => (ta.id || "").slice(-9);
// Edit through the browser's own text insertion: Roam treats it exactly like typing
// (stays in edit mode, saves normally, and ⌘Z undoes it). Setting .value directly does not.
function replaceRange(ta, from, to, text) {
  ta.setSelectionRange(from, to);
  if (!document.execCommand("insertText", false, text)) {
    ta.setRangeText(text, from, to, "end");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
}
async function applyFormat(act) {
  const ta = editingTextarea();
  if (!ta) return;
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  const keep = (x, y) => ta.setSelectionRange(x, y);
  if (act.pull) { await pullSelection(ta); placeFmtBar(); return; }
  if (!act.wrap && ta.classList.contains("wb-note-ta")) { noteLineFormat(ta, act); placeFmtBar(); return; }
  if (act.wrap) {
    const m = act.wrap, L = m.length;
    if (v.slice(a - L, a) === m && v.slice(b, b + L) === m) { replaceRange(ta, a - L, b + L, v.slice(a, b)); keep(a - L, b - L); }
    else if (v.slice(a, a + L) === m && v.slice(b - L, b) === m && b - a >= 2 * L) { replaceRange(ta, a, b, v.slice(a + L, b - L)); keep(a, b - 2 * L); }
    else { replaceRange(ta, a, b, m + v.slice(a, b) + m); keep(a + L, b + L); }
  } else if (act.kind === "quote") {
    const m = v.match(/^>\s?/);
    if (m) { replaceRange(ta, 0, m[0].length, ""); keep(Math.max(0, a - m[0].length), Math.max(0, b - m[0].length)); }
    else { replaceRange(ta, 0, 0, "> "); keep(a + 2, b + 2); }
  } else if (act.kind === "callout") {
    const m = v.match(CALLOUT_OFF_RE);
    if (m) { replaceRange(ta, m.index, m.index + m[0].length, ""); keep(Math.min(a, ta.value.length), Math.min(b, ta.value.length)); }
    else { const end = v.replace(/\s+$/, "").length; replaceRange(ta, end, v.length, " #callout"); keep(a, b); }
  } else if (act.todo) {
    const m = v.match(/^\{\{\[\[(TODO|DONE)\]\]\}\}\s?/);
    if (m) { replaceRange(ta, 0, m[0].length, ""); keep(Math.max(0, a - m[0].length), Math.max(0, b - m[0].length)); }
    else { const p = "{{[[TODO]]}} "; replaceRange(ta, 0, 0, p); keep(a + p.length, b + p.length); }
  } else if (act.heading) {
    const uid = blockUidOf(ta);
    const cur = (api().pull("[:block/heading]", [":block/uid", uid]) || {})[":block/heading"] || 0;
    await api().data.block.update({ block: { uid, string: ta.value, heading: cur === act.heading ? 0 : act.heading } });
  } else if (act.list) {
    await applyList(ta, act.list);
    return;
  }
  placeFmtBar();
}
// In a note, the line buttons act on every line the selection touches; the first line
// decides whether the style goes on or comes off.
function noteLineFormat(ta, act) {
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  const ls = v.lastIndexOf("\n", a - 1) + 1;
  let le = v.indexOf("\n", Math.max(b - (b > a && v[b - 1] === "\n" ? 1 : 0), a));
  if (le < 0) le = v.length;
  const lines = v.slice(ls, le).split("\n");
  const P0 = noteLineParts(lines[0]);
  const TODO_RE = /^\{\{\[\[(TODO|DONE)\]\]\}\}\s?/;
  let off;
  if (act.heading) off = P0.hd === act.heading;
  else if (act.kind === "quote") off = /^>\s?/.test(P0.rest);
  else if (act.kind === "callout") off = CALLOUT_RE.test(P0.rest);
  else if (act.todo) off = TODO_RE.test(P0.rest);
  else if (act.list) off = act.list === "numbered" ? !!P0.num : P0.bul;
  let n = 0;
  const out = lines.map((l) => {
    if (!l.trim() && lines.length > 1) return l;
    const P = noteLineParts(l);
    let { list, hdStr, rest } = P;
    if (act.heading) hdStr = off ? "" : "#".repeat(act.heading) + " ";
    else if (act.kind === "quote") rest = off ? rest.replace(/^>\s?/, "") : /^>\s?/.test(rest) ? rest : "> " + rest;
    else if (act.kind === "callout") rest = off ? rest.replace(CALLOUT_OFF_RE, "") : CALLOUT_RE.test(rest) ? rest : rest.replace(/\s+$/, "") + " #callout";
    else if (act.todo) rest = off ? rest.replace(TODO_RE, "") : TODO_RE.test(rest) ? rest : "{{[[TODO]]}} " + rest;
    else if (act.list) list = off ? "" : act.list === "numbered" ? `${++n}. ` : "- ";
    return list + hdStr + rest;
  }).join("\n");
  replaceRange(ta, ls, le, out);
  ta.setSelectionRange(ls, ls + out.length);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}
function noteLineState(ta) {
  const v = ta.value, a = ta.selectionStart;
  const ls = v.lastIndexOf("\n", a - 1) + 1;
  let le = v.indexOf("\n", a);
  if (le < 0) le = v.length;
  const P = noteLineParts(v.slice(ls, le));
  return { quote: /^>\s?/.test(P.rest), callout: CALLOUT_RE.test(P.rest), todo: /^\{\{\[\[(TODO|DONE)\]\]\}\}/.test(P.rest), bul: P.bul, num: !!P.num, ["h" + P.hd]: !!P.hd };
}
// Lists, on top of Roam's outline. A card's top-level lines are plain
// paragraphs; a list is the lines indented under the line above it. Roam styles a whole
// level at once (bullet / numbered), so:
//   paragraph + list button   -> indent it under the line above (joins that list)
//   list line + same button   -> outdent it back out of the list
//   list line + other button  -> switch that list's style
const viewType = (x) => String(x || "").replace(/^:/, "") || "bullet";
function editRootUid(ta) {
  const el = ta.closest(".wb-card");
  const c = el && cardById(el.dataset.id);
  return c ? c.uid : null;
}
function lineInfo(ta) {
  const uid = blockUidOf(ta);
  const r = api().pull("[:block/uid :block/order {:block/_children [:block/uid :block/order :children/view-type {:block/children [:block/uid :block/order]} {:block/_children [:block/uid]}]}]", [":block/uid", uid]);
  const parent = r && r[":block/_children"] && r[":block/_children"][0];
  if (!parent) return null;
  const root = editRootUid(ta);
  return { uid, order: r[":block/order"], parent, type: viewType(parent[":children/view-type"]), top: parent[":block/uid"] === root || !root };
}
function listState(ta) {
  const L = lineInfo(ta);
  if (!L || L.uid === editRootUid(ta)) return {};
  if (L.type === "numbered") return { num: true };
  return { bul: !L.top && L.type === "bullet" };
}
async function applyList(ta, want) {
  const L = lineInfo(ta);
  if (!L) return;
  if (L.uid === editRootUid(ta)) return toast("The card's title line can't be a list item.");
  const sel = [ta.selectionStart, ta.selectionEnd];
  const wid = ta.id.slice("block-input-".length, ta.id.length - L.uid.length - 1);
  const refocus = async () => {
    await sleep(60);
    try { await api().ui.setBlockFocusAndSelection({ location: { "block-uid": L.uid, "window-id": wid }, selection: { start: sel[0], end: sel[1] } }); } catch (e) {}
    setTimeout(placeFmtBar, 80);
  };
  const setType = (uid, t) => api().data.block.update({ block: { uid, "children-view-type": t } });
  if (L.top) {
    // Whole-card numbering (from the old button, or set in Roam): the button turns it off.
    if (L.type === "numbered" && want === "numbered") { await setType(L.parent[":block/uid"], "bullet"); return refocus(); }
    const sibs = sortKids(L.parent[":block/children"]);
    const i = sibs.findIndex((k) => k[":block/uid"] === L.uid);
    const prev = i > 0 ? sibs[i - 1] : null;
    if (!prev) return toast("A list hangs from the line above it. Add a lead-in line first.");
    const prevKids = (api().pull("[{:block/children [:block/uid]}]", [":block/uid", prev[":block/uid"]]) || {})[":block/children"] || [];
    await api().data.block.update({ block: { uid: prev[":block/uid"], open: true, "children-view-type": want } });
    await moveBlock(L.uid, prev[":block/uid"], prevKids.length);
    return refocus();
  }
  if (L.type === want) {
    const gp = L.parent[":block/_children"] && L.parent[":block/_children"][0];
    if (!gp) return;
    await moveBlock(L.uid, gp[":block/uid"], (L.parent[":block/order"] || 0) + 1);
    return refocus();
  }
  await setType(L.parent[":block/uid"], want);
  refocus();
}
function placeFmtBar() {
  const bar = B && B.els.fmt;
  if (!bar) return;
  const ta = editingTextarea();
  if (!ta || ta.selectionStart === ta.selectionEnd) { bar.style.display = "none"; bar.classList.remove("wb-fmt-in"); return; }
  if (bar.style.display !== "flex") { bar.style.display = "flex"; bar.classList.remove("wb-fmt-in"); void bar.offsetWidth; bar.classList.add("wb-fmt-in"); }
  // Float just above the line being edited; if there is no room up there (the top
  // bar in the way), drop just below it instead.
  const r = ta.getBoundingClientRect(), br = B.els.root.getBoundingClientRect(), bw = bar.offsetWidth, bh = bar.offsetHeight;
  const ceiling = Math.max(br.top, B.els.root.querySelector(".wb-top").getBoundingClientRect().bottom) + 6;
  const above = r.top - bh - 8;
  bar.style.top = (above >= ceiling ? above : Math.min(r.bottom + 8, br.bottom - bh - 8)) - br.top + "px";
  bar.style.left = clamp(r.left - br.left - 6, 8, br.width - bw - 8) + "px";
  const v = ta.value;
  const on = ta.classList.contains("wb-note-ta") ? noteLineState(ta) : { quote: /^>\s?/.test(v), callout: CALLOUT_RE.test(v), todo: /^\{\{\[\[(TODO|DONE)\]\]\}\}/.test(v), ...listState(ta) };
  bar.querySelectorAll(".wb-fmt-btn").forEach((b) => b.classList.toggle("wb-on", !!on[b.dataset.key]));
}

// ---------------------------------------------------------------- card window
// Cards open in Roam's right sidebar, in one window that is reused. Every other window there is the user's.
// Roam tells windows apart only by type and uid, so one the user closes and opens again looks like ours.
// It has to be seen to go: see checkCardWin.
//   B.cardWin     { uid, type }: the window this board added, or null once it is closed or the user's
//   B.cardAsk     the latest card asked for: { uid, open, begun, done }
//   B.openedSide  this board opened the sidebar
//   B.sideBusy    how many requests to the sidebar are under way

const sideWindows = () => [...api().ui.rightSidebar.getWindows()]; // throws if Roam doesn't say
// The windows showing this block or page itself, not its mentions.
const windowsOn = (uid) => sideWindows().filter((w) => (w.type === "block" && w["block-uid"] === uid) || (w.type === "outline" && (w["page-uid"] || w["block-uid"]) === uid));

// The board's card window as Roam has it now, or null. One the user closed or pinned, or whose block
// they opened a second time, is no longer ours, and doesn't become ours again. If Roam doesn't say,
// that is left open.
function ownWindow(board) {
  if (!board.cardWin) return null;
  try {
    const win = stillOurs(board.cardWin);
    if (!win) board.cardWin = null;
    return win;
  } catch (e) {
    console.warn("[blackboard] Roam's sidebar windows can't be read", e);
    return null;
  }
}
function stillOurs({ uid, type }) {
  const same = windowsOn(uid).filter((w) => w.type === type);
  return same.length === 1 && !same[0]["pinned?"] ? same[0] : null;
}
const cardWinFollows = () => !!ownWindow(B);

// Notices that the card window was closed or pinned, before the user can open the same block again.
function checkCardWin() {
  if (B && B.cardWin) ownWindow(B);
}
// Roam acts on a click a moment later.
function onAnyClick() {
  if (B && B.cardWin) for (const ms of [50, 300]) setTimeout(checkCardWin, ms);
}

// Does a click on this card show it in the card window? Not if it was the last one shown, and still
// is, or is on its way.
function clickShows(c) {
  if (!c || c.note || B.dock !== "docked") return false;
  const ask = B.cardAsk;
  if (ask && !ask.done) return ask.uid !== c.uid;
  if (!cardWinFollows() || !sidebarShown()) return false;
  return !(ask && ask.uid === c.uid && windowsOn(c.uid).some((w) => !w["collapsed?"]));
}

// Is the cursor in this window? Yes if it is in the sidebar and no other window can be shown to have it.
function cursorIn(win) {
  const at = document.activeElement;
  if (!isTextField(at) || !inSidebar(at)) return false;
  return !sideWindows().some((w) => w["window-id"] !== win["window-id"] && (at.id || "").startsWith(`block-input-${w["window-id"]}-`));
}

const SIDE_WAIT = 2000; // a call Roam hasn't answered by then is no longer waited for

// Asks Roam's sidebar to do something. Without an answer in time it carries on: what counts is
// what Roam then lists. True if Roam answered.
async function askSide(name, window) {
  let timer;
  const limit = new Promise((go) => {
    timer = setTimeout(() => { console.warn(`[blackboard] Roam's sidebar didn't answer ${name}`); go(false); }, SIDE_WAIT);
  });
  const answer = Promise.resolve(api().ui.rightSidebar[name](window && { window })).then(() => true);
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
}

// Roam's list of windows may follow a little after its answer.
async function until(is) {
  for (const start = Date.now(); !is() && Date.now() - start < 500; ) await sleep(25);
}

let sideTurn = Promise.resolve(); // requests to the sidebar run one at a time, across boards

// Runs `fn` when it is its turn, and resolves to what it returns, or false if Roam refused.
async function inSideTurn(board, fn) {
  const turn = sideTurn.then(async () => {
    await board.roamSaved; // text just typed in a window is saved before the window goes
    return fn();
  });
  sideTurn = turn.catch(() => {});
  try {
    return await turn;
  } catch (e) {
    console.warn("[blackboard] Roam's sidebar didn't respond as expected", e);
    return false;
  }
}

// The same for a request from the open board: waits for the sidebar to stop moving, and keeps
// the keyboard where it was if Roam moves the cursor.
async function useSidebar(fn) {
  const board = B;
  board.sideBusy = (board.sideBusy || 0) + 1;
  const done = await inSideTurn(board, () => B === board && fn(board));
  if (done && B === board) await whenSettled();
  board.sideBusy--;
  if (B === board && B.keys !== "roam" && inSidebar(document.activeElement)) keysToBoard();
  return done;
}

// Closes a window this board added, unless it has become the user's or they are typing in it.
async function closeOwnWindow(board, own) {
  if (!own) return;
  if (board.keys === "roam") await sleep(150); // they may just have typed there, and Roam has yet to save it
  const win = stillOurs(own);
  if (!win || cursorIn(win)) return;
  await askSide("removeWindow", { type: own.type, "block-uid": own.uid });
  await until(() => !windowsOn(own.uid).some((w) => w.type === own.type));
}

// Shows a block or page in the sidebar: the window it is open in, expanded, or else a new one at
// the top. `own` makes a new window the card window, in place of the last one.
async function openWindow(board, uid, type, own) {
  if (!sidebarShown()) board.openedSide = true;
  await askSide("open");
  if (B !== board) return false;
  const there = windowsOn(uid)[0];
  if (there) {
    if (!own && board.cardWin && board.cardWin.uid === uid) board.cardWin = null; // the user asked for it
    if (there["collapsed?"]) await askSide("expandWindow", { type: there.type, "block-uid": uid });
    return true;
  }
  ownWindow(board); // if ours was for this same block it has gone, and the new one isn't it
  const answered = await askSide("addWindow", { type, "block-uid": uid, order: 0 });
  await until(() => windowsOn(uid).length);
  if (!windowsOn(uid).length) return false;
  if (!own || !answered) return true; // without an answer, it may be one the user opened meanwhile
  const last = board.cardWin;
  board.cardWin = { uid, type }; // before the last one closes, so that it is watched from the start
  await closeOwnWindow(board, last);
  return true;
}

// The type of window that shows this block or page, once the board is docked beside the sidebar.
// If it can't be shown, says why and returns null.
function readySidebar(uid) {
  const r = api().pull("[:block/uid :node/title]", [":block/uid", uid]);
  if (!r) return toast("That block no longer exists"), null;
  if (B.dock === "full") setDock("docked");
  if (B.dock !== "docked") return toast("The sidebar isn't available here. Use Open in Roam."), null;
  return r[":node/title"] != null ? "outline" : "block";
}

// Opens a block or page in a window that is the user's: it is never reused or closed.
async function openInSidebar(uid) {
  const type = B && readySidebar(uid);
  return !!type && useSidebar((board) => openWindow(board, uid, type, false));
}

// Shows a card in the card window. `open` opens one if need be; without it, nothing happens
// unless there is one to follow along in.
async function showCard(id, { open }) {
  const c = B && cardById(id);
  if (!c || c.note || (!open && !clickShows(c))) return;
  const type = readySidebar(c.uid);
  if (!type) return;
  const board = B, last = B.cardAsk;
  // It replaces a request still waiting its turn, and opens a window if that one would have.
  const ask = (B.cardAsk = { uid: c.uid, open: open || (!!last && !last.begun && last.open), begun: false, done: false });
  const shown = await useSidebar(async () => {
    if (board.cardAsk !== ask) return false;
    ask.begun = true;
    return (ask.open || cardWinFollows()) && openWindow(board, c.uid, type, true);
  });
  ask.done = true;
  await board.flight; // the board may still be flying to the card
  if (!shown || B !== board || B.cardAsk !== ask || B.drag || B.editing || B.entering || B.present) return;
  const now = cardById(id);
  if (!now) return;
  const { dx, dy } = panToShow(cardRect(now));
  if (dx || dy) await animateTo({ x: B.view.x + dx, y: B.view.y + dy, s: B.view.s });
}

function panToShow(r) {
  const a = sight();
  return panIntoView(r, a, { ...B.view, x: B.view.x - a.left, y: B.view.y - a.top });
}
// The least pan, in screen px, that brings `r` (board units) into view. A side too long to fit
// lines up at its start.
function panIntoView(r, vr, view, pad = 24) {
  const along = (from, size, room) => {
    if (from >= 0 && from + size <= room) return 0;
    if (from < pad || size + pad * 2 > room) return pad - from;
    return room - pad - (from + size);
  };
  return { dx: along(r.x * view.s + view.x, r.w * view.s, vr.width), dy: along(r.y * view.s + view.y, r.h * view.s, vr.height) };
}

// The board has closed: its card window goes too, and so does the sidebar if the board opened it
// and nothing is left in it.
function leaveSidebar(board) {
  if (!board.cardWin && !board.openedSide && !board.sideBusy) return;
  inSideTurn(board, async () => {
    await closeOwnWindow(board, board.cardWin);
    if (board.openedSide && !sideWindows().length) await askSide("close");
  });
}

// ---------------------------------------------------------------- outline
// A drawer over the left of the board that lists every section and card in reading order.
// Choosing an entry flies to it.
//   B.outline  is it open?
//   B.narrow   the board has no room for it to stay open: it starts closed, and closes after a
//              choice. That isn't saved, so the drawer is back once there is room.
//   B.olRows   its rows, by card or section id
//   B.olAt     how far it is scrolled

const OUTLINE_KEY = "wb-outline"; // "on" or "off", per device
const OUTLINE_ROOM = 900; // px

// Sections with their cards under them; loose cards last, as in Compile.
function outlineRows() {
  const ordered = boardOrder(), rows = [];
  const secs = new Map(B.layout.sections.map((s) => [s.id, s])), cards = new Map(B.layout.cards.map((c) => [c.id, c]));
  const linked = new Set(B.layout.edges.flatMap((e) => [e.from, e.to]));
  const walk = (id, depth) => {
    if (secs.has(id)) {
      rows.push({ kind: "section", id, depth, of: secs.get(id) });
      for (const k of ordered(id)) walk(k, depth + 1);
    } else if (!cards.get(id).note) rows.push({ kind: "card", id, depth, of: cards.get(id) });
  };
  const top = ordered(null), onPath = (id) => secs.has(id) || linked.has(id);
  for (const id of top) if (onPath(id)) walk(id, 0);
  const loose = top.filter((id) => !onPath(id) && !cards.get(id).note), under = rows.length ? 1 : 0;
  if (under && loose.length) rows.push({ kind: "off", depth: 0 });
  for (const id of loose) walk(id, under);
  return rows;
}

function buildOutline() {
  const box = h("div", "wb-outline"), head = h("div", "wb-ol-head"), list = h("div", "wb-ol-list");
  head.append(h("span", "", { text: "Outline" }), h("button", "wb-btn wb-icon", { html: ICON_CLOSE, title: "Close outline (⇧O)", onclick: () => toggleOutline(false) }));
  // The cursor stays out of the list, so that Enter still means the selected card.
  list.addEventListener("mousedown", (e) => { if (e.target.closest(".wb-ol")) e.preventDefault(); });
  list.addEventListener("click", (e) => { const row = e.target.closest("button.wb-ol"); if (row) flyTo(row.dataset.id); });
  list.addEventListener("scroll", () => { if (B) B.olAt = list.scrollTop; });
  box.addEventListener("wheel", (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false }); // a pinch would zoom all of Roam
  box.append(head, list);
  return box;
}

function toggleOutline(on = !B.outline) {
  if (B.els.root.classList.contains("wb-chrome-off")) { on = true; setChrome(true); }
  showOutline(on);
  if (!B.narrow) localStorage.setItem(OUTLINE_KEY, on ? "on" : "off");
}

// Opens or closes the drawer without saving the choice.
function showOutline(on) {
  if (!!B.outline === on) return;
  B.outline = on;
  B.olShown = null;
  B.els.root.classList.toggle("wb-outline-open", on);
  B.els.outlineBtn.classList.toggle("wb-on", on);
  refreshOutline();
  renderSelTools();
}

// The board has a new size: closes the drawer when room runs out, and brings it back when there is room.
function fitOutline() {
  const narrow = B.at.width < OUTLINE_ROOM;
  if (narrow === B.narrow) return;
  B.narrow = narrow;
  showOutline(!narrow && (!!B.outline || localStorage.getItem(OUTLINE_KEY) === "on"));
}

// Brings the list up to date before the next frame. A drag waits until it is over.
function refreshOutline() {
  const board = B;
  if (!B.outline || B.olDue) return;
  B.olDue = true;
  requestAnimationFrame(() => {
    board.olDue = false;
    if (B === board && B.outline && !B.drag) drawOutline();
  });
}

function drawOutline() {
  const list = B.els.outline.lastElementChild, was = B.olRows || new Map(), colors = sectionPalette();
  B.olRows = new Map();
  const els = outlineRows().map(({ kind, id, depth, of }) => {
    const sec = kind === "section" && of, ct = (kind === "card" && B.content.get(of.uid)) || {};
    const text = kind === "off" ? "Not on the path" : sec ? sec.title || "Untitled" : (ct.label ??= plain(ct.title) || "Untitled");
    const cls = `wb-ol wb-ol-${kind}${ct.missing ? " wb-missing" : ""}`, color = sec ? (colors[sec.color] || colors.gray).label : "";
    // Rows are kept and changed in place: a click is lost if its row is replaced during the press.
    const el = was.get(id) || h(kind === "off" ? "div" : "button", "", { dir: "auto" });
    const shows = [text, cls, color, depth].join("\n");
    if (el._shows !== shows) {
      el._shows = shows;
      el.className = cls;
      el.textContent = el.title = text;
      if (id) el.dataset.id = id;
      el.style.setProperty("--d", depth);
      el.style.setProperty("--c", color);
    }
    B.olRows.set(id, el);
    return el;
  });
  if (els.length !== list.children.length || els.some((el, i) => el !== list.children[i])) {
    const at = list.scrollTop;
    list.replaceChildren(...els);
    list.scrollTop = at;
  }
  markOutline();
}

// Marks what is selected. One thing newly selected is also brought into view.
function markOutline() {
  if (!B.outline || !B.olRows) return;
  for (const [id, el] of B.olRows) el.classList.toggle("wb-on", B.sel.has(id));
  const list = B.els.outline.lastElementChild, id = B.sel.size === 1 ? [...B.sel][0] : null, el = B.olRows.get(id);
  if (id === B.olShown || (id && !el) || !list.clientHeight) return; // not listed yet, or hidden
  B.olShown = id;
  if (el && (el.offsetTop < list.scrollTop || el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight))
    list.scrollTop = el.offsetTop - (list.clientHeight - el.offsetHeight) / 2;
}

// Selects a card or section and brings all of it to the middle of the board.
function flyTo(id) {
  if (!B || !objById(id)) return;
  B.entering = null; // calls off an edit that is about to start
  exitEdit();
  leaveField();
  select([id]);
  if (B.narrow) showOutline(false); // first, so that the entry gets the whole board
  B.flight = animateTo(viewOf(objRect(id), 60), 320);
  showCard(id, { open: false });
}

// ---------------------------------------------------------------- editing

// Where a click lands in a card's preview, as (block uid, character offset in the block's
// source text), so editing can start with the cursor right there.
function caretTarget(cx, cy, id) {
  const c = cardById(id), el = B.cardEls.get(id);
  if (!c || !el) return null;
  let node, offset;
  // The board is user-select: none, which hides caret positions from hit testing; lift it briefly.
  el.style.userSelect = el.style.webkitUserSelect = "text";
  try {
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(cx, cy);
      if (p) { node = p.offsetNode; offset = p.offset; }
    } else if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(cx, cy);
      if (r) { node = r.startContainer; offset = r.startOffset; }
    }
  } finally {
    el.style.userSelect = el.style.webkitUserSelect = "";
  }
  if (!node) return null;
  const elNode = node.nodeType === 1 ? node : node.parentElement;
  if (c.note) {
    const line = elNode && elNode.closest(".wb-nline");
    if (!line || !el.contains(line)) return null;
    const lines = (c.text || "").split("\n"), i = [...line.parentNode.children].indexOf(line);
    const r = document.createRange();
    r.setStart(line, 0);
    try { r.setEnd(node, offset); } catch (e) { return null; }
    const before = lines.slice(0, i).reduce((n, l) => n + l.length + 1, 0);
    const P = noteLineParts(lines[i] || "");
    const seen = r.toString().length - (P.num ? P.num.length + 1 : 0);
    return { uid: null, offset: before + P.list.length + P.hdStr.length + sourceOffset(P.rest, Math.max(0, seen), true) };
  }
  const holder = elNode && elNode.closest("li[data-uid], .wb-title");
  if (!holder || !el.contains(holder)) return null;
  const uid = holder.matches(".wb-title") ? c.uid : holder.dataset.uid;
  const r = document.createRange();
  r.setStart(holder, 0);
  try { r.setEnd(node, offset); } catch (e) { return { uid, offset: null }; }
  const src = (api().pull("[:block/string]", [":block/uid", uid]) || {})[":block/string"] || "";
  return { uid, offset: sourceOffset(src, r.toString().length, !holder.matches(".wb-title")) };
}
// Maps a count of characters seen in the preview to an index in the Roam source,
// stepping over the markup the preview hides (**, __, ^^, ~~, `, [[ ]], {{ }}, "> ", link URLs).
// `line`: a line of a card or note, where a callout's tag is hidden too; a card's title shows it.
function sourceOffset(src, visible, line) {
  const callout = line && blockKind(src) === "callout" ? src.match(CALLOUT_RE) : null;
  let i = 0, seen = 0;
  const m = src.match(/^>\s?/);
  if (m) i = m[0].length;
  // Nothing before the tag shows, so the text begins after it.
  if (callout && !src.slice(0, callout.index).trim()) {
    i = callout.index + callout[1].length + "#callout".length;
    i += src.slice(i).match(/^\s*/)[0].length;
  }
  // Up to `end` is a page title, code, an address or a component, which hide different things from the rest.
  const MARKS = /^(\*\*|__|\^\^|~~|\{\{|\}\}|`)/;
  let end = 0, hidden = MARKS;
  const named = []; // the named links being read, innermost last: where the label ends, and the link
  while (i < src.length && seen < visible) {
    const rest = src.slice(i), inCode = i < end && src[end - 1] === "`";
    let t;
    if (named.length && i >= named.at(-1).label) { i = Math.max(i, named.pop().end); continue; }
    if (callout && i === callout.index + callout[1].length) {
      i += "#callout".length;
      if (!seen) i += src.slice(i).match(/^\s*/)[0].length;
      continue;
    }
    if ((t = rest.match(/^\{\{\[\[(TODO|DONE)\]\]\}\}/))) { i += t[0].length; seen += 1; continue; }
    if (!inCode && (t = rest.match(/^\(\(([\w-]{9})\)\)/))) { i += t[0].length; seen += (refString(t[1]) ? plain(refString(t[1])) : t[0]).length; continue; }
    // A color tag is in the preview's text (hidden by CSS) as "#c:name"; the space after it
    // is dropped there when a highlight, bold, italic or strikethrough follows (see md).
    if ((i === 0 || !/[\w&;#/:>"=]/.test(src[i - 1])) && (t = rest.match(/^#(?:\[\[(c:[^\]]+)\]\]|(c:[\w\-/:]*[\w\-/]))/))) {
      i += t[0].length;
      seen += 1 + (t[1] || t[2]).length;
      if (/^\s+(\^\^|\*\*|__|~~)/.test(src.slice(i))) i += src.slice(i).match(/^\s+/)[0].length;
      continue;
    }
    // Line breaks render as <br>, which the preview's text doesn't count.
    if (rest[0] === "\n") { i += 1; continue; }
    if (i >= end) {
      hidden = MARKS;
      if ((t = opaqueAt(src, i))) {
        end = i + t[0].length;
        if (rest[0] === "{") hidden = /^(\*\*|__|\^\^|~~|\[\[|\]\]|\{\{|\}\}|`)/;
      } else if ((t = linkAt(src, i))) {
        if (t.kind === "image") { i = t.end; continue; }
        if (t.label != null) { i += 1; named.push({ label: i + t.label.length, end: t.end }); continue; }
        end = t.end;
        hidden = /^(\[\[|\]\])/;
      }
    }
    if ((t = rest.match(hidden))) { i += t[0].length; continue; }
    i += 1;
    seen += 1;
  }
  return Math.min(i, src.length);
}

// A card takes a moment to open: the board moves to it, then Roam makes its text box. Keys pressed
// before there is a cursor are kept, and typed once there is one.
//   B.due  { id, at, text }: the card, where in it the cursor goes, and what was typed
const cursorDue = () => !!B.due && (B.entering === B.due.id || B.editing === B.due.id);
// Keeps a key for the card that is opening. False if it isn't for that card.
function typeAhead(e) {
  if (!cursorDue() || e.metaKey || e.ctrlKey) return false;
  const { due } = B, note = !!(cardById(due.id) || {}).note;
  const char = e.key.length === 1 ? e.key : e.key === "Enter" && note ? "\n" : "";
  if (e.key === "Backspace") due.text = [...due.text].slice(0, -1).join("");
  else if (char) { if (!e.repeat || due.text) due.text += char; } // not the key that opened it, still held
  else if (e.key !== "Enter" && e.key !== "Delete" && !NUDGE[e.key]) return false;
  return true;
}
// The card's text box is there: puts the cursor in its place, and types what was kept.
function landCursor(ta) {
  const { at, text } = B.due, end = ta.value.length;
  B.due = null;
  let o = null; // where Roam put it
  if (!at) o = end;
  else if (at.offset != null && (!at.uid || (ta.id || "").endsWith("-" + at.uid))) o = Math.min(at.offset, end);
  if (o == null) o = ta.selectionStart;
  else ta.setSelectionRange(o, o);
  if (text) replaceRange(ta, o, o, text);
}

const GROW_ROOM = 100; // px, some four lines
async function enterEdit(id, at) {
  if (!B || B.editing === id || B.entering === id) return;
  exitEdit();
  const c = cardById(id);
  if (!c) return;
  const ct = contentOf(c);
  if (ct && ct.missing) return toast("That block no longer exists");
  select([id]);
  B.due = { id, at, text: "" };
  const r = cardRect(c);
  const a = sight();
  let calledOff = false, to = null;
  // Bring the card to a readable zoom and into view (top-aligned when tall).
  // Wide cards zoom down until they fit the window, so editing never cuts off text.
  const s = Math.min(B.view.s < 0.75 ? 1 : B.view.s, (a.width - 48) / r.w);
  if (s === B.view.s) {
    // No further than it takes to show it, with room for the text to grow. Of a card too tall for that, some is enough.
    const all = r.h * s + GROW_ROOM, h = all + 48 > a.height ? 200 : all;
    const { dx, dy } = panToShow({ ...r, h: h / s });
    if (dx || dy) to = { s, x: B.view.x + dx, y: B.view.y + dy };
  } else {
    const fitsH = r.h * s < a.height - 160;
    to = { s, x: a.left + a.width / 2 - (r.x + r.w / 2) * s, y: a.top + (fitsH ? a.height / 2 - (r.y + r.h / 2) * s : 24 - r.y * s) };
  }
  if (to) {
    const board = B;
    B.entering = id;
    await animateTo(to);
    if (B !== board) return;
    calledOff = B.entering !== id;
    if (!calledOff) B.entering = null;
    if (!cardById(id) || !B.cardEls.get(id)) return;
  }
  if (calledOff || !boardHasKeys()) { // another card was chosen, or Roam was pressed, meanwhile
    if (c.note) dropIfEmpty(c);
    else {
      B.emptied = id; // the press may be putting the cursor in its card window
      settleSoon(c);
    }
    return renderAll();
  }
  if (!c.note && textOf(c.uid)) B.newCards.delete(id); // written in its card window
  B.editing = id;
  const el = B.cardEls.get(id);
  el.firstElementChild.scrollTop = 0;
  updateScrollFade(el);
  el.classList.add("wb-editing");
  const host = el.querySelector(".wb-roam");
  host.innerHTML = "";
  if (c.note) {
    B.noteBefore = noteStart();
    const ta = h("textarea", "wb-note-ta", { placeholder: "Note (stays on this board)" });
    ta.value = c.text || "";
    const fit = () => { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; };
    ta.addEventListener("input", fit);
    host.append(ta);
    fit();
    ta.focus();
    landCursor(ta);
    renderSelTools();
    return;
  }
  const isPage = ct && ct.isPage;
  try {
    if (isPage && api().ui.components.renderPage) api().ui.components.renderPage({ uid: c.uid, el: host });
    else api().ui.components.renderBlock({ uid: c.uid, el: host, "zoom-path?": false });
  } catch (err) {
    console.error("[blackboard] render failed", err);
  }
  renderSelTools();
  // Put the cursor where the click landed, or at the end of the first line.
  setTimeout(async () => {
    if (!B || B.editing !== id) return;
    let txt = at && at.uid ? [...host.querySelectorAll(".rm-block-text")].find((n) => (n.id || "").endsWith("-" + at.uid)) : null;
    txt = txt || host.querySelector(".rm-block-text, .rm-title-display");
    if (txt && !host.querySelector("textarea")) {
      for (const type of ["mousedown", "mouseup", "click"])
        txt.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    }
    const { due } = B, mine = () => B && due && B.due === due && B.editing === id;
    for (let i = 0; i < 20 && mine(); i++) {
      const ta = host.querySelector("textarea");
      if (ta && (!at || at.offset == null || (ta.id || "").endsWith("-" + at.uid))) return landCursor(ta);
      await sleep(25);
    }
    if (!mine()) return;
    const ta = host.querySelector("textarea");
    if (ta) return landCursor(ta);
    B.due = null;
    if (due.text) toast(`Roam didn't open the card's text, so “${due.text}” wasn't typed`);
  }, 60);
}

function exitEdit() {
  setTimeout(placeFmtBar, 0);
  if (!B || !B.editing) return;
  const id = B.editing;
  let blank = false;
  B.editing = null;
  const c = cardById(id);
  const el = B.cardEls.get(id);
  if (c && c.note) {
    const ta = el && el.querySelector(".wb-note-ta");
    const val = ta ? ta.value.replace(/\s+$/, "") : c.text || "";
    if (el) { el.querySelector(".wb-roam").innerHTML = ""; el.classList.remove("wb-editing"); }
    const isNew = B.newCards.delete(id) && B.noteLater !== id, empty = !val.trim() && (isNew || B.noteLater === id), kept = B.noteKept; // kept: a quit that didn't happen put the text in already
    B.noteKept = false;
    B.noteLater = null;
    if (empty) {
      B.layout.cards = B.layout.cards.filter((x) => x.id !== id);
      B.layout.edges = B.layout.edges.filter((x) => x.from !== id && x.to !== id);
    } else if (kept || val !== (c.text || "")) {
      c.text = val;
      if (!isNew) pushUndo(B.noteBefore);
    }
    scheduleSave();
    renderAll();
    return;
  }
  if (el) {
    const host = el.querySelector(".wb-roam");
    const ta = host.querySelector("textarea");
    blank = !!c && !!ta && ta.id.endsWith("-" + c.uid) && !ta.value.trim();
    if (ta && ta.value.trim()) B.newCards.delete(id); // clearing it later is a rewrite, and references may point to its block
    if (ta) ta.blur();
    try { api().ui.components.unmountNode({ el: host }); } catch (e) {}
    host.innerHTML = "";
    el.classList.remove("wb-editing");
  }
  B.roamSaved = sleep(170); // undo waits for Roam to save what was typed
  if (!blank) B.textLeft = Date.now();
  if (!c) return;
  if (blank && B.newCards.has(id)) { // nothing left for Roam to save, and the board may close before the timer below
    if (B.keys === "roam") B.emptied = id; // the press may be putting the cursor in its card window
    else dropIfEmpty(c);
    if (!cardById(id)) return renderAll();
  }
  settleSoon(c);
}

// Shows what was typed in a card just left, or drops it if it is new and empty. Roam has to commit
// the text first, and dropIfEmpty needs 150ms.
function settleSoon(c) {
  const board = B, { id } = c;
  B.roamSaved = sleep(170); // undo waits for this, and so for the timer
  setTimeout(() => {
    if (B !== board) return;
    if (B.emptied === id) B.emptied = null;
    refreshContent(c.uid);
    if (textOf(c.uid)) B.newCards.delete(id);
    if (B.editing !== id && B.entering !== id) dropIfEmpty(c); // or it was opened again
    renderAll();
  }, 160);
}

// The board is closing: a new card still being brought into view never got its edit, and one just
// left empty hasn't been cleared away yet. A block stays if the cursor is in Roam's text, which
// may be that block's and not saved yet.
function dropEntering() {
  const at = document.activeElement, inRoam = isTextField(at) && !B.els.root.contains(at);
  for (const c of [B.entering, B.emptied].map(cardById)) if (c && (c.note || !inRoam)) dropIfEmpty(c);
}

const textOf = (uid) => ((pullTree(uid) || {})[":block/string"] || "").trim();

// Whether a block made for a card has anything in it, or the cursor. Asks Roam, as B.content
// leaves out {{blackboard}} lines. A block that can't be read counts as used.
function blockInUse(uid) {
  const r = pullTree(uid), at = document.activeElement;
  return !r || r[":node/title"] != null || !!(r[":block/string"] || "").trim() || !!r[":block/children"] || (isTextField(at) && blockUidOf(at) === uid);
}

// A new card left empty goes away again, and so does the block made for it, unless that is in use
// or Roam may still be saving text. An empty card left behind does less harm than lost text.
function dropIfEmpty(c) {
  const id = c.id;
  if (!B.newCards.has(id) || (c.note ? (c.text || "").trim() : Date.now() - B.textLeft < 150 || blockInUse(c.uid))) return;
  B.newCards.delete(id);
  B.layout.cards = B.layout.cards.filter((x) => x.id !== id);
  B.layout.edges = B.layout.edges.filter((x) => x.from !== id && x.to !== id);
  if (!c.note) api().data.block.delete({ block: { uid: c.uid } }).catch(() => {});
  scheduleSave();
}

// Closes the board to go somewhere in Roam. The save can take seconds: false if the user has opened a
// board or gone somewhere else by then.
async function leaveBoard() {
  const turn = opening, from = mainPlace();
  await closeBoard();
  const still = (await from) === (await mainPlace());
  return still && !B && turn === opening;
}

async function openInRoam(uid) {
  const ct = B.content.get(uid);
  if (!(await leaveBoard())) return;
  if (ct && ct.isPage) api().ui.mainWindow.openPage({ page: { uid } });
  else api().ui.mainWindow.openBlock({ block: { uid } });
}

// Closing the board uncovers Roam's page. The second half of a double-click would land there and
// put the cursor in some block, so the mouse does nothing for a moment. Keys still work. A button
// still down by then is waited for, but not for long: its release may never be reported.
const DOUBLE_CLICK_MS = 500, RELEASE_MS = 5000;
function holdClicks() {
  const types = ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "click", "dblclick"];
  let down = false, late = false;
  const letGo = () => { for (const t of types) window.removeEventListener(t, stop, { capture: true }); };
  const stop = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (/down$/.test(e.type)) down = true;
    else if (/(up|cancel)$/.test(e.type)) {
      down = false;
      if (late) setTimeout(letGo, 50); // the click comes right after the release
    }
  };
  // On the window, to be ahead of every listener on the document, this extension's own included.
  for (const t of types) window.addEventListener(t, stop, { capture: true });
  setTimeout(() => { late = true; down ? setTimeout(letGo, RELEASE_MS) : letGo(); }, DOUBLE_CLICK_MS);
}

// A click on a link md marked. `side`: in Roam's sidebar, leaving the board open.
async function openLink(el, side) {
  const { page, ref, href } = el.dataset;
  if (href) { window.open(href, "_blank", "noopener"); return; }
  const uid = page != null ? pageUidByTitle(page) : api().pull("[:block/uid]", [":block/uid", ref]) && ref;
  if (!uid) return toast(page != null ? "That page doesn't exist yet." : "That block no longer exists");
  if (side) return openInSidebar(uid);
  holdClicks();
  if (!(await leaveBoard())) return;
  if (page != null) await api().ui.mainWindow.openPage({ page: { uid } });
  else await api().ui.mainWindow.openBlock({ block: { uid } });
}

// ---------------------------------------------------------------- verbs

// Pull a line out of a card: the block (with its children) moves to the board's page as a
// card of its own, and a line joins the two cards. With keepRef (⌥ on drop) a ((ref)) to it
// stays where it was. The block keeps its uid, so references to it elsewhere keep working.
async function pullOut(srcId, uid, p, keepRef) {
  if (mustWait() && !(await lineTurn(srcId, uid))) return;
  const src = cardById(srcId);
  const info = src && parentInfo(uid);
  if (!info) return;
  await changeRoam(async ({ page, create, move }) => {
    if (keepRef) await create(info.parent, info.order, { string: `((${uid}))` });
    await move(uid, info, page, "last", true); // undone after the reference has gone
  }, (ops) => {
    const before = startStep(), id = "c_" + genUid();
    B.layout.cards.push({ id, uid, x: Math.round(p.x - CARD_W / 2), y: Math.round(p.y - 24), w: CARD_W });
    if (cardById(srcId)) B.layout.edges.push(newEdge(srcId, id));
    pushRoamUndo(before, ops);
    refreshContent(src.uid);
    refreshContent(uid);
    select([id]);
    renderAll();
    scheduleSave();
    toast(keepRef ? "Pulled out into a card · a reference stays in the original · ⌘Z undoes" : "Pulled out into a card · ⌘Z undoes");
  });
}

// myTurn for a line dragged out of a card. False too if the verb before it took that line out of the
// card, or made it a card: one that shows the whole page still has it then.
async function lineTurn(srcId, uid) {
  const cards = () => B.layout.cards.filter((c) => c.uid === uid).length, had = cards();
  if (!(await myTurn())) return false;
  const src = cardById(srcId);
  return !!src && isInside(uid, src.uid) && cards() === had;
}

// Where a dragged line would land: null for open canvas (a new card), a spot inside a card
// ({ c, parent, order, li, before }), or { none } where it cannot go.
function pullDrop(e, d) {
  const under = document.elementFromPoint(e.clientX, e.clientY);
  if (offBoard(under) || under.closest(".wb-top, .wb-pill, .wb-seltools, .wb-fmt")) return { none: true };
  const el = under.closest(".wb-card");
  if (!el) return null;
  if (d.li && d.li.contains(under)) return { none: true };
  const c = cardById(el.dataset.id);
  if (!c || c.note || !c.uid) return { none: true, why: "Notes hold text, not blocks · drop on a card or open canvas" };
  if (c.uid === d.uid || isInside(c.uid, d.uid)) return { none: true, why: "A line can't go inside itself" };
  const li = under.closest("li[data-uid]");
  if (li && el.contains(li)) {
    const r = li.getBoundingClientRect(), before = e.clientY < r.top + Math.min(r.height, 26) / 2;
    const pi = parentInfo(li.dataset.uid);
    if (pi) return { el, c, parent: pi.parent, order: before ? pi.order : pi.order + 1, li, before };
  }
  const body = el.querySelector(".wb-body");
  const first = body && body.querySelector("li");
  if (first && e.clientY < first.getBoundingClientRect().top) return { el, c, parent: c.uid, order: 0, li: first, before: true };
  return { el, c, parent: c.uid, order: "last", li: null, before: false };
}

function showPullDrop(d, t) {
  const into = B.els.root.querySelector(".wb-pull-into");
  if (into && !(t && t.el === into)) into.classList.remove("wb-pull-into");
  if (t && t.el) t.el.classList.add("wb-pull-into");
  if (d.sub) d.sub.textContent = keyNames(!t ? "Drop on the canvas for a new card · ⌥ leaves a reference" : t.el ? "Drop to move it here · ⌥ leaves a reference" : t.why || "");
  if (!d.mark) return;
  if (!t || !t.el) { d.mark.style.display = "none"; return; }
  let x, y, w;
  if (t.li) { const r = t.li.getBoundingClientRect(); x = r.left; w = r.width; y = t.before ? r.top - 1 : r.bottom + 1; }
  else {
    const r = t.el.getBoundingClientRect(), last = t.el.querySelector(".wb-body > ul > li:last-child, .wb-body > ol > li:last-child");
    const lr = last && last.getBoundingClientRect();
    x = lr ? lr.left : r.left + 20; w = lr ? lr.width : r.width - 40; y = lr ? lr.bottom + 1 : r.bottom - 14;
  }
  const br = B.els.root.getBoundingClientRect();
  Object.assign(d.mark.style, { display: "block", left: x - br.left + "px", top: y - br.top + "px", width: Math.max(w, 30) + "px" });
}

function isInside(uid, anc) {
  for (let u = uid, i = 0; u && i < 300; i++) {
    const p = parentInfo(u);
    if (!p) return false;
    if (p.parent === anc) return true;
    u = p.parent;
  }
  return false;
}

// Move a dragged line into another card (or to another spot in its own) at the marked place.
// No new line on the board: it is a move. With keepRef (⌥) a ((ref)) stays where it was.
async function pullInto(srcId, uid, t, keepRef) {
  if (mustWait()) {
    if (!(await lineTurn(srcId, uid))) return;
    // The verb before it may have moved the lines around the marked place, or that place itself.
    const by = t.li && parentInfo(t.li.dataset.uid), within = (u, at) => u === at || isInside(u, at);
    if (by) t = { ...t, parent: by.parent, order: t.before ? by.order : by.order + 1 };
    if (!cardById(t.c.id) || within(t.parent, uid) || !within(t.parent, t.c.uid)) return;
  }
  const src = cardById(srcId), info = parentInfo(uid);
  if (!src || !info) return;
  const same = t.parent === info.parent;
  const order = t.order; // Roam counts this before taking the block out of its parent
  if (same && (order === info.order || order === info.order + 1)) return;
  if (same) keepRef = false;
  await changeRoam(async ({ create, move }) => {
    if (keepRef) await create(info.parent, info.order, { string: `((${uid}))` });
    await move(uid, info, t.parent, order, true);
  }, (ops) => {
    pushRoamUndo(startStep(), ops);
    refreshContent(src.uid);
    refreshContent(t.c.uid);
    renderAll();
    scheduleSave();
    toast(t.c.id === srcId ? "Moved · ⌘Z undoes" : keepRef ? "Moved into that card · a reference stays in the original · ⌘Z undoes" : "Moved into that card · ⌘Z undoes");
  });
}

// Pull selected text out while editing: it leaves this card and becomes a new card beside it.
// In a note, it becomes a new note.
async function pullSelection(ta) {
  const a = ta.selectionStart, b = ta.selectionEnd, text = ta.value.slice(a, b).trim();
  if (!text) return;
  const el = ta.closest(".wb-card"), src = el && cardById(el.dataset.id);
  if (!src) return;
  const id = "c_" + genUid(), isNote = ta.classList.contains("wb-note-ta");
  const beside = () => { const r = cardRect(src); return freeSpot(r.x + r.w + 80, r.y, isNote ? NOTE_W : CARD_W, 120); };
  if (isNote) {
    // The note's text so far becomes its own undo step; the pull is then the edit that
    // exitEdit records (back to the full text, without the new note).
    startStep();
    cutRange(ta, a, b);
    B.layout.cards.push({ id, note: true, text, ...beside(), w: NOTE_W });
    B.layout.edges.push(newEdge(src.id, id));
    renderAll();
    scheduleSave();
    return toast("Pulled out into a new note");
  }
  const uid = blockUidOf(ta), old = ta.value;
  // The text is cut by typing over it, which has to happen in this text box, with this text in it.
  const same = () => document.activeElement === ta && ta.value === old && cardById(src.id) === src;
  if (mustWait()) {
    if (!(await myTurn())) return;
    if (!same()) return toast("That text changed meanwhile, so nothing was changed.");
  }
  await changeRoam(async ({ page, create, stop }) => {
    const nu = await create(page, "last", { string: text });
    if (!same()) stop("That text changed meanwhile");
    return nu;
  }, (ops, nu) => {
    const before = startStep(), spot = beside();
    cutRange(ta, a, b);
    B.layout.cards.push({ id, uid: nu, ...spot, w: CARD_W });
    B.layout.edges.push(newEdge(src.id, id));
    B.newCards.delete(src.id); // emptied by the pull, it stays, so ⌘Z can put its text back
    refreshContent(nu);
    pushRoamUndo(before, [...ops, { uid, str: old }], { [uid]: ta.value }); // the text goes back before its copy is deleted
    renderAll();
    scheduleSave();
    // The cursor is still in the card, where ⌘Z is Roam's own.
    toast("Pulled out into a card · ⌘Z on the board undoes");
  });
}

// Remove a range and close the gap it leaves: one space between words, none before punctuation.
function cutRange(ta, a, b) {
  const v = ta.value;
  while (a > 0 && v[a - 1] === " " && (b >= v.length || /[ \n.,;:!?)]/.test(v[b]))) a--;
  while (b < v.length && v[b] === " " && (a === 0 || v[a - 1] === "\n" || v[a - 1] === " ")) b++;
  replaceRange(ta, a, b, "");
}

// A new note or card goes exactly at the point given, or with `free`, in the nearest free spot.
function newSpot(wx, wy, w, free) {
  const x = Math.round(wx - w / 2), y = Math.round(wy - 30);
  return free ? freeSpot(x, y, w, 120) : { x, y };
}

function newNoteAt(wx, wy, { free } = {}) {
  exitEdit();
  const before = snap();
  const id = "c_" + genUid();
  B.layout.cards.push({ id, note: true, text: "", ...newSpot(wx, wy, NOTE_W, free), w: NOTE_W });
  B.newCards.add(id);
  pushUndo(before);
  B.noteStep = B.undo.at(-1);
  renderAll();
  scheduleSave();
  enterEdit(id);
}

// A note becomes a real block at the end of the board's page: its first line is the block,
// the other lines its children. The card keeps its place, size, color and lines.
async function noteToBlock(id) {
  if (mustWait() && !(await myTurn())) return;
  if (B.editing === id) exitEdit();
  const c = cardById(id);
  if (!c || !c.note) return;
  const lines = (c.text || "").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
  if (!lines.length) return toast("Write something in the note first");
  const toBlock = (l) => { const P = noteLineParts(l); const blk = { string: P.rest.trim() }; if (P.hd) blk.heading = P.hd; return blk; };
  const kids = lines.slice(1), numbered = kids.length && kids.every((l) => noteLineParts(l).num), { text } = c;
  await changeRoam(async ({ page, create, stop }) => {
    const uid = await create(page, "last", { ...toBlock(lines[0]), type: numbered ? "numbered" : "bullet", kids: kids.map(toBlock) });
    if (cardById(id) !== c || c.text !== text || B.editing === id) stop("The note changed meanwhile");
    return uid;
  }, (ops, uid) => {
    const before = startStep();
    delete c.note;
    delete c.text;
    c.uid = uid;
    pushRoamUndo(before, ops);
    refreshContent(uid);
    renderAll();
    scheduleSave();
    toast("The note is now a block on this page");
  });
}

async function newCardAt(wx, wy, opts = {}) {
  if (mustWait() && !(await myTurn())) return;
  const id = "c_" + genUid();
  const done = await changeRoam(({ page, create }) => create(page, "last", { string: "" }), (ops, uid) => {
    const before = startStep();
    B.layout.cards.push({ id, uid, ...newSpot(wx, wy, CARD_W, opts.free), w: CARD_W });
    if (objById(opts.connectFrom)) { const ne = newEdge(opts.connectFrom, id); if (opts.connectSide) ne.fromSide = opts.connectSide; B.layout.edges.push(ne); }
    B.newCards.add(id);
    refreshContent(uid);
    pushUndo(before);
    renderAll();
    scheduleSave();
  });
  if (done === "done") enterEdit(id); // not "late": the user has gone on
}

function placeExisting(uid) {
  placeCards([uid], viewCenterWorld());
}

// Blocks dragged by their bullets from Roam's sidebar. Only the layout changes: each block
// stays where it lives, and its children come along inside its card.
const DRAG_TYPES = ["roam/block-uid-list-only-parents", "roam/block-uid-list"]; // best first
const isBlockDrag = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].some((t) => DRAG_TYPES.includes(t));

// Readable only on the drop.
function uidsFromDrag(dataTransfer) {
  const list = DRAG_TYPES.map((t) => dataTransfer.getData(t)).find(Boolean) || "";
  return [...new Set(list.split(/\r?\n/).map((u) => u.trim()).filter(Boolean))];
}

// A drag that began on the board is Roam moving blocks inside a card being edited.
function onDragStart(e) {
  if (!B) return;
  B.dragFrom = e.target;
  e.target.addEventListener("dragend", () => B && (B.dragFrom = null), { once: true });
}
// The bullet may be redrawn away before it hears dragend.
const ownDrag = () => !!(B.dragFrom && B.dragFrom.isConnected);
const takesBlockDrag = (e) => !!B && isBlockDrag(e) && !ownDrag();

// Refuses the drags the canvas doesn't take, before Roam or the browser can act on them: a sidebar
// drag or a file outside the canvas, and a block drag begun on the board outside Roam's own blocks.
function guardDrag(e) {
  const block = isBlockDrag(e);
  if (!B || (!block && !isFileDrag(e))) return;
  const at = e.target.closest ? e.target : e.target.parentElement;
  if (at.closest(block && ownDrag() ? ".wb-roam" : ".wb-viewport")) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = "none";
}

function onBlockDragOver(e) {
  if (!takesBlockDrag(e)) return;
  e.preventDefault();
  e.stopPropagation();
  // With ⌥ held, macOS allows only a copy, and any other effect would refuse the drop.
  e.dataTransfer.dropEffect = e.altKey ? "copy" : "link";
  showDropHint();
}
function onBlockDrop(e) {
  if (!takesBlockDrag(e)) return;
  e.preventDefault();
  e.stopPropagation();
  B.els.root.classList.remove("wb-dropping");
  placeBlocks(uidsFromDrag(e.dataTransfer), toWorld(e.clientX, e.clientY), { again: e.altKey });
  keysToBoard(); // the drag began with a press in Roam, and ⌘Z should take the cards off
}

// Puts blocks on the board at `at`, stacked downward, and returns the new card ids. Pages,
// {{blackboard}} blocks and blocks that are gone are passed over. One already on the board is
// only pointed out, unless `again`.
function placeBlocks(uids, at, { again = false } = {}) {
  const found = uids.filter((uid) => {
    const r = uid && api().pull("[:block/uid :block/string :node/title]", [":block/uid", uid]);
    return r && r[":node/title"] == null && !isMarker(r[":block/string"]);
  });
  const cardsOf = (uid) => B.layout.cards.filter((c) => c.uid === uid);
  const there = again ? [] : found.flatMap(cardsOf).map((c) => c.id);
  const fresh = again ? found : found.filter((uid) => !cardsOf(uid).length);
  const offerShow = () => there.length && toast("Already on this board.", [["Show", () => showCards(there)]]);
  if (!fresh.length) {
    if (there.length) select(there);
    offerShow();
    return [];
  }
  exitEdit(); // a note being typed is its own undo step, before this one
  const into = B.layout.sections.filter((s) => insideRect(s, at.x, at.y)).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  const ids = placeCards(fresh, at, into);
  offerShow();
  return ids;
}

// Puts a card for each block on the board, stacked at `p` or in the nearest free spot, or inside
// the section `into`. The board moves only if they end up partly out of sight.
function placeCards(uids, p, into) {
  const before = snap();
  const cards = uids.map((uid) => ({ id: "c_" + genUid(), uid, w: CARD_W }));
  const spot = into ? spotInSection(into, cards, p) : spotFor(cards, p);
  for (const c of cards) B.layout.cards.push(Object.assign(c, spot));
  uids.forEach(refreshContent);
  const ids = cards.map((c) => c.id);
  stackDown(cards, spot.y);
  // The layout saved now has to stand on its own, in case the board closes before the restack.
  const rectNow = (s) => ({ x: s.x, y: s.y, w: s.w, h: s.h });
  const was = into && rectNow(into);
  if (into) growSectionsFor(ids, into);
  const grown = into && JSON.stringify(rectNow(into));
  const placedAt = new Map(cards.map((c) => [c.id, `${c.x},${c.y}`]));
  pushUndo(before);
  select(ids);
  renderAll();
  scheduleSave();
  // Restack with real heights. They are measured after a frame, so wait for the next.
  const board = B;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (B !== board) return;
    // Not the ones moved since, or taken off by an undo.
    const still = ids.map(cardById).filter((c) => c && placedAt.get(c.id) === `${c.x},${c.y}`);
    if (!still.length) return;
    const sec = into && secById(into.id);
    // Start over from before the drop, unless the section or a card has changed since.
    if (sec && still.length === ids.length && JSON.stringify(rectNow(sec)) === grown) Object.assign(sec, was);
    // Real heights may no longer fit where the estimates did, so look again.
    const to = sec ? spotInSection(sec, still, p) : !into && spotFor(still, p);
    if (to) for (const c of still) Object.assign(c, to);
    stackDown(still, still[0].y);
    if (sec) growSectionsFor(still.map((c) => c.id), sec);
    renderAll();
    scheduleSave();
    bringToSight(boundsOf(still.map((c) => c.id)));
  }));
  return ids;
}

const DROP_GAP = 32;

// The first y at or below `y` where a w × h card at `x` covers none of `rects`.
function clearBelow(rects, x, y, w, hh) {
  const gap = DROP_GAP - 1; // spots are whole numbers, and cards needn't be
  for (;;) {
    const hit = rects.filter((r) => x < r.x + r.w + gap && x + w + gap > r.x && y < r.y + r.h + gap && y + hh + gap > r.y);
    if (!hit.length) return Math.round(y);
    y = Math.max(...hit.map((r) => r.y + r.h + DROP_GAP));
  }
}

// Sets these cards one under another from `y`, each moved down past any other card it would cover.
function stackDown(cards, y) {
  const others = B.layout.cards.filter((c) => !cards.includes(c)).map(cardRect);
  for (const c of cards) {
    const r = cardRect(c);
    c.y = clearBelow(others, c.x, y, r.w, r.h);
    y = c.y + r.h + DROP_GAP;
  }
}

const stackHeight = (cards) => cards.reduce((sum, c) => sum + cardRect(c).h + DROP_GAP, -DROP_GAP);

// Where to start a stack of these cards dropped at `p`: under the pointer, moved over if that would
// leave it partly out of sight, or else the nearest free spot.
function spotFor(stack, p) {
  const r = { x: p.x - CARD_W / 2, y: p.y - 80, w: CARD_W, h: stackHeight(stack) }, { dx, dy } = panToShow(r);
  return freeSpot(r.x + dx / B.view.s, r.y + dy / B.view.s, r.w, r.h, B.layout.cards.filter((c) => !stack.includes(c)));
}

// Where to start a stack of these cards in a section: the free spot inside it, big enough for
// all of them, nearest the pointer. With none, a spot under the section's cards, for the
// section to grow down to.
function spotInSection(sec, stack, pointer) {
  const x = pointer.x - CARD_W / 2, y = pointer.y - 80, w = CARD_W;
  const hh = stackHeight(stack);
  const pad = 40; // growSectionsFor's margin, so a card placed inside leaves the section alone
  const x0 = sec.x + pad, x1 = sec.x + sec.w - pad - w, y0 = sec.y + pad, y1 = sec.y + sec.h - pad - hh;
  const near = B.layout.cards.filter((c) => !stack.includes(c)).map(cardRect).filter((r) => r.x < sec.x + sec.w && r.x + r.w > sec.x && r.y < sec.y + sec.h && r.y + r.h > sec.y);
  if (x1 >= x0 && y1 >= y0) {
    // The nearest spot is at (x, y), against the section's margin, or against a card.
    const xs = [clamp(x, x0, x1), x0, x1, ...near.flatMap((r) => [r.x - DROP_GAP - w, r.x + r.w + DROP_GAP])].filter((v) => v >= x0 && v <= x1);
    const ys = [clamp(y, y0, y1), y0, y1, ...near.flatMap((r) => [r.y - DROP_GAP - hh, r.y + r.h + DROP_GAP])].filter((v) => v >= y0 && v <= y1);
    let best = null, dist = Infinity;
    for (const cx of xs) for (const cy of ys) {
      const d = Math.hypot(cx - x, cy - y);
      if (d < dist && clearBelow(near, cx, cy, w, hh) === Math.round(cy)) { best = { x: Math.round(cx), y: Math.round(cy) }; dist = d; }
    }
    if (best) return best;
  }
  return { x: Math.round(clamp(x, x0, Math.max(x0, x1))), y: Math.round(Math.max(y0, ...near.map((r) => r.y + r.h + DROP_GAP))) };
}

// Moves the board, at the same zoom, no further than it takes to show `r`, unless it is in use.
function bringToSight(r) {
  if (!r || B.drag || B.editing || B.entering || B.present) return;
  const { dx, dy } = panToShow(r);
  if (dx || dy) animateTo({ x: B.view.x + dx, y: B.view.y + dy, s: B.view.s });
}

// Selects these cards and brings them into view.
function showCards(ids) {
  const b = boundsOf(ids);
  if (!b) return; // taken off the board since
  select(ids.filter(cardById));
  goToHit(b);
}

const ABOUT_AS_NEAR = 100, WORTH_STAYING = 1000;

// The free spot nearest (x, y) for something w × hh, with a gap between it and every card. One
// wholly in sight is taken over one that is nearer by less than ABOUT_AS_NEAR, and one inside
// the section `home` over one that is nearer by less than WORTH_STAYING.
function freeSpot(x, y, w, hh, cards = B.layout.cards, home = null) {
  const a = sight(), { x: vx, y: vy, s } = B.view;
  const allInSight = (cx, cy) => cx * s + vx >= a.left && (cx + w) * s + vx <= a.left + a.width && cy * s + vy >= a.top && (cy + hh) * s + vy <= a.top + a.height;
  const leaves = (cx, cy) => !!home && !(cx >= home.x && cy >= home.y && cx + w <= home.x + home.w && cy + hh <= home.y + home.h);
  // Its corner can't be inside any of these.
  const taken = cards.map(cardRect).map((r) => ({ x0: r.x - DROP_GAP - w, x1: r.x + r.w + DROP_GAP, y0: r.y - DROP_GAP - hh, y1: r.y + r.h + DROP_GAP }));
  // The nearest spot is straight above or below (x, y), or above or below a point beside some card.
  const xs = [...new Set([x, ...taken.flatMap((r) => [r.x0, r.x1])])].sort((p, q) => Math.abs(p - x) - Math.abs(q - x));
  let best = null, least = Infinity;
  for (const cx of xs) {
    if (Math.abs(cx - x) >= least) break;
    for (const cy of clearEitherWay(taken.filter((r) => cx > r.x0 && cx < r.x1), y)) {
      const far = Math.hypot(cx - x, cy - y) + (allInSight(cx, cy) ? 0 : ABOUT_AS_NEAR) + (leaves(cx, cy) ? WORTH_STAYING : 0);
      if (far < least) { best = { x: Math.round(cx), y: Math.round(cy) }; least = far; }
    }
  }
  return best;
}
// The nearest y at or above `y`, and at or below it, that is inside none of these.
function clearEitherWay(taken, y) {
  let up = y, down = y;
  for (const r of taken.sort((p, q) => p.y0 - q.y0)) if (r.y0 < down && r.y1 > down) down = r.y1;
  for (const r of taken.sort((p, q) => q.y1 - p.y1)) if (r.y1 > up && r.y0 < up) up = r.y0;
  return [up, down];
}

function removeSelection() {
  if (B.selEdge) return mutate(() => (B.layout.edges = B.layout.edges.filter((x) => x.id !== B.selEdge)));
  const ids = new Set(B.sel);
  if (!ids.size) return;
  const noteIds = new Set(B.layout.cards.filter((c) => c.note).map((c) => c.id));
  mutate(() => {
    B.layout.cards = B.layout.cards.filter((c) => !ids.has(c.id));
    B.layout.sections = B.layout.sections.filter((s) => !ids.has(s.id));
    B.layout.edges = B.layout.edges.filter((e) => !ids.has(e.from) && !ids.has(e.to));
    B.sel.clear();
  });
  if ([...ids].every((id) => noteIds.has(id))) toast(ids.size === 1 ? "Note deleted (⌘Z brings it back)" : `${ids.size} notes deleted (⌘Z brings them back)`);
  else toast(ids.size === 1 ? "Removed from board (the block is kept)" : `Removed ${ids.size} from board (blocks are kept)`);
}

function wrapSection() {
  const ids = [...B.sel].filter((id) => objById(id));
  if (!ids.length) return;
  const b = boundsOf(ids);
  const pad = 40;
  const sec = { id: "s_" + genUid(), x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2, title: "Untitled section", color: "gray" };
  mutate(() => B.layout.sections.push(sec));
  select([sec.id]);
  renameSection(sec.id);
}

function renameSection(id) {
  const el = B.secEls.get(id);
  const s = secById(id);
  if (!el || !s) return;
  const label = el.querySelector(".wb-sec-label");
  label.setAttribute("contenteditable", "true");
  label.focus();
  const range = document.createRange();
  range.selectNodeContents(label);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  const done = (commit) => {
    label.removeEventListener("keydown", onKey);
    label.removeEventListener("blur", onBlur);
    label.setAttribute("contenteditable", "false");
    const v = label.textContent.trim();
    if (commit && v && v !== s.title) mutate(() => (s.title = v));
    else label.textContent = s.title;
  };
  const onKey = (ev) => {
    ev.stopPropagation();
    if (ev.key === "Enter") { ev.preventDefault(); label.blur(); }
    if (ev.key === "Escape") { ev.preventDefault(); done(false); }
  };
  const onBlur = () => done(true);
  label.addEventListener("keydown", onKey);
  label.addEventListener("blur", onBlur);
}

// Combine: the dragged card's block moves under the target as its last child.
async function combineCards(srcId, dstId, before) {
  if (mustWait() && !(await myTurn())) return;
  const src = cardById(srcId), dst = cardById(dstId);
  if (!src || !dst || src.uid === dst.uid) return;
  const sct = B.content.get(src.uid), dct = B.content.get(dst.uid);
  if (sct && sct.isPage) return toast("A page card can't be combined into another card");
  if (!dct || dct.missing) return;
  // Refuse to move a block under its own descendant.
  const anc = api().q(
    `[:find ?u :in $ ?d :where [?b :block/uid ?d] [?b :block/parents ?p] [?p :block/uid ?u]]`,
    dst.uid
  ).map((r) => r[0]);
  if (anc.includes(src.uid)) return toast("Can't combine a card into one of its own children");
  const from = parentInfo(src.uid), board = B;
  if (!from) return;
  const done = await changeRoam(async ({ move, stop }) => {
    await move(src.uid, from, dst.uid, "last");
    if (!cardById(srcId) || !cardById(dstId)) stop("That card left the board meanwhile");
  }, (ops) => {
    // Undo also puts the card back where its drag began.
    const was = JSON.parse(startStep()), { x, y } = JSON.parse(before).cards.find((c) => c.id === srcId);
    Object.assign(was.cards.find((c) => c.id === srcId), { x, y });
    const removed = new Set(B.layout.cards.filter((c) => c.uid === src.uid).map((c) => c.id));
    B.layout.cards = B.layout.cards.filter((c) => !removed.has(c.id));
    const seen = new Set();
    B.layout.edges = B.layout.edges
      .map((e) => ({ ...e, from: removed.has(e.from) ? dstId : e.from, to: removed.has(e.to) ? dstId : e.to }))
      .filter((e) => {
        const k = [e.from, e.to].sort().join("|");
        if (e.from === e.to || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    pushRoamUndo(JSON.stringify(was), ops);
    scheduleSave(); // now: the block has moved, and the board may close before it is drawn
  });
  if (!done) return;
  await sleep(30);
  if (B !== board) return;
  refreshContent(dst.uid);
  select([dstId]);
  renderAll();
  toast("Combined. ⌘Z to undo");
}

// Split: each top-level child of the card becomes its own card, placed in a
// column to the right, or in the nearest free spot. Block children are promoted to
// siblings right after the card block; a page card's children stay where they are and
// are just placed.
// The text with its checkbox a step on: none, to do, done, none. The rest stays as it is.
const CHECKBOX_RE = /^(\{\{(?:\[\[)?)(TODO|DONE)((?:\]\])?\}\}) ?/;
function nextTask(text) {
  const m = text.match(CHECKBOX_RE);
  if (!m) return "{{[[TODO]]}} " + text;
  return m[2] === "TODO" ? text.replace("TODO", "DONE") : text.slice(m[0].length);
}
// The one selected card, if it shows a block.
function pickedBlock() {
  const c = B.sel.size === 1 && cardById([...B.sel][0]), ct = c && !c.note && B.content.get(c.uid);
  return ct && !ct.isPage && !ct.missing ? c : null;
}
async function cycleTask(id) {
  if (mustWait() && !(await myTurn())) return;
  const board = B, c = cardById(id);
  if (!c) return;
  await changeRoam(async ({ write, stop }) => {
    await board.roamSaved; // text just typed in Roam
    const text = undoTarget({ uid: c.uid, str: "" });
    if (text == null) stop("That block is gone");
    await write(c.uid, nextTask(text));
  }, (ops) => {
    pushRoamUndo(startStep(), ops);
    refreshContent(c.uid);
    renderAll();
  });
}

async function splitCard(id) {
  if (mustWait() && !(await myTurn())) return;
  const c = cardById(id);
  if (!c) return;
  exitEdit();
  refreshContent(c.uid);
  const ct = B.content.get(c.uid);
  if (!ct || !ct.kids.length) return toast("Nothing to split: this card has no child blocks");
  const me = ct.isPage ? null : parentInfo(c.uid), board = B;
  if (!ct.isPage && !me) return;
  const r = cardRect(c), newIds = [], uids = ct.kids.map((k) => k[":block/uid"]);
  const done = await changeRoam(async ({ move }) => {
    // Undone first child first, so that each finds its place.
    if (me) for (const [i, k] of ct.kids.entries()) await move(uids[i], { parent: c.uid, order: k[":block/order"] }, me.parent, me.order + 1 + i, true);
  }, (ops) => {
    const before = startStep(), w = c.w || CARD_W;
    const at = freeSpot(r.x + r.w + 80, r.y, w, uids.length * 140 - 20, undefined, sectionAt(r));
    uids.forEach((uid, i) => {
      const id = "c_" + genUid();
      B.layout.cards.push({ id, uid, x: at.x, y: at.y + i * 140, w, color: c.color });
      newIds.push(id);
    });
    pushRoamUndo(before, ops.length ? ops : null);
    scheduleSave(); // now: the blocks have moved, and the board may close before they are measured
  });
  if (!done) return;
  await sleep(30);
  if (B !== board) return;
  for (const uid of [c.uid, ...uids]) refreshContent(uid);
  renderAll();
  // Restack with real heights. They are measured after a frame, so wait for the next.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (B !== board) return;
    const made = newIds.map(cardById).filter(Boolean);
    if (!made.length) return;
    const tall = (nc) => (B.heights.get(nc.id) || 120) + 24;
    const at = freeSpot(r.x + r.w + 80, r.y, cardRect(made[0]).w, made.reduce((sum, nc) => sum + tall(nc), -24), B.layout.cards.filter((x) => !made.includes(x)), sectionAt(r));
    let yy = at.y;
    for (const nc of made) {
      Object.assign(nc, { x: at.x, y: yy });
      yy += tall(nc);
    }
    growSectionsFor(newIds);
    select(made.map((nc) => nc.id));
    renderAll();
    scheduleSave();
    bringToSight(boundsOf(made.map((nc) => nc.id)));
  }));
  toast(`Split into ${newIds.length} cards. ⌘Z to undo`);
}

// ---------------------------------------------------------------- palette

function openPalette() {
  if (!B || B.palette) return;
  exitEdit();
  const wrap = h("div", "wb-pal-wrap");
  const pal = h("div", "wb-pal");
  const input = h("input", "", { placeholder: "Search blocks and pages to place on the board…" });
  const list = h("div", "wb-pal-list");
  pal.append(input, list);
  wrap.append(pal);
  B.els.root.append(wrap);
  const close = () => { wrap.remove(); B.palette = null; };
  B.palette = { wrap, close, items: [], active: 0 };
  wrap.addEventListener("pointerdown", (e) => { if (e.target === wrap) close(); });
  let timer;
  const draw = () => {
    const P = B.palette;
    list.innerHTML = "";
    if (!P.items.length) {
      list.append(h("div", "wb-pal-empty", { text: input.value.trim().length < 2 ? "Every block on this page is already on the board. Type to search the graph." : "No matches" }));
      return;
    }
    if (input.value.trim().length < 2) list.append(h("div", "wb-pal-empty", { text: keyNames("Not yet on the board, from this page · ⌘Enter places and keeps this open") }));
    P.items.forEach((it, i) => {
      const row = h("div", "wb-pal-item" + (i === P.active ? " wb-active" : ""));
      row.innerHTML = `<div>${it.kind === "page" ? "▤ " : ""}${it.kind === "all" ? `<b>${esc(it.text)}</b>` : md(it.text.slice(0, 220))}</div><div class="wb-pal-sub">${it.kind === "page" ? "Page" : esc(it.page || "")}</div>`;
      if (it.refs) {
        const refs = h("span", "wb-pal-refs", { text: `${it.refs} reference${it.refs === 1 ? "" : "s"}`, title: "List them (Tab)" });
        refs.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); listRefs(it); });
        row.append(refs);
      }
      row.addEventListener("pointerdown", (e) => { e.preventDefault(); choose(i, e.metaKey || e.ctrlKey); });
      list.append(row);
    });
    const act = list.children[P.active];
    act && act.scrollIntoView({ block: "nearest" });
  };
  const listRefs = (it) => { close(); openRefs({ uid: it.uid, name: it.kind === "page" ? boardName(it.text).short : "This block" }); };
  const choose = (i, keepOpen) => {
    const it = B.palette.items[i];
    if (!it) return;
    if (it.kind === "all") { close(); placeAllHere(); return; }
    placeExisting(it.uid);
    if (!keepOpen) close();
    else {
      toast("Placed");
      const keep = B.palette.active;
      run();
      B.palette.active = Math.min(keep, Math.max(0, B.palette.items.length - 1));
      draw();
    }
  };
  const run = () => {
    if (!B || !B.palette || B.palette.wrap !== wrap) return; // closed while a search was waiting
    const q = input.value.trim();
    B.palette.active = 0;
    B.palette.items = q.length < 2 ? unplacedHere() : searchGraph(q);
    const counts = refCounts(B.palette.items.map((it) => it.uid));
    for (const it of B.palette.items) it.refs = counts.get(it.uid);
    const n = q.length < 2 ? B.palette.items.filter((it) => !it.empty).length : 0;
    if (n > 1) B.palette.items.unshift({ kind: "all", text: `Place all ${n} blocks from this page`, page: "In page order, in rows below the board" });
    draw();
  };
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 200); });
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    const P = B.palette;
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); P.active = Math.min(P.items.length - 1, P.active + 1); draw(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); P.active = Math.max(0, P.active - 1); draw(); }
    else if (e.key === "Enter") { e.preventDefault(); choose(P.active, e.metaKey || e.ctrlKey); }
    else if (e.key === "Tab") { e.preventDefault(); const it = P.items[P.active]; if (it && it.refs) listRefs(it); }
  });
  run();
  const focus = () => B && boardHasKeys(document.activeElement) && document.activeElement !== input && input.focus();
  requestAnimationFrame(focus);
  setTimeout(focus, 60);
  setTimeout(focus, 200);
}

// Top-level blocks of the board's own page that are not on the board yet.
function unplacedHere() {
  const placed = new Set(B.layout.cards.map((c) => c.uid));
  const r = api().pull("[{:block/children [:block/uid :block/string :block/order {:block/children [:block/uid]}]}]", [":block/uid", B.pageUid]);
  return sortKids(r && r[":block/children"])
    .filter((k) => !isAside(k[":block/string"]) && !placed.has(k[":block/uid"]))
    .map((k) => ({ kind: "block", uid: k[":block/uid"], text: k[":block/string"] || "(empty)", page: B.pageTitle, empty: !(k[":block/string"] || "").trim() && !(k[":block/children"] || []).length }));
}

function searchGraph(q) {
  const pat = "(?i)" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const out = [];
  try {
    const pages = api().q(
      `[:find ?u ?t :in $ ?pat :where [(re-pattern ?pat) ?re] [?p :node/title ?t] [(re-find ?re ?t)] [?p :block/uid ?u]]`,
      pat
    );
    pages.sort((a, b) => a[1].length - b[1].length);
    const blocks = api().q(
      `[:find ?u ?s ?pt :in $ ?pat :where [(re-pattern ?pat) ?re] [?b :block/string ?s] [(re-find ?re ?s)] [?b :block/uid ?u] [?b :block/page ?p] [?p :node/title ?pt]]`,
      pat
    ).filter((b) => !isAside(b[1]));
    const here = B.pageTitle;
    blocks.sort((a, b) => a[1].length - b[1].length);
    const asBlock = ([uid, s, pt]) => ({ kind: "block", uid, text: s, page: pt });
    out.push(...blocks.filter((b) => b[2] === here).slice(0, 20).map(asBlock));
    for (const [uid, t] of pages.slice(0, 8)) out.push({ kind: "page", uid, text: t });
    out.push(...blocks.filter((b) => b[2] !== here).slice(0, 30).map(asBlock));
  } catch (e) {
    console.error("[blackboard] search failed", e);
  }
  return out;
}

// ---------------------------------------------------------------- linked references
// Lists the blocks that refer to a card or a page and places them as cards: the same blocks, never
// copies. It starts from the selection, and from the pages the cards there mention.

const REF_PULL = "[:block/uid :block/string :block/order :node/title :edit/time {:block/_children ...}]";
const REFS_SHOWN = 200, REFS_AT_ONCE = 100, REF_TABS = 12, REFS_BESIDE = 6;
// Pages that style or run something. Their references say nothing about the block.
const TOOL_PAGES = new Set(["TODO", "DONE", "query", "embed", "embed-path", "embed-children", "table", "attr-table", "kanban", "mermaid", "diagram", "pdf", "video", "youtube", "audio", "iframe", "slider", "calc", "word-count", "date", "button", "callout", "callout-box"]);
const isToolPage = (title) => TOOL_PAGES.has(title) || /^c:|^roam\//.test(title);

// Roam files the comments on a block under a block that is only a reference to it: comments, date, who,
// ((uid)). That one says nothing of its own, so it doesn't count as referring to the block.
const HEADS_PULL = "[{:block/_refs [:block/uid :block/string {:block/_children [{:block/_children [{:block/_children [:block/string]}]}]}]}]";
function commentHeads(uid) {
  const up = (x) => ((x && x[":block/_children"]) || [])[0];
  const refs = (api().pull(HEADS_PULL, [":block/uid", uid]) || {})[":block/_refs"] || [];
  return new Set(refs.filter((b) => (b[":block/string"] || "").trim() === `((${uid}))` && isComments((up(up(up(b))) || {})[":block/string"])).map((b) => b[":block/uid"]));
}

// How many blocks refer to each of these, for those that have any.
function refCounts(uids) {
  uids = uids.filter(Boolean);
  if (!uids.length) return new Map();
  try {
    const counts = new Map(api().q(`[:find ?u (count ?b) :in $ [?u ...] :where [?p :block/uid ?u] [?b :block/refs ?p]]`, uids) || []);
    for (const [u, n] of [...counts]) {
      const left = n > REFS_SHOWN ? n : n - commentHeads(u).size; // a page with that many has none anyway
      left ? counts.set(u, left) : counts.delete(u);
    }
    return counts;
  } catch (e) {
    console.error("[blackboard] couldn't count references", e);
    return new Map();
  }
}
function refsButton(c) {
  const n = refCounts([c.uid]).get(c.uid);
  return n ? [h("button", "wb-btn", { text: `References ${n}`, title: "List the blocks that refer to this card (R)", onclick: () => openRefs() })] : [];
}

// What to list references to: { uid, name, n }. One card comes first itself; with nothing selected,
// the board's page does. Then the pages those cards mention, most mentioned first, with those that
// much of the graph refers to (tags, mostly) held back. A page only these cards refer to is left out.
function refSubjects() {
  const secs = B.layout.sections.filter((s) => B.sel.has(s.id)), real = B.layout.cards.filter((c) => !c.note);
  const picked = real.filter((c) => B.sel.has(c.id) || secs.some((s) => centerIn(cardRect(c), s)));
  const from = picked.length ? picked : real, first = [], out = [], said = new Map();
  if (!picked.length) first.push({ uid: B.pageUid, name: boardName(B.pageTitle).short });
  else if (picked.length === 1 && B.sel.has(picked[0].id)) {
    const { uid } = picked[0], ct = B.content.get(uid) || {};
    first.push({ uid, name: ct.isPage ? boardName(ct.title).short : "This card" });
    const n = mentionsOf(uid).length;
    if (n) out.push({ uid, name: "Mentioned here", n, out: true });
  }
  for (const c of from) for (const [uid, title] of (B.content.get(c.uid) || {}).refs || []) {
    if (title == null || isToolPage(title) || first.some((x) => x.uid === uid)) continue;
    const was = said.get(uid);
    if (was) was.cards++;
    else said.set(uid, { uid, name: boardName(title).short, cards: 1 });
  }
  const pages = [...said.values()], counts = refCounts([...first, ...pages].map((x) => x.uid));
  for (const x of [...first, ...pages]) x.n = counts.get(x.uid) || 0;
  return [...first, ...out, ...pages.filter((x) => x.n > x.cards).sort((a, b) => (a.n > REFS_SHOWN) - (b.n > REFS_SHOWN) || b.cards - a.cards)].slice(0, REF_TABS);
}

// How a block is listed: its text and where it is. `up` holds what it sits in, its page first.
function refRow(r, up) {
  const under = up.length > 1 ? plain(up.at(-1)[":block/string"] || "").slice(0, 80) : "", text = r[":block/string"];
  const { full, short, path } = boardName(up[0][":node/title"]);
  return { uid: r[":block/uid"], text, where: (under ? `${short} › ${under}` : short) + (path && " · " + path), find: `${full} ${under} ${text} ${plain(text)}`.toLowerCase() };
}

// The other way round: the blocks and pages a card refers to, anywhere in it, in the order it says
// them. Not what is in the card itself, the board's own page, or pages that only style or run something.
function mentionsOf(uid) {
  const inside = new Set(), found = new Map();
  const walk = (n) => {
    inside.add(n[":block/uid"]);
    const text = n[":block/string"] || "", at = (x) => { const i = text.indexOf(x[":node/title"] ?? x[":block/uid"]); return i < 0 ? Infinity : i; };
    const refs = (n[":block/refs"] || []).map((x) => [at(x), x]).sort((a, b) => (a[0] === b[0] ? 0 : a[0] - b[0]));
    for (const [, x] of refs) if (!found.has(x[":block/uid"])) found.set(x[":block/uid"], x);
    for (const k of sortKids(n[":block/children"])) if (!isAside(k[":block/string"])) walk(k);
  };
  const top = pullTree(uid), items = [];
  if (top) walk(top);
  for (const [u, x] of found) {
    const title = x[":node/title"];
    if (inside.has(u) || u === B.pageUid || (title != null && isToolPage(title))) continue;
    if (title != null) { items.push({ uid: u, text: title, where: "Page", find: title.toLowerCase(), over: [] }); continue; }
    const r = api().pull(REF_PULL, [":block/uid", u]), up = [];
    if (!r || r[":block/string"] == null || isAside(r[":block/string"])) continue;
    for (let y = r; (y = (y[":block/_children"] || [])[0]); ) up.unshift(y);
    if (up[0] && up[0][":node/title"] != null) items.push({ ...refRow(r, up), over: up.map((y) => y[":block/uid"]) });
  }
  return items;
}
// Those to list, without the ones on the board already, inside another card or as one.
function mentionsLeft(uid) {
  const placed = new Set(B.layout.cards.filter((c) => !c.note).map((c) => c.uid)), all = mentionsOf(uid);
  const items = all.filter((x) => !placed.has(x.uid) && !x.over.some((o) => placed.has(o)));
  return { items, onBoard: all.length - items.length, under: 0 };
}

// The blocks to list for one of those, newest page first and in page order, and how many are left
// out because they are on the board already, inside another card or as one. A reference under a
// listed one comes along with it, so it is counted (`under`) and its words find the listed one.
function refsTo(uid) {
  const heads = commentHeads(uid);
  const found = (api().q(`[:find ?u :in $ ?t :where [?p :block/uid ?t] [?b :block/refs ?p] [?b :block/uid ?u]]`, uid) || []).map(([u]) => u).filter((u) => !heads.has(u));
  const all = new Set(found), placed = new Set(B.layout.cards.filter((c) => !c.note).map((c) => c.uid)), newest = new Map(), items = [], inside = [];
  let onBoard = 0;
  for (const u of found) {
    const r = api().pull(REF_PULL, [":block/uid", u]), up = [];
    if (!r || r[":block/string"] == null) continue;
    for (let x = r; (x = (x[":block/_children"] || [])[0]); ) up.unshift(x);
    const over = up.map((x) => x[":block/uid"]), page = up[0];
    if (u === uid || over.includes(uid) || !page || page[":node/title"] == null) continue;
    if (placed.has(u) || over.some((x) => placed.has(x))) { onBoard++; continue; }
    const top = over.find((x) => all.has(x));
    if (top) { inside.push({ top, find: `${r[":block/string"]} ${plain(r[":block/string"])}`.toLowerCase() }); continue; }
    const pageUid = page[":block/uid"];
    newest.set(pageUid, Math.max(newest.get(pageUid) || 0, r[":edit/time"] || 0));
    items.push({ ...refRow(r, up), pageUid, path: [...up.slice(1), r].map((x) => x[":block/order"] || 0) });
  }
  const byPath = (a, b) => { for (let i = 0; ; i++) if (a[i] !== b[i]) return (a[i] ?? -1) - (b[i] ?? -1); else if (a[i] == null) return 0; };
  items.sort((a, b) => newest.get(b.pageUid) - newest.get(a.pageUid) || a.pageUid.localeCompare(b.pageUid) || byPath(a.path, b.path));
  for (const x of inside) {
    const it = items.find((i) => i.uid === x.top);
    if (it) it.find += " " + x.find;
  }
  return { items, onBoard, under: inside.length };
}

// `only` lists the references to that block or page, for a result of ⌘K.
function openRefs(only) {
  if (!B || B.palette || B.present) return;
  exitEdit();
  const picked = [...B.sel].map(cardById).filter((c) => c && !c.note);
  const beside = !only && picked.length === 1 ? picked[0].id : null; // where to put what is placed
  const tabs = only ? [{ ...only, n: refCounts([only.uid]).get(only.uid) || 0 }] : refSubjects();
  let tab = 0, items = [], onBoard = 0, under = 0, failed = false, rows = [], active = 0;
  const wrap = h("div", "wb-pal-wrap wb-refs"), pal = h("div", "wb-pal"), input = h("input", "", { placeholder: "Filter by text or page…" });
  const strip = h("div", "wb-ref-tabs"), list = h("div", "wb-pal-list");
  input.spellcheck = false;
  pal.append(input, strip, list);
  wrap.append(pal);
  B.els.root.append(wrap);
  const board = B, close = () => { clearTimeout(timer); wrap.remove(); board.palette = null; };
  let timer;
  B.palette = { wrap, close };

  const load = () => {
    failed = false;
    try { ({ items, onBoard, under } = tabs.length ? (tabs[tab].out ? mentionsLeft : refsTo)(tabs[tab].uid) : { items: [], onBoard: 0, under: 0 }); } catch (e) {
      console.error("[blackboard] couldn't list references", e);
      items = [];
      onBoard = under = 0;
      failed = true;
    }
  };
  const note = (text) => list.append(h("div", "wb-pal-empty", { text }));
  const draw = () => {
    strip.replaceChildren(...tabs.map((x, i) => {
      const b = h("button", "wb-btn wb-ref-tab" + (i === tab ? " wb-on" : ""), { title: x.out ? "What this card refers to" : "References to " + x.name, onclick: () => show(i) });
      b.append(h("span", "", { text: x.name }), h("span", "wb-ref-n", { text: " " + x.n }));
      return b;
    }));
    const on = strip.children[tab];
    if (on) on.scrollIntoView({ block: "nearest", inline: "nearest" });
    list.replaceChildren();
    if (failed) return note("Roam didn't give the references. Close this and try again.");
    if (!tabs.length) return note("Nothing else refers to the pages these cards mention.");
    const left = rows.filter((x) => !x.all).length;
    if (!left) note(items.length ? "No reference matches" : onBoard ? `${onBoard === 1 ? "The only one is" : onBoard === 2 ? "Both are" : `All ${onBoard} are`} on the board already` : "Nothing refers to this yet");
    rows.slice(0, REFS_SHOWN + 1).forEach((x, i) => {
      const row = h("div", "wb-pal-item" + (x.all ? " wb-pal-all" : "") + (i === active ? " wb-active" : ""));
      if (x.all) row.append(h("b", "", { text: `Place ${x.all.length === 2 ? "both" : "all " + x.all.length}` }));
      else if (i - (rows[0].all ? 1 : 0) >= REFS_SHOWN) return;
      else row.append(h("div", "wb-pal-text", { html: md(x.text.slice(0, 400)) }), h("div", "wb-pal-sub", { text: x.where }));
      row.addEventListener("pointerdown", (e) => { e.preventDefault(); choose(x, e.metaKey || e.ctrlKey); });
      list.append(row);
      if (i === active) row.scrollIntoView({ block: "nearest" });
    });
    if (left > REFS_SHOWN) note(`${left - REFS_SHOWN} more. Type to narrow the list.`);
    if (left && under) note(`${under} more ${under === 1 ? "is under these and comes" : "are under these and come"} along`);
    if (items.length && onBoard) note(`${onBoard} more ${onBoard === 1 ? "is" : "are"} on the board already`);
  };
  const find = () => {
    const words = findTerms(input.value), left = items.filter((x) => words.every((w) => x.find.includes(w)));
    rows = left.length > 1 && left.length <= REFS_AT_ONCE ? [{ all: left }, ...left] : left;
    active = rows.length && rows[0].all ? 1 : 0;
    draw();
  };
  const show = (i) => { tab = i; load(); find(); input.focus(); };
  const choose = (x, keepOpen) => {
    if (x.all) { close(); return placeRefs(x.all.map((it) => it.uid), beside); }
    if (!keepOpen) close();
    placeRefs([x.uid], beside);
    if (!keepOpen) return;
    const at = active;
    load();
    find();
    active = clamp(at, 0, Math.max(0, rows.length - 1));
    draw();
  };
  wrap.addEventListener("pointerdown", (e) => { if (e.target === wrap) close(); });
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(find, 80); });
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (step) { e.preventDefault(); active = clamp(active + step, 0, Math.max(0, Math.min(rows.length, REFS_SHOWN) - 1)); draw(); }
    else if (e.key === "Tab") { e.preventDefault(); if (tabs.length > 1) show((tab + (e.shiftKey ? tabs.length - 1 : 1)) % tabs.length); }
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (rows[active]) choose(rows[active], e.metaKey || e.ctrlKey); }
  });
  load();
  if (!items.length && !failed && tabs[1] && tabs[1].out) {
    // Nothing to place there, so it opens on what the card refers to, if that has any.
    tab = 1;
    load();
    if (!items.length) { tab = 0; load(); }
  }
  find();
  input.focus();
}

// A few go beside the card they refer to; more go in rows below the board.
async function placeRefs(uids, besideId) {
  const c = besideId && cardById(besideId), said = `Placed ${uids.length} reference${uids.length === 1 ? "" : "s"} · ⌘Z undoes`;
  if (uids.length <= REFS_BESIDE) {
    const r = c && cardRect(c);
    placeCards(uids, r ? { x: r.x + r.w + 80 + CARD_W / 2, y: r.y + 80 } : viewCenterWorld());
    return toast(said);
  }
  const ids = await placeInRows(uids);
  if (!ids) return;
  animateTo(viewOf(boundsOf(ids.filter(objById)), 60));
  toast(said);
}

// ---------------------------------------------------------------- board list
// Every board in the graph, to go to one without finding its page. It only reads: a board is never
// made or changed from here. With no board open it covers Roam's window.

const RECENT_KEY = "wb-recent"; // the pages of the boards opened on this device, latest first
let boardList = null; // the open list: { wrap, close }

function recentBoards() {
  try {
    const uids = JSON.parse(localStorage.getItem(RECENT_KEY));
    return Array.isArray(uids) ? uids : [];
  } catch (e) { return []; }
}
function wasOpened(pageUid) {
  localStorage.setItem(RECENT_KEY, JSON.stringify([pageUid, ...recentBoards().filter((u) => u !== pageUid)].slice(0, 200)));
}

// "[[trips]]/Harbor 32-33" -> short "Harbor 32-33", path "trips"
function boardName(title) {
  const full = title.replace(/\[\[|\]\]/g, ""), parts = full.split("/").map((p) => p.trim());
  const short = parts.pop();
  return short ? { full, short, path: parts.filter(Boolean).join(" / ") } : { full, short: full, path: "" };
}

function boardHolds(layout) {
  const cards = layout.cards.filter((c) => !c.note).length, notes = layout.cards.length - cards;
  const count = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
  return cards ? count(cards, "card") : notes ? count(notes, "note") : "Empty";
}

// The open board first, then those opened here, latest first, then by when they last changed.
function allBoards() {
  const found = api().q(
    `[:find ?u ?pu ?t :in $ [?m ...] :where [?b :block/string ?m] [?p :block/children ?b] [?p :node/title ?t] [?p :block/uid ?pu] [?b :block/uid ?u]]`,
    MARKERS
  ) || [];
  const recent = recentBoards(), pages = new Map(found.map(([, pageUid, title]) => [pageUid, title])), out = [];
  for (const [pageUid, title] of pages) {
    const open = !!B && B.pageUid === pageUid;
    const at = [":block/uid", findLayoutBlock(pageUid)], r = api().pull(LAYOUT_PULL, at), raw = inProps(r) ?? inChild(jsonChild(r));
    let holds = "Empty";
    try {
      if (open) holds = boardHolds(B.layout);
      else if (raw != null) holds = boardHolds(JSON.parse(raw));
    } catch (e) { holds = "Layout can't be read"; }
    const rank = recent.indexOf(pageUid);
    out.push({ pageUid, ...boardName(title), holds, open, rank: open ? -1 : rank < 0 ? Infinity : rank, time: (api().pull("[:edit/time]", at) || {})[":edit/time"] || 0 });
  }
  return out.sort((a, b) => (a.rank === b.rank ? b.time - a.time || a.full.localeCompare(b.full) : a.rank - b.rank));
}

function openBoards() {
  if (boardList) return boardList.focus();
  if (B) {
    if (B.present) stopPresent();
    if (B.palette) B.palette.close();
    keysToBoard(); // Roam's command palette may have them
    exitEdit();
  }
  let boards = [], shown = [], active = 0, said = "";
  const load = () => {
    try { boards = allBoards(); } catch (e) {
      console.error("[blackboard] couldn't list the boards", e);
      boards = [];
      said = "Roam didn't give the list of boards. Close this and try again.";
    }
  };
  load();
  const wrap = h("div", "wb-pal-wrap wb-boards" + (B ? "" : " wb-alone" + (themeIsDark() ? " wb-dark" : "")));
  const pal = h("div", "wb-pal"), input = h("input", "", { placeholder: "Go to a board…" }), list = h("div", "wb-pal-list");
  input.spellcheck = false;
  pal.append(input, list);
  wrap.append(pal);
  (B ? B.els.root : document.body).append(wrap);
  const board = B;
  const close = () => {
    timers.forEach(clearTimeout);
    wrap.remove();
    boardList = null;
    if (board) board.palette = null;
  };
  const focus = () => { if (boardList && document.activeElement !== input) input.focus(); };
  // Roam's command palette puts the cursor back where it was as it closes.
  const timers = [0, 60, 200].map((ms) => setTimeout(focus, ms));
  boardList = { wrap, close, focus };
  if (board) board.palette = boardList;

  const draw = () => {
    list.replaceChildren();
    if (said) list.append(h("div", "wb-pal-empty", { text: said }));
    else if (!boards.length) list.append(h("div", "wb-pal-empty", { text: `No boards yet. Go to a page and run “${CMD_OPEN}” in Roam's command palette.` }));
    else if (!shown.length) list.append(h("div", "wb-pal-empty", { text: "No board matches" }));
    shown.forEach((b, i) => {
      const row = h("div", "wb-pal-item" + (i === active ? " wb-active" : ""), { title: b.full });
      row.append(h("div", "wb-pal-name", { text: b.short }), h("div", "wb-pal-sub", { text: [b.open && "Open now", b.path, b.holds].filter(Boolean).join(" · ") }));
      row.addEventListener("pointerdown", (e) => { e.preventDefault(); go(b); });
      list.append(row);
      if (i === active) row.scrollIntoView({ block: "nearest" });
    });
  };
  // With nothing typed, the one to go to is the first that isn't open.
  const find = () => {
    const words = findTerms(input.value);
    shown = boards.filter((b) => words.every((w) => b.full.toLowerCase().includes(w)));
    active = !words.length && shown.length > 1 && shown[0].open ? 1 : 0;
    draw();
  };
  const go = (b) => {
    // Opening a page with no board would make one.
    if (!b.open && !findLayoutBlock(b.pageUid)) {
      said = `“${b.short}” no longer has a board.`;
      load();
      return find();
    }
    close();
    if (!b.open) openBoardFor(b.pageUid);
  };
  wrap.addEventListener("pointerdown", (e) => { if (e.target === wrap) close(); });
  input.addEventListener("input", () => { said = ""; find(); });
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (step) { e.preventDefault(); active = clamp(active + step, 0, Math.max(0, shown.length - 1)); draw(); }
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (shown[active]) go(shown[active]); }
  });
  find();
  focus();
}

// ---------------------------------------------------------------- compile

// Reading order: follow lines from the leftmost node, preferring arrow
// direction and then left-to-right; when the path runs out, jump to the
// leftmost node not yet visited.
// Where lines don't decide, items read in columns (top to bottom, columns left to right) or in
// rows (left to right, rows top to bottom), whichever fits the layout: stacked columns read
// down each column, a grid reads row by row. Items share a band when they overlap by at least
// half the smaller one along the band's axis.
function layoutRank(ids, pos) {
  const bands = (axis) => {
    const [a, len, b] = axis === "x" ? ["x", "w", "y"] : ["y", "h", "x"];
    const items = ids.map((id) => ({ id, r: pos.get(id) })).sort((p, q) => p.r[a] - q.r[a] || p.r[b] - q.r[b]);
    const out = [];
    for (const it of items) {
      const lo = it.r[a], hi = lo + it.r[len];
      const band = out.find((g) => Math.min(g.hi, hi) - Math.max(g.lo, lo) >= 0.5 * Math.min(g.hi - g.lo, hi - lo));
      if (band) band.items.push(it);
      else out.push({ lo, hi, items: [it] });
    }
    // How far items sit from their band's common edge: near 0 for real columns (or rows).
    let off = 0;
    for (const g of out) {
      const st = g.items.map((it) => it.r[a]).sort((p, q) => p - q), mid = st[st.length >> 1];
      off += st.reduce((n, v) => n + Math.abs(v - mid), 0);
    }
    return { off: off / items.length, ids: out.map((g) => g.items.sort((p, q) => p.r[b] - q.r[b] || p.r[a] - q.r[a]).map((it) => it.id)) };
  };
  const cols = bands("x"), rows = bands("y");
  // The neater grouping wins; when both are about as neat, the one with fewer bands, then rows.
  const pick = Math.abs(cols.off - rows.off) > 12 ? (cols.off < rows.off ? cols : rows) : cols.ids.length < rows.ids.length ? cols : rows;
  const rank = new Map();
  pick.ids.flat().forEach((id, i) => rank.set(id, i));
  return rank;
}

function orderNodes(ids, links, pos) {
  const adj = new Map(ids.map((id) => [id, []]));
  for (const [a, b, arrow] of links) {
    adj.get(a).push({ to: b, out: true });
    if (!arrow) adj.get(b).push({ to: a, out: true });
    else adj.get(b).push({ to: a, out: false });
  }
  const rank = layoutRank(ids, pos);
  const lr = (a, b) => rank.get(a) - rank.get(b);
  const seen = new Set(), out = [];
  const walk = (id) => {
    seen.add(id);
    out.push(id);
    const next = adj.get(id).filter((n) => !seen.has(n.to)).sort((a, b) => (b.out - a.out) || lr(a.to, b.to));
    for (const n of next) if (!seen.has(n.to)) walk(n.to);
  };
  for (const id of [...ids].sort(lr)) if (!seen.has(id)) walk(id);
  return out;
}

// ---------------------------------------------------------------- present
// P walks the board like slides: the whole board, then each top-level section (or card on
// an arrow) in reading order (arrows first, then left to right), stepping into sections that
// hold sections, then the whole board again. Loose cards off the path are left out. Everything off the current slide fades back.
// Presenting never writes anything.

const MAX_SLIDES = 80;

function planSlides() {
  const ordered = boardOrder();
  const linked = new Set(B.layout.edges.flatMap((e) => [e.from, e.to]));
  const top = ordered(null);
  // A board with a path (sections or arrows) presents just the path; loose notes off it stay
  // out of the talk. A board of loose cards presents every card, left to right.
  const path = top.filter((id) => secById(id) || (linked.has(id) && !(cardById(id) || {}).note));
  const items = path.length ? path : top.filter((id) => !(cardById(id) || {}).note);
  const slides = [{ overview: true }];
  const walk = (id) => {
    if (slides.length >= MAX_SLIDES) return;
    slides.push({ focus: id });
    if (secById(id)) ordered(id).filter((k) => secById(k)).forEach(walk);
  };
  items.forEach(walk);
  if (slides.length > 1) slides.push({ overview: true });
  return slides;
}

function isDim(id) {
  return !!(B && B.present && B.present.lit && !B.present.lit.has(id));
}

function slideTitle(sl) {
  if (sl.overview) return B.pageTitle.replace(/\[\[|\]\]/g, "").split("/").pop().trim() || "Overview";
  const sec = secById(sl.focus);
  if (sec) return sec.title || "Untitled section";
  const c = cardById(sl.focus), ct = c && B.content.get(c.uid);
  return (ct && plain(ct.title)) || "Untitled";
}

function slideView(sl) {
  const all = [...B.layout.cards.map((c) => c.id), ...B.layout.sections.map((s) => s.id)];
  const b = sl.overview ? boundsOf(all) : objRect(sl.focus);
  if (!b) return null;
  const vr = B.els.viewport.getBoundingClientRect();
  const pad = sl.overview ? 70 : 56, bar = 64;
  const maxS = sl.overview ? 1 : cardById(sl.focus) ? 1.6 : 1.4;
  const s = clamp(Math.min((vr.width - pad * 2) / b.w, (vr.height - pad * 2 - bar) / b.h), MIN_ZOOM, maxS);
  return { s, x: vr.width / 2 - (b.x + b.w / 2) * s, y: (vr.height - bar) / 2 - (b.y + b.h / 2) * s };
}

function startPresent() {
  if (!B || B.present) return;
  if (B.find) closeFind(false);
  const slides = planSlides();
  if (slides.length < 2) return toast("Add a few cards first, then press P to present.");
  // Start where the selection is, if a section or card on the path is selected.
  const selId = [...B.sel][0];
  const start = Math.max(0, slides.findIndex((sl) => sl.focus && sl.focus === selId));
  exitEdit();
  clearSel();
  closeFontMenu();
  const root = B.els.root;
  const catcher = h("div", "wb-present-catch");
  const bar = h("div", "wb-present-bar wb-pill");
  const title = h("div", "wb-present-title");
  const count = h("div", "wb-present-count");
  bar.append(
    h("button", "wb-btn", { text: "‹", title: "Back (←)", onclick: () => goSlide(B.present.i - 1) }),
    count, title,
    h("button", "wb-btn", { text: "›", title: "Next (→, Space or click)", onclick: () => goSlide(B.present.i + 1) }),
    h("div", "wb-sep"),
    h("button", "wb-btn wb-icon", { html: ICON_CLOSE, title: "Stop presenting (Esc)", onclick: () => stopPresent() })
  );
  catcher.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (e.button === 2 || e.shiftKey) goSlide(B.present.i - 1);
    else if (e.button === 0) goSlide(B.present.i + 1);
  });
  catcher.addEventListener("contextmenu", (e) => e.preventDefault());
  // Scroll and pinch still zoom in on a detail; the next slide frames the board again.
  catcher.addEventListener("wheel", onWheel, { passive: false });
  // The bar and pointer fade after a few still seconds, and come back on any movement.
  const wake = () => {
    root.classList.remove("wb-present-idle");
    clearTimeout(B.present && B.present.idle);
    if (B.present) B.present.idle = setTimeout(() => B && B.present && root.classList.add("wb-present-idle"), 2600);
  };
  root.addEventListener("pointermove", wake);
  const onResize = () => { if (B && B.present) { const v = slideView(B.present.slides[B.present.i]); if (v) { B.view = v; applyView(); } } };
  window.addEventListener("resize", onResize);
  const onFs = () => { if (B && B.present && B.present.fs && !document.fullscreenElement) stopPresent(); };
  document.addEventListener("fullscreenchange", onFs);
  root.append(catcher, bar);
  root.classList.add("wb-presenting");
  B.present = { slides, i: -1, lit: null, before: { ...B.view }, catcher, bar, title, count, wake, onResize, onFs, fs: false, idle: 0, docked: B.dock === "docked" };
  if (B.present.docked) mountBoard("full"); // after `before` is noted: this shifts the view
  if (root.requestFullscreen && !document.fullscreenElement) {
    root.requestFullscreen().then(() => { if (B && B.present) { B.present.fs = true; onResize(); } }, () => {});
  }
  wake();
  goSlide(start, true);
}

function goSlide(i, first) {
  const P = B && B.present;
  if (!P) return;
  if (i >= P.slides.length) return stopPresent();
  i = clamp(i, 0, P.slides.length - 1);
  if (i === P.i && !first) return;
  P.i = i;
  const sl = P.slides[i];
  if (sl.overview) P.lit = null;
  else {
    const sec = secById(sl.focus);
    P.lit = new Set([sl.focus, ...(sec ? sectionMembers(sec) : [])]);
  }
  P.title.textContent = slideTitle(sl);
  P.count.textContent = `${i + 1} / ${P.slides.length}`;
  for (const [id, el] of B.cardEls) el.classList.toggle("wb-dim", isDim(id));
  for (const [id, el] of B.secEls) el.classList.toggle("wb-dim", isDim(id));
  renderEdges();
  const v = slideView(sl);
  if (v) animateTo(v, first ? 420 : 650);
}

function presentKey(e) {
  const P = B.present;
  const k = e.key, mod = e.metaKey || e.ctrlKey;
  P.wake();
  if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown" || k === " " || k === "Enter") goSlide(P.i + 1);
  else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp" || k === "Backspace") goSlide(P.i - 1);
  else if (k === "Home") goSlide(0);
  else if (k === "End") goSlide(P.slides.length - 1);
  else if (k === "Escape" || k.toLowerCase() === "p") stopPresent();
  else if (!mod) return;
  // Editing and board shortcuts stay off while presenting; ⌘-keys like ⌘Tab pass through, but not
  // to Roam's undo.
  if (!mod || k === "Escape" || /^[zy]$/i.test(k)) { e.preventDefault(); e.stopPropagation(); }
}

function stopPresent(closing) {
  const P = B && B.present;
  if (!P) return;
  B.present = null;
  clearTimeout(P.idle);
  const root = B.els.root;
  P.catcher.remove();
  P.bar.remove();
  root.classList.remove("wb-presenting", "wb-present-idle");
  root.removeEventListener("pointermove", P.wake);
  window.removeEventListener("resize", P.onResize);
  document.removeEventListener("fullscreenchange", P.onFs);
  if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
  if (closing) return;
  if (P.docked) mountBoard("docked");
  for (const el of B.cardEls.values()) el.classList.remove("wb-dim");
  for (const el of B.secEls.values()) el.classList.remove("wb-dim");
  renderEdges();
  animateTo(P.before, 420);
}

// Reading order used by Compile, Present and the outline: sections nest by containment,
// and inside each container lines are walked from the leftmost item, left to right.
function boardOrder() {
  const L = B.layout;
  // Containment tree: each card/section belongs to the smallest section around it.
  const parent = new Map(), rects = new Map(L.sections.map((s) => [s.id, s]));
  const area = (s) => s.w * s.h;
  for (const s of L.sections) {
    let best = null;
    for (const o of L.sections) if (o !== s && inside(s, o) && area(o) > area(s) && (!best || area(o) < area(best))) best = o;
    parent.set(s.id, best ? best.id : null);
  }
  for (const c of L.cards) {
    let best = null;
    const r = cardRect(c);
    for (const s of L.sections) if (centerIn(r, s) && (!best || area(s) < area(best))) best = s;
    parent.set(c.id, best ? best.id : null);
    rects.set(c.id, r);
  }
  const kids = new Map();
  for (const [id, p] of parent) kids.has(p) ? kids.get(p).push(id) : kids.set(p, [id]);
  const topAt = (id, container) => {
    let cur = id;
    while (cur != null) {
      const p = parent.get(cur);
      if (p === container) return cur;
      cur = p;
    }
    return null;
  };
  return (container) => {
    const ids = kids.get(container) || [];
    const set = new Set(ids);
    const links = [];
    for (const e of L.edges) {
      const a = topAt(e.from, container), b = topAt(e.to, container);
      if (a && b && a !== b && set.has(a) && set.has(b)) links.push([a, b, arrowsOf(e) === "end"]);
    }
    return orderNodes(ids, links, rects);
  };
}

const COMPILE_SHAPES = [
  { key: "outline", name: "Outline", sub: "Nested bullets: sections, then their cards, then each card's content. No headings." },
  { key: "document", name: "Document", sub: "Sections become headings, cards subheadings, with their content copied below. A draft to write from." },
  { key: "live", name: "Live references", sub: "References to the cards in place of copies, so the page changes when the cards do and nothing is duplicated." },
];
const COMPILE_KEY = "wb-compile-shape";

function openCompile() {
  if (!B || B.palette) return;
  exitEdit();
  if (!B.layout.cards.some((c) => !c.note)) return toast("Nothing to compile yet");
  const wrap = h("div", "wb-pal-wrap");
  const pal = h("div", "wb-pal");
  const list = h("div", "wb-pal-list");
  pal.append(h("div", "wb-pal-empty", { text: "Compile this board into a new page" }), list,
    h("div", "wb-pal-empty", { text: "Order: along your lines first; elsewhere down each column or across each row, whichever the layout is. Loose cards go last, under “Not on the path”. Notes are left out." }));
  wrap.append(pal);
  B.els.root.append(wrap);
  const last = COMPILE_SHAPES.findIndex((x) => x.key === localStorage.getItem(COMPILE_KEY));
  const close = () => { wrap.remove(); B.palette = null; document.removeEventListener("keydown", onKey, true); };
  B.palette = { wrap, close, items: COMPILE_SHAPES, active: Math.max(0, last) };
  const go = (i) => { close(); localStorage.setItem(COMPILE_KEY, COMPILE_SHAPES[i].key); compile(COMPILE_SHAPES[i].key); };
  const draw = () => {
    list.innerHTML = "";
    COMPILE_SHAPES.forEach((sh, i) => {
      const row = h("div", "wb-pal-item" + (i === B.palette.active ? " wb-active" : ""));
      row.innerHTML = `<div><b>${esc(sh.name)}</b></div><div class="wb-pal-sub">${esc(sh.sub)}</div>`;
      row.addEventListener("pointerdown", (e) => { e.preventDefault(); go(i); });
      list.append(row);
    });
  };
  const onKey = (e) => {
    if (!B || !B.palette || B.palette.wrap !== wrap) return document.removeEventListener("keydown", onKey, true);
    if (!boardHasKeys(e.target)) return;
    e.stopPropagation();
    e.preventDefault();
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") { B.palette.active = Math.min(2, B.palette.active + 1); draw(); }
    else if (e.key === "ArrowUp") { B.palette.active = Math.max(0, B.palette.active - 1); draw(); }
    else if (e.key === "Enter") go(B.palette.active);
  };
  document.addEventListener("keydown", onKey, true);
  wrap.addEventListener("pointerdown", (e) => { if (e.target === wrap) close(); });
  draw();
}

async function compile(shape = "document") {
  exitEdit();
  const board = B, L = B.layout;
  if (!L.cards.some((c) => !c.note)) return toast("Nothing to compile yet");
  for (const c of L.cards) if (!c.note) refreshContent(c.uid);
  const ordered = boardOrder();
  const SH = COMPILE_SHAPES.find((x) => x.key === shape) || COMPILE_SHAPES[1];
  const day = new Date().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const base = `${B.pageTitle} — ${SH.name} ${day}`;
  let title = base;
  for (let n = 2; pageUidByTitle(title); n++) title = `${base} (${n})`;

  // The whole page is worked out here, before anything is written: the board may close, or change,
  // while Roam is writing. An item is { block, kids, copy }: items under it, and Roam blocks to copy under it.
  // Document: headings by level (deeper than H3, bold). Outline and live: sections in bold, no headings.
  const styled = (string, level, isSection) => {
    if (shape === "document" && level <= 3) return { string, heading: level };
    return { string: shape === "document" || isSection ? `**${string}**` : string };
  };
  const noNote = (k) => !(cardById(k) || {}).note;
  const itemOf = (id, level) => {
    const s = secById(id);
    if (s) return { block: styled(s.title || "Untitled section", level, true), kids: itemsOf(ordered(id).filter(noNote), level + 1) };
    const c = cardById(id);
    const ct = c && !c.note && B.content.get(c.uid);
    if (!ct || ct.missing) return null;
    if (shape === "live") return { block: { string: ct.isPage ? `[[${ct.title}]]` : ct.kids.length ? `{{[[embed]]: ((${c.uid}))}}` : `((${c.uid}))` } };
    return { block: styled(ct.title || "Untitled", level), copy: ct.kids };
  };
  const itemsOf = (ids, level) => ids.map((id) => itemOf(id, level)).filter(Boolean);
  // Loose cards (outside every section, no lines) are a parking area, not the
  // argument: they go last, under "Not on the path", so the draft starts where the path does.
  const linked = new Set(L.edges.flatMap((e) => [e.from, e.to]));
  const top = ordered(null).filter(noNote);
  const path = top.filter((id) => secById(id) || linked.has(id));
  const loose = top.filter((id) => !path.includes(id));
  const stamp = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  const note = shape === "live" ? "These are references: edit them here or on the board, and both change." : "This is a copy: edit freely; compiling again makes a new page.";
  const items = [{ block: { string: `Compiled from the [[${B.pageTitle}]] board on ${stamp}. ${note}` } }, ...itemsOf(path, 2)];
  if (loose.length) items.push({ block: styled("Not on the path", 2, true), kids: itemsOf(loose, 3) });

  const copyKids = async (list, parentUid) => {
    await Promise.all(
      sortKids(list)
        .filter((k) => !isMarker(k[":block/string"]))
        .map(async (k, i) => {
          const uid = genUid();
          const block = { uid, string: k[":block/string"] || "" };
          if (k[":block/heading"]) block.heading = k[":block/heading"];
          await writes.ask(() => createBlock(parentUid, i, block));
          if (k[":block/children"]) await copyKids(k[":block/children"], uid);
        })
    );
  };
  const write = async (list, parentUid) => {
    for (const [i, { block, kids, copy }] of list.entries()) {
      const uid = genUid();
      await writes.ask(() => createBlock(parentUid, i, { uid, ...block }));
      if (kids) await write(kids, uid);
      if (copy) await copyKids(copy, uid);
    }
  };
  const pageUid = genUid(), say = (msg, ...more) => (B === board ? toast(msg, ...more) : notice(msg));
  const writes = watchWrites(() => say(`Roam hasn't answered, so “${title}” isn't finished. Check that page.`, [], { ms: 9000 }));
  toast("Compiling…");
  try {
    await writes.ask(() => api().data.page.create({ page: { title, uid: pageUid } }));
    await write(items, pageUid);
  } catch (e) {
    console.error("[blackboard] compile failed", e);
    return say(`Roam didn't accept all of “${title}”, so that page is incomplete.`, [], { ms: 9000 });
  }
  say(writes.late ? `Roam answered after all, and “${title}” is finished.` : `Compiled to “${title}”`, [["Open", async () => { if (await leaveBoard()) api().ui.mainWindow.openPage({ page: { uid: pageUid } }); }]]);
}

// ---------------------------------------------------------------- toast

// `actions` are [label, fn] buttons. With `stay` it waits until one is chosen, and other toasts show above it.
function toast(msg, actions = [], { stay = false, ms = actions.length ? 9000 : 2600 } = {}) {
  if (!B) return;
  for (const old of B.els.root.querySelectorAll(stay ? ".wb-toast" : ".wb-toast:not(.wb-stay)")) old.remove();
  const t = h("div", "wb-toast" + (stay ? " wb-stay" : ""));
  t.append(h("span", "", { text: keyNames(msg) }));
  for (const [label, fn] of actions) t.append(h("button", "", { text: label, onclick: () => { t.remove(); fn(); } }));
  B.els.root.append(t);
  if (!stay) setTimeout(() => t.remove(), ms);
  return t;
}

// A message with no board open. It stays until it is dismissed, or the caller removes it.
function notice(msg) {
  const t = h("div", "wb-toast wb-notice");
  t.append(h("span", "", { text: keyNames(msg) }), h("button", "", { text: "OK", onclick: () => t.remove() }));
  document.body.append(t);
  return t;
}

// ---------------------------------------------------------------- entry points

async function openForCurrentPage() {
  const uid = await api().ui.mainWindow.getOpenPageOrBlockUid();
  if (!uid) return;
  await openBoardFor(uid);
}

// What the main window shows: a page's or block's uid, or "log" (daily notes), "graph" and so on.
// null if Roam doesn't say.
async function mainPlace() {
  const win = api().ui.mainWindow;
  const ask = async (name) => { try { return await win[name](); } catch (e) { return null; } };
  const uid = await ask("getOpenPageOrBlockUid"), view = await ask("getOpenView");
  if (view && view.type && view.type !== "outline") return view.type; // may have no uid, or that of a page it shows
  return uid || null;
}

// Is the main window on this page, not zoomed into a block? null if Roam doesn't say.
async function mainIsOn(pageUid) {
  const at = await mainPlace();
  return at && at === pageUid;
}

let going = 0; // trips to a board's page under way
const TRIP_MS = 3000; // the longest one may take
const TRIP_SETTLE = 300; // on some third page for this long, the user has gone there instead

// Takes Roam's main area to the page, and waits until Roam says it is there. Resolves to true,
// false if Roam didn't go, "elsewhere" if the user went to another page, or null if Roam doesn't say.
async function goToBoardPage(pageUid) {
  const turn = opening, alone = !going;
  let until = Date.now() + TRIP_MS, seen = null, since = 0;
  going++;
  try {
    const from = await mainPlace();
    // With another trip under way, being there already isn't enough: that one may still land.
    if (alone && from === pageUid) return true;
    if (turn !== opening) return null; // a later request has its own trip
    try {
      await Promise.race([api().ui.mainWindow.openPage({ page: { uid: pageUid } }), sleep(TRIP_MS)]);
    } catch (e) {
      console.warn("[blackboard] couldn't go to the board's page", e);
      until = 0;
    }
    for (;;) {
      const at = await mainPlace(), now = Date.now();
      if (at === pageUid) return true;
      if (turn !== opening) return null;
      if (at !== seen) { seen = at; since = now; }
      // Roam itself only ever leaves for the board's page, or for that of another trip.
      const elsewhere = alone && from && at && at !== from;
      if (elsewhere && (now >= until || now - since >= TRIP_SETTLE)) return "elsewhere";
      if (now >= until) return at && false;
      await sleep(25);
    }
  } finally {
    if (!--going) checkLeft(); // it ignored any address changes meanwhile
  }
}

// Closes the board if the main window has left its page. The address can change before the page
// does, and Roam also rewrites it by itself, so this asks what is open, and asks again a moment later.
async function checkLeft() {
  const board = B;
  for (const wait of [0, 300]) {
    if (wait) await sleep(wait);
    if (!B || B !== board || going) return;
    const on = await mainIsOn(board.pageUid);
    if (on === false && B === board && !going) return closeBoard();
  }
}

// Clicking the {{blackboard}} button on a page opens its board.
function onDocClick(e) {
  const btn = e.target.closest && e.target.closest("button");
  if (!btn || !isMarker(`{{${btn.textContent.trim()}}}`)) return;
  const blk = btn.closest(".roam-block, .rm-block__input");
  if (!blk || !blk.id) return;
  const uid = blk.id.slice(-9);
  e.preventDefault();
  e.stopPropagation();
  openBoardFor(uid);
}

// Two copies can be present (Roam Depot developer mode and the roam/js block).
// The first one to load wins; the other stays idle.
let active = false, palette = null;

// Roam Depot hands over an API of the extension's own; the roam/js copy uses Roam's.
function onload({ extensionAPI } = {}) {
  if (window.__workbench) { console.info("Blackboard already loaded; this copy stays idle."); return; }
  active = true;
  if (!document.getElementById(STYLE_ID)) {
    const st = h("style", "", { id: STYLE_ID });
    st.textContent = CSS;
    document.head.append(st);
  }
  palette = (extensionAPI || api()).ui.commandPalette;
  palette.addCommand({ label: CMD_OPEN, callback: openForCurrentPage });
  palette.addCommand({ label: CMD_GO, callback: openBoards });
  listen(window, "keydown", onKeyDown, true);
  listen(window, "keyup", onKeyUp, true);
  listen(window, "blur", onBlur);
  listen(document, "click", onDocClick, true);
  listen(document, "click", onAnyClick, true);
  listen(document, "pointerdown", onPress, true);
  listen(document, "focusin", onFocusIn, true);
  listen(document, "focusout", onFocusOut, true);
  listen(window, "paste", onPaste, true);
  listen(window, "pagehide", saveOnLeave);
  listen(window, "hashchange", checkLeft);
  window.__workbench = { openBoard, openBoardFor, closeBoard, get board() { return B; } };
}

function onunload() {
  if (!active) return;
  active = false;
  opening++; // a board still on its way stays closed
  closeBoard();
  if (boardList) boardList.close();
  for (const label of [CMD_OPEN, CMD_GO]) Promise.resolve(palette.removeCommand({ label })).catch(() => {});
  listeners.forEach((off) => off());
  listeners = [];
  const st = document.getElementById(STYLE_ID);
  st && st.remove();
  delete window.__workbench;
}

export default { onload, onunload };
