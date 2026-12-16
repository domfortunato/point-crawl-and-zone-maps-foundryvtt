import type { MapLayer } from "../map-layer.js";
import type { ObjectType } from "./object.js";
import { maxTextureSize } from "../helpers/texture-size.js";
import { groupOf } from "./groups.js";
import { Text } from "../objects/text.js";

/**
 * The map's export: the map, or a rectangle of it, drawn afresh offscreen as an image file, and the
 * one-off drag that picks the rectangle. Made once with the layer; it keeps only the pick under way,
 * and every texture and container an export makes lives for that call.
 */
export class MapExporter {
    /** A one-off drag that takes the mouse from the tools: the export's area, or null when cancelled. */
    capture: { down: (pt: any) => void, move: (pt: any) => void, up: (pt: any) => void, cancel: () => void } | null = null;

    constructor(public layer: MapLayer) {}

    /** The background picture of the level being viewed (Foundry 14 keeps it on the Level, not the Scene). */
    get sceneBackground(): string | null {
        return (canvas.level ?? canvas.scene?.firstLevel)?.background?.src || null;
    }

    /** The largest image side the GPU can make. */
    get maxExportSize(): number {
        return maxTextureSize();
    }

    /**
     * The map, or a rectangle of it, as an image file: drawn afresh at `scale`, on a transparent or white
     * background or the scene's background picture, without the selection, the travel route or the
     * preview. Hidden objects are left out unless asked for (then drawn as if revealed); a group hidden
     * in the Layers window is left out too. PNG or WebP.
     */
    async exportImage({ rect, scale = 1, background = "transparent", hidden = false, type = "image/png" }:
        { rect?: { x: number, y: number, width: number, height: number }, scale?: number, background?: string, hidden?: boolean, type?: string } = {}): Promise<Blob> {
        // Hidden objects are the Gamemaster's, even in a picture.
        if (hidden && !game.user.isGM) throw new Error(game.i18n.localize("pczm.export.hiddenGM"));
        const layer = this.layer;
        const drawing = layer.renderer;
        if (!drawing.objectContainer) throw new Error(game.i18n.localize("pczm.export.notDrawn"));
        const r = rect ?? canvas.dimensions.sceneRect;
        const area = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
        const s = [1, 2, 4].includes(Number(scale)) ? Number(scale) : 1;
        const width = area.width * s, height = area.height * s;
        if (area.width < 1 || area.height < 1) throw new Error(game.i18n.localize("pczm.export.nothing"));
        if (Math.max(width, height) > this.maxExportSize) throw new Error(game.i18n.localize("pczm.export.tooBig"));
        const mime = type === "image/webp" ? "image/webp" : "image/png";

        const groupsHidden = layer.groups.hidden;
        const include = (o: ObjectType) => (hidden || o.isRevealed) && !groupsHidden.includes(groupOf(o));
        // Built without the selection, hidden objects as revealed if asked, symbol art at the export's
        // scale: set only while building, which awaits nothing, so the live canvas (redrawn while the
        // export waits) and any save in the meantime see the objects as they are.
        const build = () => {
            layer.exportView = { revealAll: hidden };
            layer.exportScale = s;
            try {
                return drawing._buildDraw(include);
            } finally {
                layer.exportView = null;
                layer.exportScale = 1;
            }
        };
        // Text rasterised at the export's scale: labels', and zones' names and tags.
        const textSprites = () => layer.objects.flatMap(o => o.textSprites());
        const resolutions = new Map<any, number>();
        const renderer = canvas.app.renderer;
        const textures: any[] = [];
        const containers: any[] = [];
        const dispose = () => {
            // The layer's cached sprites (labels, lines) are not ours to destroy: take them out first.
            for (const { sprite } of drawing.displayCache.values()) sprite.parent?.removeChild(sprite);
            containers.splice(0).forEach(c => c.destroy({ children: true }));
        };
        // The scene's background picture, loaded before anything is built: nothing may wait between the
        // real build and its render, or a live redraw in between (another user's save, art arriving)
        // takes the layer's cached sprites (lines, labels) back out of the export's containers.
        const sceneSrc = background === "scene" ? this.sceneBackground : null;
        const sceneTexture = sceneSrc ? await foundry.canvas.loadTexture(sceneSrc) : null;
        try {
            // A first draw starts the finer symbol art loading; wait for it, then draw for real.
            const warm = build();
            containers.push(...Object.values(warm.layers).filter(c => c instanceof PIXI.Container), warm.symbols);
            dispose();
            // The warm build gave the objects its sprites, now destroyed: the live map is drawn again, so
            // a hover, a click, a snap or a resize while the art loads reads live ones.
            layer.redraw();
            const end = Date.now() + 8000;
            while (Date.now() < end && [...drawing.sharpTextures.values()].some(t => !t.failed && ((t.icon && !t.icon.baseTexture.valid) || (t.footprint && !t.footprint.baseTexture.valid)))) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
            const { layers, symbols } = build();
            containers.push(...Object.values(layers).filter(c => c instanceof PIXI.Container), symbols);
            for (const sprite of textSprites()) {
                if (!sprite || resolutions.has(sprite)) continue;
                resolutions.set(sprite, sprite.resolution);
                sprite.resolution = Text.resolutionFor(sprite, Math.max(sprite.resolution, s));
            }

            const target = PIXI.RenderTexture.create({ width, height });
            const lines = PIXI.RenderTexture.create({ width, height });
            const mask = PIXI.RenderTexture.create({ width, height });
            textures.push(target, lines, mask);
            const transform = new PIXI.Matrix().translate(-area.x, -area.y).scale(s, s);

            const backdrop = new PIXI.Container();
            containers.push(backdrop);
            if (background === "white") {
                backdrop.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, width, height).endFill());
                renderer.render(backdrop, { renderTexture: target, clear: true });
            } else if (sceneSrc) {
                if (sceneTexture) {
                    const sr = canvas.dimensions.sceneRect;
                    const sprite = backdrop.addChild(new PIXI.Sprite(sceneTexture));
                    sprite.x = sr.x; sprite.y = sr.y; sprite.width = sr.width; sprite.height = sr.height;
                }
                renderer.render(backdrop, { renderTexture: target, clear: true, transform });
            } else {
                renderer.render(backdrop, { renderTexture: target, clear: true });
            }
            containers.push(drawing._renderLayers(layers, symbols, { render: target, lines, mask }, transform, false));

