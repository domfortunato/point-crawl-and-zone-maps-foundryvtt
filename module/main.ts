import { MapApi } from "./api.js";
import { MapLayer } from "./map-layer.js";
import { Line } from "./objects/line.js";
import { Symbol } from "./objects/symbol.js";
import { Area } from "./objects/area.js";
import { Zone } from "./objects/zone.js";
import { Text } from "./objects/text.js";
import { SolidLine } from "./objects/line-styles/solid-line.js";
import { DashLine } from "./objects/line-styles/dash-line.js";
import { WaveLine } from "./objects/line-styles/wave-line.js";
import { BarrierLine } from "./objects/line-styles/barrier-line.js";
import { DotLine } from "./objects/line-styles/dot-line.js";
import { ToolHotkey } from "./classes/tool.js";
import { Waypoint } from "./objects/waypoint.js";
import { MapImage } from "./objects/image.js";
import { PaletteApp } from "./apps/palette.js";

// Every keybinding is restricted: each is a Gamemaster's action, and players have no Point Crawl and Zone Maps control.
Hooks.on("init", () => {
    CONFIG.Canvas.layers.pczm = { group: "primary", layerClass: MapLayer };
    // The floating tool palette (this browser): the Point Crawl and Zone Maps tools in a window you can drag anywhere.
    game.settings.register("point-crawl-and-zone-maps", "floatingPalette", {
        name: "pczm.palette.setting",
        hint: "pczm.palette.settingHint",
        scope: "client",
        config: true,
        type: Boolean,
        default: false,
        onChange: () => PaletteApp.sync()
    });
    game.settings.register("point-crawl-and-zone-maps", "palettePosition", {
        scope: "client",
        config: false,
        type: Object,
        default: {}
    });
    // Whenever the scene controls render (a tool, a toggle or a control changed), the palette follows.
    Hooks.on("renderSceneControls", () => PaletteApp.sync());
    // The groups this user hides or locks while editing (the Layers window): theirs only, in this browser.
    game.settings.register("point-crawl-and-zone-maps", "groups", {
        scope: "client",
        config: false,
        type: Object,
        default: { hidden: [], locked: [] },
        onChange: () => canvas.pczm?.groupsChanged()
    });
    Hooks.on("preUpdateScene", MapLayer.onPreUpdateScene);

    const selectTool = (tool: string) => {
        if (canvas.pczm?.active) {
            ui.controls.activate({ tool })
            return true;
        }
    }
    const sendHotkey = (key: ToolHotkey) => {
        if (canvas.pczm?.active) {
            canvas.pczm.hotkeyPressed(key);
            return true;
        }
    }

    game.keybindings.register("point-crawl-and-zone-maps", "selectTool", {
        restricted: true,
        name: "pczm.keybindings.selectTool",
        editable: [
            { key: "KeyV" }
        ],
        onDown: () => {
            return selectTool("selectObject");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "adjustTool", {
        restricted: true,
        name: "pczm.keybindings.adjustTool",
        editable: [
            { key: "KeyA" }
        ],
        onDown: () => {
            return selectTool("adjustObject");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "drawLineTool", {
        restricted: true,
        name: "pczm.keybindings.drawLineTool",
        editable: [
            { key: "KeyL" }
        ],
        onDown: () => {
            return selectTool("drawLine");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "drawSymbolTool", {
        restricted: true,
        name: "pczm.keybindings.drawSymbolTool",
        editable: [
            { key: "KeyS" }
        ],
        onDown: () => {
            return selectTool("drawSymbol");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "drawWaypointTool", {
        restricted: true,
        name: "pczm.keybindings.drawWaypointTool",
        editable: [
            { key: "KeyW" }
        ],
        onDown: () => {
            return selectTool("drawWaypoint");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "drawAreaTool", {
        restricted: true,
        name: "pczm.keybindings.drawAreaTool",
        editable: [
            { key: "KeyP" }
        ],
        onDown: () => {
            return selectTool("drawArea");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "drawZoneTool", {
        restricted: true,
        name: "pczm.keybindings.drawZoneTool",
        editable: [
            { key: "KeyZ" }
        ],
        onDown: () => {
            return selectTool("drawZone");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "drawTextTool", {
        restricted: true,
        name: "pczm.keybindings.drawTextTool",
        editable: [
            { key: "KeyT" }
        ],
        onDown: () => {
            return selectTool("drawText");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "drawImageTool", {
        restricted: true,
        name: "pczm.keybindings.drawImageTool",
        editable: [
            { key: "KeyG" }
        ],
        onDown: () => {
            return selectTool("drawImage");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "revealObjects", {
        restricted: true,
        name: "pczm.keybindings.revealObjects",
        editable: [
            { key: "KeyR" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.reveal);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "hideObjects", {
        restricted: true,
        name: "pczm.keybindings.hideObjects",
        editable: [
            { key: "KeyH" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.hide);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "reverseWaypointDirection", {
        restricted: true,
        name: "pczm.keybindings.reverseWaypointDirection",
        editable: [
            { key: "KeyD" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.reverse);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "boldText", {
        restricted: true,
        name: "pczm.keybindings.boldText",
        editable: [
            { key: "KeyB" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.bold);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "italicText", {
        restricted: true,
        name: "pczm.keybindings.italicText",
        editable: [
            { key: "KeyI" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.italic);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "finishArea", {
        restricted: true,
        name: "pczm.keybindings.finishArea",
        editable: [
            { key: "Enter" }
        ],
        onDown: () => {
            // Only while an area or a zone is being drawn corner by corner: Enter goes on to everything else otherwise.
            const tool = canvas.pczm?.active && ["drawArea", "drawZone"].includes(game.activeTool) ? canvas.pczm.tools[game.activeTool] : null;
            if (!tool?.drafting) return false;
            tool.finish();
            return true;
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "growObjects", {
        restricted: true,
        name: "pczm.keybindings.growObjects",
        editable: [
            { key: "BracketRight" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.grow);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "shrinkObjects", {
        restricted: true,
        name: "pczm.keybindings.shrinkObjects",
        editable: [
            { key: "BracketLeft" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.shrink);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "toggleLinked", {
        restricted: true,
        name: "pczm.keybindings.toggleLinked",
        editable: [
            { key: "KeyN" }
        ],
        onDown: () => {
            // Only on the Point Crawl and Zone Maps layer, so N still reaches core and other packages elsewhere.
            if (!canvas.pczm?.active) return;
            // Through the toggle, so the button follows and its onChange sets adjustLinked
            // (ui.controls.initialize() is deprecated and never updated the button).
            ui.controls.activate({ toggles: { adjustLinked: !canvas.pczm.adjustLinked } });
            return true;
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register("point-crawl-and-zone-maps", "deleteSelected", {
        restricted: true,
        name: "pczm.keybindings.deleteSelected",
        editable: [
            { key: "Delete" },
            { key: "Backspace" }
        ],
        onDown: (event: any) => {
            if (canvas.pczm?.active) {
                canvas.pczm._onDeleteKey(event);
                return true;
            }
        }
    });
    game.keybindings.register("point-crawl-and-zone-maps", "undo", {
        restricted: true,
        name: "KEYBINDINGS.Undo",
        uneditable: [
            { key: "KeyZ", modifiers: ["Control"] }
        ],
        onDown: (event: any) => {
            if (canvas.pczm?.active) {
                canvas.pczm.undo();
                return true;
            }
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    // The arrow keys nudge the Point Crawl and Zone Maps selection a pixel, ten with Shift, linked objects following.
    // With nothing selected they fall through to core, which pans the canvas.
    const nudges: [string, string, [number, number]][] = [
        ["nudgeUp", "ArrowUp", [0, -1]], ["nudgeDown", "ArrowDown", [0, 1]],
        ["nudgeLeft", "ArrowLeft", [-1, 0]], ["nudgeRight", "ArrowRight", [1, 0]]
    ];
    for (const [action, key, [dx, dy]] of nudges) {
        game.keybindings.register("point-crawl-and-zone-maps", action, {
            restricted: true,
            name: `pczm.keybindings.${action}`,
            editable: [{ key }, { key, modifiers: ["Shift"] }],
            repeat: true,
            onDown: (context: any) => {
                if (!canvas.pczm?.active) return false;
                const step = context.isShift ? 10 : 1;
                return canvas.pczm.tools.selectObject?.nudge([dx * step, dy * step]) ?? false;
            },
            precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
        });
    }

    // Core has no redo. Ctrl+Y and Ctrl+Shift+Z, as most editors (Control is Cmd on a Mac).
    game.keybindings.register("point-crawl-and-zone-maps", "redo", {
        restricted: true,
        name: "pczm.keybindings.redo",
        uneditable: [
            { key: "KeyY", modifiers: ["Control"] },
            { key: "KeyZ", modifiers: ["Control", "Shift"] }
        ],
        onDown: (event: any) => {
            if (canvas.pczm?.active) {
                canvas.pczm.redo();
                return true;
            }
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });

    // Label fonts shipped with the module (SIL OFL 1.1, licences beside the files). Registered here
    // so Foundry loads them for every client before the canvas draws; `??=` leaves a definition
    // made by the world or another package alone.
    const fontPath = "modules/point-crawl-and-zone-maps/assets/fonts";
    CONFIG.fontDefinitions["Alegreya"] ??= {
        editor: false,
        fonts: [
            { urls: [`${fontPath}/alegreya/Alegreya-wght.woff2`], weight: "400 900" },
            { urls: [`${fontPath}/alegreya/Alegreya-Italic-wght.woff2`], weight: "400 900", style: "italic" }
        ]
    };
    CONFIG.fontDefinitions["Orbitron"] ??= {
        editor: false,
        fonts: [
            { urls: [`${fontPath}/orbitron/Orbitron-wght.ttf`], weight: "400 900" }
        ]
    };
    // A late-70s computer terminal's raster font, for sci-fi maps (one weight; bold and italic are synthetic).
    CONFIG.fontDefinitions["VT323"] ??= {
        editor: false,
        fonts: [
            { urls: [`${fontPath}/vt323/VT323-Regular.ttf`] }
        ]
    };
    CONFIG.fontDefinitions["IM Fell English"] ??= {
        editor: false,
        fonts: [
            { urls: [`${fontPath}/im-fell-english/IMFeENrm28P.ttf`] },
            { urls: [`${fontPath}/im-fell-english/IMFeENit28P.ttf`], style: "italic" }
        ]
    };

    // The scripting API, for macros and other packages (README, "Scripting").
    const module = game.modules.get("point-crawl-and-zone-maps");
    if (module) module.api = new MapApi();

    CONFIG.pczm = {
        // The right-click menu's colours for objects, besides the scene's own and a custom one.
        colors: ["#000000", "#ffffff", "#7a4a1e", "#b3261e", "#d9822b", "#c9a227", "#2e7d32", "#00838f", "#1f5fa8", "#6a3d9a", "#777777"],
        // The scene setting's choices; the first is the default.
        labelFonts: ["Alegreya", "IM Fell English", "Orbitron", "VT323"],
        snap: {
            lineEnd: 10,
            line: 5,
            symbol: 20
        },    
        objectTypes: {
            line: Line,
            symbol: Symbol,
            waypoint: Waypoint,
            area: Area,
            zone: Zone,
            text: Text,
            image: MapImage
        },
        lineStyles: {
            major: {
                label: 'pczm.lineStyles.major',
                icon: 'modules/point-crawl-and-zone-maps/assets/lines/major-path.svg',
                lineClass: SolidLine,
                selectTolerance: 5
            },
            minor: {
                label: 'pczm.lineStyles.minor',
                icon: 'modules/point-crawl-and-zone-maps/assets/lines/minor-path.svg',
                lineClass: DashLine,
                selectTolerance: 5
            },
            rough: {
                label: 'pczm.lineStyles.rough',
                icon: 'modules/point-crawl-and-zone-maps/assets/lines/rough-path.svg',
                lineClass: WaveLine,
                selectTolerance: 13
            },
            barrier: {
                label: 'pczm.lineStyles.barrier',
                icon: 'modules/point-crawl-and-zone-maps/assets/lines/barrier.svg',
                lineClass: BarrierLine,
                selectTolerance: 13
            },
            dotted: {
                label: 'pczm.lineStyles.dotted',
                icon: 'modules/point-crawl-and-zone-maps/assets/lines/dotted.svg',
                lineClass: DotLine,
                selectTolerance: 6
            },
            // The sci-fi theme's: a thin trade lane, and a jump in long dashes.
            lane: {
                label: 'pczm.lineStyles.lane',
                icon: 'modules/point-crawl-and-zone-maps/assets/themes/scifi/lines/lane.svg',
                lineClass: SolidLine,
                width: 2,
                selectTolerance: 5
            },
            jump: {
                label: 'pczm.lineStyles.jump',
                icon: 'modules/point-crawl-and-zone-maps/assets/themes/scifi/lines/jump.svg',
                lineClass: DashLine,
                width: 3,
                dash: [26, 14],
                selectTolerance: 5
            }
        },
        symbols: {
            'major-settlement': {
                label: 'pczm.symbols.major-settlement',
                icon: 'modules/point-crawl-and-zone-maps/assets/symbols/major-settlement.svg',
                footprint: 'modules/point-crawl-and-zone-maps/assets/footprints/major-settlement.svg'
            },
            'minor-settlement': {
                label: 'pczm.symbols.minor-settlement',
                icon: 'modules/point-crawl-and-zone-maps/assets/symbols/minor-settlement.svg',
                footprint: 'modules/point-crawl-and-zone-maps/assets/footprints/minor-settlement.svg'
            },
            'major-site': {
                label: 'pczm.symbols.major-site',
                icon: 'modules/point-crawl-and-zone-maps/assets/symbols/major-site.svg',
                footprint: 'modules/point-crawl-and-zone-maps/assets/footprints/major-site.svg'
            },
            'minor-site': {
                label: 'pczm.symbols.minor-site',
                icon: 'modules/point-crawl-and-zone-maps/assets/symbols/minor-site.svg',
                footprint: 'modules/point-crawl-and-zone-maps/assets/footprints/minor-site.svg'
            },
            'major-danger': {
                label: 'pczm.symbols.major-danger',
                icon: 'modules/point-crawl-and-zone-maps/assets/symbols/major-danger.svg',
                footprint: 'modules/point-crawl-and-zone-maps/assets/footprints/major-danger.svg'
            },
            'minor-danger': {
                label: 'pczm.symbols.minor-danger',
                icon: 'modules/point-crawl-and-zone-maps/assets/symbols/minor-danger.svg',
                footprint: 'modules/point-crawl-and-zone-maps/assets/footprints/minor-danger.svg'
            },
            'curiosity': {
                label: 'pczm.symbols.curiosity',
                icon: 'modules/point-crawl-and-zone-maps/assets/symbols/curiosity.svg'
            },
            // The sci-fi theme's, from game-icons.net (CC BY 3.0, credited in the README).
            ...Object.fromEntries(["station", "planet", "starport", "asteroid", "jump-gate", "derelict"].map(name => [`scifi:${name}`, {
                label: `pczm.symbols.scifi-${name}`,
                icon: `modules/point-crawl-and-zone-maps/assets/themes/scifi/symbols/${name}.svg`,
                footprint: `modules/point-crawl-and-zone-maps/assets/themes/scifi/footprints/${name}.svg`
            }]))
        },
        waypoints: {
            waypoint: {
                label: 'pczm.waypoints.waypoint',
                icon: 'modules/point-crawl-and-zone-maps/assets/waypoints/waypoint.svg',
                footprint: 'modules/point-crawl-and-zone-maps/assets/waypoints/waypoint.svg'
            },
            pass: {
                label: 'pczm.waypoints.pass',
                icon: 'modules/point-crawl-and-zone-maps/assets/waypoints/pass.svg',
                footprint: 'modules/point-crawl-and-zone-maps/assets/footprints/pass.svg'
            },
            'elevation-left': {
                label: 'pczm.waypoints.elevation-left',
                icon: 'modules/point-crawl-and-zone-maps/assets/waypoints/elevation-left.svg',
                reverse: 'elevation-right'
            },
            'elevation-right': {
                label: 'pczm.waypoints.elevation-right',
                icon: 'modules/point-crawl-and-zone-maps/assets/waypoints/elevation-right.svg',
                reverse: 'elevation-left'
            }
        },
        // Presets picked in the scene settings. Picking one sets the map's colour, label font, halo and
        // background picture; its symbol and line styles are the ones the tools show. A map with no
        // theme shows the first theme's.
        themes: {
            fantasy: {
                label: 'pczm.themes.fantasy',
                color: '#3a2614',
                labelFont: 'IM Fell English',
                halo: true,
                haloColor: '#efe0bb',
                background: 'modules/point-crawl-and-zone-maps/assets/themes/fantasy/parchment.svg',
                symbols: ['major-settlement', 'minor-settlement', 'major-site', 'minor-site', 'major-danger', 'minor-danger', 'curiosity'],
                lineStyles: ['major', 'minor', 'rough', 'barrier', 'dotted']
            },
            scifi: {
                label: 'pczm.themes.scifi',
                color: '#a8dcff',
                labelFont: 'Orbitron',
                halo: true,
                haloColor: '#070b18',
                background: 'modules/point-crawl-and-zone-maps/assets/themes/scifi/starfield.svg',
                symbols: ['scifi:station', 'scifi:planet', 'scifi:starport', 'scifi:asteroid', 'scifi:jump-gate', 'scifi:derelict'],
                lineStyles: ['lane', 'jump', 'dotted', 'barrier']
            },
            // A ship's computer terminal: phosphor green on a dark screen, in a terminal's raster font.
            terminal: {
                label: 'pczm.themes.terminal',
                color: '#4dff7a',
                labelFont: 'VT323',
                halo: true,
                haloColor: '#031a08',
                background: 'modules/point-crawl-and-zone-maps/assets/themes/terminal/screen.svg',
                symbols: ['scifi:station', 'scifi:planet', 'scifi:starport', 'scifi:asteroid', 'scifi:jump-gate', 'scifi:derelict'],
                lineStyles: ['lane', 'jump', 'dotted', 'barrier']
            }
        },
        patterns: {
            diagonal1: {
                label: 'pczm.patterns.diagonal1',
                texture: 'modules/point-crawl-and-zone-maps/assets/patterns/diagonal1.svg'
            },
            diagonal2: {
                label: 'pczm.patterns.diagonal2',
                texture: 'modules/point-crawl-and-zone-maps/assets/patterns/diagonal2.svg'
            },
            dots: {
                label: 'pczm.patterns.dots',
                texture: 'modules/point-crawl-and-zone-maps/assets/patterns/dots.svg'
            },
            waves: {
                label: 'pczm.patterns.waves',
                texture: 'modules/point-crawl-and-zone-maps/assets/patterns/waves.svg'
            },
            // An even wash in the area's colour; `opacity` is a pattern's fill opacity when the area sets none.
            solid: {
                label: 'pczm.patterns.solid',
                texture: 'modules/point-crawl-and-zone-maps/assets/patterns/solid.svg',
                opacity: 0.35
            },
            barrier: {
                label: 'pczm.patterns.barrier',
                lineWidth: 12
            }
        }
    };

});
