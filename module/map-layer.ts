import { ObjectData, ObjectType } from "./classes/object.js";
import { Tool, ToolHotkey } from "./classes/tool.js";
import { Vec2, SnapType, SnapPoint } from "./dto.js";
import { length2, sub2 } from "./helpers/utils.js";
import type { DrawAreaTool } from "./tools/draw-area.js";
import type { SelectTool } from "./tools/select-tool.js";
import { TOOLS, toolControls } from "./tools/registry.js";
import { ScenePropertiesApp } from "./apps/scene-properties.js";
import { LayersApp } from "./apps/layers.js";
import { ExportApp } from "./apps/export.js";
import { PaletteApp } from "./apps/palette.js";
import { LegendApp } from "./apps/legend.js";
import { GuideApp } from "./apps/guide.js";
import { MapImage } from "./objects/image.js";
import { DocumentLinks } from "./classes/links.js";
import { TravelRoutes } from "./classes/routes.js";
import { MapExporter } from "./classes/map-export.js";
import { MapRenderer } from "./render/map-renderer.js";
import { PointerInput } from "./classes/pointer-input.js";
import type { PointerPress } from "./classes/pointer-input.js";
import { MapStore } from "./map-store.js";
import type { HistoryEntry } from "./map-store.js";
import { GROUPS, groupOf, groups, groupsChanged, pickable, setGroup } from "./classes/groups.js";
import { fitImagesToScene, reorderImages, reorderObjects, resizeObjects, setAreasOver, stepSizes } from "./classes/arrange.js";
import { MapClipboard } from "./classes/clipboard.js";
import { MODULE_ID } from "./constants.js";
import type { LayerData, MapKind, MapSettings } from "./map-data.js";
import { DEFAULT_COLOR, announceChanges, buildObjects, colorOf, compareSort, deletion, flagUpdate, haloColorOf, isLight, isObjectEntry, onPreUpdateScene, readFlag, settingsOf, strayDeletions } from "./map-data.js";
import { readSnapshot, sameGrid, snapshotOf } from "./helpers/grid-cells.js";
import { MapAccess } from "./classes/access.js";
import { toolCard } from "./classes/tips.js";
import { MapRelay } from "./classes/relay.js";

const { layers } = foundry.canvas;

interface InterfaceState {
    selectedIds: string[];
}

export type TextureCollection = Record<string, { icon: any, footprint: any }>;

export class MapLayer extends (layers.InteractionLayer as InteractionLayerConstructor) {
    static MaxUndo = 100;

    objects: ObjectType[] = [];

    /** This user's undo record, the saves and the merge of other users' saves (MapStore). */
    store = new MapStore(this);

    /** This user's own edits, newest last (MapStore). */
    get undoHistory(): HistoryEntry[] {
        return this.store.undoHistory;
    }

    set undoHistory(value: HistoryEntry[]) {
        this.store.undoHistory = value;
    }

    /** Edits undone, newest last, each held as what it put back (MapStore). */
    get redoHistory(): HistoryEntry[] {
        return this.store.redoHistory;
    }

    set redoHistory(value: HistoryEntry[]) {
        this.store.redoHistory = value;
    }

    /** The map as last saved or loaded, deep-copied: an edit is the difference from it (MapStore). */
    get baseline(): LayerData | undefined {
        return this.store.baseline;
    }

    set baseline(value: LayerData | undefined) {
        this.store.baseline = value;
    }

    /** Whether the viewed Scene's map is loaded, so an edit can be told from it (MapStore). */
    get loaded(): boolean {
        return this.store.loaded;
    }

    set loaded(value: boolean) {
        this.store.loaded = value;
    }

    tools: Record<string, Tool> = {};
    activeTool: Tool | null;
    /** Document links: the pointer on linked objects on every layer, the link dialog, drops. */
    links = new DocumentLinks(this);
    /** The travel route between two selected symbols, drawn over the map in this client only. */
    routes = new TravelRoutes(this);
    /** The export: the offscreen picture and the drag that picks its area. */
    exporter = new MapExporter(this);
    /** The drawing: textures, render targets and filters, the display cache and the redraw. */
    renderer = new MapRenderer(this);
    revealNewObjects = true;
    adjustLinked = true;

