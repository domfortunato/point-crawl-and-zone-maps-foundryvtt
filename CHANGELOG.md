# Changelog

Release notes for Point Crawl and Zone Maps. `npm run release X.Y.Z` reads the `## X.Y.Z` section
below and publishes it as the release's notes, so write it before releasing.

## Unreleased

- **Right-click in every tool.** A right-click on an object opens its menu with any tool picked, with no
  trip to the select tool first. In the select tool, a right-click on an object that is not selected
  now switches to it.
- **The look in the text box.** The box a label is written in has its font, size, bold and italic, and
  the next label starts with the same look; a line under them says that right-clicking the text has more.
  The box for a zone's name has font and size.
- **Tips where you need them.** Hovering a tool shows a card with its key and its main actions, also in the
  floating palette. The box for a zone's name says what a right-click on the zone offers, and the
  right-click menu's tooltips name the keys that do the same. The link toggle is now called Keep links,
  and its card says what on and off do.
- **A font for each label and zone.** Pick one from the list in the text box or in the right-click menu.
  What has none of its own still follows the map's label font. The scripting API's `label()`, `zone()` and
  `gridZone()` take `font`.
- **Bigger text.** A label can be twelve times its usual size (it stopped at four), and a zone's name
  has its own size slider, with the tags growing with it. The scripting API's zones take `nameSize`.
- Long labels at large sizes, and exports of them at four times, no longer make a picture larger than
  some graphics cards can hold.
- A solid zone's name and tags stay readable at any opacity: on a strong fill they turn white, or black
  on a light color. They were drawn in the fill's own color and vanished.
- The right-click menu, opened low on the screen, moves up so that all of it can be reached.
- **Delete and the arrow keys work in every tool,** on what a right-click selected. In the zone tool, a
  corner you picked goes first.
- **A paused game.** While the game is paused, players who may draw can select and look, and change
  nothing, as on Foundry's own layers.
- **Fixes:** the adjust tool's handles follow what the right-click menu changes, and an ellipse's ring
  stays on the ellipse while you drag it; a symbol or corner close to a zone's name can be dragged again;
  an ellipse given other points by a script, or a moved corner by an older build, is edited as a polygon.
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
