import type { MapLayer, TextureCollection } from "../map-layer.js";
import type { ObjectType } from "../classes/object.js";
import type { Vec2 } from "../dto.js";
import { HALO_FRAGMENT, LINE_FRAGMENT, LINE_VERTEX, TINT_FRAGMENT } from "./shaders.js";
import { groupOf } from "../classes/groups.js";
import { maxTextureSize } from "../helpers/texture-size.js";
import { HALO_WIDTH } from "../constants.js";

/** The offsets of a halo's copies: rings at half and full width, so that thin art is covered between them. */
function haloOffsets(r: number): Vec2[] {
    const ring = (radius: number, n: number): Vec2[] =>
        Array.from({ length: n }, (_, i) => [radius * Math.cos(2 * Math.PI * i / n), radius * Math.sin(2 * Math.PI * i / n)] as Vec2);
    return [[0, 0], ...ring(r / 2, 8), ...ring(r, 16)];
}

/**
 * The map's drawing: the art's textures, the render targets and filters, the display objects kept
 * across redraws, and the redraw that renders the objects into the layer's sprite. Made once with the
 * layer, which outlives Scenes. The layer adds the sprite to itself in _draw and calls makeFilters,
 * disposeDisplays and releaseTargets where it did this work before; objects, tools and probes reach
 * all of it through the layer.
 */
export class MapRenderer {
    symbolTextures: TextureCollection = {};
    waypointTextures: TextureCollection = {};
    patternTextures: TextureCollection = {};
    /** Each art texture's load, settled when it loads or fails: listened for as the texture is made, since a failure is told once. */
    artLoads: Promise<void>[] = [];
    /** Symbol and waypoint art rasterised above its native size, made on first use (see texturesAt); `failed` when it cannot load. */
    sharpTextures = new Map<string, { icon: any, footprint: any, failed?: boolean }>();
    /** Images' textures by path: a texture, null while loading, false when it could not be loaded. */
    imageTextures = new Map<string, any>();

    // GPU render targets, made by the first redraw that has objects (_makeTargets) and destroyed with
    // the canvas (the layer's _tearDown, through releaseTargets).
    renderTexture: any;
    lineTexture: any;
    maskTexture: any;
    // Made in the layer's _draw. Declared only, so no constructor code is emitted for them.
    declare lineFilter: any;
    declare objectContainer: any;
    declare renderSprite: any;
    // The display objects of the last redraw: destroyed at the start of the next one (objects read
    // their sprite's size between redraws, so they cannot be destroyed straight after rendering).
    drawn: any[] = [];
    // The two symbol tints, one pass each over every symbol of that color (made in makeFilters).
    symbolFilter: any;
    selectedSymbolFilter: any;
    // The halo's color over every halo drawn at one alpha (a symbol's opacity, dimmed while hidden),
    // made on first use and kept for the canvas's life, by the alpha.
    haloFilters = new Map<number, any>();
    // One alpha filter per opacity and padding (and export scale), shared by every line and outline
    // faded as a whole at it.
    fadeFilters = new Map<string, any[]>();
    // Label sprites and line graphics kept across redraws, by object id. A drag redraws on every
    // mouse move, and rasterising every label and rebuilding every line each time was most of a big
    // map's redraw; now only what the drag moves is rebuilt, when its look (the key) changes.
    displayCache = new Map<string, { key: string, sprite: any }>();
    displayUsed = new Set<string>();

    /** The symbols' tint shader, and one filter per color of its own in use, kept for the canvas's life. */
    tintShader: string;
    tintFilters = new Map<string, any>();

    constructor(public layer: MapLayer) {}

