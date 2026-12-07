# Changelog

Release notes for Point Crawl and Zone Maps. `npm run release X.Y.Z` reads the `## X.Y.Z` section
below and publishes it as the release's notes, so write it before releasing.

## Unreleased

- **Players drawing.** A new setting, Players who may draw, lets the players you pick use the map
  tools while a Gamemaster is online. They draw revealed objects and can change what players can
  see; hidden objects, hiding, export and the scene settings stay the Gamemaster's.
- **Grid mode.** On a scene with a square or hex grid, the zone and area tools paint cells: drag to
  paint, Alt or the Eraser to erase, outlined around every cell or only along the border. Grid zones
  and areas move by whole cells, and a menu choice fits them to a changed grid. The line tool draws
  along the grid's edges, corner to corner. The scripting API adds `gridArea` and `gridZone`.
- **Straight lines with corners.** `api.line` with `via` and `smooth: false` draws a straight line
  through its corners. Builds before this one draw such a line right but snap and link only to its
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
