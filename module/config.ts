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
    const define = (family: string, ...fonts: any[]) => { CONFIG.fontDefinitions[family] ??= { editor: false, fonts }; };
    define("Alegreya",
        { urls: [`${fontPath}/alegreya/Alegreya-wght.woff2`], weight: "400 900" },
        { urls: [`${fontPath}/alegreya/Alegreya-Italic-wght.woff2`], weight: "400 900", style: "italic" });
    define("Orbitron", { urls: [`${fontPath}/orbitron/Orbitron-wght.ttf`], weight: "400 900" });
    // A late-70s computer terminal's raster font, for sci-fi maps (one weight; bold and italic are synthetic).
    define("VT323", { urls: [`${fontPath}/vt323/VT323-Regular.ttf`] });
    define("IM Fell English",
        { urls: [`${fontPath}/im-fell-english/IMFeENrm28P.ttf`] },
        { urls: [`${fontPath}/im-fell-english/IMFeENit28P.ttf`], style: "italic" });
}

/** The fantasy symbols drawn with a footprint, which cuts the lines under them. */
const FANTASY_SYMBOLS = ["major-settlement", "minor-settlement", "major-site", "minor-site", "major-danger", "minor-danger"];
/** The sci-fi symbols, from game-icons.net (CC BY 3.0, credited in the README). */
const SCIFI_SYMBOLS = ["station", "planet", "starport", "asteroid", "jump-gate", "derelict"];
/** The fill patterns that are a texture and nothing else. */
const TEXTURE_PATTERNS = ["diagonal1", "diagonal2", "dots", "waves"];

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
            ...Object.fromEntries(FANTASY_SYMBOLS.map(name => [name, {
                label: `pczm.symbols.${name}`,
                icon: assetPath(`symbols/${name}.svg`),
                footprint: assetPath(`footprints/${name}.svg`)
            }])),
            'curiosity': {
                label: 'pczm.symbols.curiosity',
                icon: assetPath('symbols/curiosity.svg')
            },
            // The sci-fi theme's.
            ...Object.fromEntries(SCIFI_SYMBOLS.map(name => [`scifi:${name}`, {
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
                symbols: [...FANTASY_SYMBOLS, 'curiosity'],
                lineStyles: ['major', 'minor', 'rough', 'barrier', 'dotted']
            },
            scifi: {
                label: 'pczm.themes.scifi',
                color: '#a8dcff',
                labelFont: 'Orbitron',
                halo: true,
                haloColor: '#070b18',
                background: assetPath('themes/scifi/starfield.svg'),
                symbols: SCIFI_SYMBOLS.map(name => `scifi:${name}`),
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
                symbols: SCIFI_SYMBOLS.map(name => `scifi:${name}`),
                lineStyles: ['lane', 'jump', 'dotted', 'barrier']
            }
        },
        patterns: {
            ...Object.fromEntries(TEXTURE_PATTERNS.map(name => [name, {
                label: `pczm.patterns.${name}`,
                texture: assetPath(`patterns/${name}.svg`)
            }])),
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