    color = MapLayer.defaultColor;
    symbolScale = 1.0;
    labelFont = MapLayer.defaultLabelFont;
    halo = false;
    haloColor: string | null = null;
    theme: string | null = null;
    /** What the key names: a Site map, or null for a Region map. */
    mapKind: MapKind | null = null;

    static defaultColor = DEFAULT_COLOR;
    /** How far the halo reaches beyond a symbol's art and a label's glyphs, in Scene pixels. */
    static haloWidth = 4;

    /** colorOf in map-data.ts. */
    static colorOf(data: { color?: string, isLightMode?: boolean } | undefined): string {
        return colorOf(data);
    }

    /** isLight in map-data.ts. */
    static isLight(color: string): boolean {
        return isLight(color);
    }

    /** haloColorOf in map-data.ts. */
    static haloColorOf(c: any): string | null {
        return haloColorOf(c);
    }

    /** settingsOf in map-data.ts. */
    static settingsOf(data: { color?: string, isLightMode?: boolean, symbolScale?: number, labelFont?: string, halo?: boolean | null, haloColor?: string | null, theme?: string | null, mapKind?: string | null } | undefined): MapSettings {
        return settingsOf(data);
    }

    /**
     * The theme whose symbols and line styles the tools show: the map's, or with none, the first.
     * A theme this build does not know (another package's, now off) shows everything.
     */
    get toolTheme(): any {
        const themes = CONFIG.pczm.themes ?? {};
        return this.theme ? themes[this.theme] : themes[Object.keys(themes)[0]];
    }

    /**
     * The entries of a collection (CONFIG.pczm.symbols, .lineStyles) that the theme lists, in its order. In
     * Grimwild mode, the book's sets only: an entry with `grimwild: false` (the dotted path) is left out, as
     * it is out of the key.
     */
    themed(collection: Record<string, any>, list: "symbols" | "lineStyles"): Record<string, any> {
        const keys: string[] | undefined = this.toolTheme?.[list];
        const known = keys?.filter(k => k in collection);
        const listed = known?.length ? Object.fromEntries(known.map(k => [k, collection[k]])) : collection;
        if (!LegendApp.mode) return listed;
        return Object.fromEntries(Object.entries(listed).filter(([, def]: [string, any]) => def?.grimwild !== false));
    }

    /**
     * Pick a theme: its color, label font, halo and background picture. A background picture a theme
     * put in before is replaced, so switching does not stack them; the values stay editable afterwards.
     * A Scene setting, not undoable as the others are not: it is saved without an undo record, so
     * Ctrl+Z takes back the edit before it, and the picture is not part of the next edit.
     */
    async applyTheme(id: string) {
        if (!game.user.isGM) return;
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
        this.showThemedTools();
        LegendApp.refresh();
    }