    /** The art of CONFIG.pczm's symbols, waypoints and patterns as textures, loading in the background (once, with the layer). */
    makeTextures() {
        this.symbolTextures = Object.fromEntries(Object.entries(CONFIG.pczm.symbols).map(([key, value]: [string, any]) => {
            return [key, {
                icon: PIXI.Texture.from(value.icon),
                footprint: value.footprint ? PIXI.Texture.from(value.footprint) : undefined
            }];
        }));
        this.waypointTextures = Object.fromEntries(Object.entries(CONFIG.pczm.waypoints).map(([key, value]: [string, any]) => {
            return [key, {
                icon: PIXI.Texture.from(value.icon),
                footprint: value.footprint ? PIXI.Texture.from(value.footprint) : undefined
            }];
        }));
        this.patternTextures = Object.fromEntries(
            Object.entries(CONFIG.pczm.patterns)
                .filter(([key, value]: [string, any]) => value.texture)
                .map(([key, value]: [string, any]) => {
                    return [key, {
                        icon: PIXI.Texture.from(value.texture, { wrapMode: PIXI.WRAP_MODES.REPEAT }),
                        footprint: undefined
                    }];
                })
        );
        // The map waits for these before it is first drawn (MapLayer._texturesLoaded). Listened for now: a
        // file that fails tells it once, often before the first Scene is drawn, and was waited for forever.
        this.artLoads = [this.symbolTextures, this.waypointTextures, this.patternTextures]
            .flatMap(c => Object.values(c).flatMap(t => [t.icon, t.footprint]))
            .filter(t => t && !t.baseTexture.valid)
            .map(t => new Promise<void>(resolve => {
                t.baseTexture.once("loaded", () => resolve());
                t.baseTexture.once("error", () => resolve());
            }));
    }

    /** The filters, made again on every canvas draw and never destroyed. */
    makeFilters() {
        this.lineFilter = new PIXI.Filter(LINE_VERTEX, LINE_FRAGMENT, { screenDimensions: [canvas.dimensions.width, canvas.dimensions.height] });

        // Symbols are painted in one color each: one filter per color, over a container of every
        // symbol in it. A filter per sprite cost a render pass per symbol on every redraw.
        const tint = this.tintShader = TINT_FRAGMENT;
        this.symbolFilter = new PIXI.Filter(null, tint, { tintColor: this.layer._objectColor });
        this.selectedSymbolFilter = new PIXI.Filter(null, tint, { tintColor: this.layer._selectionColor });
        this.haloFilters.clear();
        this.fadeFilters.clear();
    }

    /**
     * The halo filter for one alpha. A halo is many copies of a symbol's art, overlapping: painted at
     * full alpha, then made see-through as a whole, or the overlaps of a faint symbol's copies would add up.
     */
    haloFilterAt(alpha: number): any {
        let filter = this.haloFilters.get(alpha);
        if (!filter) {
            filter = new PIXI.Filter(null, HALO_FRAGMENT, { tintColor: this.layer._haloColor, alpha });
            this.haloFilters.set(alpha, filter);
        }
        filter.uniforms.tintColor = this.layer._haloColor;
        return filter;
    }

    /**
     * The filters that fade a display object as a whole to this alpha: one shared alpha filter, its frame
     * padded by `padding` pixels around the display's bounds.
     */
    alphaFilters(alpha: number, padding = 0): any[] {
        const a = Math.round(alpha * 1000) / 1000;
        // An export at 2 or 4 times scales map coordinates in its projection, and a filter draws in map
        // coordinates at its own resolution: at the export's, or the stroke is drawn at 1x and stretched.
        const scale = (this.layer.exportScale ?? 1) > 1 ? this.layer.exportScale : 0;
        const key = `${a}:${padding}:${scale}`;
        let filters = this.fadeFilters.get(key);
        if (!filters) {
            const filter = new PIXI.AlphaFilter(a);
            filter.padding = padding;
            if (scale) filter.resolution = scale;
            filters = [filter];
            this.fadeFilters.set(key, filters);
        }
        return filters;
    }

    /** The canvas is going: the drawn and cached display objects, and the container they were drawn in. */
    disposeDisplays() {
        this._disposeDrawn();
        this._pruneDisplays(true);
        this.objectContainer?.destroy({ children: true });
        this.objectContainer = undefined;
    }

    /** After core destroyed the layer's children: the render targets, and what the next draw asks for again. */
    releaseTargets() {
        for (const texture of [this.renderTexture, this.lineTexture, this.maskTexture]) texture?.destroy(true);
        this.renderTexture = this.lineTexture = this.maskTexture = undefined;
        // Asked for again through the loader on the next draw, which may have freed them meanwhile.
        this.imageTextures.clear();
        this.tintFilters.clear();
        this.haloFilters.clear();
        this.fadeFilters.clear();
    }

