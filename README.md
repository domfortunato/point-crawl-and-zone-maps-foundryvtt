![Point Crawl & Zone Maps](https://raw.githubusercontent.com/domfortunato/point-crawl-and-zone-maps-foundryvtt/main/pczm-logo.png)

# Point Crawl and Zone Maps

A Foundry VTT module for drawing minimalist maps for old school games. It was written with Grimwild
in mind, but you can use it with any RPG and any system. It needs Foundry 14.368 or later.

For a point crawl, put down symbols for the towns and ruins, join them with roads, and mark off the
days of travel. If you move a town, its roads come along.

For a zone map, sketch a few shapes and name them. Tag them "on fire" or "slippery" when things go
wrong.

For a town, draw the wall and the roads, then the districts inside, and name them. There is a
step-by-step in the guide under Settlement maps.

You can hide places until the players find them, and let players draw on the map too. There are
fantasy, sci-fi and terminal themes, arrowheads for one-way roads, a mode for square and hex grids,
links to journal pages, export to PNG, WebP or PDF, and an API for macros.

## Install

The module is [listed on Foundry's site](https://foundryvtt.com/packages/point-crawl-and-zone-maps). In
Foundry, open **Add-on Modules**, click **Install Module**, search for Point Crawl and Zone Maps and
install it. Then turn the module on in your world.

You can also install it from the manifest URL, at the bottom of the same window:

    https://github.com/domfortunato/point-crawl-and-zone-maps-foundryvtt/releases/latest/download/module.json

## Getting started

Open a scene and click the route icon on the left. The question mark at the bottom of the tools opens
the guide, which you can also [read here](guide/en.md). Options are in **Configure Settings** and
keys are in **Configure Controls**.

If something breaks, or you want something added,
[open an issue](https://github.com/domfortunato/point-crawl-and-zone-maps-foundryvtt/issues). The
[changelog](CHANGELOG.md) says what changed in each release, and the [roadmap](ROADMAP.md) what is
planned.

## Map Key

The symbols, the paths and the map key follow the map pages in the Grimwild Community Edition Book. Where the book
says area, the module says zone; they are the same thing.

To keep the key in front of your players, turn on **Always display key for players** in the
settings. They get it in a small window they can move but not close, and you get a **Key** button in
the tools to open and close your own. The key says what each symbol and path means. It is worded for
a region map or a site map, and you pick which in the scene's settings. The line tool offers the
book's three paths, rough, minor and major, plus the barrier for walls and cliffs.

## Credits

The sci-fi symbols are by Lorc and Delapouite, from [game-icons.net](https://game-icons.net)
([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)). Some are changed;
[this list](assets/themes/scifi/CREDITS.md) says which. The fonts are under the SIL Open Font License,
with their licences in `assets/fonts/`. The module is [MIT licensed](LICENSE).

The map key follows Grimwild by J. D. Maxwell
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), as presented in the Grimwild Community
Edition ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)). The module is not endorsed by
or affiliated with either.
