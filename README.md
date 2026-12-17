# Point Crawl and Zone Maps for Foundry VTT

Draw the maps your adventures travel across right on a Foundry scene, with or without a battle grid:

- **Point crawls:** towns, sites and dangers as symbols, joined by roads, rivers and routes, with a
  waypoint for each day of travel. Move a town and its roads follow.
- **Zone maps:** a handful of loosely drawn, named zones, each with a few short tags ("slippery",
  "on fire", "dark") that change as play goes.

The map is a layer of its own on the scene, drawn with a small set of tools, and players see each
change as you make it. Hide what the party has not found yet, and reveal it when they get there.

## What it does

- **Six kinds of object:** lines (straight, or freehand curves), symbols, waypoints, zones with
  fill patterns (named places of a zone map, or plain regions; drawn as rectangles, polygons,
  ellipses or circles), labels and images, each with its own hotkey.
- **Snapping and links:** lines snap to symbols, waypoints and other lines and stay attached, so
  you can rearrange the map without redrawing it.
- **Hiding and revealing:** hide objects from players and reveal them in play with one key, or
  draw new objects hidden.
- **Players drawing:** pick the players who may draw on the map too. They change only what players
  can see, while a Gamemaster is online.
- **Zones in play:** add and remove a zone's tags from its right-click menu during play, and put its
  name wherever it reads best.
- **Grid mode:** on a square or hex grid, paint zones cell by cell, outlined around every
  cell or only along their border, and draw lines along the grid's edges.
- **Document links:** link a symbol, waypoint, label or zone to a journal page, scene or actor.
  Hovering it shows the name, as Foundry's map notes do, and a double-click opens it.
- **Travel routes:** select two places and the route between them is highlighted, with the number
  of waypoints, or days, it passes.
- **Styling:** color, size and opacity for each object, a font for each label and zone, a look that
  can be changed in place, and a halo that sets the map apart from a busy background.
- **Themes:** fantasy (brown on parchment), sci-fi (stations, planets and jump lanes on a
  starfield) and terminal (phosphor green on a dark screen), each with its own symbols, lines and
  label font.
- **Editing comforts:** undo and redo, copy and paste between scenes, stacking order, a Layers
  window to hide or lock whole kinds of object while you work, and a floating tool palette that can
  hold the layers too.
- **Export:** save the map, or part of it, as PNG, WebP or PDF at up to 4× the scene's size, with or
  without the hidden objects.
- **Scripting:** macros and other modules can read and edit the map through an API, and add their
  own symbols, lines, patterns and themes.

## Installing

Point Crawl and Zone Maps requires Foundry VTT 14 and works with any game system. Install it in
Foundry's **Install Module** window from this manifest URL:

    https://github.com/domfortunato/point-crawl-and-zone-maps-foundryvtt/releases/latest/download/module.json

Then turn it on in your world's **Manage Modules**. It can be installed beside Line Map; neither
reads the other's maps.

## Where to learn the tools

Everything is explained inside Foundry, where you draw:

- **The Guide:** the question-mark button at the end of the map tools opens the guide, with a
  search: getting started, every tool, key and setting, and the scripting API. **Configure
  Settings** opens it too: **Open the guide**, under Point Crawl and Zone Maps. You can also
  [read the guide here](guide/en.md) before installing.
- **Tooltips:** hover over any tool to see its key and its main actions, and over any toggle or button to
  see what it does.
- **The right-click menu:** right-click an object, with any of the tools, for everything you can
  change about it.
- **Keys:** **Configure Controls** lists every key the tools use, and lets you change them.

To begin, open a scene, click the map tools button (a route) in the scene controls, and read the
Guide's *Getting started*.

## More

[CHANGELOG.md](CHANGELOG.md) lists what each release changed, and [ROADMAP.md](ROADMAP.md) what is
planned next. Report bugs and ideas in the
[issue tracker](https://github.com/domfortunato/point-crawl-and-zone-maps-foundryvtt/issues).

## Credits and licence

- The sci-fi symbols are icons by Lorc and Delapouite from [game-icons.net](https://game-icons.net),
  under the [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/) licence.
  Some are changed: [the icon credits](assets/themes/scifi/CREDITS.md) list each icon, its author
  and the changes.
- The label fonts (Alegreya, IM Fell English, Orbitron and VT323) are under the SIL Open Font
  License 1.1, with their licences in `assets/fonts/`.
- Point Crawl and Zone Maps is MIT licensed: see [LICENSE](LICENSE).