    /** Destroy the previous redraw's display objects. Shared textures (icons, render targets) and cached displays are kept. */
    _disposeDrawn() {
        this.objectContainer?.removeChildren();
        for (const { sprite } of this.displayCache.values()) sprite.parent?.removeChild(sprite);
        this.drawn.forEach(c => c.destroy({ children: true }));
        this.drawn = [];
    }

    /**
     * An object's display object from the cache, or a new one from make() when the object is new or
     * its look (key) changed. Those not asked for during a redraw are destroyed at its end.
     */
    cachedDisplay(id: string, key: string, make: () => any): any {
        this.displayUsed.add(id);
        const hit = this.displayCache.get(id);
        if (hit?.key === key && !hit.sprite.destroyed) return hit.sprite;
        hit?.sprite.destroy(true);
        const sprite = make();
        this.displayCache.set(id, { key, sprite });
        return sprite;
    }

    _pruneDisplays(all = false) {
        for (const [id, { sprite }] of this.displayCache) {
            if (all || !this.displayUsed.has(id)) {
                sprite.parent?.removeChild(sprite);
                sprite.destroy(true);
                this.displayCache.delete(id);
            }
        }
        this.displayUsed.clear();
    }

    /**
     * A symbol's or waypoint's textures, rasterised for the scale they are drawn at. The plain ones
     * hold the art at its native size, which a big symbol stretched into a blur, so above scale 1 the
     * SVG is rasterised again at 2 or 4 times (with the same resolution, so the sprite's size is the
     * same). Those are made once, on first use; until one has loaded, the plain one is drawn and the
     * map is redrawn when it arrives.
     */
    texturesAt(config: "symbols" | "waypoints", plain: TextureCollection, key: string, scale: number): { icon: any, footprint: any } | undefined {
        // A symbol this build does not know is drawn as the collection's first, and keeps its own key.
        const known = plain[key] ? key : Object.keys(plain)[0];
        const fallback = plain[known];
        const resolution = scale <= 1 ? 1 : scale <= 2 ? 2 : 4;
        const art = CONFIG.pczm[config]?.[known];
        if (resolution === 1 || !art) return fallback;
        const id = `${config}:${known}:${resolution}`;
        let sharp = this.sharpTextures.get(id);
        if (!sharp) {
            const entry: { icon: any, footprint: any, failed?: boolean } = { icon: undefined, footprint: undefined };
            const make = (src: string | undefined) => {
                if (!src) return undefined;
                // Not PIXI.Texture.from: its cache is keyed by the URL alone, and would hand back the plain one.
                const texture = new PIXI.Texture(new PIXI.BaseTexture(src, { resolution, resourceOptions: { scale: resolution } }));
                if (!texture.baseTexture.valid) {
                    texture.baseTexture.once("loaded", () => this.layer.redraw());
                    // An export waits for the finer art: not for art that will never come.
                    texture.baseTexture.once("error", () => { entry.failed = true; });
                }
                return texture;
            };
            entry.icon = make(art.icon);
            entry.footprint = make(art.footprint);
            sharp = entry;
            this.sharpTextures.set(id, sharp);
        }
        const ready = sharp.icon?.baseTexture.valid && (!sharp.footprint || sharp.footprint.baseTexture.valid);
        return ready ? sharp : fallback;
    }

    /**
     * An image's texture, through Foundry's texture loader (which caches it), or null while it loads
     * and false when it cannot be loaded; the map is redrawn when the load ends. A texture the loader
     * has since freed is loaded again.
     */
    imageTexture(src: string): any {
        const known = this.imageTextures.get(src);
        if (known === null || known === false) return known;
        if (known && known.baseTexture && !known.baseTexture.destroyed && known.valid) return known;
        this.imageTextures.set(src, null);
        foundry.canvas.loadTexture(src).then((texture: any) => {
            this.imageTextures.set(src, texture ?? false);
            this.layer.redraw();
        });
        return null;
    }

