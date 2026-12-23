import { MODULE_ID, templatePath } from "../constants.js";
import type { MapKind } from "../map-data.js";
import { PaletteApp } from "./palette.js";

const { api } = foundry.applications;

/** A row of the key: its word, and the icons or swatch beside it. */
interface LegendRow {
    row: string;
    label: string;
    note?: string;
    icons: { src: string, kind: "symbol" | "line" | "waypoint" }[];
    swatch?: string;
}

/** The symbol pairs (minor-X, major-X) a map kind names otherwise than the symbols are keyed. */
const PAIR_ROWS: Record<MapKind, Record<string, string>> = {
    region: {},
    site: { settlement: "structure", site: "nature", danger: "hazard" }
};

/** The paths in the book's order, thin to thick; any other line style follows in the theme's order. */
const PATH_ORDER = ["rough", "minor", "major"];

/**
 * The Key: a small window saying what the map's symbols and lines mean, laid out as the key at the top
 * of a Grimwild map page. The theme's paired symbols (minor-X and major-X) stand in the first column
 * under MINOR and MAJOR headings; the other symbols, the barrier and the area in the next; the paths;
 * then the pass and the waypoint (a day's ride) or, on a Site map, the elevation change. A theme with no
 * pairs (sci-fi) lists its symbols one by one. The words follow the scene's Map kind (the scene settings)
 * and its theme.
 *
 * Grimwild mode (a world setting) holds it open on every player's screen: they drag it, kept in their
 * browser, but cannot close it, and Escape leaves it. A Gamemaster, or a player picked to draw, opens and
 * closes it for themselves with the Key button in the tools column and the palette (a client setting).
 */