    /** A symbol, waypoint or line tool already open shows the theme's sets (its bar is filled when it opens). */
    showThemedTools() {
        if (!this.active || !this.activeTool || this.interactionData?.isDragging) return;
        if (["drawSymbol", "drawWaypoint", "drawLine"].includes(game.activeTool)) this.activateTool(game.activeTool);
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

    // Made in _draw. Declared only, so no constructor code is emitted for it.
    declare preview: any;

    // The renderer's (MapRenderer), read through the layer by objects, tools, the export and probes.
    get symbolTextures(): TextureCollection {
        return this.renderer.symbolTextures;
    }

    get waypointTextures(): TextureCollection {
        return this.renderer.waypointTextures;
    }

    get patternTextures(): TextureCollection {
        return this.renderer.patternTextures;
    }

    get imageTextures(): Map<string, any> {
        return this.renderer.imageTextures;
    }

    get renderTexture(): any {
        return this.renderer.renderTexture;
    }

    get lineTexture(): any {
        return this.renderer.lineTexture;
    }

    get maskTexture(): any {
        return this.renderer.maskTexture;
    }

    get objectContainer(): any {
        return this.renderer.objectContainer;
    }

    get drawn(): any[] {
        return this.renderer.drawn;
    }

    get displayCache(): Map<string, { key: string, sprite: any }> {
        return this.renderer.displayCache;
    }

    // Sorting in the primary group (see _draw).
    elevation = 0;
    sortLayer = 0;
    sort = 1;

    // The pointer on the stage: its handlers, bound once, and the buttons held now (PointerInput).
    pointer: PointerInput;

    /** The left button held now (PointerInput): a drag under way defers other users' saves; leaving the layer or ending a drag clears it. */
    get interactionData(): PointerPress | undefined {
        return this.pointer.interactionData;
    }

    set interactionData(value: PointerPress | undefined) {
        this.pointer.interactionData = value;
    }

    /** The right button held now (PointerInput). */
    get interactionDataRight(): PointerPress | undefined {
        return this.pointer.interactionDataRight;
    }

    set interactionDataRight(value: PointerPress | undefined) {
        this.pointer.interactionDataRight = value;
    }

    // The name core records to restore the active layer after a canvas redraw, and the scene
    // control activate() switches to. Unset, it was "", so a redraw dropped the GM onto Tokens.
    static get layerOptions() {
        return foundry.utils.mergeObject(super.layerOptions, { name: "pczm" });
    }

    constructor() {
        super();

        this.tools = Object.fromEntries(TOOLS.map(t => [t.name, new t.cls(this)]));
        this.activeTool = this.tools['selectObject'];
        this.pointer = new PointerInput(this);

        this.renderer.makeTextures();

        Hooks.on("dropCanvasData", (board, data) => this.links.onDrop(data));

        // Another user's save: take in the objects it names. This client's own saves are already on
        // its canvas, and so are any of its edits still on their way to the server: the layer's saves
        // told from the map as last read (store.generation). Its other saves are taken in too: the
        // layer's told from an earlier read (sent before a redraw of the same Scene read it, answered
        // after), less what it has saved since (store._mergeRemote), and those not made by the layer
        // (the API's while the map was not loaded, a macro's).
        Hooks.on("updateScene", (obj, updates, options, userId) => {
            // A player's save, made by a Gamemaster's client (classes/relay.ts): theirs, told from their read.
            // The same key in an update by a user who is not a Gamemaster (one who owns some Scene) is not one.
            const relay = options?.pczmRelay && game.users.get(userId)?.isGM ? options.pczmRelay : undefined;
            if (relay) MapRelay.noteApplied(relay.session, relay.seq);
            const ownRelay = relay?.session === MapRelay.session;
            if (ownRelay) MapRelay.echo(relay.seq);
            if (updates.flags?.[MODULE_ID]) MapLayer._announceChanges(obj, updates.flags[MODULE_ID], relay?.userId ?? userId, options);
            const grid = updates.grid;
            if (grid && ("type" in grid || "size" in grid) && userId === game.user.id) MapLayer._noticeGridChange(obj);
            const own = ownRelay || (userId === game.user.id && options?.pczmGeneration !== undefined);
            const shown = own && (ownRelay ? relay.generation : options.pczmGeneration) === this.store.generation;
            if (obj === canvas.scene && updates.flags?.[MODULE_ID] && !shown) this._mergeRemote(updates.flags[MODULE_ID], own);
        });

        // A canvas draw restores the active layer (layerOptions.name) and only afterwards clears every
        // stage listener (Canvas#addListeners: stage.removeAllListeners()), then fires canvasReady. So
        // when this layer is the one restored, its handlers are put back here.
        // The tool too: Canvas#tearDown deactivated the layer (clearTool), and activating it again with
        // the same control and tool calls no tool's onChange, so nothing else would bring it back.
        Hooks.on("canvasReady", () => {
            this.links.attach();
            if (this.active) {
                this.pointer.attach();
                if (!this.activeTool && this.tools[game.activeTool]) this.activateTool(game.activeTool);
            }
            ScenePropertiesApp.refresh();
        });
    }

    /**
     * After a Scene's grid changed: when grid areas or zones on it are left on the grid they were painted
     * on, tell the Gamemaster, and where to put them on the new one.
     */
    static _noticeGridChange(scene: any) {
        const grid = snapshotOf(scene?.grid);
        if (!grid) return;
        const off = (MapLayer.readFlag(scene)?.objects ?? []).filter(o => (o as any).grid && !sameGrid(readSnapshot((o as any).grid), grid));
        if (off.length === 1) ui.notifications.warn("pczm.grid.mismatchOne", { localize: true });
        else if (off.length) ui.notifications.warn("pczm.grid.mismatch", { localize: true, format: { count: String(off.length) } });
    }

    /** onPreUpdateScene in map-data.ts. */
    static onPreUpdateScene(scene: any, changed: any, options: any) {
        return onPreUpdateScene(scene, changed, options);
    }

    /** readFlag in map-data.ts. */
    static readFlag(scene: any): LayerData | undefined {
        return readFlag(scene);
    }

    /** isObjectEntry in map-data.ts. */
    static isObjectEntry(key: string, o: any): boolean {
        return isObjectEntry(key, o);
    }

    /** strayDeletions in map-data.ts. */
    static strayDeletions(scene: any): Record<string, any> {
        return strayDeletions(scene);
    }

    /** compareSort in map-data.ts. */
    static compareSort(a: { sort?: number, id: string }, b: { sort?: number, id: string }): number {
        return compareSort(a, b);
    }

    /** flagUpdate in map-data.ts. */
    static flagUpdate(from: LayerData | undefined, to: LayerData): Record<string, any> | null {
        return flagUpdate(from, to);
    }

    /** deletion in map-data.ts. */
    static _deletion(parent: string, key: string): Record<string, any> {
        return deletion(parent, key);
    }

    // Core's activate()/deactivate() call these only on a real change of state. The handlers are
    // bound once and removed by identity: a fresh .bind() would match nothing, and a set of
    // listeners piled up on every visit to the layer.
    // The undo record is cleared on leaving the layer and with the canvas (_tearDown), not on coming
    // to it: an edit a macro made through the API while the Gamemaster was on another layer stays
    // undoable when they switch to Point Crawl and Zone Maps.
    _activate() {
        this.pointer.attach();
    }

    /**
     * Core puts back the layer a canvas draw left active: a player who lost the map tools meanwhile
     * (classes/access.ts) is taken to the token layer instead.
     */
    activate(options?: any): any {
        if (!MapAccess.toolsAvailable() && canvas.tokens) return canvas.tokens.activate();
        return super.activate(options);
    }

    _deactivate() {
        // An export area being picked is given up: the drag would go to another layer's tools.
        this.capture?.cancel();
        this.recordNow();
        this.pointer.detach();
        // A drag under way is cancelled: its objects go back as saved, and the saves that came in
        // during it are taken in. Dropping the press alone left them half-moved, and those saves
        // off the canvas until a later drag.
        this.cancelDrag();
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
        // The menu of the tool being left: its options act on that tool's selection.
        (this.tools.selectObject as SelectTool)?.closeMenu();
        this.activeTool?.deactivate();
        if (this.activeTool) this.activeTool.activation = null;
        this.activeTool = null;
        this.clearPreview();
    }

    /** Remove and destroy the preview's graphics: they are always made fresh, and a Graphics holds GPU buffers until destroyed. */
    clearPreview() {
        this.preview?.removeChildren().forEach(c => c.destroy({ children: true }));
    }

    /** cachedDisplay in render/map-renderer.ts. */
    cachedDisplay(id: string, key: string, make: () => any): any {
        return this.renderer.cachedDisplay(id, key, make);
    }

    hotkeyPressed(key: ToolHotkey) {
        // A drag under way is cancelled first when the active tool edits on the key, as for the other
        // keys' edits: the key's record saved the half-way positions, and the drop only the rest. A key
        // the tool does nothing with leaves the drag, and a shape drawn corner by corner, as they are.
        // An edit still waiting to be recorded (a nudge) is recorded apart from the key's.
        if (this.activeTool?.actsOn(key)) {
            if (this.selection.length && MapAccess.refusePaused()) return;
            this._beforeOwnEdit();
        } else this.recordNow();
        this.activeTool?.hotkeyPressed(key);
    }

    /** texturesAt in render/map-renderer.ts. */
    texturesAt(config: "symbols" | "waypoints", plain: TextureCollection, key: string, scale: number): { icon: any, footprint: any } | undefined {
        return this.renderer.texturesAt(config, plain, key, scale);
    }

    /** imageTexture in render/map-renderer.ts. */
    imageTexture(src: string): any {
        return this.renderer.imageTexture(src);
    }

    /** reorderImages in classes/arrange.ts: images one place up (1) or down (-1), as one edit. */
    reorderImages(images: MapImage[], direction: 1 | -1) {
        reorderImages(this, images, direction);
    }

    /** reorderObjects in classes/arrange.ts: objects to the front or the back, as one edit. */
    reorderObjects(objects: ObjectType[], where: "front" | "back") {
        reorderObjects(this, objects, where);
    }

    /** setAreasOver in classes/arrange.ts: areas over the lines or back under them, as one edit. */
    setAreasOver(areas: ObjectType[], over: boolean) {
        setAreasOver(this, areas, over);
    }

    /** The groups the Layers window shows, bottom to top, as they are drawn (GROUPS in classes/groups.ts). */
    static Groups = GROUPS;

    /** groupOf in classes/groups.ts. */
    static groupOf(obj: ObjectType): string | null {
        return groupOf(obj);
    }

    /** The groups this user hides and locks (groups in classes/groups.ts). */
    get groups(): { hidden: string[], locked: string[] } {
        return groups();
    }

    /** The objects this user's tools can click, box or grab (pickable in classes/groups.ts). */
    get pickable(): ObjectType[] {
        return pickable(this);
    }

    /** setGroup in classes/groups.ts: hide or lock a group for this user, or show or unlock it. */
    setGroup(group: string, kind: "hidden" | "locked", on: boolean): Promise<void> {
        return setGroup(this, group, kind, on);
    }

    /** groupsChanged in classes/groups.ts. */
    groupsChanged() {
        groupsChanged(this);
    }

    /** fitImagesToScene in classes/arrange.ts. */
    fitImagesToScene(images: MapImage[]) {
        fitImagesToScene(this, images);
    }

    /** resizeObjects in classes/arrange.ts: not recorded, the caller records it. */
    resizeObjects(objects: ObjectType[], next: (size: number) => number): boolean {
        return resizeObjects(this, objects, next);
    }

    /** stepSizes in classes/arrange.ts: the selection a half size bigger or smaller, as one edit. */
    stepSizes(delta: number) {
        stepSizes(this, delta);
    }

    clear(withUndo: boolean = true) {
        this.objects = [];

        if (withUndo) {
            this.registerHistory();
        }
    }

    addObject(obj: ObjectType) {
        // A player's drawings are always revealed: hiding is the Gamemaster's.
        obj.isRevealed = game.user.isGM ? this.revealNewObjects : true;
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
        if (this.selection.length && MapAccess.refusePaused()) return true;
        this._beforeOwnEdit();
        if (!this.copySelection()) return false;
        this.deleteObjects(...this.selection);
        this.tools[game.activeTool]?.stateInvalidated();
        return true;
    }

    _onPasteKey(event): boolean {
        if (!MapClipboard.objects?.length) return false;
        if (MapAccess.refusePaused()) return true;
        const { x, y } = canvas.mousePosition;
        // Core reads the answer as handled or not, so the paste is not awaited: log a failure.
        this.pasteObjects(MapClipboard.objects, { at: [x, y] }).catch((err: any) => console.error(err));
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
        this._beforeOwnEdit();
        const sort = this.objects.reduce((m, o) => Math.max(m, o.sort ?? 0), 0) + 1;
        const pasted = MapClipboard.place(objects, { ...where, sort });
        // A player pastes revealed objects, without document links (both the Gamemaster's).
        if (!game.user.isGM) for (const o of pasted) Object.assign(o, { isRevealed: true }, "link" in o ? { link: null } : {});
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
        // The render targets are made by the first redraw with something to draw (MapRenderer._makeTargets).
        this.renderer.makeFilters();

        // In the primary group, sit just above the background of the level being viewed: v14 draws
        // each level's background at that level's bottom elevation, so at elevation 0 a raised
        // level's background covered the map. Tiles, drawings and tokens there stay above it, as on
        // the ground level. Viewing another level redraws the canvas, which runs this again.
        this.elevation = canvas.level?.elevation?.bottom ?? 0;
        this.sortLayer = foundry.canvas.groups?.PrimaryCanvasGroup?.SORT_LAYERS?.SCENE ?? 0;
        this.sort = 1;
        if (this.parent) this.parent.sortDirty = true;

        this.renderer.objectContainer = new PIXI.Container();

        this.renderer.renderSprite = this.addChild(new PIXI.Sprite());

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

    /** announceChanges in map-data.ts. */
    static _announceChanges(scene: any, changes: any, userId: string, options?: any) {
        return announceChanges(scene, changes, userId, options);
    }

    /**
     * Wait for every symbol, waypoint and pattern texture to load, or fail. The map is drawn once into
     * a texture, so a sprite whose art had not arrived yet drew nothing, and stayed so until the map
     * was next redrawn (a Gamemaster's edit). Each load was listened for as its texture was made
     * (MapRenderer.artLoads): a failure is told once, and one told before this wait held the canvas up
     * for good. A texture PIXI's cache handed back already failed tells nothing: the wait gives up after
     * 20 seconds.
     */
    async _texturesLoaded() {
        await Promise.race([Promise.all(this.renderer.artLoads), new Promise(resolve => setTimeout(resolve, 20000))]);
    }

    /** tintFilter in render/map-renderer.ts. */
    tintFilter(color: string): any {
        return this.renderer.tintFilter(color);
    }

    /** redraw in render/map-renderer.ts: the objects drawn again into the layer's sprite. */
    redraw(highQuality = true) {
        this.renderer.redraw(highQuality);
    }

    /** Symbol art and label text are rasterised this many times finer (an export at 2× or 4×). */
    exportScale = 1;
    /** While an export builds its picture: drawn without the selection, and hidden objects revealed if `revealAll`. */
    exportView: { revealAll: boolean } | null = null;

    /** The background picture of the level being viewed (MapExporter). */
    get sceneBackground(): string | null {
        return this.exporter.sceneBackground;
    }

    /** The largest image side the GPU can make (MapExporter). */
    get maxExportSize(): number {
        return this.exporter.maxExportSize;
    }

    /** The map, or a rectangle of it, as an image file: exportImage in classes/map-export.ts. */
    exportImage(...args: Parameters<MapExporter["exportImage"]>): Promise<Blob> {
        return this.exporter.exportImage(...args);
    }

    /** The export's one-off drag that takes the mouse from the tools, while one is under way (MapExporter). */
    get capture(): MapExporter["capture"] {
        return this.exporter.capture;
    }

    /** Let the user drag the export's area: null when cancelled (MapExporter). */
    pickRect(): Promise<{ x: number, y: number, width: number, height: number } | null> {
        return this.exporter.pickRect();
    }

    /** Outline a rectangle of the map in the preview (MapExporter). */
    showRect(r: { x: number, y: number, width: number, height: number }) {
        this.exporter.showRect(r);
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
        // Saves deferred during a drag on this map: the next draw reads the Scene, them included.
        this.store.deferredMerges = [];
        this.renderer.disposeDisplays();
        this.routes.clear();
        // Destroys renderSprite, the route's container and preview with their children (not their textures).
        await super._tearDown(options);
        this.routes.container = null;
        this.renderer.releaseTargets();
    }

    /**
     * The nearest snap point of the kinds asked for, among the objects the user may see. A symbol in reach
     * wins over everything; a line's end or a zone's corner in reach wins over any line's or zone's body,
     * across objects as within one: the corner where two sections meet on a wall is the exact point.
     */
    getSnapPoint(pt: Vec2, types: SnapType[], exclude?: ObjectType[]): SnapPoint {
        let snaps = this.objects
            .filter(obj => (!exclude || !exclude.includes(obj)) && (game.user.isGM || obj.isRevealed))
            .flatMap(obj => obj.getSnapPoints(pt, types));
        for (const first of [SnapType.symbol, SnapType.lineEnd]) {
            if (snaps.find(s => s.type === first)) snaps = snaps.filter(s => s.type === first);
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

    /** stampHalo in render/map-renderer.ts. */
    stampHalo(layers: any, icon: any, footprint: any, x: number, y: number, scale: number, rotation: number, alpha: number) {
        this.renderer.stampHalo(layers, icon, footprint, x, y, scale, rotation, alpha);
    }

    /** alphaFilters in render/map-renderer.ts. */
    alphaFilters(alpha: number, padding = 0): any[] {
        return this.renderer.alphaFilters(alpha, padding);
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
        // The tools' own drag state goes too: the select tool's kept the arrow keys from nudging.
        for (const tool of Object.values(this.tools)) tool.onDragLeftCancel();
        if (dragging) this.putBack();
        this._flushMerges();
    }

    /** Show the map as last saved: what a drag or a refused edit did to it goes. */
    putBack() {
        if (!this.baseline) return;
        const state = this._captureState();
        this.clearPreview();
        this.applyData(structuredClone(this.baseline));
        this.redraw();
        this._stateInvalidated(state);
    }

    /** The Gamemaster paused the game: a player's drag is dropped and their menu closes. */
    gamePaused() {
        if (!MapAccess.paused || !this.active) return;
        if (this.interactionData?.isDragging) this.cancelDrag();
        (this.tools.selectObject as SelectTool)?.closeMenu();
    }

    /**
     * Before an edit of this user's own from a key or the menu (undo, redo, delete, cut, paste): a
     * drag under way is cancelled first, its objects put back as saved. The edit rebuilt the objects
     * or saved them half-way, and the drop was lost. An edit still waiting to be recorded (a nudge)
     * is recorded apart.
     */
    _beforeOwnEdit() {
        if (this.interactionData?.isDragging) this.cancelDrag();
        this.recordNow();
    }

    /** Escape closes the right-click menu (core's Escape closes framed windows only). */
    _onDismissKey(event) {
        // A line or a zone being drawn corner by corner is dropped.
        const active: any = this.tools[game.activeTool];
        if (active?.drafting && typeof active.cancel === "function") {
            active.cancel();
            return true;
        }
        const drafting = game.activeTool === "drawZone" ? this.tools[game.activeTool] as DrawAreaTool : null;
        // Painting cells: the next stroke starts a new grid area or zone.
        if (drafting?.gridActive && drafting.brush.target()) {
            this.setSelection();
            drafting.updateIndicators();
            return true;
        }
        if (this.capture) {
            this.capture.cancel();
            return true;
        }
        if ((this.tools.selectObject as SelectTool)?.closeMenu()) return true;
        return super._onDismissKey(event);
    }

    /**
     * Core's Delete binding (Delete, Backspace; rebindable as core's) on this layer: the tool deletes
     * what it has selected. Core reads the answer as handled or not, so it is not a promise.
     */
    _onDeleteKey(event) {
        const tool = this.tools[game.activeTool];
        if (!tool) return false;
        if (this.selection.length && MapAccess.refusePaused()) return true;
        this._beforeOwnEdit();
        tool.onDeleteKey(event)?.catch?.((err: any) => console.error(err));
        return true;
    }

    /** recordSoon in map-store.ts: a record due once a burst of quick edits (nudges) stops. */
    recordSoon(ms = 400) {
        this.store.recordSoon(ms);
    }

    /** recordNow in map-store.ts: make a record that is due now. */
    recordNow() {
        this.store.recordNow();
    }

    /** registerHistory in map-store.ts: record an edit for undo and save it. */
    registerHistory(): Promise<void> {
        return this.store.registerHistory();
    }

    /** undo in map-store.ts: take back this user's last edit. */
    async undo(): Promise<void> {
        if (this.undoHistory.length && MapAccess.refusePaused()) return;
        this._beforeOwnEdit();
        return this.store.undo();
    }

    /** redo in map-store.ts: make again the edit last undone. */
    async redo(): Promise<void> {
        if (this.redoHistory.length && MapAccess.refusePaused()) return;
        this._beforeOwnEdit();
        return this.store.redo();
    }

    _captureState(): InterfaceState {
        return {
            selectedIds: this.objects.filter(o => o.isSelected).map(o => o.id)
        };
    }

    _stateInvalidated(state: InterfaceState) {
        // An object the Gamemaster hid meanwhile leaves a player's selection.
        this.setSelection(...this.objects.filter(o => state.selectedIds.includes(o.id) && (game.user.isGM || o.isRevealed)));

        this.tools[game.activeTool]?.stateInvalidated();        
    }

    /**
     * Take a whole new state of the map as one edit (the API's edits of the viewed Scene, a new look
     * from the menu): drawn, recorded for undo and saved, the selection kept by id once it is saved.
     */
    async applyEdit(data: LayerData) {
        // An edit still waiting to be recorded (a nudge) is recorded apart from this one.
        this.recordNow();
        const state = this._captureState();
        this.applyData(data);
        this.redraw();
        await this.registerHistory();
        this._stateInvalidated(state);
    }

    /** The map as the canvas holds it: the objects, then the settings (MapStore). */
    get serialized(): LayerData {
        return this.store.serialized;
    }

    /** dataChanged in map-store.ts: save a change that is not undoable (the scene settings). */
    dataChanged(): Promise<void> {
        return this.store.dataChanged();
    }

    /** fetchData in map-store.ts: read the viewed Scene's map, which becomes the baseline. */
    fetchData() {
        this.store.fetchData();
    }

    /** _mergeRemote in map-store.ts: take in another user's save. */
    _mergeRemote(changes: any, lateOwn = false) {
        this.store._mergeRemote(changes, lateOwn);
    }

    /** _flushMerges in map-store.ts: take in the saves that came in during a drag; then the edits that waited for it go on. */
    _flushMerges() {
        this.store._flushMerges();
    }

    /** dragEnd in map-store.ts: settles once the drag under way is dropped or cancelled. */
    dragEnd(): Promise<void> {
        return this.store.dragEnd();
    }

    /** buildObjects in map-data.ts. */
    static buildObjects(data: ObjectData[]): ObjectType[] {
        return buildObjects(data);
    }

    /** applyData in map-store.ts: the objects and settings of a saved map, or the defaults for none. */
    applyData(data: LayerData | undefined) {
        this.store.applyData(data);
    }

    static prepareSceneControls(): any {
        // A Gamemaster, or a player picked in the editors setting while a Gamemaster is online (classes/access.ts);
        // for one rebuild, a player who has just lost them while on the map's control.
        if (MapAccess.toolsAvailable() || MapAccess.keepActiveControl()) {
            const control = {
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
                    ...toolControls(),
                    clearObjects: {
                        order: 9,
                        name: "clearObjects",
                        title: "pczm.tools.trash",
                        icon: "fas fa-trash",
                        visible: true,
                        button: true,
                        onChange: async () => {
                            const scene = canvas.scene;
                            if (await foundry.applications.api.DialogV2.confirm({
                                window: { title: 'pczm.ui.confirmDeleteTitle' },
                                content: game.i18n.localize('pczm.ui.confirmDelete'),
                                modal: true
                            })) {
                                // Confirmed for the map it was asked on: another Gamemaster can put
                                // another Scene on the canvas while the dialog is open.
                                if (scene !== canvas.scene || !canvas.pczm.loaded) return;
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
                        order: 10,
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
                        order: 11,
                        name: "adjustLinked",
                        title: "pczm.tools.adjustLinked",
                        icon: "fas fa-arrows-left-right",
                        toggle: true,
                        toolclip: toolCard("adjustLinked", "toggleLinked"),
                        active: canvas.pczm?.adjustLinked ?? true,
                        // onChange(event, active): the deprecated onClick is called with one
                        // argument, which left adjustLinked undefined.
                        onChange: (event, active) => {
                            canvas.pczm.adjustLinked = active;
                            PaletteApp.refresh();
                        }
                    },
                    pczmLayers: {
                        order: 12,
                        name: "pczmLayers",
                        title: "pczm.tools.layers",
                        icon: "fas fa-layer-group",
                        visible: true,
                        button: true,
                        onChange: () => {
                            // In the palette, the layers open under its tools; on the left bar, in their window.
                            if (PaletteApp.shown) PaletteApp.toggleLayers();
                            else LayersApp.activate();
                        }
                    },
                    pczmExport: {
                        order: 13,
                        name: "pczmExport",
                        title: "pczm.tools.export",
                        icon: "fas fa-file-export",
                        visible: game.user.isGM,
                        button: true,
                        onChange: () => {
                            ExportApp.activate();
                        }
                    },
                    pczmLegend: {
                        order: 14,
                        name: "pczmLegend",
                        title: "pczm.tools.legend",
                        icon: "fas fa-key",
                        toggle: true,
                        // Read when core prepares the controls; LegendApp.controlsChanged keeps it current.
                        active: LegendApp.wanted,
                        onChange: (event, active) => {
                            LegendApp.toggle(active);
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
                    },
                    pczmGuide: {
                        order: 16,
                        name: "pczmGuide",
                        title: "pczm.tools.guide",
                        icon: "fas fa-circle-question",
                        visible: true,
                        button: true,
                        onChange: () => {
                            GuideApp.activate();
                        }
                    }
                },
                activeTool: "selectObject",
                visible: true
            };
            // A player's control: no Delete all, created-revealed toggle, export or scene settings, and
            // the image tool, which picks files, only for those who may browse them.
            if (!game.user.isGM) {
                const tools: Record<string, any> = control.tools;
                for (const name of ["clearObjects", "newObjectsRevealed", "pczmExport", "pczmSettings"]) delete tools[name];
                if (!game.user.hasPermission("FILES_BROWSE")) delete tools.drawImage;
            }
            return control;
        }
    }
}
