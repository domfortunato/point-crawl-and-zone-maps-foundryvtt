# Roadmap

What Point Crawl and Zone Maps intends to build, in order, and what it has set aside.
`CHANGELOG.md` records what is done.

## Decisions

- **Foundry VTT 14 only.** The manifest requires 14.
- **Maps live on scenes.** The tools draw on a scene's own layer. Maps in journals are a later
  direction (below).
- **Every feature starts as a probe.** A probe in `tools/dev/` states the feature's behaviour and
  fails before the feature exists. The feature is done when the probe passes on every Foundry 14
  build the probes run against, so the probe is the specification. A feature also gets a changelog
  line, and a section in the in-game guide (`guide/en.md`) when it is something a user does; the
  README only sums the features up.
- **The save format is per-object**: `flags.point-crawl-and-zone-maps.objects.<id>` and `flags.point-crawl-and-zone-maps.map`. A new field on
  an object is written as `null` when unset, never left out, because a save merges into what is
  there. A new look-affecting property goes into the object's draw key, or the cached display stays
  stale.
- **Edits go through the undo record.** A new edit path calls `registerHistory()`, `addObject` or
  `deleteObjects`, never a save of its own.
- **It does not read Line Map's maps.** It is a separate package, with no import from it.

## Next

1. **Grid mode.** Zones and areas painted cell by cell on a scene's square or hex grid, outlined
   around every cell or only along their outer border, and lines that run along the grid's edges.
   Probes `dev:grid` and `dev:gridlines`.
2. **Players drawing.** The Gamemaster picks the players who may draw on the map. Their edits go
   through a Gamemaster's client, which refuses any change to a hidden object. Probe `dev:players`.

## Later

1. **Tokens in zones.** Which zone a token stands in, a zone's occupants, and range counted in
   zones (the same zone, the next one, two away).
2. **Connections and barriers** between zones: a link that can carry a barrier or a cost, and
   routes from zone to zone.
3. **Maps in journals.** A journal page type that holds a map. Either a page that shows a scene's
   map as a picture, or drawing inside the page, which needs the tools freed from the scene canvas.

## Set aside

- **Real hiding.** A hidden object is hidden on screen only: a player's client receives it in the
  Scene's flags. Foundry 14 sends a player every store a module can write to (a probe checked nine
  of them), so keeping data from players would need a server, which a module does not have.
- **A map per level.** There is one map per Scene, drawn on every level above the viewed level's
  background. Not planned until a map needs it.
- **Custom symbol sets from files.** Themes ship their own sets inside the module; loading a set
  from a user's files is not planned. A map that holds an unknown symbol loads and keeps it as it
  was.
