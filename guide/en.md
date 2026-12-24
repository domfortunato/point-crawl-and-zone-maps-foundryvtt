# Point Crawl and Zone Maps

This guide explains how to draw and run maps with Point Crawl and Zone Maps. Pick a section from the
list, or search the page.

There is help inside Foundry as well:

- **Tooltips.** Hover over any tool, toggle or button in the tools column, or in the floating
  palette, to see what it does. The drawing tools show a card with their key and their main actions.
  Foundry's **Show Toolclips** setting turns the cards off.
- **The right-click menu.** Right-click an object, with any tool, to change its size, font, opacity,
  color, look, links and more. See [The right-click menu](#the-right-click-menu).
- **Keys.** Every key the tools use is listed under [Keys](#keys). Most of them can be changed in
  Configure Controls.

## Getting started

1. Open the map tools with the **Point Crawl and Zone Maps** button (the route icon) in the left
   bar.
2. Pick the **Symbol** tool (S) and click to place a town or a site. The bar along the top of the
   screen has the other symbols.
3. Pick the **Line** tool (L) and drag from one symbol to another. The line links to both, so it
   follows them when they move. Drop a **Waypoint** (W) on the line for each day of travel.
4. Pick the **Text** tool (T) and click a symbol or a line to name it. The box you type in also sets
   the label's font and size.
5. Use the **Select** tool (V) to move things around. Right-click anything, with any tool, to change
   it.
6. Press **H** to hide what the players have not found yet, and **R** to reveal it when they do.

For a zone map, pick the **Zone** tool (Z) instead and drag a box for each place. Right-click a
zone to name it, and to give it tags during play. See [Zone/Area Maps](#zonearea-maps).

**Ctrl+Z** takes back your last edit. The **Scene settings** button (the cog) sets the theme, the
map's color and its label font.

## Drawings

You can draw six kinds of object:

- **Lines (L):** paths, rivers and other routes, in several styles.
- **Symbols (S):** towns, sites, dangers, curiosities and other points of interest.
- **Waypoints (W):** symbols that sit on a line, for days of travel, portals and elevation changes.
- **Text (T):** labels.
- **Images (G):** pictures drawn inside the map, under its lines, symbols and labels.
- **Zones (Z):** shapes filled with a pattern; Grimwild calls them areas. Named, they are the places
  of a zone map, each with a few short tags (see [Zone/Area Maps](#zonearea-maps)). Unnamed, they are lakes,
  forests and other regions (see [Shapes and patterns](#shapes-and-patterns)).

## The right-click menu

Right-click an object to change it. This works with every tool, so you never have to go back to the
select tool first, and the tool you were using stays picked.

- **One object:** right-click it. It becomes the selection and its menu opens. Where objects
  overlap, you get the one a left click would select.
- **Several objects:** select them with the select tool (V), holding Shift or dragging a box around
  them. Then right-click one of them, or an empty spot on the map. The menu changes all of them at
  once.
- **A picture under the map:** right-clicking it keeps whatever is selected. With nothing selected,
  it opens the picture's own menu.
- The menu closes when the pointer moves away from it, and when you press Escape, click the map or
  change tool. Each change is a single undo step.
- There is no menu while you are drawing a zone corner by corner. Dragging with the right button
  pans the map, as everywhere in Foundry.

## Zone/Area Maps

**A zone and an area are the same thing. Grimwild calls them areas; this module calls them zones.
What the Zone tool draws is what the Grimwild Community Edition Book means by an area, and the map
key lists it as area/zone.**

A zone map is a handful of named places drawn roughly, with no grid and no lines between them. Zones
that touch are next to each other, and a token can stand anywhere inside one. Each zone carries a
few short tags that say what it is like right now ("slippery", "on fire", "dark"), and you change
the tags as play goes on.

- **Drawing:** pick the **Zone** tool (Z) and drag a box, or click corner by corner and press Enter
  (see [Shapes and patterns](#shapes-and-patterns)). A new zone gets a light wash. You can give it
  any pattern, color and opacity.
- **Name and tags:** a new zone has neither, which is all a lake or a forest needs. Right-click the
  zone to give it a name, tags, a font and a size, now or later. You can stay in the zone tool while
  you do. The name is drawn inside the zone at the point furthest from its edges, so it stays inside
  even an L-shaped or narrow zone. The tags go under it, smaller, and wrap between tags, never
  inside one.
- **Placing the name:** with the adjust tool (A), drag the handle on a zone's name to put the name
  and its tags anywhere, inside the zone or beside it. They move with the zone from then on. **Put
  the name back in the middle**, in the zone's right-click menu, undoes that.
- **During play:** right-click a zone, with any tool. The menu shows its name and tags, also when
  you have dragged over the zone and what is inside it is selected too (not with two zones). Click a
  tag's × to remove it, or type in the field and press Enter to add one. Players see each change at
  once, and each is a single undo step. Clear the name to take it off the map; the zone itself
  stays. A zone holds up to 12 tags of up to 40 characters each. Blanks and repeats are ignored.
- **Hiding:** players do not see a hidden zone, its name or its tags.
- **Hovering:** on any layer, hovering over a revealed zone shows its name and tags, and the name of
  the document it links to (see [Document links](#document-links)). A double-click opens that
  document.

## Settlement maps

A settlement map is a town seen from above: a wall, the roads through it, and every district inside
the wall outlined and named. Here is how to draw one.

1. **The wall.** Pick the line tool (L), the **Barrier** style, and turn on **Corners** in the
   options bar. Click your way round the town, then click the first corner again to close the wall.
   A closed barrier has no end ticks. To fill the town, right-click the wall and pick **Make a zone
   of it**. You get a zone with the wall's corners, laid under the wall, and you give it a fill and
   a name from its own menu by right-clicking inside it. The wall itself stays as it is. This works
   just as well when the wall is several lines joined end to end: right-click any one of them. If
   other lines leave the wall's corners, select the wall's lines together first, so there is no
   doubt which ring you mean.
2. **Roads.** Still with Corners on, click from the gate to each place the road turns, and finish
   with a double-click or Enter. Or turn Corners off and drag straight roads.
3. **Districts.** With the zone tool (Z), pick **Outline only** and click corner by corner round
   each district. A corner placed near the wall, a road, or a neighbouring district's corner or edge
   snaps onto it, so the districts meet exactly. Start each district on the wall, a road or empty
   ground. If your first or second click lands on another district's edge, it selects that district
   instead.
4. **Names.** Right-click each district to name it. Give the buildings that matter a symbol. The
   Grimwild Community Edition Book writes a major building's name in capitals, and you can do the same.

## Lines corner by corner

Turn on **Corners** in the line tool's options bar. It turns Freehand and Grid off. Each click
places a corner, and the line runs straight from corner to corner. The snap marker shows where a
corner snaps to a symbol or a line. Click the first corner again, once three or more are down, to
close the line. To finish an open line, double-click (the double-click is the last corner) or press
Enter. Backspace takes back the last corner. Escape, or changing tool, drops the line. The first and
last corners link to whatever you placed them on, just as a dragged line's ends do. The corners in
between are plain points. Dragging still draws a line the way it always did.

Afterwards, with the adjust tool (A), drag a corner to move it, double-click it to take it away, or
double-click the line between two corners to add one there. That works on any line, straight, curved
or drawn corner by corner, and on its ends too: a line keeps at least its two ends, and a closed line
three corners.

## Curved lines

Turn on **Freehand** (the signature button at the end of the line tool's options bar) and drag. The
line follows your drag as a smooth curve. Its two ends snap and link like a straight line's, so a
curve between two symbols follows them when they move, and waypoints and labels snap onto the curve
itself. Every line style can be drawn curved.

## Arrowheads

Right-click a line, with any tool, and use the **Arrowheads** row under the menu to put an arrowhead
at its start, at its end, at both ends or at neither. The arrowhead is drawn in the line's color,
pointing out along the line, and grows with the line's thickness. A barrier loses its end tick where
it has an arrowhead. Where the end is attached to a symbol, the tip stops at the symbol's edge. With
several lines selected, they all change together, and one Ctrl+Z takes it back. The two elevation
waypoints are arrowheads too, one pointing each way along their line (see [Flipping
waypoints](#flipping-waypoints)).

## Grid mode

On a scene with a square or hex grid, you can draw zones and lines on the grid itself. On a gridless
scene the Grid buttons are greyed out.

- **Painting cells:** with the zone tool (Z), turn on **Grid** (the grid button in the options bar)
  and drag. Every cell the drag crosses is painted. The first stroke makes a new zone, and as long
  as it stays selected the next strokes paint into it. A click paints one cell, and a drag with
  **Shift** paints a box of cells. A click on another grid zone paints into that one
  instead. **Escape** lets go of it, so the next stroke starts a new one.
- **Erasing:** hold **Alt** while you drag or click, or turn on the **Eraser** button. Erasing the
  last cell deletes the zone.
- **Outline:** a grid zone is outlined along its outer border, or around every cell when
  **Outline** (the button beside Grid) is on. The button changes the selected one and the ones you
  paint next. The right-click menu has the same choice.
- The **Outline** and **Eraser** buttons only work with **Grid** on, and are greyed out while it is
  off. Turning Grid off turns the Eraser off.
- **Undo:** each stroke is one undo step. A zone can hold up to 10,000 cells.
- **Moving:** the select tool moves a grid zone by whole cells. Drag it, or press an arrow
  key to move it one cell. It has no corners to adjust and no size, so ] and [ do nothing to it.
- **When the scene's grid changes:** grid zones keep the grid they were painted on.
  Resizing the scene with its contents moves them along. After you change the grid's size or type, a
  notice tells you how many are still on the old grid. **Fit to the scene's grid** in their
  right-click menu puts them on the new grid, covering the same ground. One that would need more
  than 10,000 cells on the new grid is left as it is.
- **Lines on the grid:** turn on **Grid** in the line tool's options bar and drag. The line runs
  along the grid's lines from corner to corner, turning where you turn. Going back the way you came
  takes it back. Dragged from or to a symbol or a line, it links there like any line. Hold **Shift**
  at the start of the drag for an ordinary line. Grid and Freehand turn each other off.

## Snapping and object linking

With the drawing tools, most objects snap to each other and link up. Move a symbol and its lines,
waypoints and labels move with it.

A zone's corners snap too, when you place them or drag them with the zone or the adjust tool: onto
a line's ends and body, and onto another zone's corners and edges, with the same marker. They do not
link; they just land there, so the districts of a town share their borders exactly. When a corner or
an end and a body are both within reach, the corner or end wins. A line's end, a symbol or a label
placed on a zone's corner or edge does link to it, and follows the zone when you reshape it.

**Keep links** (the two-headed arrow in the tools column, hotkey N) decides what a move does to
these links, with the select and the adjust tool. It starts on, and linked objects move together: a
symbol takes its lines and labels along. Turn it off and what you move comes loose: a symbol leaves
its lines where they are, a label leaves its symbol, and a line's end leaves whatever it was linked
to.

## Hiding and revealing objects

Players see every object by default. As the Gamemaster, you can hide and reveal objects during play.
To have new objects start hidden, turn off **Created objects are revealed** in the tools column. To
hide or reveal objects, select them with the select tool (Shift-click or drag a box for several) and
use the right-click menu, or press **H** to hide and **R** to reveal.

Only a Gamemaster can hide and reveal. Players you let draw always draw revealed objects. See
[Players drawing on the map](#players-drawing-on-the-map).

## Players drawing on the map

Pick the players who may draw in Configure Settings: **Players who may draw**, under Point Crawl and
Zone Maps. While a Gamemaster is online, those players get the map button on the left bar and the
tools with it.

- **What they can do:** draw (always revealed); select, move, restyle, resize and delete what
  players can see; rename zones and change their tags; copy and paste (their copies lose any
  document link); hide or lock groups in the Layers window, for themselves; undo and redo their own
  edits.
- **While the game is paused:** they can select and look, but change nothing until it goes on.
- **What stays yours:** hiding and revealing, document links, **Created objects are revealed**, the
  scene settings, export and **Delete all objects**. The image tool is only there for players who
  may use the file browser (Foundry's **Use File Browser** permission).
- **Foundry's Query Users permission:** players need it (it is on for players by default), because
  their edits are sent to a Gamemaster's browser as a query. Take it away in Configure Permissions
  and the tools go at once; give it back and they return.
- **Hidden objects:** players cannot select, move, snap to or link to them, and their travel routes
  run along revealed lines only.
- **A Gamemaster online:** a player's edits are saved by a Gamemaster's browser, so their tools go
  when the last Gamemaster leaves and come back when one joins. Taking a player off the list takes
  the tools away at once.
- **Undo:** your Ctrl+Z does not take back a player's edit, and theirs does not take back yours.

Hiding only happens on screen. Every player's browser receives the hidden objects along with the
scene, and a player who knows how can read them in the browser's console. They cannot change them.

## Document links

A symbol, waypoint, label or zone can open a document: a journal entry or page, a scene, an actor,
or anything else with a sheet. To link one, drop the document from the sidebar onto the object while
the Point Crawl and Zone Maps tools are active. Or choose **Link document** in the object's
right-click menu and paste the document's UUID (copy it from the sheet's header). **Unlink
document** in the same menu removes the link.

On the map, linked objects work like Foundry's map notes, on any layer: hovering over one shows a
pointer and the document's name, and a double-click opens it (a journal at the linked page, a scene
by viewing it). Players only get this for revealed objects and for documents they may see, and not
while they have map notes turned off.

Hovering over a symbol, waypoint or line that has labels also shows their text, so you can still
read a crowded or zoomed-out map. Players do not see hidden labels this way.

## Labels

### Offset and orientation

A label linked to another object has two adjustment points. One is where it attaches to the object.
The other is the offset that keeps the text from lying on top of what it labels. Move either with
the adjust tool (A). A label snapped to a line turns to follow the line's direction.

To turn a label to any angle, right-click it and use the rotation slider under the size slider. The
label turns where it is. On a line, it turns from the line's direction. Double-click a slider to
reset it (rotation 0, size 1).

To detach a label from an object, turn **Keep links** off (N) and move the label with the select
tool (V). To attach a loose label to an object, use the adjust tool to snap its single handle onto
the object.

### Writing and editing text

Click with the text tool (T) to write a label. The box has the label's font, size, bold and italic
under the text, and shows the text in that font and style as you type. **Enter** puts the label on
the map; **Shift+Enter** starts a new line. The next label starts with the look you used last, until
you reload the page, so a row of place names only needs its look picked once.

Double-click a label with the select or the text tool to change its text and its look in the same
box. One Ctrl+Z takes the whole change back. To change only its font or size, right-click the label
instead. For bold and italic alone, select it with the text tool and press **B** or **I**.

## Shapes and patterns

With the zone tool (Z), draw a shape in one of three ways:

- **Corner by corner:** click on empty map for the first corner, then click for each next one. A
  preview follows the pointer, and a corner near a line or another zone snaps onto it (see [Snapping
  and object linking](#snapping-and-object-linking)). Finish with a **double-click** (the
  double-click is the last corner), **Enter**, or a click on the first corner. You need at least
  three corners. **Backspace** takes back the last corner, and **Escape** drops the shape.
- **A rectangle:** drag from one corner to the opposite one.
- **An ellipse:** turn on **Ellipse** (the circle button in the options bar) and drag. The ellipse
  fills the box you drag. Hold **Shift** for a circle. While Ellipse is on, a click does not start a
  corner-by-corner shape. Ellipse and Grid are never on together; turning one on turns the other
  off.

You can reshape a zone afterwards. With the adjust tool (A), drag a corner to move it, double-click it
to take it away, or double-click an edge to add one there; where zones share a corner or an edge, all of
them change. With the zone tool, double-click an edge to add a corner or a corner to delete it. An ellipse has four handles
instead of corners, on its right, bottom, left and top, with either tool. Drag one to move that
side. It stays an ellipse when you move, grow or copy it.

Earlier versions had an Area tool, for zones without a name or tags. What it drew is a zone like any
other: it stays on the map and is edited the same way.

Besides the hatched, dotted and wavy patterns, a zone can be **Solid**: an even wash in its
color, 35% opaque by default, for a lake, a kingdom or a blighted region. The right-click menu of a
selected zone has a **zone opacity** slider, from 5% to 100%, for any pattern: a faint hatch, or a
solid sea that hides what is under it. Double-click the slider to go back to the pattern's own
opacity. A fill fainter than its pattern's own fades the outline with it (and a zone's name and
tags), in proportion: a solid zone at 15% instead of 35% has its outline at 43%. A fuller fill
leaves the outline alone.

A zone's name and tags are drawn in the zone's color. On a solid zone at 50% or more, where that
color would disappear into the fill, they turn white, or black on a light color. A name placed
beside its zone keeps the zone's color.

**Outline only** is a pattern with no fill at all: just the outline and the name. Use it for the
districts of a settlement map (see [Settlement maps](#settlement-maps)), or for any place that
should not cover what is under it.

## Images

Pick the image tool (G) and click where the picture should go. Foundry's file picker opens, and the
picked image is placed centred on the click at its own size. Images are drawn under the map's zones,
lines, symbols and labels, in their own colors, so a hand-drawn map or a texture can sit beneath the
point crawl. A tile cannot do this, because Foundry draws tiles above the map.

- Move an image with the select tool (V), and resize it by its corners with the adjust tool (A).
  Hold **Shift** while resizing to keep its proportions.
- The right-click menu of a selected image has **Fit to scene**, which stretches the image over the
  whole scene so it can be the map's background, and **Bring forward** and **Send back** to order
  images that overlap.
- Images hide and reveal like every other object, and move with the map when the scene is resized.
- If an image's file goes missing, the rest of the map still draws, and the Gamemaster sees a
  crossed-out outline where the image was, to select and delete.

## Sizes

A symbol or waypoint can be drawn from one to four times its usual size, and a label from half to
twelve times, big enough for a region's name across the map. Right-click one, or several you
selected, and use the size slider, or press **]** and **[** to grow and shrink the selected ones
half a size at a time. You can also set a label's size in the box you write it in. A big symbol
stays sharp, lines still meet its edge, it is just as easy to link to, and the labels linked to it
move out to stay clear of it. The scene's icon scale (see [Other settings](#other-settings))
multiplies every symbol's size.

Lines, straight or freehand, take the same slider and keys to be drawn from one to four times as
thick. The whole style grows: a road's width, a trail's dashes, a river's waves, a barrier and its
end ticks. A thick line is as easy to click as it looks, and the waypoints
and labels on it stay put.

A zone's name has its own slider in the same menu, from half to twelve times its usual size. Its
tags grow with it, and the zone stays as it is. A long name that no longer fits the zone breaks
between words, and a single long word runs over the edge.

A very long label at a very large size is drawn a little softer, so its picture stays small enough
for any graphics card.

Zones have their own slider in the same menu, **Zone size**. It scales the selected ones
around their middle, from a quarter to four times as big as they were when you opened the menu, and
a double-click puts them back. **]** and **[** grow one by a quarter and shrink it back. To change a
zone's shape instead, move its corners with the adjust tool (A), or double-click its edge with the
zone tool to add or remove a corner.

## Fonts for labels and zones

Labels, and zones' names and tags, are drawn in the scene's label font (see [Other
settings](#other-settings)), and any label or zone can have another. Right-click a label or zone and
pick a font from the list in the menu. For a label, the box you write it in has the list too. The
menu stays open, so you can set the size in the same visit. With several labels or zones selected,
they all change together, and the list says **Several fonts** when they differ.

A label or zone with a font of its own keeps it when the scene's font or theme changes. **The map's
font**, first in the list, makes it follow the scene again.

## Colors

The scene's content color (see [Other settings](#other-settings)) colors the whole map, and any
line, symbol, waypoint, zone or label can have a color of its own: a brown road, a blue river, a red
border, one place name picked out. Right-click an object, or several you selected. The row of colors
at the bottom of the menu has the scene's color first (which makes the object follow the scene
again), eleven map colors, and a rainbow swatch for any other color. Several objects change
together. Objects without a color of their own follow the scene's color when it changes; colored
ones keep theirs. Duplicating, copying and changing a line's style keep the color, and selected
objects still show in the selection color. Another module can change the colors on offer in
`CONFIG.pczm.colors`.

## Opacity

Any symbol, waypoint, line, label or image can be see-through. Right-click it and use the
**Opacity** slider, from 5% to 100%. Several objects change together, and a double-click on the
slider puts them back to full. A line fades as a whole, so where its strokes cross (a barrier's
ticks) it is no darker, and a faint symbol lets the lines under it show through. Zones
keep their own slider (see [Shapes and patterns](#shapes-and-patterns)). In a mixed selection each
slider changes only its own kinds.

Duplicating, copying, changing a look and exporting keep the opacity. While an object is hidden, the
Gamemaster sees it dimmed as well, but never fainter than 10%, so a faint hidden object can still be
found.

## Changing a look

To give an object another look without redrawing it, right-click it. Under the menu is a row with a
line's styles, a symbol's kinds, a waypoint's kinds or a zone's patterns, with the current one
marked. Pick another and the object changes in place, keeping its points, its links and everything
linked to it, so a road can become a rough path and keep its waypoints and name. Several objects of
one kind change together. A selection of mixed kinds has no row. The row offers what the drawing
tools offer for the scene's theme.

## Copying and pasting

Select objects with the select tool (V) and press **Ctrl+C** to copy them, or **Ctrl+X** to cut
them. **Ctrl+V** pastes them centred on the pointer, selected and ready to move, in the same scene
or in another one. The copy lasts until you reload. The links among the copied objects come with
them (a road still runs between its two towns, with its waypoints and names), and a point that was
linked to something left behind is pinned where it was. **Duplicate** in the right-click menu copies
the selection beside itself in one step. Pasted objects keep whether they were hidden, and one undo
takes a paste back.

## Stacking and layers

The map is drawn in layers, bottom to top: images, zones, lines, then symbols, waypoints and labels.
Within a layer, a newer object is drawn over an older one. **Bring to front** and **Send to back**
in the right-click menu move the selected objects to the top or bottom of their own layer, keeping
their order among themselves: one zone over another, one road over a river where they cross. They
never take an object out of its layer.

A zone can be drawn over the lines instead, for a lake that covers a road or a fog that hides the
paths through it. Pick **Draw over lines** in a selected zone's right-click menu, and **Draw under
lines** to put it back. Symbols, waypoints and labels stay above it.

The **Layers** button in the Point Crawl and Zone Maps controls opens a window with a row per layer,
each with an eye and a lock. It is for you only, while you edit. With the floating tool palette on,
the rows open in the palette itself, under the tools, and a second click on Layers puts them away
(see [Floating tool palette](#floating-tool-palette)).

- **The eye** hides the layer from your view, say all zones while you lay roads under them.
- **The lock** keeps the layer drawn but out of reach. A click, a box or the adjust tool skips its
  objects, so you can work on roads without grabbing the zones they cross.

Every shape you draw is in the Zones row, named or not, along with any drawn with the old Area tool.

Players always see the whole map, and nothing is saved in the scene. The window remembers your
choices in this browser.

## Flipping waypoints

Some waypoints have a direction. To flip one, select it with the select tool (V) and press **D**.

## Keys

Each key only acts while the Point Crawl and Zone Maps layer is active. The letter keys, the
brackets, N, Enter and the arrows can be changed in Configure Controls. Ctrl+Z, Ctrl+Y and
Ctrl+Shift+Z are fixed, as are Foundry's own Delete, Escape and Ctrl+C, X and V. Players you let
draw have every key but R and H. Other players have none of them, so their keys work as they would
without this module.

- **V, A, L, S, W, Z, T, G:** the select, adjust, line, symbol, waypoint, zone, text and image tools
- **R and H:** reveal and hide the selected objects (select tool)
- **D:** flip the selected waypoints (select tool)
- **B and I:** bold and italic for the selected labels: off on all of them when all have it, on for
  all of them otherwise (text tool)
- **] and [:** make the selected symbols, waypoints, labels and zones bigger and smaller, and lines
  thicker and thinner (select and text tools)
- **N:** turn **Keep links** on or off (see [Snapping and object
  linking](#snapping-and-object-linking))
- **Arrow keys:** nudge the selected objects a pixel, or ten with **Shift**. Linked lines and labels
  follow, and a run of presses is one undo step. With nothing selected, they pan the canvas. A grid
  zone moves a whole cell
- **Alt and Shift with Grid on:** Alt erases cells and Shift paints a box of them (zone tool); Shift
  at the start of a drag draws an ordinary line (line tool). See [Grid mode](#grid-mode)
- **Delete or Backspace:** delete the selected objects, in any tool. In the zone tool, the corner
  you clicked goes first. In the adjust tool, the corners and line ends you clicked go. While you draw
  corner by corner, they take back the last corner (line and zone tools)
- **Enter and Escape:** finish or drop a line or a zone drawn corner by corner. With Grid on,
  Escape lets go of the grid zone being painted (zone tool)
- **Ctrl+C, Ctrl+X and Ctrl+V:** copy, cut and paste the selected objects (paste puts them at the
  pointer)
- **Ctrl+Z:** undo your own last edit, one edit at a time
- **Ctrl+Y or Ctrl+Shift+Z:** redo what you undid, until you make a new edit (leaving the layer
  forgets both)

### The warning triangles in Configure Controls

Configure Controls puts a warning triangle on every key that two actions share, even when they never
act at the same time. These keys are shared with core:

- **W, A, S and D:** moving tokens
- **R:** the ruler
- **T:** targeting
- **[ and ]:** send to back and bring to front
- **The arrow keys:** panning the canvas
- **Ctrl+Z:** core's undo

They are shared on purpose, and you can leave the triangles alone. While the Point Crawl and Zone
Maps layer is active, each key does its map job, as listed above. On every other layer it is passed
on, so A still moves a token. The arrow keys pass a press on to core even on this layer when nothing
is selected.

A game system or another module can use one of these keys too. Its key works everywhere except on
this layer, where this module's comes first. If you need both on this layer, give one of them
another key in Configure Controls.

## Themes

The scene settings offer three themes. Picking one sets the map's color, label font, halo and a
background picture covering the scene, and decides which symbols and lines the drawing tools offer.
You can still change everything a theme sets afterwards, and switching themes replaces its
background picture rather than adding another. A map keeps whatever it has drawn: symbols from one
theme still show after switching to another. Like the other scene settings, a theme is not undone
with Ctrl+Z. To go back, pick the theme you had.

- **Fantasy:** the classic symbols and paths, dark brown on parchment, labels in IM Fell English.
- **Sci-fi:** stations, planets, starports, asteroid fields, jump gates and derelicts, joined by
  lanes and jumps; pale blue on a starfield, labels in Orbitron.
- **Terminal:** the sci-fi symbols and lines in phosphor green on a dark screen with faint
  scanlines, labels in VT323, the raster font of a late-70s computer terminal. Think of a ship's
  computer showing the way through a station or a star system.

A map with no theme offers the fantasy symbols and paths.

## Grimwild and the key

The module was written with Grimwild in mind: its fantasy symbols, its paths and its map key follow
the map pages in the Grimwild Community Edition Book. It works the same with any other game.

A Grimwild map page carries a small key saying what the symbols and lines mean. Turn on **Always
display key for players** in Configure Settings (under Point Crawl and Zone Maps, a world setting)
and every player sees that key, the **Key**, in a small window as soon as a scene is on their screen. They can drag
it anywhere, and their browser remembers where, but they cannot close it, and Escape leaves it
alone. Turn the setting off and it closes for them.

The key's words follow the scene's **Map kind**, in the scene settings. A **Region map**, the
default, names settlement, site and danger, each with its minor and major symbol, then curiosity,
barrier and area/zone, the rough, minor and major paths, the pass, and the waypoint, a day's ride. A
**Site map** names structure, nature and hazard instead, and an elevation change in place of the
waypoint. Another theme lists its own symbols one by one, with its own lines. The line tool offers
the book's paths, rough, minor and major, and the barrier, with the setting on or off.

You, and any player you let draw, can open and close the key for yourselves with the **Key** button
in the tools column, or in the palette. Your browser remembers it. The key, its symbols and their
meanings follow Grimwild: see [Credits and licences](#credits-and-licences).

## Other settings

The **Scene settings** button in the tools column opens the settings for this scene.

- Set the icon scale, from 100% to 200%, to make every symbol on the map bigger at once
- Pick the content color, any color, for contrast with the scene background. Objects can also have
  their own: see [Colors](#colors). Selected objects show in Foundry's selection color, or in the
  content color's opposite when the two are close
- Choose the label font: Alegreya (the default), IM Fell English, Orbitron or VT323. A label or a
  zone can have another: see [Fonts for labels and zones](#fonts-for-labels-and-zones)
- Turn on the halo: an outline behind symbols, waypoints and labels that sets them apart from an
  image or a busy scene background under the map. It is the content color's opposite (white for a
  dark map) until you pick another color beside the switch. A symbol's halo also fills its gaps
- Pick the **Map kind**, Region or Site, for the words of the key. See [Grimwild and the
  key](#grimwild-and-the-key)

### Floating tool palette

If the tools column on Foundry's left bar is in your way, turn on **Floating tool palette** in
Configure Settings (under Point Crawl and Zone Maps, for this browser). While the Point Crawl and
Zone Maps layer is active, its tools, toggles and buttons then sit in a small window you can drag
anywhere, and the left bar's tools column is hidden. The Point Crawl and Zone Maps button itself
stays on the left bar, since Foundry switches to the layer through it. The palette remembers where
you put it. Close it to put the tools back on the left bar.

In the palette, **Layers** opens the layers under the tools, in the same window, instead of a window
of their own. Click it again to put them away. The palette remembers whether they were open.

## Travel routes

Waypoints mark days of travel. With the select tool, select two symbols or waypoints (Shift-click
the second). The route between them along linked lines that passes the fewest waypoints is
highlighted in the selection color, with its count ("3 waypoints"). Of routes with as many
waypoints, the shorter is shown. Lines join where their ends are linked: to a symbol, to a waypoint,
or to a point along another line, which then branches there. Two symbols with no linked lines
between them say "No route".

The route only shows on your screen, while the Point Crawl and Zone Maps tools are active, and
follows the map as you edit it. It is never saved. For a Gamemaster, hidden objects count; a
player's route runs along revealed objects only.

## Exporting

The **Export map** button in the Point Crawl and Zone Maps controls (Gamemasters only) saves the map
as a picture or a PDF, for printing, a handout or a forum post.

- **Area:** the whole scene, or **Select an area** and drag a rectangle on the map (Escape cancels).
- **Format:** PNG, WebP or PDF. A PDF goes through your browser's print dialog: choose **Save as
  PDF** and the paper size there. If the print window does not open, allow pop-ups for the site.
- **Size:** 1×, 2× or 4× the scene's pixels. Use 2× or 4× for print; symbols and labels are drawn
  sharp at that size. The window shows the image's size, and greys out a size bigger than your
  graphics card can draw.
- **Background:** transparent, white, or the scene's background picture. A theme's background
  (parchment, starfield, terminal screen) is part of the map, so it is always in the picture.
- **Include hidden objects:** off by default, so the picture can go to players. Layers you hide in
  the Layers window are left out too. Hide the labels to export a map without names.

The picture is drawn fresh, without the selection or a travel route.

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
- **Building:** `symbol`, `waypoint`, `line`, `label`, `area`, `zone` and `image` make the data
  `add` takes. A line's `from` and `to`, a label's `on` and a waypoint's `line` take an object's id
  and link to it, so they follow it as it moves. Symbols are `CONFIG.pczm.symbols` keys, line styles
  `CONFIG.pczm.lineStyles` keys and patterns `CONFIG.pczm.patterns` keys. Every builder takes an
  `opacity` from 0.05 to 1, in steps of 0.05: full when left out, and a zone's fill (its pattern's
  own when left out). A zone also takes `over: true` to be drawn over the lines. `zone` takes what
  `area` takes, plus `name`, `tags` (a list), `link` and `namePoint` (`[x, y]`, where the name goes;
  the middle when left out). `zone` builds what the zone tool draws; `area` builds the old Area
  tool's kind, with no name or tags, for old macros. Both take `ellipse: { x, y, rx, ry }` in place
  of `points`: the ellipse with that middle and those radii (`ry` left out: a circle); `update` with
  other `points` makes it a polygon. `label` and `zone` take a `font`, a name in
  `CONFIG.pczm.labelFonts` (the scene's label font when left out). A label's `size` and a zone's
  `nameSize` go from 0.5 to
  12. Each builder takes an `id`: letters and digits, not only digits (a new one is made when it is
  left out, or the map has it already).
- **On the grid:** `gridArea` and `gridZone` take what `area` and `zone` take, with `cells` in place
  of points: a list of `[i, j]` grid offsets (row, column), or `points` turned into the cells they
  fall in. `outline: "cells"` outlines every cell. They use the scene's grid and refuse a gridless
  scene. A `line` with `via` is a smooth curve, or straight from corner to corner with
  `smooth: false`.
- **Tags:** `addTag(id, tag)` and `removeTag(id, tag)` resolve to whether the zone changed;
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
