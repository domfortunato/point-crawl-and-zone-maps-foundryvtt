import { ObjectData, ObjectType, UnknownObject } from "./classes/object.js";
import { Tool, ToolHotkey } from "./classes/tool.js";
import { Vec2, SnapType, SnapPoint } from "./dto.js";
import { length2, sub2 } from "./helpers/utils.js";
import { DrawLineTool } from "./tools/draw-line.js";
import { DrawSymbolTool } from "./tools/draw-symbol.js";
import { DrawWaypointTool } from "./tools/draw-waypoint.js";
import { DrawAreaTool } from "./tools/draw-area.js";
import { DrawZoneTool } from "./tools/draw-zone.js";
import { DrawTextTool } from "./tools/draw-text.js";
import { DrawImageTool } from "./tools/draw-image.js";
import { SelectTool } from "./tools/select-tool.js";
import { AdjustTool } from "./tools/adjust-tool.js";
import { ScenePropertiesApp } from "./apps/scene-properties.js";
import { LayersApp } from "./apps/layers.js";
import { ExportApp } from "./apps/export.js";
import { PaletteApp } from "./apps/palette.js";
import { Text } from "./objects/text.js";
import { MapImage } from "./objects/image.js";
import { Area } from "./objects/area.js";
import { Zone } from "./objects/zone.js";
import { DocumentLinks } from "./classes/links.js";
import { TravelRoutes } from "./classes/routes.js";
import { MapClipboard } from "./classes/clipboard.js";

const { layers } = foundry.canvas;

interface LayerData {
    objects: ObjectData[];
    // The content color, "#rrggbb". Maps saved before it existed have only isLightMode.
    color?: string;
    // Saved beside the color as its nearest of white (true) and black, for builds that know only those.
    isLightMode?: boolean;
    symbolScale?: number;
    labelFont?: string;
    /** The halo behind symbols and labels: true when on, null when off. */
    halo?: boolean | null;
    /** The halo's color, "#rrggbb", or null for the content color's opposite. */
    haloColor?: string | null;
    /** The theme last picked (a CONFIG.pczm.themes key), or null for none. */
    theme?: string | null;
}

/** The settings part of a map as settingsOf writes it (flags.point-crawl-and-zone-maps.map). */
interface MapSettings {
    color: string;
    isLightMode: boolean;
    symbolScale: number | undefined;
    labelFont: string | undefined;
    halo: true | null;
    haloColor: string | null;
    theme: string | null;
}

interface InterfaceState {
    selectedIds: string[];
}

/** One object an edit touched: what it was (null: the edit made it) and where it stood. */
interface ObjectChange {
    id: string;
    index: number;
    before: ObjectData | null;
}

/** One undoable edit: the objects it changed, made or removed. */
interface HistoryEntry {
    changes: ObjectChange[];
}

/** A mouse button held on the stage: where it went down (on screen and on the map), where it is now, and whether it is a drag. */
interface PointerPress {
    screenOrigin: { x: number, y: number };
    origin: any;
    destination: any;
    isDragging?: boolean;
    timer?: any;
}

export type TextureCollection = Record<string, { icon: any, footprint: any }>;

export class MapLayer extends (layers.InteractionLayer as InteractionLayerConstructor) {
    static MaxUndo = 100;

    objects: ObjectType[] = [];
    placeables: any[] = [];

    // This user's own edits, newest last. Each holds only the objects it touched, so an undo takes
    // back that edit and leaves alone whatever another Gamemaster drew meanwhile; whole-map
    // snapshots wiped it.
    undoHistory: HistoryEntry[] = [];
    // Edits undone, newest last, each held as what it put back (so redoing is undoing the undo).
    // A new edit clears it.
    redoHistory: HistoryEntry[] = [];
    // The map as last saved or loaded, deep-copied: an edit is the difference from it.
    baseline: LayerData | undefined;
    /**
     * Whether the viewed Scene's map is loaded, so an edit can be told from it. False from the layer's
     * tear-down until _draw has read the Scene again: in between the layer holds no objects, and the
     * same Scene drawn again (a level, a theme, another module's canvas.draw) keeps it so across the
     * texture load, so an edit confirmed then (a dialog, the scene settings, the API) was the whole
     * map deleted.
     */
    loaded = false;
    /** The save running or last run, which the next one waits for, and how many are queued or running. */
    saveQueue: Promise<void> = Promise.resolve();
    pendingSaves = 0;
    /** Other users' saves that came in during a drag, taken in after it. */
    deferredMerges: any[] = [];

    tools: Record<string, Tool> = {};
    activeTool: Tool | null;
    /** Document links: the pointer on linked objects on every layer, the link dialog, drops. */
    links = new DocumentLinks(this);
    /** The travel route between two selected symbols, drawn over the map in this client only. */
    routes = new TravelRoutes(this);
    revealNewObjects = true;
    adjustLinked = true;

    symbolTextures: TextureCollection = {};
    waypointTextures: TextureCollection = {};
    patternTextures: TextureCollection = {};
    /** Symbol and waypoint art rasterised above its native size, made on first use (see texturesAt). */
    sharpTextures = new Map<string, { icon: any, footprint: any }>();
    /** Images' textures by path: a texture, null while loading, false when it could not be loaded. */
    imageTextures = new Map<string, any>();

    color = MapLayer.defaultColor;
    symbolScale = 1.0;
    labelFont = MapLayer.defaultLabelFont;
    halo = false;
    haloColor: string | null = null;
    theme: string | null = null;

    static defaultColor = "#000000";
    /** How far the halo reaches beyond a symbol's art and a label's glyphs, in Scene pixels. */
    static haloWidth = 4;

