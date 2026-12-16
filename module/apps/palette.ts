import { MODULE_ID, templatePath } from "../constants.js";
import { LayersApp } from "./layers.js";
import { cardHtml, cardsShown } from "../classes/tips.js";

const { api } = foundry.applications;

/**
 * The floating tool palette: the Point Crawl and Zone Maps tools, toggles and buttons in a small window you can drag
 * anywhere, instead of the tools column on Foundry's left bar (hidden while it shows). A client
 * setting, off by default. It shows only while the Point Crawl and Zone Maps control is active; the control's own
 * button stays on the left bar, since Foundry switches to the layer through it. The palette mirrors
 * Foundry's scene controls: a click does what the same button on the left bar does, except Layers, which
 * opens the layers in the palette itself, under the tools, and closes them again (kept in a client setting).
 */
export class PaletteApp extends api.HandlebarsApplicationMixin(api.ApplicationV2) {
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
            toggleHidden: LayersApp.toggleHidden,
            toggleLocked: LayersApp.toggleLocked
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
    /** The palette is being closed because the Point Crawl and Zone Maps control was left, not by its close button. */
    static closingForSync = false;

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

    static get savedPosition(): { left?: number, top?: number } {
        try { return game.settings.get(MODULE_ID, "palettePosition") ?? {}; } catch { return {}; }
    }

    constructor(options: any = {}) {
        const saved = PaletteApp.savedPosition;
        const left = Number.isFinite(saved.left) ? saved.left : 110;
        const top = Number.isFinite(saved.top) ? saved.top : 90;
        super(foundry.utils.mergeObject({ position: { left, top } }, options));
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
            drawing: tools.filter(t => !t.toggle && !t.button).map(view),
            // Toggles, then buttons, and "delete all objects" last, away from the rest.
            others: [
                ...tools.filter(t => t.toggle),
                ...tools.filter(t => t.button && t.name !== "clearObjects"),
                ...tools.filter(t => t.name === "clearObjects")
            ].map(view)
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

    /** Where it was dragged, kept for the next time (a client setting), a moment after the drag. */
    _savePosition = foundry.utils.debounce((left: number, top: number) => {
        game.settings.set(MODULE_ID, "palettePosition", { left: Math.round(left), top: Math.round(top) });
    }, 300);

    _onPosition(position: any) {
        super._onPosition?.(position);
        if (Number.isFinite(position?.left) && Number.isFinite(position?.top)) this._savePosition(position.left, position.top);
    }

    /**
     * Escape closes every framed window first, and would turn the palette off before the layer saw the
     * key (dropping a drawing, closing the menu): the palette stays, as Foundry's own tools column does.
     */
    async close(options: any = {}) {
        if (options.closeKey) return this;
        return super.close(options);
    }

    /** Closed by its close button: the palette is turned off, and the tools go back to the left bar. */
    _onClose(options: any) {
        super._onClose?.(options);
        if (PaletteApp.instance === this) PaletteApp.instance = null;
        if (!PaletteApp.closingForSync && PaletteApp.enabled) game.settings.set(MODULE_ID, "floatingPalette", false);
        document.body.classList.remove("pczm-palette-on");
    }

    /** Show the current tool and toggles again, when the palette is open. */
    static refresh() {
        if (PaletteApp.instance?.rendered) PaletteApp.instance.render();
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
            const app = PaletteApp.instance;
            PaletteApp.instance = null;
            PaletteApp.closingForSync = true;
            Promise.resolve(app.close({ animate: false })).finally(() => { PaletteApp.closingForSync = false; });
        }
    }
}
