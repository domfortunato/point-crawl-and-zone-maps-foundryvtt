# Changelog

Release notes for Point Crawl and Zone Maps. `npm run release X.Y.Z` reads the `## X.Y.Z` section
below and publishes it as the release's notes, so write it before releasing.

## Unreleased

- **A package of its own**, with its own package id. It does not read maps drawn with Line Map, and
  can be installed beside it.
- **Point crawls**, as before: lines (straight or freehand), symbols, waypoints, areas, labels and
  images; snapping and linking; hiding and revealing; themes (fantasy, sci-fi, terminal), a halo
  and per-object colours and sizes; document links and hover tooltips; travel routes; undo, redo,
  copy and paste; a Layers window, a floating tool palette, export to PNG, WebP or PDF, and a
  scripting API.
- **Zone maps.** A new **Zone** tool (Z) draws named zones, each with up to 12 short tags. The name
  sits at the point furthest from the zone's edges, so it stays inside odd shapes, with the tags
  under it. The right-click menu renames a zone and adds or removes tags during play, one undo step
  each, and players see the change at once. Zones hide and reveal like other objects, can link a
  document, and show their name and tags on hover. They have their own row in the Layers window,
  are drawn in exports, and the scripting API gains `zone()`, `addTag()` and `removeTag()`.