    /** A saved map's color: its own, or, saved before there was one, the black or white it had. */
    static colorOf(data: { color?: string, isLightMode?: boolean } | undefined): string {
        const c = data?.color;
        if (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
        return data?.isLightMode ? "#ffffff" : MapLayer.defaultColor;
    }

    /** Whether a color is nearer white than black, by its luma. */
    static isLight(color: string): boolean {
        const [r, g, b] = foundry.utils.Color.from(color).rgb;
        return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
    }

    /** A saved halo color, or null (automatic) when there is none or it is not a color. */
    static haloColorOf(c: any): string | null {
        return typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null;
    }

    /** The settings part of a map, as it is saved in flags.point-crawl-and-zone-maps.map. */
    static settingsOf(data: { color?: string, isLightMode?: boolean, symbolScale?: number, labelFont?: string, halo?: boolean | null, haloColor?: string | null, theme?: string | null } | undefined): MapSettings {
        const color = MapLayer.colorOf(data);
        return {
            color, isLightMode: MapLayer.isLight(color), symbolScale: data?.symbolScale, labelFont: data?.labelFont,
            halo: data?.halo ? true : null,
            haloColor: MapLayer.haloColorOf(data?.haloColor),
            theme: typeof data?.theme === "string" && data.theme ? data.theme : null
        };
    }

    /**
     * The theme whose symbols and line styles the tools show: the map's, or with none, the first.
     * A theme this build does not know (another package's, now off) shows everything.
     */
    get toolTheme(): any {
        const themes = CONFIG.pczm.themes ?? {};
        return this.theme ? themes[this.theme] : themes[Object.keys(themes)[0]];
    }

    /** The entries of a collection (CONFIG.pczm.symbols, .lineStyles) that the theme lists, in its order. */
    themed(collection: Record<string, any>, list: "symbols" | "lineStyles"): Record<string, any> {
        const keys: string[] | undefined = this.toolTheme?.[list];
        const known = keys?.filter(k => k in collection);
        if (!known?.length) return collection;
        return Object.fromEntries(known.map(k => [k, collection[k]]));
    }

    /**
     * Pick a theme: its color, label font, halo and background picture. A background picture a theme
     * put in before is replaced, so switching does not stack them; the values stay editable afterwards.
     * A Scene setting, not undoable as the others are not: it is saved without an undo record, so
     * Ctrl+Z takes back the edit before it, and the picture is not part of the next edit.
     */
    async applyTheme(id: string) {
        const theme = CONFIG.pczm.themes?.[id];
        if (!theme) return;
        // An edit still waiting to be recorded (a slide) is recorded first, apart from the theme.
        this.recordNow();
        this.theme = id;
        if (MapLayer.haloColorOf(theme.color)) this.color = theme.color.toLowerCase();
        if (CONFIG.pczm.labelFonts.includes(theme.labelFont)) this.labelFont = theme.labelFont;
        this.halo = !!theme.halo;
        this.haloColor = MapLayer.haloColorOf(theme.haloColor);
        const backgrounds = new Set(Object.values(CONFIG.pczm.themes).map((t: any) => t.background).filter(b => b));
        const old = this.objects.filter(o => o instanceof MapImage && backgrounds.has(o.src));
        this.objects = this.objects.filter(o => !old.includes(o));
        if (theme.background) {
            const r = canvas.dimensions.sceneRect;
            const image = new MapImage();
            image.construct(theme.background, [r.x, r.y, r.width, r.height]);
            image.isRevealed = true;
            // Under everything already on the map.
            image.sort = Math.min(0, ...this.objects.map(o => o.sort)) - 1;
            this.objects.unshift(image);
        }
        this.setSelection();
        this.redraw();
        await this.dataChanged();
        // A symbol or line tool already open shows the new theme's sets.
        if (this.active && this.activeTool) this.activateTool(game.activeTool);
    }

    /** The halo's color as drawn: the picked one, or the content color's opposite of black and white. */
    get haloColorShown(): string {
        return this.haloColor ?? (this.isLightMode ? "#000000" : "#ffffff");
    }

    get isLightMode(): boolean {
        return MapLayer.isLight(this.color);
    }

    static get defaultLabelFont(): string {
        return CONFIG.pczm?.labelFonts?.[0] ?? "Alegreya";
    }

    // GPU render targets, made once per canvas draw in _draw and destroyed in _tearDown.
    renderTexture: any;
    lineTexture: any;
    maskTexture: any;
    // Made in _draw. Declared only, so no constructor code is emitted for them.
    declare lineFilter: any;
    declare objectContainer: any;
    declare renderSprite: any;
    declare preview: any;
    // The display objects of the last redraw: destroyed at the start of the next one (objects read
    // their sprite's size between redraws, so they cannot be destroyed straight after rendering).
    drawn: any[] = [];
    // The two symbol tints, one pass each over every symbol of that color (made in _draw).
    symbolFilter: any;
    selectedSymbolFilter: any;
    // The halo's color over every revealed symbol's halo, and over hidden ones' at the hidden alpha.
    haloFilter: any;
    hiddenHaloFilter: any;
    // Label sprites and line graphics kept across redraws, by object id. A drag redraws on every
    // mouse move, and rasterising every label and rebuilding every line each time was most of a big
    // map's redraw; now only what the drag moves is rebuilt, when its look (the key) changes.
    displayCache = new Map<string, { key: string, sprite: any }>();
    displayUsed = new Set<string>();

    // Sorting in the primary group (see _draw).
    elevation = 0;
    sortLayer = 0;
    sort = 1;

    // Stage handlers bound once, so _deactivate removes exactly what _activate added.
    stageHandlers: Record<string, (event: any) => void>;
    // The left and right buttons held now, and the last left click (a second within 250 ms and 3 px is a double click).
    declare interactionData: PointerPress | undefined;
    declare lastInteractionData: PointerPress | undefined;
    declare interactionDataRight: PointerPress | undefined;

    // The name core records to restore the active layer after a canvas redraw, and the scene
    // control activate() switches to. Unset, it was "", so a redraw dropped the GM onto Tokens.
    static get layerOptions() {
        return foundry.utils.mergeObject(super.layerOptions, { name: "pczm" });
    }

    constructor() {
        super();

        this.tools = {
            selectObject: new SelectTool(this),
            adjustObject: new AdjustTool(this),
            drawLine: new DrawLineTool(this),
            drawSymbol: new DrawSymbolTool(this),
            drawWaypoint: new DrawWaypointTool(this),
            drawArea: new DrawAreaTool(this),
            drawZone: new DrawZoneTool(this),
            drawText: new DrawTextTool(this),
            drawImage: new DrawImageTool(this)
        };
        this.activeTool = this.tools['selectObject'];
        this.stageHandlers = {
            mousedown: this._leftMouseDown.bind(this),
            mouseup: this._leftMouseUp.bind(this),
            rightdown: this._rightMouseDown.bind(this),
            rightup: this._rightMouseUp.bind(this),
            pointermove: this._pointerMove.bind(this),
            pointerout: this._pointerOut.bind(this)
        };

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

        Hooks.on("dropCanvasData", (board, data) => this.links.onDrop(data));

        // Another user's save: take in the objects it names. This client's own saves are already on
        // its canvas, and so are any of its edits still on their way to the server.
        Hooks.on("updateScene", (obj, updates, options, userId) => {
            if (updates.flags?.["point-crawl-and-zone-maps"]) MapLayer._announceChanges(obj, updates.flags["point-crawl-and-zone-maps"], userId);
            if (obj === canvas.scene && updates.flags?.["point-crawl-and-zone-maps"] && userId !== game.user.id) {
                this._mergeRemote(updates.flags["point-crawl-and-zone-maps"]);
            }
        });

        // A canvas draw restores the active layer (layerOptions.name) and only afterwards clears every
        // stage listener (Canvas#addListeners: stage.removeAllListeners()), then fires canvasReady. So
        // when this layer is the one restored, its handlers are put back here.
        // The tool too: Canvas#tearDown deactivated the layer (clearTool), and activating it again with
        // the same control and tool calls no tool's onChange, so nothing else would bring it back.
        Hooks.on("canvasReady", () => {
            this.links.attach();
            if (this.active) {
                this._attachStageHandlers();
                if (!this.activeTool && this.tools[game.activeTool]) this.activateTool(game.activeTool);
            }
            ScenePropertiesApp.refresh();
        });
    }

    /**
     * preUpdateScene: when a Scene is resized with autoReposition (its config window sets it when
     * the Scene has a background), core moves every placeable to keep its place on the background.
     * Move the map the same way, in the same update; it used to stay put and slide off its places.
     * Runs after core's own _preUpdate, so the transform is core's: scale by the size change, then
     * offset to the new Scene rectangle.
     */
    static onPreUpdateScene(scene: any, changed: any, options: any) {
        if (!options?.autoReposition) return;
        const data = MapLayer.readFlag(scene);
        if (!data?.objects?.length) return;

        const dims: Record<string, any> = {};
        for (const key of ["width", "height", "padding", "shiftX", "shiftY", "grid"]) {
            if (key in changed) dims[key] = foundry.utils.deepClone(changed[key]);
        }
        const updated = scene.clone(dims);
        const sx = updated.width / scene.width;
        const sy = updated.height / scene.height;
        const ox = updated.dimensions.sceneX - sx * scene.dimensions.sceneX;
        const oy = updated.dimensions.sceneY - sy * scene.dimensions.sceneY;
        if (![sx, sy, ox, oy].every(Number.isFinite) || (sx === 1 && sy === 1 && ox === 0 && oy === 0)) return;

        const move = ([x, y]: Vec2): Vec2 => [x * sx + ox, y * sy + oy];
        const objects = data.objects.map(o => {
            const cls = CONFIG.pczm.objectTypes[o?.type];
            return cls ? cls.moveData(o, move) : o;
        });
        // Only the points move, and every object's keys stay the same, so a plain merge is exact.
        for (const o of objects) foundry.utils.setProperty(changed, `flags.point-crawl-and-zone-maps.objects.${o.id}`, o);
    }

    /**
     * The map saved on a Scene, sorted for drawing, or undefined when it has none.
     * `flags.point-crawl-and-zone-maps.objects` holds each object under its own id and `flags.point-crawl-and-zone-maps.map` the
     * settings, so a save sends only the objects it changed and the server merges saves of different
     * objects from different Gamemasters. Settings saved before anything is drawn leave only `map`.
     */
    static readFlag(scene: any): LayerData | undefined {
        const flag = scene?.flags?.["point-crawl-and-zone-maps"];
        if (!flag?.objects && !flag?.map) return undefined;
        const objects = Object.entries((flag.objects ?? {}) as Record<string, ObjectData>)
            .filter(([key, o]) => MapLayer.isObjectEntry(key, o))
            .map(([, o]) => o)
            .sort(MapLayer.compareSort);
        return { ...(flag.map ?? {}), objects };
    }

    /**
     * Whether an entry of `flags.point-crawl-and-zone-maps.objects` is an object: it has a type and is filed under its
     * own id. An edit merged into a key another Gamemaster's save had just deleted leaves only the
     * edited keys there, with neither.
     */
    static isObjectEntry(key: string, o: any): boolean {
        return !!o && typeof o === "object" && typeof o.type === "string" && o.id === key;
    }

    /** Deletions for every entry of a Scene's `flags.point-crawl-and-zone-maps.objects` that is not an object. */
    static strayDeletions(scene: any): Record<string, any> {
        const update: Record<string, any> = {};
        for (const [key, o] of Object.entries(scene?.flags?.["point-crawl-and-zone-maps"]?.objects ?? {})) {
            if (!MapLayer.isObjectEntry(key, o)) Object.assign(update, MapLayer._deletion("flags.point-crawl-and-zone-maps.objects", key));
        }
        return update;
    }

    static compareSort(a: { sort?: number, id: string }, b: { sort?: number, id: string }): number {
        return ((a.sort ?? 0) - (b.sort ?? 0)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    }

    /** The update that takes a Scene's map from one state to the next, or null when nothing differs. */
    static flagUpdate(from: LayerData | undefined, to: LayerData): Record<string, any> | null {
        const update: Record<string, any> = {};
        const before = new Map((from?.objects ?? []).map(o => [o.id, o]));
        for (const o of to.objects) {
            const was = before.get(o.id);
            before.delete(o.id);
            if (!was || JSON.stringify(was) !== JSON.stringify(o)) update[`flags.point-crawl-and-zone-maps.objects.${o.id}`] = o;
        }
        for (const id of before.keys()) Object.assign(update, MapLayer._deletion("flags.point-crawl-and-zone-maps.objects", id));
        const settings = MapLayer.settingsOf(to);
        const oldSettings = from && MapLayer.settingsOf(from);
        if (JSON.stringify(settings) !== JSON.stringify(oldSettings)) update["flags.point-crawl-and-zone-maps.map"] = settings;
        return Object.keys(update).length ? update : null;
    }

    /** Remove a key in an update (Foundry 14's ForcedDeletion operator). */
    static _deletion(parent: string, key: string): Record<string, any> {
        return { [`${parent}.${key}`]: new foundry.data.operators.ForcedDeletion() };
    }

    /** Add the stage handlers; safe to repeat, since each is removed by identity first. */
    _attachStageHandlers() {
        for (const [type, handler] of Object.entries(this.stageHandlers)) {
            canvas.stage.removeEventListener(type, handler);
            canvas.stage.addEventListener(type, handler);
        }
    }

    _detachStageHandlers() {
        for (const [type, handler] of Object.entries(this.stageHandlers)) {
            canvas.stage.removeEventListener(type, handler);
        }
    }

    // Core's activate()/deactivate() call these only on a real change of state. The handlers are
    // bound once and removed by identity: a fresh .bind() would match nothing, and a set of
    // listeners piled up on every visit to the layer.
    // The undo record is cleared on leaving the layer and with the canvas (_tearDown), not on coming
    // to it: an edit a macro made through the API while the Gamemaster was on another layer stays
    // undoable when they switch to Point Crawl and Zone Maps.
    _activate() {
        this._attachStageHandlers();
    }

    _deactivate() {
        // An export area being picked is given up: the drag would go to another layer's tools.
        this.capture?.cancel();
        this.recordNow();
        this._detachStageHandlers();
        this.interactionData = undefined;
        this.interactionDataRight = undefined;
        // Takes the tool's option bar and preview off screen; the tool's own onChange(true)
        // re-activates it when the GM comes back to the control.
        this.clearTool();
        this.routes.clear();
        this.undoHistory = [];
        this.redoHistory = [];
    }

    activateTool(tool: string) {
        // A drag the old tool began is not the new one's to finish.
        this.cancelDrag();
        this.clearTool();
        this.activeTool = this.tools[tool];
        if (this.activeTool) this.activeTool.activation = {};
        this.activeTool?.activate();
        this.redraw();
        // Foundry marks the tool on the left bar in place, without a render: the palette follows here.
        PaletteApp.refresh();
    }

    clearTool() {
        this.activeTool?.deactivate();
        if (this.activeTool) this.activeTool.activation = null;
        this.activeTool = null;
        this.clearPreview();
    }

    /** Remove and destroy the preview's graphics: they are always made fresh, and a Graphics holds GPU buffers until destroyed. */
    clearPreview() {
        this.preview?.removeChildren().forEach(c => c.destroy({ children: true }));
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

    hotkeyPressed(key: ToolHotkey) {
        this.activeTool?.hotkeyPressed(key);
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
            const make = (src: string | undefined) => {
                if (!src) return undefined;
                // Not PIXI.Texture.from: its cache is keyed by the URL alone, and would hand back the plain one.
                const texture = new PIXI.Texture(new PIXI.BaseTexture(src, { resolution, resourceOptions: { scale: resolution } }));
                if (!texture.baseTexture.valid) texture.baseTexture.once("loaded", () => this.redraw());
                return texture;
            };
            sharp = { icon: make(art.icon), footprint: make(art.footprint) };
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
            this.redraw();
        });
        return null;
    }

    /**
     * Move images one place up (1) or down (-1) among the map's images, as one edit: each swaps its
     * drawing order with the next image that way. Other objects are drawn above every image anyway.
     */
    reorderImages(images: MapImage[], direction: 1 | -1) {
        const all = this.objects.filter(o => o instanceof MapImage).sort(MapLayer.compareSort) as MapImage[];
        const moving = new Set(images);
        const order = direction > 0 ? [...all].reverse() : all;
        let changed = false;
        for (const image of order) {
            if (!moving.has(image)) continue;
            const i = all.indexOf(image);
            const other = all[i + direction];
            if (!other || moving.has(other)) continue;
            [image.sort, other.sort] = [other.sort, image.sort];
            [all[i], all[i + direction]] = [other, image];
            changed = true;
        }
        if (!changed) return;
        this.objects.sort(MapLayer.compareSort);
        this.registerHistory();
        this.redraw();
    }

    /**
     * Draw objects above (front) or below (back) every other object, as one edit, keeping their order
     * among themselves. The drawing order only counts within a group: images, areas, lines, then
     * symbols, waypoints and labels are each drawn above the one before, whatever their order.
     */
    reorderObjects(objects: ObjectType[], where: "front" | "back") {
        const moving = [...objects].sort(MapLayer.compareSort);
        if (!moving.length) return;
        const set = new Set(moving);
        const others = this.objects.filter(o => !set.has(o)).map(o => o.sort ?? 0);
        if (!others.length) return;
        if (where === "front") {
            const top = Math.max(...others);
            moving.forEach((o, i) => { o.sort = top + 1 + i; });
        } else {
            const bottom = Math.min(...others);
            moving.forEach((o, i) => { o.sort = bottom - moving.length + i; });
        }
        this.objects.sort(MapLayer.compareSort);
        this.registerHistory();
        this.redraw();
    }

    /** Draw areas over the lines (a lake over a road) or back under them, as one edit. */
    setAreasOver(areas: ObjectType[], over: boolean) {
        const changed = areas.filter(a => a instanceof Area && a.over !== over) as Area[];
        if (!changed.length) return;
        changed.forEach(a => { a.over = over; });
        this.registerHistory();
        this.redraw();
    }

    /** The groups the Layers window shows, bottom to top, as they are drawn. */
    static Groups = ["images", "areas", "zones", "lines", "symbols", "labels"];

    /** An object's group: waypoints go with symbols; an unknown object has none. */
    static groupOf(obj: ObjectType): string | null {
        switch ((obj.constructor as any).type) {
            case "image": return "images";
            case "area": return "areas";
            case "zone": return "zones";
            case "line": return "lines";
            case "symbol": case "waypoint": return "symbols";
            case "text": return "labels";
            default: return null;
        }
    }

    /** The groups this user hides and locks (a client setting). */
    get groups(): { hidden: string[], locked: string[] } {
        let value: any;
        try { value = game.settings.get("point-crawl-and-zone-maps", "groups"); } catch { value = null; }
        const list = (v: any) => Array.isArray(v) ? v.filter((g: any) => MapLayer.Groups.includes(g)) : [];
        return { hidden: list(value?.hidden), locked: list(value?.locked) };
    }

    /** The objects this user's tools can click, box or grab: those in groups neither hidden nor locked. */
    get pickable(): ObjectType[] {
        const { hidden, locked } = this.groups;
        if (!hidden.length && !locked.length) return this.objects;
        return this.objects.filter(o => {
            const group = MapLayer.groupOf(o);
            return !hidden.includes(group) && !locked.includes(group);
        });
    }

    /** Hide or lock a group for this user, or show or unlock it. */
    async setGroup(group: string, kind: "hidden" | "locked", on: boolean) {
        if (!MapLayer.Groups.includes(group)) return;
        const groups = this.groups;
        const list = new Set(groups[kind]);
        if (on) list.add(group); else list.delete(group);
        await game.settings.set("point-crawl-and-zone-maps", "groups", { ...groups, [kind]: [...list] });
    }

    /** The groups changed: what can no longer be picked is deselected, and the map drawn again. */
    groupsChanged() {
        const pickable = new Set(this.pickable);
        if (this.selection.some(o => !pickable.has(o))) this.setSelection(...this.selection.filter(o => pickable.has(o)));
        if (this.renderTexture) this.redraw();
        this.activeTool?.stateInvalidated?.();
        LayersApp.refresh();
    }

    /** Make each image cover the Scene, so one can be the map's background. */
    fitImagesToScene(images: MapImage[]) {
        const r = canvas.dimensions.sceneRect;
        for (const image of images) image.rect = [r.x, r.y, r.width, r.height];
        if (images.length) {
            this.registerHistory();
            this.redraw();
        }
    }

    /**
     * Resize every object in the list that has a size, each kept within its own range. A label linked
     * to a symbol that grows moves out with the symbol's edge, and a linked label that grows moves out
     * by half its own growth, so neither ends up over the other. Not recorded: the caller records it.
     * Whether anything changed.
     */
    resizeObjects(objects: ObjectType[], next: (size: number) => number): boolean {
        let changed = false;
        for (const obj of objects) {
            const range = obj.sizeRange;
            const old = (obj as any).size;
            if (!range || typeof old !== "number") continue;
            const size = obj.clampSize(next(old));
            if (size === old) continue;
            changed = true;
            const height = (obj as any).sprite?.height ?? 0;
            (obj as any).size = size;
            // The drawn height scales with the size; the gap from the anchor is half of it.
            const grow = height * (size / old - 1) / 2;
            if (obj instanceof Text) {
                if (obj.point.sourceObject) Text.pushOut(obj, grow);
            } else {
                for (const label of this.objects) {
                    if (label instanceof Text && label.point.sourceObject === obj) Text.pushOut(label, grow);
                }
            }
        }
        return changed;
    }

    /**
     * Grow or shrink the sized objects of the selection by half a size, and its areas by a quarter
     * (shrinking by the inverse, so [ takes back ]), as one edit.
     */
    stepSizes(delta: number) {
        const areas = this.selection.filter(o => o instanceof Area) as Area[];
        areas.forEach(a => a.scale(delta > 0 ? 1.25 : 0.8));
        if (this.resizeObjects(this.selection, size => size + delta) || areas.length) {
            this.registerHistory();
            this.redraw();
        }
    }

    clear(withUndo: boolean = true) {
        this.objects = [];

        if (withUndo) {
            this.registerHistory();
        }
        // this.quadtree.clear();
    }

    addObject(obj: ObjectType) {
        obj.isRevealed = this.revealNewObjects;
        // Drawn above everything already there; kept for good, so other objects never shift.
        obj.sort = this.objects.reduce((m, o) => Math.max(m, o.sort ?? 0), 0) + 1;
        this.objects.push(obj);

        this.registerHistory();
        this.redraw();
    }

    // Core sends Ctrl+C, Ctrl+X and Ctrl+V to the active layer's handlers; each says whether it acted.

    _onCopyKey(event): boolean {
        return this.copySelection();
    }

    _onCutKey(event): boolean {
        if (!this.copySelection()) return false;
        this.deleteObjects(...this.selection);
        return true;
    }

    _onPasteKey(event): boolean {
        if (!MapClipboard.objects?.length) return false;
        const { x, y } = canvas.mousePosition;
        this.pasteObjects(MapClipboard.objects, { at: [x, y] });
        return true;
    }

    /** Copy the selection to this client's clipboard; whether there was one. */
    copySelection(): boolean {
        const selection = this.selection;
        if (!selection.length) return false;
        MapClipboard.objects = MapClipboard.copyOf(this, selection);
        // The Paste key as bound (core's; Cmd on a Mac, or rebound).
        const binding = game.keybindings.get("core", "paste")?.[0];
        const key = binding ? foundry.applications.sidebar.apps.ControlsConfig.humanizeBinding(binding) : game.i18n.localize("pczm.ui.pasteKey");
        ui.notifications.info(selection.length === 1
            ? game.i18n.format("pczm.ui.copiedOne", { key })
            : game.i18n.format("pczm.ui.copied", { count: selection.length, key }));
        return true;
    }

    /** Copy the selection beside itself, half a grid space down and right, and select the copy. */
    async duplicateSelection() {
        const selection = this.selection;
        if (!selection.length) return;
        const step = (canvas.grid?.size || 100) / 2;
        await this.pasteObjects(MapClipboard.copyOf(this, selection), { offset: [step, step] });
    }

    /** Add copied objects (MapClipboard) as one edit, with new ids, above everything, selected. */
    async pasteObjects(objects: ObjectData[], where: { at?: Vec2, offset?: Vec2 }) {
        const sort = this.objects.reduce((m, o) => Math.max(m, o.sort ?? 0), 0) + 1;
        const pasted = MapClipboard.place(objects, { ...where, sort });
        const data = structuredClone(this.serialized);
        data.objects.push(...pasted);
        const ids = new Set(pasted.map(o => o.id));
        this.applyData(data);
        const saved = this.registerHistory();
        this.setSelection(...this.objects.filter(o => ids.has(o.id)));
        this.tools[game.activeTool]?.stateInvalidated();
        await saved;
    }

    deleteObjects(...obj: ObjectType[]) {
        const gone = new Set(obj);
        // A point linked to a deleted object is pinned where it is now. Left linked, it kept following
        // the deleted object in this session and was saved naming it, so a reload put it back where
        // it had first been drawn.
        for (const o of this.objects) if (!gone.has(o)) o.releaseConstraints(gone);
        this.objects = this.objects.filter(o => !gone.has(o));

        this.registerHistory();
        this.redraw();
    }

    async _draw(options) {
        // The render targets are made by the first redraw with something to draw (_makeTargets).
        this.lineFilter = new PIXI.Filter(`
            attribute vec2 aVertexPosition;

            uniform mat3 projectionMatrix;

            varying vec2 vTextureCoord;
            varying vec2 vMaskTextureCoord;

            uniform vec4 inputSize;
            uniform vec4 outputFrame;
            uniform vec2 screenDimensions;

            vec4 filterVertexPosition( void )
            {
                vec2 position = aVertexPosition * max(outputFrame.zw, vec2(0.)) + outputFrame.xy;

                return vec4((projectionMatrix * vec3(position, 1.0)).xy, 0.0, 1.0);
            }

            vec2 filterTextureCoord( void )
            {
                return aVertexPosition * (outputFrame.zw * inputSize.zw);
            }

            void main(void)
            {
                gl_Position = filterVertexPosition();
                vTextureCoord = filterTextureCoord();
                vMaskTextureCoord = (vTextureCoord * inputSize.xy + outputFrame.xy) / screenDimensions;
            }
        `, `
            uniform sampler2D uSampler;
            uniform sampler2D lineTexture;
            uniform sampler2D maskTexture;

            varying vec2 vTextureCoord;
            varying vec2 vMaskTextureCoord;

            void main(void)
            {
                vec2 uv = vMaskTextureCoord;
                vec4 line = texture2D(lineTexture, uv);
                vec4 mask = texture2D(maskTexture, uv);
                gl_FragColor = line * (1.0 - mask.a);
                gl_FragColor.a = line.a * (1.0 - mask.a);
            }
        `, { screenDimensions: [canvas.dimensions.width, canvas.dimensions.height] });

        // Symbols are painted in one color each: one filter per color, over a container of every
        // symbol in it. A filter per sprite cost a render pass per symbol on every redraw.
        const tint = this.tintShader = `
            varying vec2 vTextureCoord;
            uniform sampler2D uSampler;
            uniform vec3 tintColor;

            void main(void)
            {
                vec4 s = texture2D(uSampler, vTextureCoord);
                gl_FragColor.a = s.a;
                gl_FragColor.rgb = tintColor * s.a;
            }
        `;
        this.symbolFilter = new PIXI.Filter(null, tint, { tintColor: this._objectColor });
        this.selectedSymbolFilter = new PIXI.Filter(null, tint, { tintColor: this._selectionColor });
        // A halo is many copies of a symbol's art, overlapping: painted at full alpha, then made
        // see-through as a whole, or the overlaps of a hidden symbol's copies would add up.
        const haloTint = `
            varying vec2 vTextureCoord;
            uniform sampler2D uSampler;
            uniform vec3 tintColor;
            uniform float alpha;

            void main(void)
            {
                float a = texture2D(uSampler, vTextureCoord).a * alpha;
                gl_FragColor = vec4(tintColor * a, a);
            }
        `;
        this.haloFilter = new PIXI.Filter(null, haloTint, { tintColor: this._haloColor, alpha: 1.0 });
        this.hiddenHaloFilter = new PIXI.Filter(null, haloTint, { tintColor: this._haloColor, alpha: 0.4 });

        // In the primary group, sit just above the background of the level being viewed: v14 draws
        // each level's background at that level's bottom elevation, so at elevation 0 a raised
        // level's background covered the map. Tiles, drawings and tokens there stay above it, as on
        // the ground level. Viewing another level redraws the canvas, which runs this again.
        this.elevation = canvas.level?.elevation?.bottom ?? 0;
        this.sortLayer = foundry.canvas.groups?.PrimaryCanvasGroup?.SORT_LAYERS?.SCENE ?? 0;
        this.sort = 1;
        if (this.parent) this.parent.sortDirty = true;

        this.objectContainer = new PIXI.Container();

        this.renderSprite = this.addChild(new PIXI.Sprite());

        this.routes.container = this.addChild(new PIXI.Container());

        this.preview = this.addChild(new PIXI.Container());

        await this._texturesLoaded();
        this.fetchData();
        this.loaded = true;
        this.redraw();

        this.visible = true;
        /** A Scene's map is on the canvas: (layer, scene). */
        Hooks.callAll("pczmReady", this, canvas.scene);
    }

    /**
     * pczmObjectsChanged (scene, { changed, deleted, settings, userId }) for every save of a map, by
     * any user, on any Scene: the ids of the objects saved and of those removed, and whether the map's
     * settings were saved. A map replaced or removed whole names every object.
     */
    static _announceChanges(scene: any, changes: any, userId: string) {
        const saved = MapLayer.readFlag(scene);
        const present = new Set((saved?.objects ?? []).map(o => o.id));
        const whole = !changes.objects && !changes.map;
        const named = whole ? [...present] : Object.keys(changes.objects ?? {}).map(k => k.replace(/^-=/, ""));
        Hooks.callAll("pczmObjectsChanged", scene, {
            changed: named.filter(id => present.has(id)),
            deleted: named.filter(id => !present.has(id)),
            settings: "map" in changes || whole,
            userId
        });
    }

    /**
     * Wait for every symbol, waypoint and pattern texture to load, or fail. The map is drawn once into
     * a texture, so a sprite whose art had not arrived yet drew nothing, and stayed so until the map
     * was next redrawn (a Gamemaster's edit).
     */
    async _texturesLoaded() {
        const textures = [this.symbolTextures, this.waypointTextures, this.patternTextures]
            .flatMap(c => Object.values(c).flatMap(t => [t.icon, t.footprint]))
            .filter(t => t && !t.baseTexture.valid);
        await Promise.all(textures.map(t => new Promise<void>(resolve => {
            t.baseTexture.once("loaded", () => resolve());
            t.baseTexture.once("error", () => resolve());
        })));
    }

    /**
     * Make the map's render targets, once there is something to draw: a Scene with no map pays for
     * none (they are each the canvas's size, and every Scene had three). A target bigger than the GPU
     * allows cannot be made at all, so a canvas that large is drawn at a lower resolution, as core
     * does for the fog of war.
     */
    _makeTargets() {
        const { width, height } = canvas.dimensions;
        const gl = canvas.app.renderer.gl;
        const max = gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? 4096;
        const size = { width, height, resolution: Math.min(1, max / Math.max(width, height)) };
        this.renderTexture = PIXI.RenderTexture.create(size);
        this.lineTexture = PIXI.RenderTexture.create(size);
        this.maskTexture = PIXI.RenderTexture.create(size);
        this.renderSprite.texture = this.renderTexture;
    }

    /** The symbols' tint shader, and one filter per color of its own in use, kept for the canvas's life. */
    tintShader: string;
    tintFilters = new Map<string, any>();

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
            if (!this.objects.length) return;
            this._makeTargets();
        }
        this._disposeDrawn();