export class LegendApp extends api.HandlebarsApplicationMixin(api.ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "pczm-legend",
        classes: ["pczm-legend"],
        window: {
            title: "pczm.legend.title",
            icon: "fas fa-key",
            minimizable: false,
            resizable: false
        },
        position: { width: "auto", height: "auto" }
    };

    static PARTS = {
        main: {
            template: templatePath("legend")
        }
    };

    static instance: LegendApp | null = null;
    /** Being closed by sync (the mode or the setting went off), not by its close button. */
    static closingForSync = false;

    /** Grimwild mode: players always see the key (a world setting). */
    static get mode(): boolean {
        try { return !!game.settings.get(MODULE_ID, "grimwildMode"); } catch { return false; }
    }

    /** This user asked for the key with the Key button (a client setting). */
    static get openSetting(): boolean {
        try { return !!game.settings.get(MODULE_ID, "legendOpen"); } catch { return false; }
    }

    /** Held open for this user: Grimwild mode, and not a Gamemaster. */
    static get held(): boolean {
        return LegendApp.mode && !game.user?.isGM;
    }

    /** Whether this user should see the key. */
    static get wanted(): boolean {
        return LegendApp.held || LegendApp.openSetting;
    }

    static get savedPosition(): { left?: number, top?: number } {
        try { return game.settings.get(MODULE_ID, "legendPosition") ?? {}; } catch { return {}; }
    }

    constructor(options: any = {}) {
        const saved = LegendApp.savedPosition;
        // To the right of the canvas, clear of the sidebar, until it is dragged somewhere.
        const left = Number.isFinite(saved.left) ? saved.left : Math.max(120, Math.round(window.innerWidth - 820));
        const top = Number.isFinite(saved.top) ? saved.top : 70;
        super(foundry.utils.mergeObject({ position: { left, top } }, options));
    }

    async _prepareContext(options: any) {
        const layer = canvas?.pczm;
        const kind: MapKind = layer?.mapKind === "site" ? "site" : "region";
        const symbols: Record<string, any> = layer ? layer.themed(CONFIG.pczm.symbols, "symbols") : CONFIG.pczm.symbols;
        const lines: Record<string, any> = layer ? layer.themed(CONFIG.pczm.lineStyles, "lineStyles") : CONFIG.pczm.lineStyles;
        // The first key the language file has; else the entry's own label; else, for another package's entry
        // with no label, its key.
        const word = (keys: string[], fallback: string | undefined, key: string) => {
            for (const k of keys) if (game.i18n.has(k)) return game.i18n.localize(k);
            return game.i18n.localize(fallback ?? key);
        };

        // The symbols: the pairs under the minor and major headings, the rest one by one.
        const pairs: LegendRow[] = [];
        const singles: LegendRow[] = [];
        const paired = new Set<string>();
        for (const [key, def] of Object.entries(symbols)) {
            // An entry with `grimwild: false` is left out of the key.
            if (def.grimwild === false) continue;
            const m = key.match(/^(minor|major)-(.+)$/);
            const other = m ? `${m[1] === "minor" ? "major" : "minor"}-${m[2]}` : null;
            if (m && other in symbols) {
                if (paired.has(m[2])) continue;
                paired.add(m[2]);
                const row = PAIR_ROWS[kind][m[2]] ?? m[2];
                pairs.push({
                    row,
                    label: word([`pczm.legend.${kind}.${row}`, `pczm.legend.rows.${row}`], symbols[`major-${m[2]}`].label, m[2]),
                    icons: [{ src: symbols[`minor-${m[2]}`].icon, kind: "symbol" }, { src: symbols[`major-${m[2]}`].icon, kind: "symbol" }]
                });
            } else {
                // A themed symbol is keyed "scifi:station"; its words are keyed "scifi-station", as its label is.
                const id = key.replace(/:/g, "-");
                singles.push({ row: key, label: word([`pczm.legend.rows.${id}`], def.label, id), icons: [{ src: def.icon, kind: "symbol" }] });
            }
        }

        // The lines: the barrier stands with the marks, the paths in their own column.
        const lineRow = (key: string): LegendRow => ({ row: key, label: word([`pczm.legend.rows.${key}`], lines[key].label, key), icons: [{ src: lines[key].icon, kind: "line" }] });
        const paths = Object.keys(lines).filter(k => k !== "barrier" && lines[k].grimwild !== false)
            .sort((a, b) => (PATH_ORDER.includes(a) ? PATH_ORDER.indexOf(a) : 9) - (PATH_ORDER.includes(b) ? PATH_ORDER.indexOf(b) : 9))
            .map(lineRow);
        const marks: LegendRow[] = pairs.length ? [...singles] : [];
        if (lines.barrier && lines.barrier.grimwild !== false) marks.push(lineRow("barrier"));
        const pattern: any = Object.values(CONFIG.pczm.patterns ?? {}).find((p: any) => p.texture);
        if (pattern) marks.push({ row: "area", label: game.i18n.localize("pczm.legend.rows.area"), icons: [], swatch: pattern.texture });

        // The pass, and the waypoint or the elevation change.
        const waypoints: Record<string, any> = CONFIG.pczm.waypoints ?? {};
        const travel: LegendRow[] = [];
        if (waypoints.pass) travel.push({ row: "pass", label: game.i18n.localize("pczm.legend.rows.pass"), icons: [{ src: waypoints.pass.icon, kind: "waypoint" }] });
        if (kind === "site" && waypoints["elevation-right"]) {
            travel.push({ row: "elevation", label: game.i18n.localize("pczm.legend.site.elevation"), icons: [{ src: waypoints["elevation-right"].icon, kind: "waypoint" }] });
        } else if (waypoints.waypoint) {
            travel.push({ row: "waypoint", label: game.i18n.localize("pczm.legend.region.waypoint"), note: game.i18n.localize("pczm.legend.region.waypointNote"), icons: [{ src: waypoints.waypoint.icon, kind: "waypoint" }] });
        }

        const columns = [
            { headings: pairs.length > 0, rows: pairs.length ? pairs : singles },
            { headings: false, rows: marks },
            { headings: false, rows: paths },
            { headings: false, rows: travel }
        ].filter(c => c.rows.length);
        return { kind, columns };
    }

    _onRender(context: any, options: any) {
        super._onRender?.(context, options);
        // A player in Grimwild mode has no close control.
        this.element.classList.toggle("pczm-legend-held", LegendApp.held);
    }

    /** Where it was dragged, kept for the next time (a client setting), a moment after the drag. */
    _savePosition = foundry.utils.debounce((left: number, top: number) => {
        game.settings.set(MODULE_ID, "legendPosition", { left: Math.round(left), top: Math.round(top) });
    }, 300);

    _onPosition(position: any) {
        super._onPosition?.(position);
        if (Number.isFinite(position?.left) && Number.isFinite(position?.top)) this._savePosition(position.left, position.top);
    }

    /**
     * Escape closes every framed window first: the key stays, as the palette does. A player in Grimwild
     * mode cannot close it at all; only sync does, when the mode goes off.
     */
    async close(options: any = {}) {
        if (options.closeKey) return this;
        if (LegendApp.held && !options.pczmSync) return this;
        return super.close(options);
    }

    /** Closed by its close button: the key is turned off for this user, and the Key button shows it. */
    _onClose(options: any) {
        super._onClose?.(options);
        if (LegendApp.instance === this) LegendApp.instance = null;
        if (!LegendApp.closingForSync && LegendApp.openSetting) game.settings.set(MODULE_ID, "legendOpen", false);
        LegendApp.controlsChanged();
    }

    /** Draw the key again, if it is open: the scene, its map kind or its theme changed. */
    static refresh() {
        if (LegendApp.instance?.rendered) LegendApp.instance.render();
    }

    /** The Key button: open the key for this user, or close it. Held open (a player in Grimwild mode), it stays. */
    static async toggle(active: boolean) {
        if (LegendApp.held) {
            LegendApp.sync();
            return;
        }
        await game.settings.set(MODULE_ID, "legendOpen", !!active);
        LegendApp.sync();
    }

    /**
     * The Key button shows whether the key is open: the tools column and the palette are drawn again.
     * Core prepares the controls once and keeps a toggle's state until its button is clicked, so the
     * live state is written to the kept button first; closed by its own close control, the button
     * stayed pressed and its next click did nothing.
     */
    static controlsChanged() {
        const button: any = ui.controls?.controls?.pczm?.tools?.pczmLegend;
        if (button) button.active = LegendApp.wanted;
        if (ui.controls?.control?.name === "pczm") ui.controls.render();
        PaletteApp.refresh();
    }

    /**
     * Show the key while this user should see it and a map is on the canvas; otherwise close it. Called
     * when a Scene's map is drawn (pczmReady), when the mode or the client setting changes, and from the
     * Key button.
     */
    static sync() {
        // The layer's own ready hook comes while the canvas is still drawing (canvas.ready is not yet set).
        const show = LegendApp.wanted && !!canvas?.pczm?.loaded;
        if (show) {
            LegendApp.instance ??= new LegendApp();
            // Forced only to open it: a forced render brings the window to the front.
            LegendApp.instance.render({ force: !LegendApp.instance.rendered });
        } else if (LegendApp.instance) {
            const app = LegendApp.instance;
            LegendApp.instance = null;
            LegendApp.closingForSync = true;
            Promise.resolve(app.close({ animate: false, pczmSync: true })).finally(() => { LegendApp.closingForSync = false; });
        }
        LegendApp.controlsChanged();
    }
}
