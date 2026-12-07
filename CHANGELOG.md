# Changelog

Release notes for Point Crawl and Zone Maps. `npm run release X.Y.Z` reads the `## X.Y.Z` section
below and publishes it as the release's notes, so write it before releasing.

## Unreleased

- **Opacity.** Symbols, waypoints, lines, labels and images have an Opacity slider in the right-click
  menu, from 5% to 100%, and the API's builders take `opacity`. A line is faded as a whole, a faint
  symbol lets the lines under it show, and a hidden object is never drawn fainter than 10% for the
  Gamemaster. Builds before this one draw such objects fully, and keep their opacity when they edit
  the map.
- **Area opacity.** A fill fainter than its pattern's own now fades the area's outline in proportion,
  and a zone's name and tags with it. Areas at their pattern's own opacity, or fuller, look as before.
- **Dragging.**
  - A drag cut short, by letting go off the canvas or by changing tool, no longer stops the arrow
    keys from nudging.
  - A drag begun just after a click is no longer taken for a double click, which left the move
    unsaved.
  - Leaving the layer in the middle of a drag puts the objects back where they were saved, and
    shows what other Gamemasters saved during the drag.
  - Undo, redo, delete, cut, paste and the hotkeys (R, H, D, B, I, ] and [) in the middle of a drag
    cancel the drag first, and an edit from a macro waits until the drag is dropped. Before, the
    half-way positions were saved and the drop was lost. A hotkey the tool does nothing with leaves
    the drag alone.
  - A box selection begun while a move is still saving no longer moves the moved objects again.
  - After a drag cut short, the line tool no longer draws a line on to the pointer that was never
    made, and the adjust tool shows every point's handle again.
- **Undo.** A nudge with the arrow keys is always its own undo step. A scene settings save no
  longer swallows it, and an edit made right after it no longer joins it.
- **Area and zone tools.** Clicking an area's edge just after first picking the tool no longer
  throws an error and starts a drag nobody asked for.
- **Double-clicks.** A double-click made soon after a click elsewhere is no longer missed.
- **Export.**
  - Hovering or clicking a symbol while an export waits for symbol art no longer throws errors.
  - An export on the scene's background no longer loses its lines and labels when the map is
    redrawn while the background loads.
  - Picking the export area works when another layer is active.
- **Saves.**
  - A save of yours that the server answers after the map was redrawn now shows.
  - When a Scene update removes a map's objects whole, every canvas lets them go, and
    `pczmObjectsChanged` names them.
- **Straight rough lines.** The tools link to the line from its drawn waves as well as from its
  centre line. Waypoints and labels linked to it sit on the drawn wave, as line ends do; on maps
  made before, they move onto it, up to 6 px at size 1.
- **Labels.** A label dragged onto a line sits as far from it as one written there. B and I change
  every selected label, as one undo step.
- **Keys.** Holding down a tool key or a hotkey no longer passes its repeats on to core and other
  modules.
- A failed new look, paste, Duplicate, undo, redo or custom color is reported in the console instead
  of as an unhandled error.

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