        // A group this user hides (the Layers window) is not drawn for them.
        const hidden = this.groups.hidden;
        const { layers, symbols } = this._buildDraw(obj => !hidden.includes(MapLayer.groupOf(obj)));
        this._pruneDisplays();
        this.routes.update();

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
     * disposes of them.
     */
    _buildDraw(include: (obj: ObjectType) => boolean): { layers: any, symbols: any } {
        // Symbols, in drawing order, as runs of one color (null: the map's), each run a container painted
        // by its color's filter: a new run starts at each change of color, so a symbol brought to front
        // is drawn above the others whatever their colors.
        const runs: { color: string | null, container: any }[] = [];
        const layers = {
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
            halos: new PIXI.Container(),
            hiddenHalos: new PIXI.Container(),
            symbols: new PIXI.Container(),
            selectedSymbols: new PIXI.Container(),
            labels: new PIXI.Container()
        }

        this.displayUsed.clear();
        this.objects.forEach(obj => {
            if (include(obj)) obj.draw(layers);
            else obj.undraw();
        });

        this.symbolFilter.uniforms.tintColor = this._objectColor;
        this.selectedSymbolFilter.uniforms.tintColor = this._selectionColor;
        layers.symbols.filters = [this.symbolFilter];
        layers.selectedSymbols.filters = [this.selectedSymbolFilter];
        for (const { color, container } of runs) container.filters = [color ? this.tintFilter(color) : this.symbolFilter];
        this.haloFilter.uniforms.tintColor = this._haloColor;
        this.hiddenHaloFilter.uniforms.tintColor = this._haloColor;
        if (layers.halos.children.length) layers.halos.filters = [this.haloFilter];
        if (layers.hiddenHalos.children.length) layers.hiddenHalos.filters = [this.hiddenHaloFilter];
        // What is rendered as "symbols": the halos, both tints, then the labels above them.
        const symbols = new PIXI.Container();
        symbols.addChild(layers.halos, layers.hiddenHalos, layers.symbols, ...runs.map(r => r.container), layers.selectedSymbols, layers.labels);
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

    /** Symbol art and label text are rasterised this many times finer (an export at 2× or 4×). */
    exportScale = 1;
    /** While an export builds its picture: drawn without the selection, and hidden objects revealed if `revealAll`. */
    exportView: { revealAll: boolean } | null = null;

    /** The background picture of the level being viewed (Foundry 14 keeps it on the Level, not the Scene). */
    get sceneBackground(): string | null {
        return (canvas.level ?? canvas.scene?.firstLevel)?.background?.src || null;
    }

    /** The largest image side the GPU can make. */
    get maxExportSize(): number {
        const gl = canvas.app.renderer.gl;
        return gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? 4096;
    }

    /**
     * The map, or a rectangle of it, as an image file: drawn afresh at `scale`, on a transparent or white
     * background or the scene's background picture, without the selection, the travel route or the
     * preview. Hidden objects are left out unless asked for (then drawn as if revealed); a group hidden
     * in the Layers window is left out too. PNG or WebP.
     */
    async exportImage({ rect, scale = 1, background = "transparent", hidden = false, type = "image/png" }:
        { rect?: { x: number, y: number, width: number, height: number }, scale?: number, background?: string, hidden?: boolean, type?: string } = {}): Promise<Blob> {
        if (!this.objectContainer) throw new Error(game.i18n.localize("pczm.export.notDrawn"));
        const r = rect ?? canvas.dimensions.sceneRect;
        const area = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
        const s = [1, 2, 4].includes(Number(scale)) ? Number(scale) : 1;
        const width = area.width * s, height = area.height * s;
        if (area.width < 1 || area.height < 1) throw new Error(game.i18n.localize("pczm.export.nothing"));
        if (Math.max(width, height) > this.maxExportSize) throw new Error(game.i18n.localize("pczm.export.tooBig"));
        const mime = type === "image/webp" ? "image/webp" : "image/png";

        const groupsHidden = this.groups.hidden;
        const include = (o: ObjectType) => (hidden || o.isRevealed) && !groupsHidden.includes(MapLayer.groupOf(o));
        // Built without the selection, hidden objects as revealed if asked: set only while building,
        // which awaits nothing, so the live canvas and any save in the meantime see the objects as they are.
        const build = () => {
            this.exportView = { revealAll: hidden };
            try {
                return this._buildDraw(include);
            } finally {
                this.exportView = null;
            }
        };
        // Text rasterised at the export's scale: labels', and zones' names and tags.
        const textSprites = () => this.objects.flatMap(o => o instanceof Text ? [o.sprite] : o instanceof Zone ? [o.nameSprite, o.tagsSprite] : []);
        const resolutions = new Map<any, number>();
        const renderer = canvas.app.renderer;
        const textures: any[] = [];
        const containers: any[] = [];
        const dispose = () => {
            // The layer's cached sprites (labels, lines) are not ours to destroy: take them out first.
            for (const { sprite } of this.displayCache.values()) sprite.parent?.removeChild(sprite);
            containers.splice(0).forEach(c => c.destroy({ children: true }));
        };
        try {
            this.exportScale = s;
            // A first draw starts the finer symbol art loading; wait for it, then draw for real.
            const warm = build();
            containers.push(...Object.values(warm.layers).filter(c => c instanceof PIXI.Container), warm.symbols);
            dispose();
            const end = Date.now() + 8000;
            while (Date.now() < end && [...this.sharpTextures.values()].some(t => (t.icon && !t.icon.baseTexture.valid) || (t.footprint && !t.footprint.baseTexture.valid))) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
            const { layers, symbols } = build();
            containers.push(...Object.values(layers).filter(c => c instanceof PIXI.Container), symbols);
            for (const sprite of textSprites()) {
                if (!sprite || resolutions.has(sprite)) continue;
                resolutions.set(sprite, sprite.resolution);
                sprite.resolution = Math.max(sprite.resolution, s);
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
            } else if (background === "scene" && this.sceneBackground) {
                const texture = await foundry.canvas.loadTexture(this.sceneBackground);
                if (texture) {
                    const sr = canvas.dimensions.sceneRect;
                    const sprite = backdrop.addChild(new PIXI.Sprite(texture));
                    sprite.x = sr.x; sprite.y = sr.y; sprite.width = sr.width; sprite.height = sr.height;
                }
                renderer.render(backdrop, { renderTexture: target, clear: true, transform });
            } else {
                renderer.render(backdrop, { renderTexture: target, clear: true });
            }
            containers.push(this._renderLayers(layers, symbols, { render: target, lines, mask }, transform, false));

            const out = renderer.extract.canvas(target) as HTMLCanvasElement;
            return await new Promise<Blob>((resolve, reject) => out.toBlob(b => b ? resolve(b) : reject(new Error(game.i18n.localize("pczm.export.failed"))), mime, 0.95));
        } finally {
            for (const [sprite, resolution] of resolutions) if (!sprite.destroyed) sprite.resolution = resolution;
            this.exportScale = 1;
            dispose();
            textures.forEach(t => t.destroy(true));
            this.lineFilter.uniforms.lineTexture = this.lineTexture;
            this.lineFilter.uniforms.maskTexture = this.maskTexture;
            this.lineFilter.uniforms.screenDimensions = [canvas.dimensions.width, canvas.dimensions.height];
            this.redraw();
        }
    }

    /** A one-off drag that takes the mouse from the tools: the export's area, or null when cancelled. */
    capture: { down: (pt: any) => void, move: (pt: any) => void, up: (pt: any) => void, cancel: () => void } | null = null;

    pickRect(): Promise<{ x: number, y: number, width: number, height: number } | null> {
        this.capture?.cancel();
        return new Promise(resolve => {
            let start: any = null;
            const box = (a: any, b: any) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });
            const finish = (r: any) => {
                this.capture = null;
                this.clearPreview();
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
        this.clearPreview();
        const width = 2 / (canvas.stage.scale.x || 1);
        this.preview.addChild(new PIXI.Graphics().lineStyle(width, this._selectionColorHex).drawRect(r.x, r.y, r.width, r.height));
    }

    async _tearDown(options) {
        this.capture?.cancel();
        // The Export window, if open, shows the next Scene once it is drawn.
        if (ExportApp.instance?.rendered) Hooks.once("canvasReady", () => ExportApp.refresh());
        this.recordNow();
        this.loaded = false;
        this.links.clear();
        this.clear(false);
        // Another Scene, or this one drawn again: the record names this map's objects.
        this.undoHistory = [];
        this.redoHistory = [];
        this._disposeDrawn();
        this._pruneDisplays(true);
        this.objectContainer?.destroy({ children: true });
        this.objectContainer = undefined;
        this.routes.clear();
        // Destroys renderSprite, the route's container and preview with their children (not their textures).
        await super._tearDown(options);
        this.routes.container = null;
        for (const texture of [this.renderTexture, this.lineTexture, this.maskTexture]) texture?.destroy(true);
        this.renderTexture = this.lineTexture = this.maskTexture = undefined;
        // Asked for again through the loader on the next draw, which may have freed them meanwhile.
        this.imageTextures.clear();
        this.tintFilters.clear();
    }

    getSnapPoints(pt: Vec2, types: SnapType[]): SnapPoint[] {
        return this.objects.flatMap(obj => obj.getSnapPoints(pt, types));
    }

    getSnapPoint(pt: Vec2, types: SnapType[], exclude?: ObjectType[]): SnapPoint {
        let snaps = this.objects
            .filter(obj => !exclude || !exclude.includes(obj))
            .flatMap(obj => obj.getSnapPoints(pt, types));
        if (snaps.find(s => s.type === SnapType.symbol)) {
            snaps = snaps.filter(s => s.type === SnapType.symbol);
        }
        return snaps.reduce((cur, snap) => {
            if (!cur) {
                return snap;
            }
            return length2(sub2(cur.pt, pt)) > length2(sub2(snap.pt, pt)) ? snap : cur;
        }, undefined);
    }

    get _selectionColor(): [number, number, number] {
        return foundry.utils.Color.from(this._selectionColorHex).rgb;
    }

    /**
     * Core's color for controlled objects, unless the content is near it: then the content's
     * opposite, so a selection still shows.
     */
    get _selectionColorHex(): number {
        const controlled = CONFIG.Canvas.dispositionColors.CONTROLLED;
        const content = this._objectColor;
        const sel = foundry.utils.Color.from(controlled).rgb;
        const distance = Math.hypot(...content.map((v, i) => v - sel[i]));
        return distance < 0.3 ? 0xffffff ^ this._objectColorHex : controlled;
    }

    get _haloColor(): [number, number, number] {
        return foundry.utils.Color.from(this.haloColorShown).rgb;
    }

    get _haloColorHex(): number {
        return Number(foundry.utils.Color.from(this.haloColorShown));
    }

    /**
     * A symbol's halo: its art stamped in rings of copies around it, and its footprint, where it has
     * one, filling its gaps; under every symbol, and painted in the halo color as a whole.
     */
    stampHalo(layers: any, icon: any, footprint: any, x: number, y: number, scale: number, rotation: number, revealed: boolean) {
        const target = revealed ? layers.halos : layers.hiddenHalos;
        if (!target || !icon) return;
        const stamps: [any, Vec2][] = MapLayer._haloOffsets(MapLayer.haloWidth).map(offset => [icon, offset]);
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

    /** The offsets of a halo's copies: rings at half and full width, so that thin art is covered between them. */
    static _haloOffsets(r: number): Vec2[] {
        const ring = (radius: number, n: number): Vec2[] =>
            Array.from({ length: n }, (_, i) => [radius * Math.cos(2 * Math.PI * i / n), radius * Math.sin(2 * Math.PI * i / n)] as Vec2);
        return [[0, 0], ...ring(r / 2, 8), ...ring(r, 16)];
    }

    get _objectColor(): [number, number, number] {
        return foundry.utils.Color.from(this.color).rgb;
    }

    get _objectColorHex(): number {
        return Number(foundry.utils.Color.from(this.color));
    }

    get selection(): ObjectType[] {
        return this.objects.filter(o => o.isSelected);
    }

    setSelection(...input: ObjectType[]) {
        const objects = input.filter(i => i);
        this.objects.forEach(o => o.isSelected = false);
        objects.forEach(o => o.isSelected = true);

        this.redraw();
    }

    /**
     * End a drag without dropping it. The tools change the objects as the pointer moves and save on
     * the drop, so the objects go back to the saved state (the baseline). Before, a tool change or a
     * release off the canvas left them half-moved and unsaved, until the next edit saved them as its own.
     */
    cancelDrag() {
        const dragging = this.interactionData?.isDragging;
        this.interactionData = undefined;
        this.interactionDataRight = undefined;
        if (dragging && this.baseline) {
            const state = this._captureState();
            this.clearPreview();
            this.applyData(structuredClone(this.baseline));
            this.redraw();
            this._stateInvalidated(state);
        }
        this._flushMerges();
    }

    /** Escape closes the right-click menu (core's Escape closes framed windows only). */
    _onDismissKey(event) {
        // An area or a zone being drawn corner by corner is dropped.
        const drafting = ["drawArea", "drawZone"].includes(game.activeTool) ? this.tools[game.activeTool] as DrawAreaTool : null;
        if (drafting?.drafting) {
            drafting.cancel();
            return true;
        }
        if (this.capture) {
            this.capture.cancel();
            return true;
        }
        if ((this.tools.selectObject as SelectTool)?.closeMenu()) return true;
        return super._onDismissKey(event);
    }

    _leftMouseDown(event) {
        (this.tools.selectObject as SelectTool)?.closeMenu();
        const pt = event.data.getLocalPosition(canvas.app.stage);
        if (this.capture) {
            this.capture.down(pt);
            return;
        }
        this.interactionData = {
            screenOrigin: { x: event.global.x, y: event.global.y },
            origin: pt,
            destination: pt
        };
    }
    
    _leftMouseUp(event) {
        if (this.capture) {
            this.capture.up(event.data.getLocalPosition(canvas.app.stage));
            return;
        }
        if (this.interactionData) {
            const pt = event.data.getLocalPosition(canvas.app.stage);
            this.interactionData.destination = pt;
            event.interactionData = this.interactionData;

            let isDoubleClick = false;
            if (this.lastInteractionData) {
                const dx = this.interactionData.screenOrigin.x - this.lastInteractionData.screenOrigin.x;
                const dy = this.interactionData.screenOrigin.y - this.lastInteractionData.screenOrigin.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist <= 3) {
                    isDoubleClick = true;
                }

                this.lastInteractionData = undefined;
            }

            if (!isDoubleClick) {
                if (!this.interactionData.isDragging) {
                    this.tools[game.activeTool]?.onClickLeft(event);     
                } else {
                    // Saves that came in during the drag are taken in once it is dropped.
                    Promise.resolve(this.tools[game.activeTool]?.onDragLeftDrop(event)).finally(() => this._flushMerges());
                }
    
                this.interactionData.timer = setTimeout(() => {
                    this.lastInteractionData = undefined;
                }, 250);
                this.lastInteractionData = this.interactionData;
            } else {
                this.tools[game.activeTool]?.onDoubleClick(event);
            }
        }

        this.interactionData = undefined;
    }

    _rightMouseDown(event) {
        (this.tools.selectObject as SelectTool)?.closeMenu();
        const pt = event.data.getLocalPosition(canvas.app.stage);
        this.interactionDataRight = {
            screenOrigin: { x: event.global.x, y: event.global.y },
            origin: pt,
            destination: pt
        };
    }

    _rightMouseUp(event) {
        if (this.interactionDataRight && !this.interactionDataRight.isDragging) {
            event.interactionData = this.interactionDataRight;
            this.tools[game.activeTool]?.onClickRight(event);
        }
        this.interactionDataRight = undefined;
    }

    _pointerMove(event) {
        if (this.capture) {
            this.capture.move(event.data.getLocalPosition(canvas.app.stage));
            return;
        }
        (this.tools.selectObject as SelectTool)?.closeMenuIfAway(event.global);
        if (this.interactionData) {
            const pt = event.data.getLocalPosition(canvas.app.stage);
            this.interactionData.destination = pt;
            event.interactionData = this.interactionData;

            if (!this.interactionData.isDragging) {
                const dx = this.interactionData.screenOrigin.x - event.global.x;
                const dy = this.interactionData.screenOrigin.y - event.global.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist > 3) {
                    this.interactionData.isDragging = true;
                    this.tools[game.activeTool]?.onDragLeftStart(event);
                }
            } else {
                this.tools[game.activeTool]?.onDragLeftMove(event);
            }
        }

        if (this.interactionDataRight) {
            if (!this.interactionDataRight.isDragging) {
                const dx = this.interactionDataRight.screenOrigin.x - event.global.x;
                const dy = this.interactionDataRight.screenOrigin.y - event.global.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist > 3) {
                    this.interactionDataRight.isDragging = true;
                }
            }
        }

        if (!this.interactionData?.isDragging && event.srcElement === canvas.app.view) {
            const pt = event.data.getLocalPosition(canvas.app.stage);
            pt.x = Math.round(pt.x);
            pt.y = Math.round(pt.y);
            this.tools[game.activeTool]?.onMouseMove(event, pt);
        }
    }

