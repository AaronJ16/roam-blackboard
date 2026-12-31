# Changelog

## 1.5.3

- A block's id is escaped before a card is drawn, in lists and in tables, as line ids already were
- Turning the extension off stops uploads and compiles that are under way. They used to go on writing blocks. What Roam already has stays where it is
- If Roam refuses the block a new board needs, a message says that the board wasn't opened. Nothing used to happen

## 1.5.2

- A saved layout is checked before it is drawn: places and sizes must be numbers, and ids are escaped. In a shared graph, someone could have written a layout that ran a script when another person opened the board
- Enter, or a double-click on the title, opens a page card at its first block. The cursor used to go in the page's title, where typing renamed the page. To rename a page from its card, open the card and click the title
- A first save that Roam is slow to show stays where the board reads it back. It could be written to a second place that was then ignored, which lost later changes to the layout
- A saved layout that isn't one, such as `{}`, no longer breaks opening the board. The board says that it can't be read and leaves it as it is

## 1.5.1

- Cards have more room around their text, above the title most of all
- Text under a card's title stands out more, in dark mode and in light mode
- Lines of card text sit slightly closer together, so a card with a set height still fits its text
- A card with a set height fades at the bottom only when its text is really cut off

## 1.5.0

- From 30% zoom down, a card shows only its title, large and one size on screen. Hovering a title that is cut short shows all of it
- The zoom percentage no longer depends on how far Roam's own window is zoomed (⌘+ and ⌘−). At a given percentage a board is always one size on screen
- Card text is about 20% larger for its card, with slightly tighter lines
- Dark mode is darker: a #181818 canvas with #242529 cards

## 1.4.2

- Lines are about 15% thinner: 2.34px down to 42% zoom, easing to 1.28px below that. Selected and reference lines are thinner to match
- Lines run behind section labels instead of across them

## 1.4.1

- Lines keep their weight on screen at every zoom. They used to thin out as the board zoomed out, down to a hairline; now they hold 2.75px down to 42% and ease to 1.5px below that
- Dashed lines and the dotted reference lines keep their spacing on screen
- A line is as easy to click zoomed out as at 100%

## 1.4.0

- A card whose page has a board of its own, or that mentions such a page, has a **Board** button. A page card with a board is marked
- **Arrange** for two or more selected cards: align six ways, space evenly, and Auto height for all of them
- References placed beside a card near a section's edge go wholly inside the section
- Redo of a paste gives the blocks that referred to the pasted one their references back
- A board opened after Roam was closed in the middle of a change says so
- A pinch or a pan during a mouse wheel notch's ease is kept, no single wheel step zooms more than a notch, and a dragged card keeps its shadow when zoomed out

## 1.3.0

- Zoomed out, only section labels keep their size. Each stays on its section and, below 42%, is cut at its section's width. Labels no longer move to free space, and titles are no longer drawn over cards; hovering a card too small to read still shows its title
- Section labels hold their size during a zoom, not only after it
- Zooming and panning are smoother on boards with many lines
- A mouse wheel notch zooms in one eased step

## 1.2.2

- Text in an open card runs to the card's edge, and no longer wraps early

## 1.2.1

- A board starts in the font Roam itself uses, going by the first font in its list, not the backups

## 1.2.0

- Atkinson Hyperlegible is a card font, in the ⋯ menu. It is built in, so nothing is downloaded

## 1.1.0

- ⌘Enter makes a selected card a to-do, then done, then neither. It is also in the card's ⋯ menu
- Linked references (R) has a **Mentioned here** tab: the blocks and pages a card refers to, to place on the board

## 1.0.0

First public release.

- Boards on any page, made of its real blocks and pages, docked beside Roam's sidebars or full screen
- Sections, lines that route around cards, board-only notes, snapping and alignment
- Split, combine, and pull lines or selected text out of cards
- Add blocks with search, linked references, drag from the sidebar, or files
- Cards open in Roam's right sidebar
- Present, and compile to an outline, a document, or live references
- Undo and redo that cover changes to your blocks, and layout history on each device
- Light and dark themes, key names for Mac, Windows and Linux, and touch
