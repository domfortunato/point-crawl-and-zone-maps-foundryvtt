import { templatePath } from "../constants.js";
import { singletonApp } from "./singleton.js";

const { api } = foundry.applications;

type Rect = { x: number, y: number, width: number, height: number };

/**
 * The Export map window: the whole scene or a dragged area, as PNG, WebP or PDF (the image in the
 * browser's print dialog, where "Save as PDF" and the paper are chosen), at 1×, 2× or 4×, on a
 * transparent or white background or the scene's background picture. The drawing is the layer's
 * exportImage.
 */
export class ExportApp extends singletonApp(api.HandlebarsApplicationMixin(api.ApplicationV2)) {
    /** Only a Gamemaster exports the map (a player picked to draw has no Export button either). */
    static activate() {
        if (game.user.isGM) super.activate();
    }

    static DEFAULT_OPTIONS = {
        id: 'pczm-export',
        classes: ['pczm-export'],
        tag: 'form',
        window: {
            title: 'pczm.export.title',
            icon: 'fas fa-file-export'
        },
        position: { width: 380 },
        form: {
            submitOnChange: true,
            handler: ExportApp.onChange
        },
        actions: {
            pick: ExportApp.pick,
            export: ExportApp.export
        }
    };

    static PARTS = {
        main: {
            template: templatePath("export")
        }
    };

    /** The window, once opened. Its refresh() (singletonApp) shows it again for the Scene now on the canvas. */
    static instance: ExportApp;

    /** The area dragged on the map, and the Scene it was dragged on: another Scene's export is of the whole Scene. */
    picked: { sceneId: string, rect: Rect } | null = null;
    choices = { area: "scene", format: "png", scale: 1, background: "transparent", hidden: false };

    get rect(): Rect | null {
        return this.picked && this.picked.sceneId === canvas.scene?.id ? this.picked.rect : null;
    }

    /** The area exported, in map coordinates. */
    get area(): Rect {
        return this.choices.area === "picked" && this.rect ? this.rect : canvas.dimensions.sceneRect;
    }

    async _prepareContext(options: any) {
        if (!this.rect) this.choices.area = "scene";
        const area = this.area;
        const max = canvas.pczm.exporter.maxExportSize;
        const c = this.choices;
        const scales = [1, 2, 4].map(s => ({ value: s, label: game.i18n.format("pczm.export.scaleOption", { s }), selected: c.scale === s, disabled: Math.max(area.width, area.height) * s > max }));
        const scale = scales.find(s => s.selected && !s.disabled) ? c.scale : 1;
        return {
            choices: c,
            picked: !!this.rect,
            scales,
            pdf: c.format === "pdf",
            sceneBackground: !!canvas.pczm.exporter.sceneBackground,
            pixels: game.i18n.format("pczm.export.pixels", { width: Math.round(area.width * scale), height: Math.round(area.height * scale) }),
            tooBig: Math.max(area.width, area.height) * scale > max
        };
    }

    static async onChange(event: any, form: any, formData: any) {
        const data = formData.object;
        const c = this.choices;
        c.area = data.area === "picked" && this.rect ? "picked" : "scene";
        c.format = ["png", "webp", "pdf"].includes(data.format) ? data.format : "png";
        c.scale = [1, 2, 4].includes(Number(data.scale)) ? Number(data.scale) : 1;
        c.background = ["transparent", "white", "scene"].includes(data.background) ? data.background : "transparent";
        // A PDF has no transparency: paper is white.
        if (c.format === "pdf" && c.background === "transparent") c.background = "white";
        c.hidden = !!data.hidden;
        this.render();
    }

    /** Step aside while the area is dragged on the map. */
    static async pick(event: any, target: any) {
        await this.minimize();
        // The button keeps the focus, and core gives no key to a focused button in a form: Escape
        // would not cancel the pick until the map had been clicked.
        target?.blur?.();
        ui.notifications.info(game.i18n.localize("pczm.export.pickHint"));
        const rect = await canvas.pczm.exporter.pickRect();
        await this.maximize();
        if (rect && canvas.scene) {
            this.picked = { sceneId: canvas.scene.id, rect };
            this.choices.area = "picked";
            canvas.pczm.exporter.showRect(rect);
        }
        this.render();
    }

    static async export(event: any, target: any) {
        const c = this.choices;
        const fallback = game.i18n.localize("pczm.export.fileName");
        const name = (canvas.scene.name || fallback).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || fallback;
        try {
            const blob = await canvas.pczm.exportImage({
                rect: this.area,
                scale: c.scale,
                background: c.background,
                hidden: c.hidden,
                type: c.format === "webp" ? "image/webp" : "image/png"
            });
            if (c.format === "pdf") ExportApp.print(blob, name);
            else ExportApp.download(blob, `${name}.${c.format}`);
        } catch (err) {
            ui.notifications.error(err?.message ?? String(err));
        }
    }

    static download(blob: Blob, filename: string) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    /** The image alone in a new window, fitted to the page, and the print dialog over it. */
    static print(blob: Blob, name: string) {
        const url = URL.createObjectURL(blob);
        const win = window.open("", "_blank");
        if (!win) {
            ui.notifications.warn(game.i18n.localize("pczm.export.popupBlocked"));
            return;
        }
        const doc = win.document;
        doc.title = name;
        const style = doc.createElement("style");
        style.textContent = "@page { margin: 0; } html, body { margin: 0; height: 100%; } body { display: flex; align-items: center; justify-content: center; } img { max-width: 100%; max-height: 100vh; object-fit: contain; }";
        doc.head.appendChild(style);
        const img = doc.createElement("img");
        img.alt = game.i18n.localize("pczm.export.printTitle");
        img.addEventListener("load", () => win.print(), { once: true });
        img.src = url;
        doc.body.appendChild(img);
        win.addEventListener("afterprint", () => URL.revokeObjectURL(url), { once: true });
    }

    /**
     * Escape while the area is being picked: core closes every framed window first, this one included,
     * and the pick went with it. Kept open, the layer's own Escape cancels the pick and the window
     * comes back.
     */
    async close(options: any = {}) {
        if (options.closeKey && canvas.pczm?.capture) return this;
        canvas.pczm?.capture?.cancel();
        canvas.pczm?.clearPreview();
        return super.close(options);
    }
}