    /**
     * Make the map's render targets, once there is something to draw: a Scene with no map pays for
     * none (they are each the canvas's size, and every Scene had three). A target bigger than the GPU
     * allows cannot be made at all, so a canvas that large is drawn at a lower resolution, as core
     * does for the fog of war.
     */
    _makeTargets() {
        const { width, height } = canvas.dimensions;
        const max = maxTextureSize();
        const size = { width, height, resolution: Math.min(1, max / Math.max(width, height)) };
        this.renderTexture = PIXI.RenderTexture.create(size);
        this.lineTexture = PIXI.RenderTexture.create(size);
        this.maskTexture = PIXI.RenderTexture.create(size);
        this.renderSprite.texture = this.renderTexture;
    }

    tintFilter(color: string): any {
        let filter = this.tintFilters.get(color);
        if (!filter || filter.destroyed) {
            filter = new PIXI.Filter(null, this.tintShader, { tintColor: foundry.utils.Color.from(color).rgb });
            this.tintFilters.set(color, filter);
        }
        return filter;
    }

    redraw(highQuality = true) {
        // Nothing to draw into before the canvas has drawn this layer (_draw makes the containers).
        if (!this.objectContainer) return;
        if (!this.renderTexture) {
            if (!this.layer.objects.length) return;
            this._makeTargets();
        }
        this._disposeDrawn();

        // A group this user hides (the Layers window) is not drawn for them.
        const hidden = this.layer.groups.hidden;
        const { layers, symbols } = this._buildDraw(obj => !hidden.includes(groupOf(obj)), !highQuality);
        this._pruneDisplays();
        this.layer.routes.update();

        // Areas first: a probe counts a redraw's area outlines in its first container.
        this.drawn = [layers.areas, layers.lines, layers.footprints, symbols, layers.images, layers.overAreas];

        if (!highQuality) {
            this.objectContainer.addChild(layers.images);
            this.objectContainer.addChild(layers.areas);
            this.objectContainer.addChild(layers.lines);
            this.objectContainer.addChild(layers.overAreas);
            this.objectContainer.addChild(symbols);
            canvas.app.renderer.render(this.objectContainer, { renderTexture: this.renderTexture, clear: true });
            return;
        }

        // The line and mask targets are reused: a fresh pair per redraw was never freed (PIXI's texture
        // GC skips render textures) and leaked two scene-sized textures per click.
        const lineContainer = this._renderLayers(layers, symbols, { render: this.renderTexture, lines: this.lineTexture, mask: this.maskTexture });
        this.drawn.push(lineContainer);
    }

    /**
     * Draw the objects `include` accepts into a fresh set of containers, in drawing order, each painted
     * by its filter: images, areas, areas over lines, lines and the symbols' footprints, and "symbols"
     * (halos, symbols in runs of one color, the selected ones, then labels). The caller renders and
     * disposes of them. `lowQuality` (a drag's redraw) fades see-through objects without filters.
     */
    _buildDraw(include: (obj: ObjectType) => boolean, lowQuality = false): { layers: any, symbols: any } {
        // Symbols, in drawing order, as runs of one color (null: the map's), each run a container painted
        // by its color's filter: a new run starts at each change of color, so a symbol brought to front
        // is drawn above the others whatever their colors.
        const runs: { color: string | null, container: any }[] = [];
        // Halos by alpha: one container each, made see-through as a whole by its filter.
        const halos = new Map<number, any>();
        const layers = {
            lowQuality,
            halo: (alpha: number) => {
                const key = Math.round(alpha * 1000) / 1000;
                let container = halos.get(key);
                if (!container) {
                    container = new PIXI.Container();
                    halos.set(key, container);
                }
                return container;
            },
            tinted: (color: string | null) => {
                const last = runs[runs.length - 1];
                if (last && last.color === color) return last.container;
                const container = new PIXI.Container();
                runs.push({ color, container });
                return container;
            },
            images: new PIXI.Container(),
            areas: new PIXI.Container(),
            overAreas: new PIXI.Container(),
            lines: new PIXI.Container(),
            footprints: new PIXI.Container(),
            symbols: new PIXI.Container(),
            selectedSymbols: new PIXI.Container(),
            labels: new PIXI.Container()
        }

        this.displayUsed.clear();
        this.layer.objects.forEach(obj => {
            if (include(obj)) obj.draw(layers);
            else obj.undraw();
        });

        this.symbolFilter.uniforms.tintColor = this.layer._objectColor;
        this.selectedSymbolFilter.uniforms.tintColor = this.layer._selectionColor;
        layers.symbols.filters = [this.symbolFilter];
        layers.selectedSymbols.filters = [this.selectedSymbolFilter];
        for (const { color, container } of runs) container.filters = [color ? this.tintFilter(color) : this.symbolFilter];
        // The most opaque halos first, as revealed ones were drawn before hidden ones.
        const haloContainers = [...halos].sort((a, b) => b[0] - a[0]).map(([alpha, container]) => {
            container.filters = [this.haloFilterAt(alpha)];
            return container;
        });
        // An export at 2 or 4 times scales map coordinates in its projection, and a filter draws in map
        // coordinates at its own resolution: at the export's, or the symbols and halos were drawn at 1x and
        // stretched. Unset (null) on the canvas, where a filter takes its target's.
        const resolution = (this.layer.exportScale ?? 1) > 1 ? this.layer.exportScale : null;
        for (const container of [layers.symbols, layers.selectedSymbols, ...runs.map(r => r.container), ...haloContainers]) {
            for (const filter of container.filters) filter.resolution = resolution;
        }
        // What is rendered as "symbols": the halos, both tints, then the labels above them.
        const symbols = new PIXI.Container();
        symbols.addChild(...haloContainers, layers.symbols, ...runs.map(r => r.container), layers.selectedSymbols, layers.labels);
        return { layers, symbols };
    }

