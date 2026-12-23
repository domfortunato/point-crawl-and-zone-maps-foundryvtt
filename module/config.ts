import { Line } from "./objects/line.js";
import { Symbol } from "./objects/symbol.js";
import { Area } from "./objects/area.js";
import { Zone } from "./objects/zone.js";
import { GridArea, GridZone } from "./objects/grid-shape.js";
import { Text } from "./objects/text.js";
import { SolidLine } from "./objects/line-styles/solid-line.js";
import { DashLine } from "./objects/line-styles/dash-line.js";
import { WaveLine } from "./objects/line-styles/wave-line.js";
import { BarrierLine } from "./objects/line-styles/barrier-line.js";
import { DotLine } from "./objects/line-styles/dot-line.js";
import { Waypoint } from "./objects/waypoint.js";
import { MapImage } from "./objects/image.js";
import { assetPath } from "./constants.js";

/**
 * The map's own kinds by type string, in the order CONFIG.pczm.objectTypes lists them. Another package
 * may add kinds to CONFIG.pczm.objectTypes; this table stays the module's.
 */
export const OBJECT_TYPES = { line: Line, symbol: Symbol, waypoint: Waypoint, area: Area, zone: Zone, gridArea: GridArea, gridZone: GridZone, text: Text, image: MapImage };

/**
 * The label fonts shipped with the module (SIL OFL 1.1, licences beside the files). Registered in
 * init so Foundry loads them for every client before the canvas draws; `??=` leaves a definition
 * made by the world or another package alone.
 */
export function registerFonts() {
    const fontPath = assetPath("fonts");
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
}

/**
 * CONFIG.pczm as the module sets it in init. A function, so it is built then and each call makes a
 * new object. Other packages add to CONFIG.pczm, so read that, never this.
 */
