# Point Crawl and Zone Maps

This guide shows how to draw and run maps with the Point Crawl and Zone Maps tools. Pick a section
from the list, or search it.

Help is also at hand while you work:

- **Tooltips:** hover over any tool, toggle or button in the tools column (or the floating palette)
  for what it does. The drawing tools show a card with their key and their main actions. Foundry's
  **Show Toolclips** setting turns the cards off.
- **The right-click menu:** right-click an object, with any of the tools, for everything you can
  change about it: size, font, opacity, color, look, links and more (see
  [The right-click menu](#the-right-click-menu)).
- **Keys:** every key the tools use is listed under [Keys](#keys); most can be changed in Configure
  Controls.

## Getting started

1. Open the map tools with the **Point Crawl and Zone Maps** button (a route) in the left bar of the
   scene controls.
2. Pick the **Symbol** tool (S) and click to place a town or a site; pick another symbol from the
   bar along the top of the screen.
3. Pick the **Line** tool (L) and drag from one symbol to another: the line links to both, and
   follows them when they move. Drop a **Waypoint** (W) on a line for each day of travel.
4. Pick the **Text** tool (T) and click a symbol or a line to name it. The box you type in has the
   label's font and size too.
5. Use the **Select** tool (V) to move things. Right-click anything, with any tool, to change it.
6. Hide what the players have not found yet with **H**, and reveal it with **R** when they do.

For a zone map instead, pick the **Zone** tool (Z) and drag a box for each place. Right-click a zone
to name it, and to add tags to it during play (see [Zone maps](#zone-maps)).

**Ctrl+Z** takes back your last edit, and the **Scene settings** button (a cog) picks a theme, the
map's color and its label font.

## Drawings

The different object types available are:

- **Lines (hotkey L):** Various line types to indicate paths, rivers or other routes
- **Symbols (hotkey S):** Symbols to indicate towns, sites, dangers, curiosities and other point features
- **Waypoints (hotkey W):** Symbols that can only be attached to lines, to mark days of travel, portals and elevation changes
- **Text (hotkey T):** Labels to help you remember
- **Images (hotkey G):** Pictures drawn inside the map, under its lines, symbols and labels
- **Zones (hotkey Z):** Shapes filled with a pattern: named places of a zone map, each with a few short
  tags (see [Zone maps](#zone-maps)), or, left unnamed, lakes, forests and other regions (see
  [Shapes and patterns](#shapes-and-patterns))

## The right-click menu

Right-click an object to change it. This works with every tool, so there is no need to go back to the
select tool first; the tool you were using stays picked.

- **One object:** right-click it. It becomes the selection, and its menu opens. Where objects overlap,
  you get the one a click would select.
- **Several objects:** select them with the select tool (hotkey V), holding shift or dragging a box
  around them, then right-click one of them, or an empty place on the map: the menu changes them all.
- **A picture under the map:** right-clicking it keeps what is selected. With nothing selected, it
  opens the picture's own menu.
- The menu closes when the pointer leaves it, and when you press Escape, click the map or change tool.
  Each change is one edit for undo.
- There is no menu while you draw a zone corner by corner. Dragging with the right button pans the map,
  as everywhere in Foundry.

## Zone maps

A zone map is a handful of named places drawn roughly, with no grid and no lines between them:
zones that touch are next to each other, and a token can stand anywhere inside one. Each zone
carries a few short tags that say what it is like right now ("slippery", "on fire", "dark"), and
the tags change as play goes.

- **Drawing:** pick the **Zone** tool (Z) and drag a box, or click corner by corner and press
  Enter (see [Shapes and patterns](#shapes-and-patterns)). Zones are drawn with a light wash by
  default; any pattern, color and opacity can be used.
- **Name and tags:** a new zone has neither, which is all a lake, a forest or another plain region
  needs. Right-click it to give it a name, tags, a font and a size, now or at any time later; you can
  stay in the zone tool. The name is drawn inside the zone, at the point furthest from its edges, so it
  stays inside an L-shaped or narrow zone; the tags go under it, smaller, and wrap between tags,
  never inside one.
- **Placing the name:** with the adjust tool (A), drag the handle on a zone's name to put the name
  and its tags anywhere, inside the zone or beside it. They then move with the zone. **Put the name
  back in the middle**, in the zone's right-click menu, undoes that.
- **During play:** right-click a zone, with any tool. The menu has the name, the tags (click a
  tag's × to remove it) and a field that adds a tag on Enter. Each change is one edit for undo, and
  players see it at once. Clear the name to take it off the map: the zone stays. A zone keeps up to 12 tags of up to 40 characters each; blanks and repeats
  are ignored.
- **Hiding:** a hidden zone, its name and its tags are not shown to players.
- **Hovering:** on any layer, hovering a revealed zone shows its name and tags, and the name of the
  document it links to (see [Document links](#document-links)); a double-click opens that document.

## Settlement maps

A settlement map is a town seen from above: a wall, the roads through it, and every section inside the
wall lined out and named. To draw one:

1. **The wall:** pick the line tool (L), the **Barrier** style and **Corners** in the options bar, then
   click your way round the town and click the first corner again to close it. A closed barrier has no
   end ticks. To fill the town, right-click the wall and pick **Make a zone of it**: a zone with the
   wall's corners is laid under it, and takes a fill and a name from its own menu (right-click inside
   it). The wall stays as it is. A wall of several lines joined end to end works the same way: right-click
   one of them, or, where other lines leave its corners, select the wall's lines together first.
2. **Roads:** still with Corners on, click from the gate to where each road turns and ends, finishing
   with a double-click or Enter; or turn Corners off and drag straight roads.
3. **Sections:** with the zone tool (Z), pick **Outline only** and click corner by corner round each
   quarter. A corner placed near the wall, a road, or a neighbouring section's corner or edge snaps onto
   it, so the sections meet exactly. Start each section on the wall, a road or empty ground: a click on
   another section's edge, as the first or second corner, selects that section instead.
4. **Names:** right-click each section to name it. Buildings worth a symbol get one; a major one can
   take its name in capitals, as the book does.

## Lines corner by corner

Turn on **Corners** in the line tool's options bar (it turns Freehand and Grid off). Each click places a
corner, with the snap marker where it snaps to a symbol or a line, and the line runs straight from
corner to corner. A click on the first corner, with three or more down, closes the line; a
**double-click** (where you double-click is the last corner) or **Enter** finishes an open one.
**Backspace** takes back the last corner, and **Escape**, or a change of tool, drops the line. The
first and last corners link to what they were placed on, as a dragged line's ends do; the ones between
are plain points. A drag still draws a line as before.

## Curved lines

Turn on **Freehand** (the signature button at the end of the line tool's options bar) and drag:
the line follows the path of the drag as a smooth curve. Its two ends snap and link like a
straight line's, so a curve between two symbols follows them when they move, and waypoints and
labels snap onto the curve itself. Every line style can be drawn curved, including the **dotted**
style.

## Arrowheads

Right-click a line, with any tool, and the **Arrowheads** row under the menu puts an arrowhead at
its start, at its end, at both ends or at neither. The arrowhead is drawn in the line's colour,
pointing out along the line, and grows with the line's thickness; a barrier loses its end tick where
it has one. Where the end is attached to a symbol, the tip stops at the symbol's edge. Several lines
selected together change as one edit for undo. The two elevation waypoints are arrowheads too, one
pointing each way along their line (see [Flipping waypoints](#flipping-waypoints)).

## Grid mode

On a scene with a square or hex grid, zones and lines can be drawn on the grid itself. On a
gridless scene the Grid buttons are greyed out.

- **Painting cells:** with the zone tool (Z), turn on **Grid** (the grid button in the options bar)
  and drag: every cell the drag crosses is painted. The first stroke makes a new zone, and while it
  stays selected the next strokes paint into it. A click paints one cell, and a drag with **Shift**
  paints a box of cells. A click on another grid zone or area paints into that one instead;
  **Escape** lets it go, so the next stroke starts a new one.
- **Erasing:** hold **Alt** while you drag or click, or turn on the **Eraser** button. Erasing the
  last cell deletes the zone or area.
- **Outline:** a grid zone or area is outlined along its outer border, or around every cell with
  **Outline** on (the button beside Grid). The button changes the selected one and those painted
  next; the right-click menu has the same choice.
- The **Outline** and **Eraser** buttons work only with **Grid** on, and are greyed out while it is
  off; turning Grid off turns the Eraser off.
- **Undo:** each stroke is one edit. A zone or area holds up to 10,000 cells.
- **Moving:** the select tool moves a grid zone or area by whole cells: drag it, or press an arrow
  key to move it one cell. It has no corners to adjust and no size, so ] and [ leave it.
- **When the scene's grid changes:** grid zones and areas keep the grid they were painted on.
  Resizing the scene with its contents moves them with it. After you change the grid's size or type,
  a notice says how many are still on the old grid; **Fit to the scene's grid** in their right-click
  menu puts them on the new one, covering the same ground. One that would need more than 10,000 cells
  of the new grid stays on its own.
- **Lines on the grid:** turn on **Grid** in the line tool's options bar and drag. The line runs
  along the grid's lines from corner to corner and turns where you turn; going back over the way it
  came takes it back. Dragged from or to a symbol or a line, it is linked there as any line is. Hold
  **Shift** at the start of the drag for an ordinary line. Grid and Freehand turn each other off.

## Snapping and object linking

When using the drawing tools, most objects snap to each other and form a link, allowing you to reposition elements and have the connected paths, symbols and waypoints automatically adjust their position.

A zone's corners snap too, when you place them or drag them with the zone or the adjust tool: onto a
line's ends and body, and onto another zone's corners and edges, with the same marker. They form no
link; they simply land there, so the sections of a town share their borders exactly. When a corner or an
end and a body are both in reach, the corner or end wins. A line's end, a
symbol or a label placed on a zone's corner or edge does link to it, and follows the zone when it is
reshaped.

**Keep links** (the two-headed arrow in the tools column, hotkey N) decides what a move does to these links, with the select and the adjust tool. On, as it starts, linked objects move together: a symbol takes its lines and labels along. Off, what you move comes loose: a symbol leaves its lines where they are, a label leaves its symbol, and a line's end leaves what it was linked to.

## Hiding and revealing objects

All drawing objects are visible to players by default. As the GM, you can select to hide and reveal objects during play. To make new objects appear hidden, toggle the **Created objects are revealed** option in the layer control buttons. Objects can be toggled by either selecting them with the select tool (shift select or area select to select multiple) and either using the context menu (right mouse button) or using the hotkeys **R** (to reveal) and **H** (to hide).

Only a Gamemaster hides and reveals. Players you let draw always draw revealed objects: see
[Players drawing on the map](#players-drawing-on-the-map).

## Players drawing on the map

Pick the players who may draw in Configure Settings: **Players who may draw**, under Point Crawl and
Zone Maps. While a Gamemaster is online, those players get the map button on the left bar, and the
tools with it.

- **What they can do:** draw (always revealed); select, move, restyle, resize and delete what players
  can see; rename zones and change their tags; copy and paste (their copies lose any document link);
  hide or lock groups in the Layers window, for themselves; undo and redo their own edits.
- **While the game is paused:** they can select and look, and change nothing until it goes on.
- **What stays yours:** hiding and revealing, document links, **Created objects are revealed**, the
  scene settings, export and **Delete all objects**. The image tool comes only to players who may
  use the file browser (Foundry's **Use File Browser** permission).
- **Foundry's Query Users permission:** players need it (it is on for players by default), since
  their edits are sent to a Gamemaster's browser as a query. Taken away in Configure Permissions,
  the tools go at once, and come back when it is given back.
- **Hidden objects:** players cannot select, move, snap to or link to them, and their travel routes
  run along revealed lines only.
- **A Gamemaster online:** a player's edits are saved by a Gamemaster's browser, so their tools go
  when the last Gamemaster leaves and come back when one joins. Taking a player off the list takes
  the tools away at once.
- **Undo:** your Ctrl+Z does not take back a player's edit, nor does theirs take back yours.

Hiding is on screen only. Every player's browser receives the hidden objects with the scene, and a
player who knows how can read them in the browser's console, but cannot change them.

## Document links

A symbol, waypoint, label or zone can open a document: a journal entry or page, a scene, an actor, or
anything else with a sheet. Link one by dropping the document from the sidebar onto the object
while the Point Crawl and Zone Maps tools are active, or by choosing **Link document** in the object's right-click
menu and pasting the document's UUID (copy it from the sheet's header). **Unlink document** in the
same menu removes the link.

On the map, linked objects work like Foundry's map notes, on any layer: hovering one shows a
pointer and the document's name, and a double-click opens it (a journal at the linked page, a
scene by viewing it). Players see this only for revealed objects and for documents they may see,
and not while they have map notes turned off.

Hovering a symbol, waypoint or line that has labels also shows their text, so a crowded or
zoomed-out map can still be read. Hidden labels are left out for players.

## Labels

### Offset and orientation

Text objects that are linked to another object have two adjustment points. One is the point where they attach to the other object and another is the offset that makes the text not lie on top of the object it is labeling. These can be adjusted individually using the adjust tool (hotkey A). Text snapped to a line will orient itself to the line's direction.

To turn a label to any angle, right-click it and use the rotation slider, under the size slider. The label turns where it is; on a line, it turns from
the line's direction. Double-click a slider to put it back (rotation 0, size 1).

To detach text from an object, turn **Keep links** off (hotkey N) and move the text object using the select tool (hotkey V). To attach a separated text to an object, use the adjustment tool to snap the single adjustment handle to the target object.

### Writing and editing text

Click with the text tool (hotkey T) to write a label. The box has the label's font, size, bold and
italic under the text, and shows the text in that font and style as you type. **Enter** puts the label
on the map; **Shift+Enter** starts a new line. The next label starts with the look you used last, until
you reload the page, so a row of place names needs its look picked only once.

Double-click a label with the select or the text tool to change its text and its look in the same box,
as one edit for undo. To change only its font or size, right-click the label instead; for bold and
italic alone, select it with the text tool and press **B** or **I**.

## Shapes and patterns

With the zone tool (hotkey Z), draw a shape one of three ways:

- **Corner by corner:** click on empty map for the first corner, then click for each next one; a
  preview follows the pointer, and a corner near a line or another zone snaps onto it (see
  [Snapping and object linking](#snapping-and-object-linking)). Finish with a **double-click** (where
  you double-click is the last corner), **Enter**, or a click on the first corner. It takes three
  corners at least. **Backspace** takes back the last corner, and **Escape** drops the shape.
- **A rectangle:** drag from one corner to the opposite one.
- **An ellipse:** turn on **Ellipse** (the circle button in the options bar) and drag: the ellipse
  fills the box you drag. Hold **Shift** for a circle. While Ellipse is on, a click starts no
  corner-by-corner shape. Ellipse and Grid are never on together: turning one on turns the other off.

A zone can be reshaped afterwards: move its corners with the adjust tool (hotkey A), or with the
zone tool double-click on an edge to add a corner, or on a corner to delete it. An ellipse has four
handles instead of corners, on its right, bottom, left and top, with either tool: drag one to move
that side. It stays an ellipse when you move, grow or copy it.

Earlier versions had an Area tool, for zones without a name. Areas drawn with it stay on the map and
are edited the same way; the rest of this guide calls them areas, as their menu sliders do.

Besides the hatched, dotted and wavy patterns, a zone or area can be **Solid**: an even wash in its color,
35% opaque by default, for a lake, a kingdom or a blighted region. A selected area's right-click menu
has an **area opacity** slider, from 5% to 100%, for any pattern: a faint hatch, or a solid sea that
hides what is under it. A double-click on the slider puts the area back to its pattern's own. A fill
fainter than its pattern's own fades the area's outline with it (a zone's name and tags too), in
proportion: a solid area at 15% instead of 35% has its outline at 43%. A fuller fill leaves the
outline as it was.

A zone's name and tags are in the zone's color. On a solid zone at 50% or more, where that color would
be lost in the fill, they turn white, or black on a light color. A name placed beside its zone keeps the
zone's color.

**Outline only** is a pattern with no fill at all: the outline and the name, nothing more, for the
sections of a settlement map (see [Settlement maps](#settlement-maps)) or any place that should not
cover what is under it.

## Images

Pick the image tool (hotkey G) and click where the picture should go: Foundry's file picker opens,
and the picked image is placed centred on the click at its own size. Images are drawn under the
map's areas, lines, symbols and labels, in their own colors, so a hand-drawn map or a texture can
sit beneath the point crawl. (A tile can't do this: Foundry draws tiles above the map.)

- Move an image with the select tool (hotkey V), and resize it by its corners with the adjust tool
  (hotkey A). Hold **Shift** while resizing to keep its proportions.
- The right-click menu on a selected image has **Fit to scene**, which makes the image cover the
  whole scene so it can be the map's background, and **Bring forward** and **Send back** to order
  images that overlap.
- Images hide and reveal like every other object, and move with the map when the scene is resized.
- If an image's file goes missing, the rest of the map still draws, and the Gamemaster sees a
  crossed-out outline where the image was, to select and delete.

## Sizes

Each symbol and waypoint can be drawn from one to four times its usual size, and each label from
half to twelve times: big enough for a region's name across the map. Right-click one, or several you
selected, and use the size slider, or press **]** and **[** to grow and shrink the selected ones half
a size at a time. A label's size can also be set in the box you write it in. A big
symbol stays sharp, lines still meet its edge, it is as easy to link to, and the labels linked to
it move out to stay clear of it. The scene's icon scale (see [Other settings](#other-settings)) multiplies every
symbol's size.

Lines, straight or freehand, take the same slider and keys to be drawn from one to four times as
thick. The whole style grows: a road's width, a trail's dashes, a river's waves, a dotted line's
dots, a barrier and its end ticks. A thick line is as easy to click as it looks, and the waypoints
and labels on it stay where they are.

A zone's name has a slider of its own in the same menu, from half to twelve times its usual size.
Its tags grow with it, and the zone stays as it is. A long name that no longer fits the zone breaks
between words, and one long word runs over the edge.

A very long label at a very large size is drawn a little softer, so that its picture stays small
enough for any graphics card.

Zones and areas have their own slider in the same menu, **Area size**: it scales the selected ones
around their middle, from a quarter to four times as big as they were when you opened the menu, and
a double-click puts them back. **]** and **[** grow one by a quarter and shrink it back. To change
its shape instead, move its corners with the adjust tool (hotkey A), or double-click its edge with
the zone tool to add or take away a corner.

## Fonts for labels and zones

Labels, and zones' names and tags, are drawn in the scene's label font (see
[Other settings](#other-settings)), and any label or zone can have another. Right-click a label or
zone and pick it from the list of fonts in the menu; for a label, the box you write it in has the list
too. The menu stays open, so you can set the size in the same visit. With several labels or zones
selected, all of them change together, as one edit for undo; the list says **Several fonts** when they
differ.

A label or zone with a font of its own keeps it when the scene's font or theme changes. **The map's
font**, first in the list, makes it follow the scene again.

## Colors

The scene's content color (see [Other settings](#other-settings)) colors the whole map, and any line, symbol,
waypoint, area or label can have a color of its own: a brown road, a blue river, a red border, one
place name picked out. Right-click an object, or several you selected: the row of
colors at the bottom of the menu has the scene's color first (the object follows the scene again),
eleven map colors, and a rainbow swatch for any other color. Several objects change together, as
one edit for undo. Objects without a color of their own follow the scene's color when it changes;
colored ones keep theirs. Duplicating, copying and changing a line's style keep the color, and
selected objects still show in the selection color. Another module can change the colors offered
in `CONFIG.pczm.colors`.

## Opacity

Any symbol, waypoint, line, label or image can be see-through: right-click it and use the **Opacity** slider, from 5% to 100%. Several objects change together, as
one edit for undo, and a double-click on the slider puts them back to full. A line is faded as a
whole, so where its strokes cross (a barrier's ticks) it is no darker, and a faint symbol lets the
lines under it show through. Areas and zones keep their own slider (see [Shapes and patterns](#shapes-and-patterns)); in a
mixed selection each slider changes only its own kinds.

Duplicating, copying, changing a look and exporting keep the opacity. While an object is hidden, the
Gamemaster sees it dimmed as well, but never fainter than 10%, so a faint hidden object can still be
found.

## Changing a look

To give an object another look without redrawing it, right-click it: under the menu is a row with a line's styles, a symbol's kinds, a waypoint's kinds or
an area's patterns, the current one marked. Pick another and the object changes in place, keeping
its points, its links and everything linked to it, so a road can become a rough path and keep its
waypoints and name. Several objects of one kind change together, as one edit for undo; a selection
of mixed kinds has no row. The row offers what the drawing tools offer for the scene's theme.

## Copying and pasting

Select objects with the select tool (hotkey V) and press **Ctrl+C** to copy them, or **Ctrl+X** to
cut them. **Ctrl+V** pastes them centred on the pointer, selected, ready to move: in the same scene,
or in another one, since the copy lasts until you reload. The links among the copied objects come
with them (a road still runs between its two towns, with its waypoints and names), and a point that
was linked to something left behind is pinned where it was. **Duplicate** in the right-click menu
copies the selection beside itself in one step. Pasted objects keep whether they were hidden, and
one undo takes a paste back.

## Stacking and layers

The map is drawn in layers, bottom to top: images, areas, lines, then symbols, waypoints and labels.
Within a layer, a newer object is drawn over an older one. **Bring to front** and **Send to back** in
the right-click menu move the selected objects to the top or bottom of their own layer, keeping their
order among themselves: one area over another, one road over a river where they cross. They never
take an object out of its layer.

An area can be drawn over the lines instead, for a lake that covers a road or a fog that hides the
paths through it: **Draw over lines** in a selected area's right-click menu, and **Draw under lines**
to put it back. Symbols, waypoints and labels stay above it.

The **Layers** button in the Point Crawl and Zone Maps controls opens a window with a row per layer, each with an eye
and a lock, for you only, while you edit. With the floating tool palette on, the rows open in the
palette itself, under the tools, and a second click on Layers puts them away (see
[Floating tool palette](#floating-tool-palette)):

- **The eye** hides the layer from your view, such as all zones while you lay roads under them.
- **The lock** keeps the layer drawn but out of reach: a click, a box or the adjust tool skips its
  objects, so you can work on roads without grabbing the zones they cross.

Every shape you draw is in the Zones row, named or not; the Areas row holds those drawn with the old
Area tool.

Players always see the whole map, and nothing is saved in the scene: the window remembers your
choices in this browser.

## Flipping waypoints

Some waypoints are directional. You can flip their direction by selecting the waypoint using the select tool (hotkey V) and pressing **D**.

## Keys

Each key acts only while the Point Crawl and Zone Maps layer is active. The letter keys, the brackets, N,
Enter and the arrows can be changed in Configure Controls; Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z are fixed, as are
Foundry's own Delete, Escape and Ctrl+C, X and V. Players you let draw have every key but R and H; other players have none of them, so their
keys work as they would without this module.

- **V, A, L, S, W, Z, T, G:** the select, adjust, line, symbol, waypoint, zone, text and image tools
- **R and H:** reveal and hide the selected objects (select tool)
- **D:** flip the selected waypoints (select tool)
- **B and I:** bold and italic for the selected labels, as one edit: off on all of them when all have
  it, on for all of them otherwise (text tool)
- **] and [:** make the selected symbols, waypoints, labels and areas bigger and smaller, and lines thicker and thinner (select and text tools)
- **N:** turn **Keep links** on or off (see [Snapping and object linking](#snapping-and-object-linking))
- **Arrow keys:** nudge the selected objects a pixel, ten with **Shift**; linked lines and labels
  follow, and a run of presses is one edit for undo (with nothing selected, they pan the canvas).
  A grid zone or area moves a whole cell
- **Alt and Shift with Grid on:** Alt erases cells and Shift paints a box of them (zone
  tool); Shift at the start of a drag draws an ordinary line (line tool). See [Grid mode](#grid-mode)
- **Delete or Backspace:** delete the selected objects, in any tool; in the zone tool, the corner you
  clicked goes first, and while you draw corner by corner, the last corner (line and zone tools)
- **Enter and Escape:** finish or drop a line or a zone drawn corner by corner; with Grid on, Escape
  lets the grid zone or area being painted go (zone tool)
- **Ctrl+C, Ctrl+X and Ctrl+V:** copy, cut and paste the selected objects (paste puts them at the pointer)
- **Ctrl+Z:** undo your own last edit, one edit at a time
- **Ctrl+Y or Ctrl+Shift+Z:** redo what you undid, until you make a new edit (leaving the layer
  forgets both)

### The warning triangles in Configure Controls

Configure Controls puts a warning triangle on every key that two actions share, even when they never
act at the same time. These keys share theirs with core:

- **W, A, S and D:** moving tokens
- **R:** the ruler
- **T:** targeting
- **[ and ]:** send to back and bring to front
- **The arrow keys:** panning the canvas
- **Ctrl+Z:** core's undo

They are shared on purpose, and the triangles can be left alone. While the Point Crawl and Zone Maps
layer is active, each key does its map job, as listed at the top of this section. On every other layer it is passed on, so A
still moves a token. The arrow keys pass a press on to core even on this layer when nothing is selected.

A game system or another module can use one of these keys too. Its key works everywhere except on
this layer, where this module's comes first. If you need both on this layer, give one of them another
key in Configure Controls.

## Themes

The scene settings offer three themes. Picking one sets the map's color, label font, halo and a
background picture covering the scene, and picks the symbols and lines the drawing tools offer.
Everything a theme sets can still be changed afterwards, and switching themes replaces its
background picture rather than adding another. A map keeps whatever it has drawn: symbols from
one theme still show after switching to the other. Like the other scene settings, a theme is not
undone with Ctrl+Z; to go back, pick the theme you had.

- **Fantasy:** the classic symbols and paths, dark brown on parchment, labels in IM Fell English.
- **Sci-fi:** stations, planets, starports, asteroid fields, jump gates and derelicts, joined by
  lanes and jumps; pale blue on a starfield, labels in Orbitron.
- **Terminal:** the sci-fi symbols and lines in phosphor green on a dark screen with faint
  scanlines, labels in VT323, the raster font of a late-70s computer terminal: a ship's computer
  showing the way through a station or a star system.

A map with no theme offers the fantasy symbols and paths.

## Grimwild mode and the key

A Grimwild map page carries a small key saying what the symbols and lines mean. Turn on **Grimwild
mode** in Configure Settings (Point Crawl and Zone Maps, a world setting) and every player always sees
that key, the **Key**, in a small window as soon as a scene is on their screen. They can drag it
anywhere, and their browser remembers where, but they cannot close it, and Escape leaves it alone.
Turn the setting off and it closes for them.

The key's words follow the scene's **Map kind**, in the scene settings. A **Region map**, the default,
names settlement, site and danger, each with its minor and major symbol, then curiosity, barrier and
area, the rough, minor and major paths, the pass, and the waypoint, a day's ride. A **Site map** names
structure, nature and hazard instead, and an elevation change in place of the waypoint. Another theme
lists its own symbols one by one, with its own lines. While the mode is on, the line tool and the
right-click menu offer the book's paths, rough, minor and major, and the barrier; the dotted path is
left out, as it is out of the key.

You, and a player picked to draw, open and close the key for yourselves with the **Key** button in the
tools column, or in the palette; your browser remembers it. The key, its symbols and their meanings
follow Grimwild: see [Credits and licences](#credits-and-licences).

## Other settings

Access other scene specific settings using the settings layer control button.

- Change the icon scale from 100% to 200% to represent lower or higher levels of scale detail
- Pick the content color, any color, for contrast with the scene background (objects can also have
  their own: see [Colors](#colors)). Selected objects show
  in Foundry's selection color, or in the content color's opposite when the two are close
- Choose the label font: Alegreya (the default), IM Fell English, Orbitron or VT323. A label or a
  zone can have another (see [Fonts for labels and zones](#fonts-for-labels-and-zones))
- Turn on the halo: an outline behind symbols, waypoints and labels that sets them apart from an
  image or a busy scene background under the map. It is the content color's opposite (white for a
  dark map) until you pick another color beside the switch. A symbol's halo also fills its gaps
- Pick the **Map kind**, Region or Site: the words of the key (see
  [Grimwild mode and the key](#grimwild-mode-and-the-key))

### Floating tool palette

If the tools column on Foundry's left bar is in your way, turn on **Floating tool palette** in
Configure Settings (Point Crawl and Zone Maps, for this browser). While the Point Crawl and Zone Maps layer is active, its tools,
toggles and buttons then sit in a small window you can drag anywhere, and the left bar's tools column
is hidden; the Point Crawl and Zone Maps button itself stays on the left bar, since Foundry switches to the layer
through it. The palette remembers where you put it. Close it to put the tools back on the left bar.

In the palette, **Layers** opens the layers under the tools, in the same window, instead of a window
of their own; click it again to put them away. The palette remembers whether they were open.

## Travel routes

Waypoints mark days of travel. With the select tool, select two symbols or waypoints (shift-click
the second): the route between them along linked lines that passes the fewest waypoints is
highlighted in the selection color, with its count ("3 waypoints"). Of routes with as many
waypoints, the shorter is shown. Lines join where their ends are linked: to a symbol, to a waypoint,
or to a point along another line, which then branches there. Two symbols with no linked lines
between them say "No route".

The route shows only on your screen, while the Point Crawl and Zone Maps tools are active, and follows the map as you
edit it. It is never saved. For a Gamemaster hidden objects count; a player's route runs along revealed
objects only.

## Exporting

The **Export map** button in the Point Crawl and Zone Maps controls (Gamemasters only) saves the map as a picture or a
PDF, for printing, a handout or a forum post:

- **Area:** the whole scene, or **Select an area** and drag a rectangle on the map (Escape cancels).
- **Format:** PNG, WebP, or PDF. A PDF goes through your browser's print dialog: choose **Save as
  PDF** and the paper size there. Allow pop-ups for the site if the print window doesn't open.
- **Size:** 1×, 2× or 4× the scene's pixels. Use 2× or 4× for print; symbols and labels are drawn
  sharp at that size. The window shows the image's size, and greys out a size bigger than your
  graphics card can draw.
- **Background:** transparent, white, or the scene's background picture. A theme's background
  (parchment, starfield, terminal screen) is part of the map, so it is always in the picture.
- **Include hidden objects:** off by default, so the picture can go to players. Layers you hide in
  the Layers window are left out too: hide the labels to export a map without names.

The picture is drawn afresh, without the selection or a travel route.

## Scripting

Macros and other modules reach the map through `game.modules.get("point-crawl-and-zone-maps").api`. Editing needs a
user who may update the scene (a Gamemaster); players you let draw edit with the tools, not the API.
Anything the module cannot draw is refused before anything is saved.

```js
const api = game.modules.get("point-crawl-and-zone-maps").api;
// Two settlements, a road between them, a name and a waypoint halfway.
const [town, keep] = await api.add([
  api.symbol({ x: 600, y: 900, symbol: "major-settlement" }),
  api.symbol({ x: 1400, y: 900, symbol: "minor-site", size: 2 })
]);
const [road] = await api.add(api.line({ from: town, to: keep, style: "minor" }));
await api.add([api.label({ text: "Greyhaven", on: town }), api.waypoint({ line: road, t: 0.5 })]);
// Move the town (the road and the name follow), hide the keep, then take the hiding back.
await api.update({ id: town, point: { point: [600, 500] } });
await api.hide(keep);
await api.undo();
```

- **Reading:** `objects()` and `get(id)` return copies of the saved objects. `route(from, to)`
  finds the travel route between two symbols or waypoints by id: `{ waypoints, lines, length }`,
  the ids of the waypoints passed and of the lines travelled, in order, and its length in pixels, or
  null when no lines join them.
- **Exporting:** `exportImage({ rect, scale, background, hidden, type })` resolves to an image Blob
  of the viewed scene's map: `rect` `{ x, y, width, height }` (the scene by default), `scale` 1, 2
  or 4, `background` `"transparent"`, `"white"` or `"scene"`, `hidden` true to include hidden
  objects (a Gamemaster only), `type` `"image/png"` or `"image/webp"`.
- **Editing:** `add(data)`, `update({ id, ...changes })`, `delete(ids)`, `hide(ids)`, `reveal(ids)` and
  `undo()` and `redo()`. On the scene being viewed, an edit is drawn at once and joins your undo record, so
  Ctrl+Z takes it back, even if the macro ran while another layer was active. If you are dragging
  on the map when it runs, it waits until you let go. `undo()` and `redo()` act as Ctrl+Z and
  Ctrl+Y do: a drag under way is cancelled first.
- **Other scenes:** pass `{ scene }` (a scene or its id) to read or edit a scene that is not being
  viewed. Its map is saved directly, with no undo.
- **Building:** `symbol`, `waypoint`, `line`, `label`, `area`, `zone` and `image` make the data `add` takes.
  A line's `from` and `to`, a label's `on` and a waypoint's `line` take an object's id and link to
  it, so they follow it as it moves. Symbols are `CONFIG.pczm.symbols` keys, line styles
  `CONFIG.pczm.lineStyles` keys and patterns `CONFIG.pczm.patterns` keys. Every builder takes an
  `opacity` from 0.05 to 1, in steps of 0.05: full when left out, and an area's fill (its pattern's
  own when left out). An area also takes `over: true` to be drawn over the lines. `zone` takes what `area`
  takes, plus `name`, `tags` (a list), `link` and `namePoint` (`[x, y]`, where the name goes; the
  middle when left out). `area` still builds areas, though the tool is gone. Both take `ellipse:
  { x, y, rx, ry }` in place of `points`: the ellipse with that middle and those radii (`ry` left
  out: a circle); `update` with other `points` makes it a polygon. `label` and `zone` take a `font`, a
  name in `CONFIG.pczm.labelFonts` (the scene's label font when left out). A label's `size` and a
  zone's `nameSize` go from 0.5 to 12. Each builder takes an `id`: letters and digits,
  not only digits (a new one is made when it is left out, or the map has it already).
- **On the grid:** `gridArea` and `gridZone` take what `area` and `zone` take, with `cells` in place
  of points: a list of `[i, j]` grid offsets (row, column), or `points` turned into the cells they
  fall in. `outline: "cells"` outlines every cell. They use the scene's grid and refuse a gridless
  scene. A `line` with `via` is a smooth curve, or straight from corner to corner with
  `smooth: false`.
- **Zone tags:** `addTag(id, tag)` and `removeTag(id, tag)` resolve to whether the zone changed;
  tags are trimmed and cut to 40 characters, and blanks and repeats (in any case) are ignored.
- **Errors:** data the module cannot draw (an unknown type, a symbol with no point, tags that are
  not a list, a sort that is not a number, an id that is not letters and digits) is refused with an
  error, and nothing is saved.
- **Hooks:** `pczmReady` (layer, scene) when a scene's map has been drawn, and
  `pczmObjectsChanged` (scene, { changed, deleted, settings, userId }) whenever a map is saved,
  by the API, by the tools, or by another user.

Other packages can add symbols, waypoints, line styles, patterns, themes and colors to
`CONFIG.pczm`. Do it in a `setup` hook: the module makes `CONFIG.pczm` during `init`, and loads
the art when the canvas is first drawn.

## Credits and licences

### Fonts

The label fonts ship with the module, each under the SIL Open Font License 1.1, with its licence
beside it in the module's `assets/fonts` folder:

- **Alegreya**, copyright 2011 The Alegreya Project Authors
  (https://github.com/huertatipografica/Alegreya), compressed to WOFF2 from the Google Fonts release.
- **IM Fell English**, copyright 2010 Igino Marini (www.iginomarini.com), the Google Fonts files
  unmodified.
- **Orbitron**, copyright 2018 The Orbitron Project Authors
  (https://github.com/theleagueof/orbitron), the Google Fonts file unmodified.
- **VT323**, copyright 2011 The VT323 Project Authors (Peter Hull), the Google Fonts file
  unmodified. It has one weight: bold and italic labels in it are drawn by the browser.

### Theme art

The sci-fi symbols are icons made by Lorc and Delapouite, available on https://game-icons.net,
under the Creative Commons Attribution 3.0 licence (https://creativecommons.org/licenses/by/3.0/).
Some are changed; the [icon credits](https://github.com/domfortunato/point-crawl-and-zone-maps-foundryvtt/blob/main/assets/themes/scifi/CREDITS.md) list each icon, its author and the changes.
The starfield and the parchment were written for this module.

### Grimwild

The map key, its symbols and their meanings follow Grimwild by J. D. Maxwell (Oddity Press), under the
Creative Commons Attribution 4.0 licence (https://creativecommons.org/licenses/by/4.0/), as presented in
Grimwild: Community Edition by the Grimwild Community Project, whose text is in the public domain under
CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). This module is not endorsed by or
affiliated with either.

### Licence

MIT licensed: see the [licence](https://github.com/domfortunato/point-crawl-and-zone-maps-foundryvtt/blob/main/LICENSE).