    _pointerOut(event) {
        event.interactionData = this.interactionData;
        this.tools[game.activeTool]?.onMouseOut(event);
        // The release will not reach the canvas, so the drag will never be dropped.
        this.cancelDrag();
    }

    /**
     * Core's Delete binding (Delete, Backspace; rebindable as core's) on this layer: the tool deletes
     * what it has selected. Core reads the answer as handled or not, so it is not a promise.
     */
    _onDeleteKey(event) {
        const tool = this.tools[game.activeTool];
        if (!tool) return false;
        tool.onDeleteKey(event)?.catch?.((err: any) => console.error(err));
        return true;
    }

    /**
     * Record an edit for undo and save it. The record is the difference from the last saved state,
     * taken before the save is awaited: callers do not await this, and a record pushed after the
     * await held whatever the map looked like by then, so two quick edits came back as one.
     */
    /** A record due once a burst of quick edits (nudges) stops; recordNow() makes it at once. */
    _recordTimer: any = null;

    recordSoon(ms = 400) {
        clearTimeout(this._recordTimer);
        this._recordTimer = setTimeout(() => this.recordNow(), ms);
    }

    /** Make a record that is due now: before an undo, a redo, or leaving the map. */
    recordNow() {
        if (!this._recordTimer) return;
        clearTimeout(this._recordTimer);
        this._recordTimer = null;
        this.registerHistory();
    }

