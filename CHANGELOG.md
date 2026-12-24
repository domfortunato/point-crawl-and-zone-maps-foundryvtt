# Changelog

Release notes for Point Crawl and Zone Maps. `npm run release X.Y.Z` reads the `## X.Y.Z` section
below and publishes it as the release's notes, so write it before releasing.

## Unreleased

- **The guide names the book.** Where the guide speaks of the book, it now says the Grimwild
  Community Edition Book.

## 1.6.0

- **The map key.** A small window naming the symbols and lines as the top of a Grimwild map page
  does. The new world setting **Always display key for players** keeps it on every player's screen,
  where they can move it but not close it. Its words follow the new **Map kind** in the scene
  settings, Region or Site, and the scene's theme. The Key button in the tools column opens it for
  you. The key follows Grimwild by J. D. Maxwell (CC BY 4.0) and the Grimwild Community Edition
  (CC0 1.0): see the licence file.
- **No more dotted path.** The line tool offers the book's paths, rough, minor and major, and the
  barrier; the sci-fi themes their lanes and jumps. Dotted lines already on a map are still drawn
  and can still be edited.
- **Settlement maps.** The line tool has a **Corners** toggle: click each corner, click the first again
  to close the line (a closed barrier is a town wall, with no end ticks), double-click or Enter to
  finish, Escape to drop it. A zone's corners now snap onto lines and onto other zones' corners and
  edges, placed or dragged, so the districts inside the wall share their borders exactly; and the new
  pattern **Outline only** draws a zone with no fill. A line's end, a symbol or a label placed on a
  zone's edge links to it. To fill a walled town, right-click its wall (one closed line, or several
  joined end to end) and pick **Make a zone of it**: you get a zone with the wall's corners, ready for
  a fill and a name. The guide has a step-by-step under Settlement maps.
- **Arrowheads on lines.** Right-click a line, or several, and the new Arrowheads row puts one at
  the start, the end, both ends or neither. It is drawn in the line's colour and grows
  with its thickness; at an end attached to a symbol the tip stops at the symbol's edge, and a barrier
  loses its tick there. The API builds a line with `arrows: "start" | "end" | "both"`.
- **Elevation changes are arrowheads.** The two elevation waypoints are drawn as a filled arrowhead
  pointing along the line, in place of the wedge. Their keys, labels and D to flip them are as they were.
- **One word: zone.** The size and opacity sliders in a zone's menu say zone, as the tool does, and
  the shapes drawn with the old Area tool join the Zones row in the Layers window. The Grimwild key's
  area row reads area/zone, the book's word beside the tool's.
- **The right-click menu stays open on the way to a button.** It used to close when the pointer
  crossed the gap between the circle and the row of buttons above it. Now it closes once the pointer
  moves away from it.
- **Add and take away points with the adjust tool.** Double-click a line, or a zone's edge, to add a
  point there, ready to drag. Double-click a line's corner or end, or a zone's corner, or click it
  and press Delete, to take it away; a line keeps its two ends and a zone three corners, and a closed
  line stays closed. Where zones share a corner or an edge, all of them change. Until now a line kept
  the corners it was drawn with.
- **Name a zone you dragged over.** Dragging over a zone selects what is inside it too, and the menu
  then had no name field. It has one now, for the zone, as long as only one zone is selected.
- **Fixed:** Escape with the cursor in the right-click menu's name or tag field closes the menu;
  Escape while an export area is being picked cancels the pick and brings the Export window back,
  instead of closing it; a zone's name left by clicking into the tag field no longer pulls the cursor
  back into the name field; a saved object this build cannot read is kept as it is, where it
  stopped the whole scene from drawing; and a waypoint, label or line end on a rough path with
  corners or curves sits on its waves, as on a straight one, and a click on a crest links to it.
- **Needs Foundry 14.368 or later**, the oldest build it is tested on. Earlier 14 builds no longer
  offer to install it.

## 1.5.0

- **No box when you draw a zone.** A new zone goes straight on the map, unnamed. Right-click it, with
  any tool, to give it a name, tags, a font and a size. Every new zone starts with the map's font at
  the usual size.
- **Grid areas can be painted again.** The zone tool, with Grid on, paints into and erases grid areas
  made in 1.2.0, as the guide says.
- **Small fixes.** In the zone tool, Delete takes an ellipse also after a click on one of its handles,
  and a solid grid zone's name stays readable while you drag the zone.

## 1.4.0

- **Right-click in every tool.** Right-click an object with any tool picked and its menu opens, with no
  trip to the select tool first. Delete and the arrow keys then act on it in every tool too. In the
  select tool, right-clicking an object that is not selected now switches to it.
- **Fonts and bigger text.** Each label and zone can have a font of its own, and a label can be twelve
  times its usual size (it stopped at four). A zone's name and tags have their own size slider.
