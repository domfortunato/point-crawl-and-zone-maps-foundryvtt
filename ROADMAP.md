# Roadmap

What Point Crawls and Zone Maps intends to build, in order, and what it has set aside.
`CHANGELOG.md` records what is done.

## Decisions

- **Foundry VTT 14 only.** The manifest requires 14.
- **Maps live on scenes.** The tools draw on a scene's own layer. Maps in journals are a later
  direction (below).
- **Every feature starts as a probe.** A probe in `tools/dev/` states the feature's behaviour and
  fails before the feature exists. The feature is done when the probe passes on every Foundry 14
  build the probes run against, so the probe is the specification. A feature also gets a changelog
  line, and a README section when it is something a user does.
- **The save format is per-object**: `flags.point-crawls-and-zone-maps.objects.<id>` and `flags.point-crawls-and-zone-maps.map`. A new field on
  an object is written as `null` when unset, never left out, because a save merges into what is
  there. A new look-affecting property goes into the object's draw key, or the cached display stays
  stale.
- **Edits go through the undo record.** A new edit path calls `registerHistory()`, `addObject` or
  `deleteObjects`, never a save of its own.
- **It does not read Line Map's maps.** It is a separate package, with no import from it.

## 1. Zones

A zone map is a few loosely drawn zones, not to scale, each with a name and a few short tags
("slippery", "big mushrooms", "objects on fire") that invite play and change as the scene does;
tokens stand anywhere inside a zone.

- A **zone tool** draws a zone as the area tool draws an area, by a drag or corner by corner, and
  asks for its name.
- A zone shows its **name and tags** on the map. The Gamemaster adds and removes tags from the
  zone's right-click menu during play, and players see them change.
- Zones take colour, pattern, opacity, size, hiding, stacking and the Layers window as areas do,
  and document links and hover tooltips as symbols do.
- Probe `dev:zones`.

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