    async registerHistory() {
        if (!this._refuseUnloaded()) return;
        const entry = this._diff(this.baseline, this.serialized);
        if (entry.changes.length) {
            this.undoHistory.push(entry);
            if (this.undoHistory.length > MapLayer.MaxUndo) this.undoHistory.shift();
            // A new edit: what was undone can no longer be redone.
            this.redoHistory = [];
        }
        await this._saveData();
    }

    /** The objects that differ between two states, each with what it was in the first. */
    _diff(from: LayerData | undefined, to: LayerData): HistoryEntry {
        const before = new Map((from?.objects ?? []).map((o, index) => [o.id, { o, index }]));
        const after = new Map(to.objects.map(o => [o.id, o]));
        const changes: ObjectChange[] = [];
        for (const [id, { o, index }] of before) {
            const now = after.get(id);
            if (!now || JSON.stringify(now) !== JSON.stringify(o)) changes.push({ id, index, before: o });
        }
        for (const id of after.keys()) {
            if (!before.has(id)) changes.push({ id, index: -1, before: null });
        }
        return { changes: structuredClone(changes) };
    }

    /** Take back this user's last edit: what it made goes, what it changed or removed comes back. */
    async undo() {
        this.recordNow();
        const entry = this.undoHistory.pop();
        if (!entry) return;
        const { opposite, saved } = this._revert(entry);
        this.redoHistory.push(opposite);
        await saved;
    }