- **The look in the text box.** The box you write a label in has its font, size, bold and italic, and the
  next label starts with the same look. The box for a zone's name has font and size.
- **Tips where you need them.** Hovering a tool shows a card with its key and its main actions, also in
  the floating palette, and the right-click menu names the keys that do the same. The link toggle is now
  called Keep links, and its card says what on and off do.
- **Solid zones keep their names.** On a strong solid fill a zone's name and tags turn white, or black on
  a light color. They were drawn in the fill's own color and vanished.
- **A paused game.** While the game is paused, players who may draw can select and look, and change
  nothing, as on Foundry's own layers.
- **Scripting:** `label()`, `zone()` and `gridZone()` take `font`, and zones take `nameSize`. An
  ellipse given other points becomes a polygon.
- **Fixes:** the adjust tool's handles follow what the right-click menu changes; a symbol or corner close
  to a zone's name can be dragged again; the right-click menu stays on the screen; very large labels no
  longer outgrow what some graphics cards can hold.
- Builds before this one draw all text in the map's font, and labels at most four times as big. Your
  choices stay saved and show again in this build, except that a larger label changed there is saved at
  four times.

## 1.3.0

- **A zone's name where you want it.** The adjust tool puts a handle on a zone's name: drag it to
  place the name and its tags. They then move with the zone, and the right-click menu puts the name
  back in the middle. The scripting API takes `namePoint`.
- **The Area tool is gone.** A zone does everything it did: leave the name empty for a lake, a forest
  or any other region. Areas already drawn stay on the map and are edited as before, and the
  scripting API's `area()` and `gridArea()` still work.
- **Ellipses and circles.** The zone tool's Ellipse button draws an ellipse in the box you drag, Shift
  a circle. Its four handles resize it, and it stays an ellipse when moved, grown or copied. The
  scripting API's `zone()` and `area()` take `ellipse`.
- **Layers in the palette.** With the floating tool palette on, Layers opens the layers under its
  tools, in the same window, and a second click puts them away.
- Builds before this one draw a placed name in the middle and an ellipse as a shape with many corners.
  Both stay saved, so the name of a zone moved there shows at its old place in this build, until the
  right-click menu puts it back in the middle.

## 1.2.0

- **Players drawing.** A new setting, Players who may draw, lets the players you pick use the map
  tools while a Gamemaster is online. They draw revealed objects and can change what players can
  see; hidden objects, hiding, export and the scene settings stay the Gamemaster's.
- **Grid mode.** On a scene with a square or hex grid, the zone and area tools paint cells: drag to
  paint, Alt or the Eraser to erase, outlined around every cell or only along the border. Grid zones
  and areas move by whole cells, and a menu choice fits them to a changed grid. The line tool draws
  along the grid's edges, corner to corner. The scripting API adds `gridArea` and `gridZone`.
- **Straight lines with corners.** `api.line` with `via` and `smooth: false` draws a straight line
  through its corners. Builds before 1.2.0 draw such a line right but snap and link only to its
  first segment, and keep grid zones and areas without drawing them.

## 1.1.0

- **Opacity.** Symbols, waypoints, lines, labels and images have an Opacity slider in the right-click
  menu, and the scripting API takes `opacity`. A faint area fill now fades the area's outline too,
  and a zone's name and tags.
- **A guide in the game.** A Guide button at the end of the map tools, and in Configure Settings,
  opens the full guide to every tool, key and setting, with a search.
- **Fixes** to dragging, undo, saving, scripting, the right-click menu and export, where symbols are
  now sharp at 2× and 4×. A player who logs in on a Gamemaster's browser sees the whole map.
- Builds before 1.1.0 draw faded objects at full opacity.

## 1.0.0

- **A package of its own**, with its own package id. It does not read maps drawn with Line Map, and
  can be installed beside it.
- **Point crawls**, as before: lines (straight or freehand), symbols, waypoints, areas, labels and
  images; snapping and linking; hiding and revealing; themes (fantasy, sci-fi, terminal), a halo
  and per-object colors and sizes; document links and hover tooltips; travel routes; undo, redo,
  copy and paste; a Layers window, a floating tool palette, export to PNG, WebP or PDF, and a
  scripting API.
- **Zone maps.** A new **Zone** tool (Z) draws named zones, each with up to 12 short tags. The name
  sits at the point furthest from the zone's edges, so it stays inside odd shapes, with the tags
  under it. The right-click menu renames a zone and adds or removes tags during play, one undo step
  each, and players see the change at once. Zones hide and reveal like other objects, can link a
  document, and show their name and tags on hover. They have their own row in the Layers window,
  are drawn in exports, and the scripting API gains `zone()`, `addTag()` and `removeTag()`.
