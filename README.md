# Blackboard

**Turn any Roam page into a spatial board.** Spread its blocks out as cards, group them, draw lines between them, then walk the board as a presentation or compile it into a page.

![A Blackboard board: cards in colored sections, joined by arrows](https://raw.githubusercontent.com/AaronJ16/roam-blackboard/main/images/board.png)

Every card is a real Roam block or page. Edit it on the board or in the outline and it changes in both. References keep working, because nothing is copied. The board itself stores only where things sit.

![The same board in dark mode](https://raw.githubusercontent.com/AaronJ16/roam-blackboard/main/images/board-dark.png)

Use it to outline an essay or a talk, sort research notes, plan a project, prepare a lesson, map an argument, or think through a decision.

## Start

1. Open a page.
2. Open the command palette (⌘P, or Ctrl+P) and run **Blackboard: Open board for this page**. You can give it a hotkey in Settings → Hotkeys.
3. The board starts empty. Choose **Place this page's blocks**, or double-click anywhere to write a new card.

The board leaves a `{{blackboard}}` button at the top of the page. Click it to come back. **Blackboard: Go to board…** in the command palette lists every board in the graph.

On Windows and Linux, read ⌘ as Ctrl, ⌥ as Alt and ⇧ as Shift. The board's own labels show the keys for your computer.

## What you can do

| | How |
|---|---|
| **Write** | Double-click empty canvas. What you type is a real block on the page. |
| **Arrange** | Drag cards. Edges and centers snap to their neighbors; hold ⌥ to place freely. |
| **Line up** | Select several cards and choose **Arrange** to align them, space them evenly, or let their heights follow their text. |
| **Group** | Select cards and press **S** for a section with a name and a color. |
| **Connect** | Drag from the dot on a card's edge to another card. Drop on empty canvas for a new, connected card. |
| **Split** | Turn a card's child blocks into cards of their own. |
| **Combine** | Hold a dragged card over another until it says *Release to combine*. It becomes a child block there. |
| **Pull out** | Drag one line out of a card to make it a card, joined to the one it came from. |
| **Bring in** | **⌘K** finds any block or page in the graph. **R** lists linked references to place. You can also drag blocks in from Roam's sidebar, and drop images, PDFs and other files. |
| **Read deeper** | **O** opens a card in Roam's right sidebar, in Roam's own editor. |
| **Go deeper** | A card whose page has a board of its own, or that mentions such a page, has a **Board** button. **B** then Enter comes back. |
| **Present** | **P** walks the board like slides, in reading order. |
| **Compile** | Writes the board to a new page as an outline, a document, or live references. |

Undo (⌘Z) and redo (⇧⌘Z) cover all of it, including the changes to your blocks.

## The board inside Roam

- **Docked** is the default: the board fills Roam's main area, and Roam's sidebars, search and menus work beside it. The dock button switches to **full screen** and back.
- Keys and pastes go to whatever you clicked last, the board or Roam. That includes ⌘Z.
- Going to another page saves and closes the board.
- The board follows Roam's light or dark theme. The **⋯** menu can set it, along with the text size and the card font: Sans, iA Writer, Mono or Atkinson Hyperlegible.

## Cards

**Edit** a card with Enter, a double-click, or a click when it's already selected. Escape leaves it. Select text while editing for a formatting bar. A new card left empty deletes itself.

**The toolbar** above a selected card has its color, **Edit**, **Open**, **Split**, **References** when something refers to it, and **⋯** for the rest.

**Tasks.** ⌘Enter on a selected card makes it a to-do, then marks it done, then takes the checkbox off. It is Roam's own `{{[[TODO]]}}`, so your queries see it.

**Links.** Click a page link, tag or block reference on a card to go there, or ⇧-click to open it in the sidebar.

**Pull cards out of cards.** Hover a line on a card and drag the grip at its left onto the canvas. The block moves to the board's page and keeps its uid, so references to it keep working. Drop it on another card to move it there instead. Hold ⌥ as you drop to leave a `((reference))` behind. The button at the end of the formatting bar pulls out selected text the same way.

**Removing** a card (Backspace) takes it off the board. The block stays on its page.

**Notes** (**N**) are scratch cards that live only on the board: a question, a label, a reminder. They stay out of your outline, search and linked references until you choose **Make block**.

## Sections and lines

- A card dropped in a section belongs to it, and the section stretches to fit. Double-click a section's name to rename it.
- A line takes the color of the section it starts in. Select it for color, arrows, shape, dashes, a label, **Flip** and **Delete**.
- Drag either end of a selected line to reconnect it. Right-angle lines route themselves around cards.

## Linked references

**R** lists the blocks that refer to the selected card and to the pages it mentions. With nothing selected, it starts from the board's own page. Type to filter, Enter to place one, or **Place all**. They are the same blocks, never copies.

For one card, the **Mentioned here** tab goes the other way: it lists the blocks and pages that card refers to, so you can bring those onto the board too.

Thin dotted lines join cards that refer to each other. They show for the selected cards; **⇧R** keeps them all on.

## Reading order

Present, Compile and the **Outline** drawer (⇧O) read a board the same way:

![The board with the Outline drawer open, listing every section and card in reading order](https://raw.githubusercontent.com/AaronJ16/roam-blackboard/main/images/outline.png)

1. **Lines first.** From the first item, follow the arrows. A line between cards in two sections orders those sections too.
2. **Then layout.** Down each column, or across each row, whichever way the cards are laid out.
3. **Loose cards last.** Cards outside every section and off every line go under "Not on the path". Notes are left out.

![Presenting a board: one section fills the screen, with the slide number below](https://raw.githubusercontent.com/AaronJ16/roam-blackboard/main/images/present.png)

**Compile…** (in the **⋯** menu) offers three shapes:

| Shape | You get |
|---|---|
| Outline | Nested bullets, sections in bold, each card with its content |
| Document | Sections and cards as headings, content below |
| Live references | References and embeds, so the page stays in step with the board |

## Keys

| Key | Action |
|---|---|
| Scroll, or drag while holding ⌘ or Space, or right-drag | Pan |
| Pinch, ⌘+scroll, ⌘= and ⌘- | Zoom |
| ⇧1 / ⇧0 | Fit the board / 100% |
| Drag empty canvas, ⇧-click | Select several |
| ⌘A | Select every card |
| ⌘F | Find on the board |
| ⌘K | Add a block or page |
| Enter / Escape | Edit the card / leave it |
| ⌘Enter | Make the card a to-do, then done, then neither |
| O / ⇧O | Open in the sidebar / show the outline |
| S / N | Section around the selection / new note |
| R / ⇧R | Linked references / show all reference lines |
| P | Present (→ and ← to move, Escape to stop) |
| B | Go to another board |
| Arrow keys (⇧ for farther) | Nudge the selection |
| ⌘D | Duplicate as new blocks |
| ⌘C / ⌘V | Copy cards, then paste them on any board |
| Backspace | Remove from the board, keeping the block |
| ⌘Z / ⇧⌘Z | Undo / redo |
| ⌘\\ | Hide or show the board's controls |

**Keyboard & mouse shortcuts** in the **⋯** menu shows these on the board.

**Touch:** one finger pans, two fingers pan and zoom, a tap selects, a second tap edits. Drag a selected card to move it, double-tap the canvas for a new card, and hold a card to select several. Touch support is new.

## Your data

- **Everything stays in Roam and in your browser.** Blackboard makes no network requests of its own, has no analytics, and uses no outside libraries. Files you drop on a board go to Roam's file storage.
- **The layout** (positions, sizes, colors, sections, lines and notes) is saved in the properties of the page's `{{blackboard}}` block, so it syncs with your graph. Don't delete that block unless you want to delete the board. Your blocks stay either way.
- **On each device only:** where you left off on each board, theme, font, text size, and the last 20 or so layouts of each board, under **Layout history…** in the **⋯** menu.
- **Turning Blackboard off** leaves your blocks as they are, plus one `{{blackboard}}` button on each page that has a board.

## Good to know

- If a board is open in two windows, the other window's changes come in as they are saved. If both changed it, yours are kept and the other version goes to Layout history.
- Undo never removes text you wrote later. If a block has changed since, the board says so and leaves it alone.
- ⌘Z pressed in Roam can also take back the board's last change. The board offers to put it back.
- If Roam doesn't answer within 5 seconds, a message names the page to check, and the board can be used again.
- If Roam is closed while the board is changing blocks, the board says so the next time it opens.
- Roam writes a deleted block's text over every reference to it, and undoing a paste deletes the pasted block. Redo gives those references back.
- A page's Roam comments stay off the board.

[Changelog](https://github.com/AaronJ16/roam-blackboard/blob/main/CHANGELOG.md) · [Contributing](https://github.com/AaronJ16/roam-blackboard/blob/main/CONTRIBUTING.md) · [MIT license](https://github.com/AaronJ16/roam-blackboard/blob/main/LICENSE)