    /**
     * Render built containers into a target, lines through the line filter (cut where symbols' footprints
     * are): images, areas, lines, areas over lines, symbols. `transform` places map coordinates in the
     * target (an export's area and scale); the line and mask targets are the render target's size.
     * Returns the line container, for the caller to dispose of.
     */
    _renderLayers(layers: any, symbols: any, targets: { render: any, lines: any, mask: any }, transform?: any, clear = true): any {
        const renderer = canvas.app.renderer;
        renderer.render(layers.lines, { renderTexture: targets.lines, clear: true, transform });
        renderer.render(layers.footprints, { renderTexture: targets.mask, clear: true, transform });

        const lineContainer = new PIXI.Container();
        const lineSprite = lineContainer.addChild(new PIXI.Sprite(targets.lines));
        lineSprite.filters = [this.lineFilter];
        this.lineFilter.uniforms.lineTexture = targets.lines;
        this.lineFilter.uniforms.maskTexture = targets.mask;
        // The filter finds a pixel's place in the line and mask targets by their size: the canvas's,
        // or an export's.
        this.lineFilter.uniforms.screenDimensions = [targets.lines.width, targets.lines.height];

        renderer.render(layers.images, { renderTexture: targets.render, clear, transform });
        renderer.render(layers.areas, { renderTexture: targets.render, clear: false, transform });
        renderer.render(lineContainer, { renderTexture: targets.render, clear: false });
        renderer.render(layers.overAreas, { renderTexture: targets.render, clear: false, transform });
        renderer.render(symbols, { renderTexture: targets.render, clear: false, transform });
        return lineContainer;
    }

    /**
     * A symbol's halo: its art stamped in rings of copies around it, and its footprint, where it has
     * one, filling its gaps; under every symbol, and painted in the halo color as a whole, at `alpha`
     * (the symbol's own).
     */
    stampHalo(layers: any, icon: any, footprint: any, x: number, y: number, scale: number, rotation: number, alpha: number) {
        const target = layers.halo?.(alpha);
        if (!target || !icon) return;
        const stamps: [any, Vec2][] = haloOffsets(HALO_WIDTH).map(offset => [icon, offset]);
        if (footprint) stamps.push([footprint, [0, 0]]);
        for (const [texture, [dx, dy]] of stamps) {
            const sprite = new PIXI.Sprite(texture);
            sprite.anchor.set(0.5);
            sprite.x = x + dx;
            sprite.y = y + dy;
            sprite.rotation = rotation;
            sprite.scale = { x: scale, y: scale };
            target.addChild(sprite);
        }
    }
}
