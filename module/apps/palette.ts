import { MODULE_ID, templatePath } from "../constants.js";
import { LayersApp, groupActions } from "./layers.js";
import { cardHtml, cardsShown } from "../classes/tips.js";
import { floatingApp } from "./singleton.js";

const { api } = foundry.applications;

/**
 * The floating tool palette: the Point Crawl and Zone Maps tools, toggles and buttons in a small window you can drag
 * anywhere, instead of the tools column on Foundry's left bar (hidden while it shows). A client
 * setting, off by default. It shows only while the Point Crawl and Zone Maps control is active; the control's own
 * button stays on the left bar, since Foundry switches to the layer through it. The palette mirrors
 * Foundry's scene controls: a click does what the same button on the left bar does, except Layers, which
 * opens the layers in the palette itself, under the tools, and closes them again (kept in a client setting).
 */
export class PaletteApp extends floatingApp(api.HandlebarsApplicationMixin(api.ApplicationV2)) {
    static DEFAULT_OPTIONS = {
        id: 'pczm-palette',
        classes: ['pczm-palette'],
        window: {
            title: 'pczm.palette.title',
            icon: 'fas fa-map-location-dot',
            minimizable: false,
            resizable: false
        },
        position: { width: 'auto', height: 'auto' },
        actions: {
            tool: PaletteApp.onTool,
            ...groupActions
        }
    };

    static PARTS = {
        main: {
            template: templatePath("palette")
        },
        // The Layers window's rows, hidden while the palette's layers are closed.
        layers: {
            template: templatePath("layers")
        }
    };

    static instance: PaletteApp | null = null;
    static positionSetting = "palettePosition";
    static defaultPosition() {
        return { left: 110, top: 90 };
    }

    static get enabled(): boolean {
        try { return !!game.settings.get(MODULE_ID, "floatingPalette"); } catch { return false; }
    }

    /** Whether the palette shows the layers under its tools. */
    static get layersOpen(): boolean {
        try { return !!game.settings.get(MODULE_ID, "paletteLayers"); } catch { return false; }
    }

    /** Whether the palette is on screen, where its Layers button opens the layers in it. */
    static get shown(): boolean {
        return !!PaletteApp.instance?.rendered;
    }

    /** Open the layers in the palette, or close them. The Layers window, if open, closes: they are the same rows. */
    static async toggleLayers() {
        const open = !PaletteApp.layersOpen;
        if (open && LayersApp.instance?.rendered) await LayersApp.instance.close();
        await game.settings.set(MODULE_ID, "paletteLayers", open);
    }

    async _prepareContext(options: any) {
        const control = ui.controls.controls?.pczm;
        const tools = Object.values(control?.tools ?? {})
            .filter((t: any) => t.visible !== false)
            .sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0)) as any[];
        const current = ui.controls.control?.name === "pczm" ? ui.controls.tool?.name : null;
        const layersOpen = PaletteApp.layersOpen;
        const cards = cardsShown();
        const view = (t: any) => ({
            name: t.name,
            icon: t.icon,
            title: t.title,
            card: cards && !!t.toolclip,
            active: t.toggle ? !!t.active : t.name === "pczmLayers" ? layersOpen : (!t.button && t.name === current)
        });
        return {
            groups: canvas.pczm ? LayersApp.groupRows() : [],
            collapsed: !layersOpen,
            rows: [
                // The drawing tools; then toggles, then buttons, and "delete all objects" last, away from the rest.
                tools.filter(t => !t.toggle && !t.button),
                [
                    ...tools.filter(t => t.toggle),
                    ...tools.filter(t => t.button && t.name !== "clearObjects"),
                    ...tools.filter(t => t.name === "clearObjects")
                ]
            ].map(row => row.map(view))
        };
    }

    _onRender(context: any, options: any) {
        super._onRender?.(context, options);
        for (const button of this.element.querySelectorAll("[data-tool][data-toolclip]")) {
            button.addEventListener("pointerenter", PaletteApp.showCard, { once: true, passive: true });
        }
    }

    /** The first hover of a tool with a card fills in its tooltip and hovers it again, as core's scene controls do. */
    static async showCard(event: any) {
        const button = event.target;
        const card = ui.controls.controls?.pczm?.tools?.[button.dataset.tool]?.toolclip;
        if (!card) return;
        button.dataset.tooltipHtml = await cardHtml(card);
        delete button.dataset.toolclip;
        if (button.matches(":hover")) button.dispatchEvent(new event.constructor(event.type, event));
    }

    /** What the same button on the left bar does: pick a tool, flip a toggle, or run a button. */
    static onTool(event: any, target: any) {
        const name = target.dataset.tool;
        const tool = ui.controls.controls?.pczm?.tools?.[name];
        if (!tool) return;
        if (tool.button) {
            tool.onChange?.(event, true);
            return;
        }
        if (tool.toggle) {
            ui.controls.activate({ control: "pczm", toggles: { [name]: !tool.active } });
            return;
        }
        ui.controls.activate({ control: "pczm", tool: name });
    }

    /** Closed by its close button: the palette is turned off, and the tools go back to the left bar. */
    _onClose(options: any) {
        super._onClose(options);
        if (!options.pczmSync && PaletteApp.enabled) game.settings.set(MODULE_ID, "floatingPalette", false);
        document.body.classList.remove("pczm-palette-on");
    }

    /**
     * Show the palette while it is turned on and the Point Crawl and Zone Maps control is active, and hide the left bar's
     * tools column meanwhile; otherwise close it. Called when the scene controls render (a tool, a toggle
     * or a control changed) and when the setting changes.
     */
    static sync() {
        const show = PaletteApp.enabled && !!canvas?.ready && !!canvas.pczm && ui.controls?.control?.name === "pczm";
        document.body.classList.toggle("pczm-palette-on", show);
        if (show) {
            PaletteApp.instance ??= new PaletteApp();
            // Forced only to open it: a forced render brings the window to the front, and the controls are
            // drawn again often (a tool, a canvas draw, another package), lifting it over the window in use.
            PaletteApp.instance.render({ force: !PaletteApp.instance.rendered });
        } else if (PaletteApp.instance) {
            PaletteApp.closeForSync();
        }
    }
}