    /** Make again the edit last undone, until a new edit is made. */
    async redo() {
        this.recordNow();
        const entry = this.redoHistory.pop();
        if (!entry) return;
        const { opposite, saved } = this._revert(entry);
        this.undoHistory.push(opposite);
        if (this.undoHistory.length > MapLayer.MaxUndo) this.undoHistory.shift();
        await saved;
    }

    /**
     * Put the objects a record names back as it holds them (a null one removed), and save. Returns
     * at once the opposite record, the objects as they were just before, for redo or undo (so a
     * redo pressed straight after an undo finds it), and the save.
     */
    _revert(entry: HistoryEntry): { opposite: HistoryEntry, saved: Promise<void> } {
        const state = this._captureState();
        const current = new Map(this.serialized.objects.map((o, index) => [o.id, { o, index }]));
        const opposite: HistoryEntry = {
            changes: structuredClone(entry.changes.map(c => ({ id: c.id, index: current.get(c.id)?.index ?? -1, before: current.get(c.id)?.o ?? null })))
        };
        // What the undo removes may have been linked to since (by another Gamemaster): pin those points.
        const removed = new Set(entry.changes.filter(c => !c.before).map(c => c.id));
        const gone = new Set(this.objects.filter(o => removed.has(o.id)));
        if (gone.size) for (const o of this.objects) if (!gone.has(o)) o.releaseConstraints(gone);
        const data = structuredClone(this.serialized);
        const pending = new Map(entry.changes.map(c => [c.id, c]));
        const objects = data.objects.flatMap(o => {
            const change = pending.get(o.id);
            if (!change) return [o];
            pending.delete(o.id);
            return change.before ? [change.before] : [];
        });
        // What the edit removed (or changed, and someone has removed since) comes back; its sort
        // puts it where it was.
        for (const c of pending.values()) if (c.before) objects.push(c.before);
        this.applyData({ ...data, objects: structuredClone(objects) });
        this.redraw();
        const saved = (async () => {
            await this._saveData();
            this._stateInvalidated(state);
        })();
        return { opposite, saved };
    }