export function pczmConfig() {
    return {
        // The right-click menu's colors for objects, besides the scene's own and a custom one.
        colors: ["#000000", "#ffffff", "#7a4a1e", "#b3261e", "#d9822b", "#c9a227", "#2e7d32", "#00838f", "#1f5fa8", "#6a3d9a", "#777777"],
        // The scene setting's choices; the first is the default.
        labelFonts: ["Alegreya", "IM Fell English", "Orbitron", "VT323"],
        snap: {
            lineEnd: 10,
            line: 5,
            symbol: 20
        },    
        objectTypes: { ...OBJECT_TYPES },
        lineStyles: {
            major: {
                label: 'pczm.lineStyles.major',
                icon: assetPath('lines/major-path.svg'),
                lineClass: SolidLine,
                selectTolerance: 5
            },
            minor: {
                label: 'pczm.lineStyles.minor',
                icon: assetPath('lines/minor-path.svg'),
                lineClass: DashLine,
                selectTolerance: 5
            },
            rough: {
                label: 'pczm.lineStyles.rough',
                icon: assetPath('lines/rough-path.svg'),
                lineClass: WaveLine,
                selectTolerance: 13
            },
            barrier: {
                label: 'pczm.lineStyles.barrier',
                icon: assetPath('lines/barrier.svg'),
                lineClass: BarrierLine,
                selectTolerance: 13
            },
            // Not in the book, whose paths are rough, minor and major: left out of the map's key, and out of
            // the tools while Grimwild mode is on (`grimwild: false`).
            dotted: {
                label: 'pczm.lineStyles.dotted',
                icon: assetPath('lines/dotted.svg'),
                lineClass: DotLine,
                selectTolerance: 6,
                grimwild: false
            },
            // The sci-fi theme's: a thin trade lane, and a jump in long dashes.
            lane: {
                label: 'pczm.lineStyles.lane',
                icon: assetPath('themes/scifi/lines/lane.svg'),
                lineClass: SolidLine,
                width: 2,
                selectTolerance: 5
            },
            jump: {
                label: 'pczm.lineStyles.jump',
                icon: assetPath('themes/scifi/lines/jump.svg'),
                lineClass: DashLine,
                width: 3,
                dash: [26, 14],
                selectTolerance: 5
            }
        },
        symbols: {
            'major-settlement': {
                label: 'pczm.symbols.major-settlement',
                icon: assetPath('symbols/major-settlement.svg'),
                footprint: assetPath('footprints/major-settlement.svg')
            },
            'minor-settlement': {
                label: 'pczm.symbols.minor-settlement',
                icon: assetPath('symbols/minor-settlement.svg'),
                footprint: assetPath('footprints/minor-settlement.svg')
            },
            'major-site': {
                label: 'pczm.symbols.major-site',
                icon: assetPath('symbols/major-site.svg'),
                footprint: assetPath('footprints/major-site.svg')
            },
            'minor-site': {
                label: 'pczm.symbols.minor-site',
                icon: assetPath('symbols/minor-site.svg'),
                footprint: assetPath('footprints/minor-site.svg')
            },
            'major-danger': {
                label: 'pczm.symbols.major-danger',
                icon: assetPath('symbols/major-danger.svg'),
                footprint: assetPath('footprints/major-danger.svg')
            },
            'minor-danger': {
                label: 'pczm.symbols.minor-danger',
                icon: assetPath('symbols/minor-danger.svg'),
                footprint: assetPath('footprints/minor-danger.svg')
            },
            'curiosity': {
                label: 'pczm.symbols.curiosity',
                icon: assetPath('symbols/curiosity.svg')
            },
            // The sci-fi theme's, from game-icons.net (CC BY 3.0, credited in the README).
            ...Object.fromEntries(["station", "planet", "starport", "asteroid", "jump-gate", "derelict"].map(name => [`scifi:${name}`, {
                label: `pczm.symbols.scifi-${name}`,
                icon: assetPath(`themes/scifi/symbols/${name}.svg`),
                footprint: assetPath(`themes/scifi/footprints/${name}.svg`)
            }]))
        },
        waypoints: {
            waypoint: {
                label: 'pczm.waypoints.waypoint',
                icon: assetPath('waypoints/waypoint.svg'),
                footprint: assetPath('waypoints/waypoint.svg')
            },
            pass: {
                label: 'pczm.waypoints.pass',
                icon: assetPath('waypoints/pass.svg'),
                footprint: assetPath('footprints/pass.svg')
            },
            'elevation-left': {
                label: 'pczm.waypoints.elevation-left',
                icon: assetPath('waypoints/elevation-left.svg'),
                reverse: 'elevation-right'
            },
            'elevation-right': {
                label: 'pczm.waypoints.elevation-right',
                icon: assetPath('waypoints/elevation-right.svg'),
                reverse: 'elevation-left'
            }
        },
        // Presets picked in the scene settings. Picking one sets the map's color, label font, halo and
        // background picture; its symbol and line styles are the ones the tools show. A map with no
        // theme shows the first theme's.
        themes: {
            fantasy: {
                label: 'pczm.themes.fantasy',
                color: '#3a2614',
                labelFont: 'IM Fell English',
                halo: true,
                haloColor: '#efe0bb',
                background: assetPath('themes/fantasy/parchment.svg'),
                symbols: ['major-settlement', 'minor-settlement', 'major-site', 'minor-site', 'major-danger', 'minor-danger', 'curiosity'],
                lineStyles: ['major', 'minor', 'rough', 'barrier', 'dotted']
            },
            scifi: {
                label: 'pczm.themes.scifi',
                color: '#a8dcff',
                labelFont: 'Orbitron',
                halo: true,
                haloColor: '#070b18',
                background: assetPath('themes/scifi/starfield.svg'),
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
                background: assetPath('themes/terminal/screen.svg'),
                symbols: ['scifi:station', 'scifi:planet', 'scifi:starport', 'scifi:asteroid', 'scifi:jump-gate', 'scifi:derelict'],
                lineStyles: ['lane', 'jump', 'dotted', 'barrier']
            }
        },
        patterns: {
            diagonal1: {
                label: 'pczm.patterns.diagonal1',
                texture: assetPath('patterns/diagonal1.svg')
            },
            diagonal2: {
                label: 'pczm.patterns.diagonal2',
                texture: assetPath('patterns/diagonal2.svg')
            },
            dots: {
                label: 'pczm.patterns.dots',
                texture: assetPath('patterns/dots.svg')
            },
            waves: {
                label: 'pczm.patterns.waves',
                texture: assetPath('patterns/waves.svg')
            },
            // An even wash in the area's color; `opacity` is a pattern's fill opacity when the area sets none.
            // `even`: it covers all of the area, so a zone's name turns white or black on a strong fill.
            solid: {
                label: 'pczm.patterns.solid',
                texture: assetPath('patterns/solid.svg'),
                opacity: 0.35,
                even: true
            },
            // No fill: the outline alone, as the sections of a settlement map are drawn.
            plain: {
                label: 'pczm.patterns.plain',
                lineWidth: 4
            },
            barrier: {
                label: 'pczm.patterns.barrier',
                lineWidth: 12
            }
        }
    };
}