            const out = renderer.extract.canvas(target) as HTMLCanvasElement;
            return await new Promise<Blob>((resolve, reject) => out.toBlob(b => b ? resolve(b) : reject(new Error(game.i18n.localize("pczm.export.failed"))), mime, 0.95));
        } finally {
            for (const [sprite, resolution] of resolutions) if (!sprite.destroyed) sprite.resolution = resolution;
            dispose();
            textures.forEach(t => t.destroy(true));
            drawing.lineFilter.uniforms.lineTexture = drawing.lineTexture;
            drawing.lineFilter.uniforms.maskTexture = drawing.maskTexture;
            drawing.lineFilter.uniforms.screenDimensions = [canvas.dimensions.width, canvas.dimensions.height];
            layer.redraw();
        }
    }

    pickRect(): Promise<{ x: number, y: number, width: number, height: number } | null> {
        this.capture?.cancel();
        // The drag reaches the pick through the layer's stage handlers, attached only while it is the
        // active layer: from another layer, the pick switches to this one (core's activate switches the
        // scene controls with it).
        if (!this.layer.active) canvas.pczm.activate();
        return new Promise(resolve => {
            let start: any = null;
            const box = (a: any, b: any) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });
            const finish = (r: any) => {
                this.capture = null;
                this.layer.clearPreview();
                resolve(r);
            };
            this.capture = {
                down: pt => { start = { x: pt.x, y: pt.y }; },
                move: pt => {
                    if (!start) return;
                    this.showRect(box(start, pt));
                },
                up: pt => {
                    if (!start) return;
                    const r = box(start, pt);
                    finish(r.width > 4 && r.height > 4 ? r : null);
                },
                cancel: () => finish(null)
            };
        });
    }

    /** Outline a rectangle of the map in the preview (the export's area). */
    showRect(r: { x: number, y: number, width: number, height: number }) {
        this.layer.clearPreview();
        const width = 2 / (canvas.stage.scale.x || 1);
        this.layer.preview.addChild(new PIXI.Graphics().lineStyle(width, this.layer._selectionColorHex).drawRect(r.x, r.y, r.width, r.height));
    }
}