    _captureState(): InterfaceState {
        return {
            selectedIds: this.objects.filter(o => o.isSelected).map(o => o.id)
        };
    }

    _stateInvalidated(state: InterfaceState) {
        this.setSelection(...this.objects.filter(o => state.selectedIds.includes(o.id)));

        this.tools[game.activeTool]?.stateInvalidated();        
    }

    get serialized(): LayerData {
        const objects = this.objects.map(o => o.serialized);
        return { objects, ...MapLayer.settingsOf(this) };
    }

    /** Whether an edit can be saved now; if not (the map is being drawn again), say so and refuse it. */
    _refuseUnloaded(): boolean {
        if (this.loaded) return true;
        ui.notifications.warn(game.i18n.localize("pczm.error.notLoaded"));
        return false;
    }

    /** Save a change that is not undoable (the scene settings). */
    async dataChanged() {
        await this._saveData();
    }

    fetchData() {
        this.applyData(MapLayer.readFlag(canvas.scene));
        this.baseline = structuredClone(this.serialized);
    }

    /**
     * Save what changed since the last save or load: only those objects.
     * - Saves go one at a time, each after the server has answered the one before. Foundry's client
     *   compares an update with its copy of the Scene, which an unanswered save has not reached yet,
     *   so an undo sent straight after its edit matched that copy and was never sent.
     * - Each changed object is sent whole (`diff: false`), not as its changed keys: a few keys
     *   merged into an object another Gamemaster had just deleted left a fragment of it.
     * - A save goes to the Scene it was made on, even if the canvas has moved on by the time it is
     *   sent.
     */
    async _saveData() {
        if (!this._refuseUnloaded()) return;
        const scene = canvas.scene;
        const data = structuredClone(this.serialized);
        const from = this.baseline;
        this.baseline = structuredClone(data);
        this.pendingSaves++;
        const run = async () => {
            try {
                const update = { ...(MapLayer.flagUpdate(from, data) ?? {}), ...MapLayer.strayDeletions(scene) };
                if (!Object.keys(update).length) return;
                // render: false keeps the Scene's open windows (its config, half filled in) as they are;
                // every client's map follows through the updateScene hook.
                await scene.update(update, { diff: false, render: false });
                if (this.pendingSaves === 1 && scene === canvas.scene) this._takeSavedVersions(update);
            } catch (err) {
                // The edit never reached the Scene: show the map as the Scene holds it.
                console.error(err);
                ui.notifications.error(game.i18n.localize("pczm.error.saveFailed"));
                if (scene === canvas.scene) {
                    this.fetchData();
                    this.redraw();
                }
            } finally {
                this.pendingSaves--;
            }
        };
        const done = this.saveQueue.then(run);
        this.saveQueue = done;
        await done;
    }

    /**
     * After this client's last pending save is answered: an object it saved that the Scene now holds
     * differently was edited by another Gamemaster at the same moment, and the server merged the two.
     * Their save reached this canvas first and this one's was put on top of it, so take the Scene's.
     */
    _takeSavedVersions(update: Record<string, any>) {
        const prefix = "flags.point-crawl-and-zone-maps.objects.";
        const ids = Object.keys(update).filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length));
        if (!ids.length) return;
        const saved = new Map((MapLayer.readFlag(canvas.scene)?.objects ?? []).map(o => [o.id, o]));
        const shown = new Map(this.serialized.objects.map(o => [o.id, o]));
        const differ = ids.filter(id => JSON.stringify(saved.get(id) ?? null) !== JSON.stringify(shown.get(id) ?? null));
        if (differ.length) this._mergeRemote({ objects: Object.fromEntries(differ.map(id => [id, true])) });
    }

    /**
     * Take in another user's save. Only the objects it names are replaced or removed, so an edit of
     * this client's that the server has not echoed yet stays on the canvas, and the baseline takes
     * them too, so the next save here does not send them back as this user's own.
     */
    _mergeRemote(changes: any) {
        // During a drag the tool holds the objects it moves; rebuilding them would leave it moving
        // copies no longer on the map, and the drop would save nothing. Take the save in after the drop.
        if (this.interactionData?.isDragging) {
            this.deferredMerges.push(changes);
            return;
        }
        // Torn down, not yet read again: the draw reads the Scene, this save included, once it loads.
        if (!this.loaded) return;
        const saved = MapLayer.readFlag(canvas.scene);
        const named = Object.keys(changes.objects ?? {}).map(k => k.replace(/^-=/, ""));
        // The whole map was replaced or removed, not single objects or the settings.
        const whole = !changes.objects && !changes.map;
        const state = this._captureState();
        if (whole) {
            this.applyData(saved);
            this.baseline = structuredClone(this.serialized);
        } else {
            const merge = (data: LayerData, byId: Map<string, ObjectData>): LayerData => {
                const objects = data.objects.filter(o => !named.includes(o.id));
                for (const id of named) if (byId.has(id)) objects.push(structuredClone(byId.get(id)));
                const settings = changes.map ? MapLayer.settingsOf(saved) : {};
                return { ...data, ...settings, objects };
            };
            this.applyData(merge(structuredClone(this.serialized), new Map((saved?.objects ?? []).map(o => [o.id, o]))));
            // The baseline takes the objects as the canvas now serialises them, not as saved: the two
            // can differ in form, and a difference would be saved back by the next edit as this user's.
            const loaded = new Map(this.serialized.objects.map(o => [o.id, o]));
            this.baseline = merge(this.baseline ?? { objects: [], color: MapLayer.defaultColor, isLightMode: false, symbolScale: 1 }, loaded);
        }
        this.redraw();
        this._stateInvalidated(state);
        if (whole || changes.map) ScenePropertiesApp.refresh();
    }

    /** Take in the saves that came in during a drag. */
    _flushMerges() {
        const merges = this.deferredMerges.splice(0);
        for (const changes of merges) this._mergeRemote(changes);
    }

    /**
     * Objects from their saved data, in drawing order, with their links resolved by id. Needs no
     * canvas, so the API builds a Scene's map with it whether the Scene is viewed or not.
     */
    static buildObjects(data: ObjectData[]): ObjectType[] {
        const sorted = [...data]
            .map((o, i) => ({ ...o, sort: o?.sort ?? i }))
            .sort(MapLayer.compareSort);
        const objectEntries: [ObjectType, ObjectData][] = sorted.map(o => [ObjectType.create(o), o]);
        // A link to an object of a type this build does not know is kept, and drawn at the point
        // saved with it (UnknownObject gives no point of its own).
        const objectMap = Object.fromEntries(objectEntries.map(([obj]) => [obj.id, obj]));
        objectEntries.forEach(([obj, data]) => obj.deserialize(data, objectMap));
        return objectEntries.map(o => o[0]);
    }

    applyData(data: LayerData | undefined) {
        if (data) {
            this.objects = MapLayer.buildObjects(data.objects ?? []);
            this.color = MapLayer.colorOf(data);
            this.symbolScale = data.symbolScale ?? 1.0;
            // Maps saved before the setting existed get the default font.
            this.labelFont = data.labelFont || MapLayer.defaultLabelFont;
            this.halo = !!data.halo;
            this.haloColor = MapLayer.haloColorOf(data.haloColor);
            this.theme = MapLayer.settingsOf(data).theme;
        } else {
            // A scene with no drawing yet starts from the defaults. The layer outlives scenes, so
            // without this the previous scene's color and scale showed here and were saved into
            // this scene on its first edit.
            this.objects = [];
            this.color = MapLayer.defaultColor;
            this.symbolScale = 1.0;
            this.labelFont = MapLayer.defaultLabelFont;
            this.halo = false;
            this.haloColor = null;
            this.theme = null;
        }
    }

    static prepareSceneControls(): any {
        if (game.user.isGM) {
            return {
                name: "pczm",
                // After core's controls (0 to 8 in v14). Unset, core's sort compared against
                // undefined (NaN), so where Point Crawl and Zone Maps landed was left to the sort.
                order: 9,
                title: "pczm.tools.control",
                layer: "pczm",
                icon: "fas fa-route",
                onChange: (event, active) => {
                    if (active) {
                        canvas.pczm.activate();
                    } else {
                        canvas.pczm.deactivate();
                    }
                },
                tools: {
                    selectObject: {
                        order: 1,
                        name: "selectObject",
                        title: "pczm.tools.selectObject",
                        icon: "fas fa-arrow-pointer",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("selectObject"); }
                    },
                    adjustObject: {
                        order: 2,
                        name: "adjustObject",
                        title: "pczm.tools.adjustObject",
                        icon: "fas fa-up-down-left-right",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("adjustObject"); }
                    },
                    drawLine: {
                        order: 3,
                        name: "drawLine",
                        title: "pczm.tools.drawLine",
                        icon: "fas fa-slash",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("drawLine"); }
                    },
                    drawSymbol: {
                        order: 4,
                        name: "drawSymbol",
                        title: "pczm.tools.drawSymbol",
                        icon: "fas fa-shapes",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("drawSymbol"); }
                    },
                    drawWaypoint: {
                        order: 5,
                        name: "drawWaypoint",
                        title: "pczm.tools.drawWaypoint",
                        icon: "fas fa-circle-nodes",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("drawWaypoint"); }
                    },
                    drawArea: {
                        order: 6,
                        name: "drawArea",
                        title: "pczm.tools.drawArea",
                        icon: "fas fa-vector-polygon",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("drawArea"); }
                    },
                    drawZone: {
                        order: 7,
                        name: "drawZone",
                        title: "pczm.tools.drawZone",
                        icon: "fas fa-vector-square",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("drawZone"); }
                    },
                    drawText: {
                        order: 8,
                        name: "drawText",
                        title: "pczm.tools.drawText",
                        icon: "fas fa-text",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("drawText"); }
                    },
                    drawImage: {
                        order: 9,
                        name: "drawImage",
                        title: "pczm.tools.drawImage",
                        icon: "fas fa-image",
                        visible: true,
                        onChange: (event, active) => { active && canvas.pczm.activateTool("drawImage"); }
                    },
                    clearObjects: {
                        order: 10,
                        name: "clearObjects",
                        title: "pczm.tools.trash",
                        icon: "fas fa-trash",
                        visible: true,
                        button: true,
                        onChange: async () => {
                            if (await foundry.applications.api.DialogV2.confirm({
                                window: { title: 'pczm.ui.confirmDeleteTitle' },
                                content: game.i18n.localize('pczm.ui.confirmDelete'),
                                modal: true
                            })) {
                                // clear() saves and records history; a redraw replaces the old
                                // _draw() call, which made a second set of textures and children.
                                const state = canvas.pczm._captureState();
                                canvas.pczm.clear();
                                canvas.pczm.redraw();
                                canvas.pczm._stateInvalidated(state);
                            }
                        }
                    },
                    newObjectsRevealed: {
                        order: 11,
                        name: "newObjectsRevealed",
                        title: "pczm.tools.newObjectsRevealed",
                        icon: "fas fa-eye",
                        toggle: true,
                        // Live state: the controls are rebuilt on every canvas draw.
                        active: canvas.pczm?.revealNewObjects ?? true,
                        onChange: (event, active) => {
                            canvas.pczm.revealNewObjects = active;
                            PaletteApp.refresh();
                        }
                    },
                    adjustLinked: {
                        order: 12,
                        name: "adjustLinked",
                        title: "pczm.tools.adjustLinked",
                        icon: "fas fa-arrows-left-right",
                        toggle: true,
                        active: canvas.pczm?.adjustLinked ?? true,
                        // onChange(event, active): the deprecated onClick is called with one
                        // argument, which left adjustLinked undefined.
                        onChange: (event, active) => {
                            canvas.pczm.adjustLinked = active;
                            PaletteApp.refresh();
                        }
                    },
                    pczmLayers: {
                        order: 13,
                        name: "pczmLayers",
                        title: "pczm.tools.layers",
                        icon: "fas fa-layer-group",
                        visible: true,
                        button: true,
                        onChange: () => {
                            LayersApp.activate();
                        }
                    },
                    pczmExport: {
                        order: 14,
                        name: "pczmExport",
                        title: "pczm.tools.export",
                        icon: "fas fa-file-export",
                        visible: game.user.isGM,
                        button: true,
                        onChange: () => {
                            ExportApp.activate();
                        }
                    },
                    pczmSettings: {
                        order: 15,
                        name: "pczmSettings",
                        title: "pczm.tools.settings",
                        icon: "fas fa-cog",
                        visible: true,
                        button: true,
                        onChange: () => {
                            ScenePropertiesApp.activate();
                        }
                    }
                },
                activeTool: "selectObject",
                visible: true
            };
        }
    }
}
