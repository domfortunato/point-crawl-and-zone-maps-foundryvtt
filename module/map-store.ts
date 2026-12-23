import type { MapLayer } from "./map-layer.js";
import type { ObjectData } from "./classes/object.js";
import { UnknownObject } from "./classes/object.js";
import { ScenePropertiesApp } from "./apps/scene-properties.js";
import { LegendApp } from "./apps/legend.js";
import { FLAG_MAP, FLAG_OBJECTS, MODULE_ID } from "./constants.js";
import type { LayerData } from "./map-data.js";
import { buildObjects, colorOf, flagUpdate, haloColorOf, isOperator, readFlag, settingsOf, strayDeletions } from "./map-data.js";
import { MapRelay, RelayFailed } from "./classes/relay.js";
import { MapAccess } from "./classes/access.js";

/** One object an edit touched: what it was (null: the edit made it) and where it stood. */
export interface ObjectChange {
    id: string;
    index: number;
    before: ObjectData | null;
}

/** One undoable edit: the objects it changed, made or removed. */
export interface HistoryEntry {
    changes: ObjectChange[];
}

/** A save the Scene never took: another package's preUpdateScene hook refused it. Not this module's fault. */
class SaveRefused extends Error {
    constructor() {
        super("Point Crawl and Zone Maps: the map was not saved: the Scene update was refused");
    }
}

/**
 * The map's record and its saves: this user's undo and redo records, the map as last saved (the
 * baseline every edit is told from), the save queue, and other users' saves taken in. Made once
 * with the layer, whose objects and settings fields it reads and writes; it calls back into the
 * layer for the selection, the redraw and the active tool.
 */
export class MapStore {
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
    /**
     * How many times the map has been read from the Scene (fetchData). Each save is sent with the
     * read it was told from, so the updateScene hook can tell a save of this client's that the canvas
     * shows from one a later read missed: sent before a redraw of the same Scene read it, answered after.
     */
    generation = 0;
    /**
     * This client's saves, counted (saves); the count when the map was last read (readAt); and since
     * then, for each object and for the settings, the count of the last save that sent it. A save
     * taken in is taken in without what this client has saved after it, which reaches the server after
     * it and holds the newer state: a save of this client's told from an earlier read (older than
     * every save since that read, though its answer can come after theirs), and a save that came in
     * during a drag (older than the drop's).
     */
    saves = 0;
    readAt = 0;
    lastSaved = { objects: new Map<string, number>(), map: 0 };
    /** The save running or last run, which the next one waits for, and how many are queued or running. */
    saveQueue: Promise<void> = Promise.resolve();
    pendingSaves = 0;
    /**
     * Saves that came in during a drag, taken in after it: each with whether it is a late save of this
     * client's, and the count of this client's saves when it came in.
     */
    deferredMerges: { changes: any, lateOwn: boolean, since: number }[] = [];
    /** Edits waiting for the drag under way to end (the API's), let go once its saves are taken in. */
    dragWaiters: (() => void)[] = [];

    constructor(public layer: MapLayer) {}

    /** A record due once a burst of quick edits (nudges) stops; recordNow() makes it at once. */
    _recordTimer: any = null;

    recordSoon(ms = 400) {
        clearTimeout(this._recordTimer);
        this._recordTimer = setTimeout(() => this.recordNow(), ms);
    }

    /** Make a record that is due now: before another edit, an undo, a redo, or leaving the map. */
    recordNow() {
        if (!this._recordTimer) return;
        clearTimeout(this._recordTimer);
        this._recordTimer = null;
        this.registerHistory();
    }

    /**
     * Record an edit for undo and save it. The record is the difference from the last saved state,
     * taken before the save is awaited: callers do not await this, and a record pushed after the
     * await held whatever the map looked like by then, so two quick edits came back as one.
     */
    async registerHistory() {
        if (!this._refuseUnloaded()) return;
        const entry = this._diff(this.baseline, this.serialized);
        // An edit begun before the game was paused (a label's box still open): not a player's to make now.
        if (entry.changes.length && MapAccess.refusePaused()) return this.layer.putBack();
        if (entry.changes.length) {
            this.undoHistory.push(entry);
            if (this.undoHistory.length > (this.layer.constructor as typeof MapLayer).MaxUndo) this.undoHistory.shift();
            // A new edit: what was undone can no longer be redone.
            this.redoHistory = [];
        }
        await this._saveData();
    }

    /** The objects that differ between two states, each with what it was in the first. */
    _diff(from: LayerData | undefined, to: LayerData): HistoryEntry {
        // A player's record leaves out what is hidden on either side: hiding and revealing are the
        // Gamemaster's, and a player's saves may not touch a hidden object.
        const hidden = new Set(game.user.isGM ? [] : [...(from?.objects ?? []), ...to.objects].filter(o => o.isRevealed !== true).map(o => o.id));
        const before = new Map((from?.objects ?? []).map((o, index): [string, { o: ObjectData, index: number }] => [o.id, { o, index }]).filter(([id]) => !hidden.has(id)));
        const after = new Map(to.objects.filter(o => !hidden.has(o.id)).map(o => [o.id, o]));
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
        if (this.undoHistory.length > (this.layer.constructor as typeof MapLayer).MaxUndo) this.undoHistory.shift();
        await saved;
    }

    /**
     * Put the objects a record names back as it holds them (a null one removed), and save. Returns
     * at once the opposite record, the objects as they were just before, for redo or undo (so a
     * redo pressed straight after an undo finds it), and the save.
     */
    _revert(entry: HistoryEntry): { opposite: HistoryEntry, saved: Promise<void> } {
        const state = this.layer._captureState();
        const current = new Map(this.serialized.objects.map((o, index) => [o.id, { o, index }]));
        // A player's undo leaves alone what has been hidden since (hiding is the Gamemaster's): it is not
        // put back, removed or unlinked from, nor recorded for redo.
        const changes = game.user.isGM ? entry.changes : entry.changes.filter(c => current.get(c.id)?.o.isRevealed !== false);
        const opposite: HistoryEntry = {
            changes: structuredClone(changes.map(c => ({ id: c.id, index: current.get(c.id)?.index ?? -1, before: current.get(c.id)?.o ?? null })))
        };
        // What the undo removes may have been linked to since (by another Gamemaster): pin those points.
        const removed = new Set(changes.filter(c => !c.before).map(c => c.id));
        const gone = new Set(this.layer.objects.filter(o => removed.has(o.id)));
        if (gone.size) for (const o of this.layer.objects) if (!gone.has(o)) o.releaseConstraints(gone);
        const data = structuredClone(this.serialized);
        const pending = new Map(changes.map(c => [c.id, c]));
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
        this.layer.redraw();
        const saved = (async () => {
            await this._saveData();
            this.layer._stateInvalidated(state);
        })();
        return { opposite, saved };
    }

    get serialized(): LayerData {
        const objects = this.layer.objects.map(o => o.serialized);
        return { objects, ...settingsOf(this.layer) };
    }

    /** Whether an edit can be saved now; if not (the map is being drawn again), say so and refuse it. */
    _refuseUnloaded(): boolean {
        if (this.loaded) return true;
        ui.notifications.warn(game.i18n.localize("pczm.error.notLoaded"));
        return false;
    }

    /** Save a change that is not undoable (the scene settings). */
    async dataChanged() {
        // An edit still waiting to be recorded (a nudge) is recorded first: this save moves the
        // baseline past it, and its record then found nothing to record.
        this.recordNow();
        await this._saveData();
    }

    fetchData() {
        this.generation++;
        this.readAt = this.saves;
        this.lastSaved = { objects: new Map<string, number>(), map: 0 };
        this.applyData(readFlag(canvas.scene));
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
     * - It carries the read of the map it was told from (pczmGeneration, see generation).
     */
    async _saveData() {
        if (!this._refuseUnloaded()) return;
        const scene = canvas.scene;
        const data = structuredClone(this.serialized);
        const from = this.baseline;
        const generation = this.generation;
        this.baseline = structuredClone(data);
        // What it sends is known now (flagUpdate reads only the two copies), and noted now: a save of
        // this client's from an earlier read can be answered before this one is sent.
        const changed = flagUpdate(from, data);
        const count = ++this.saves;
        for (const key of Object.keys(changed ?? {})) {
            if (key.startsWith(`${FLAG_OBJECTS}.`)) this.lastSaved.objects.set(key.slice(FLAG_OBJECTS.length + 1), count);
            else if (key === FLAG_MAP) this.lastSaved.map = count;
        }
        this.pendingSaves++;
        const run = async () => {
            try {
                // A player's save, through a Gamemaster's client: what it refused is put back as the Scene holds it.
                if (MapRelay.mustRelay(scene)) {
                    if (!changed) return;
                    const { refused, adjusted, echoed } = await MapRelay.send(scene, changed, generation);
                    if (scene !== canvas.scene) return;
                    // Read back as the Scene holds them: what was refused, and once the Scene shows the save,
                    // what was saved otherwise than sent. Not what this client has saved since: that save is
                    // answered on its own.
                    const reread = [...refused, ...(echoed ? adjusted : [])];
                    if (reread.length) this._mergeRemote({ objects: Object.fromEntries(reread.map(id => [id, true])) }, false, count);
                    // A save the Scene does not show yet is not compared with it: it would be taken back.
                    if (echoed && this.pendingSaves === 1) this._takeSavedVersions(changed);
                    return;
                }
                const update = { ...(changed ?? {}), ...strayDeletions(scene) };
                if (!Object.keys(update).length) return;
                // render: false keeps the Scene's open windows (its config, half filled in) as they are;
                // every client's map follows through the updateScene hook.
                // Another package's preUpdateScene hook can refuse the update: core then resolves to nothing.
                if (!(await scene.update(update, { diff: false, render: false, pczmGeneration: generation }))) throw new SaveRefused();
                if (this.pendingSaves === 1 && scene === canvas.scene) this._takeSavedVersions(update);
            } catch (err) {
                // The edit never reached the Scene: show the map as the Scene holds it.
                if (err instanceof RelayFailed) ui.notifications.warn(err.message, { localize: true });
                else {
                    if (err instanceof SaveRefused) console.warn(err.message);
                    else console.error(err);
                    // Logged above (a warning when another package refused it): the notice is for the user.
                    ui.notifications.error(game.i18n.localize("pczm.error.saveFailed"), { console: false });
                }
                if (scene === canvas.scene) {
                    this.fetchData();
                    this.layer.redraw();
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
        const prefix = `${FLAG_OBJECTS}.`;
        const ids = Object.keys(update).filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length));
        if (!ids.length) return;
        const saved = new Map((readFlag(canvas.scene)?.objects ?? []).map(o => [o.id, o]));
        const shown = new Map(this.serialized.objects.map(o => [o.id, o]));
        // Compared key by key, in any order: Foundry keeps a stored object's keys where they were and adds
        // new ones at its end, so an object saved by an older build is stored in another order.
        const differ = ids.filter(id => !foundry.utils.equals(saved.get(id) ?? null, shown.get(id) ?? null));
        if (differ.length) this._mergeRemote({ objects: Object.fromEntries(differ.map(id => [id, true])) });
    }

    /**
     * Take in another user's save. Only the objects it names are replaced or removed, so an edit of
     * this client's that the server has not echoed yet stays on the canvas, and the baseline takes
     * them too, so the next save here does not send them back as this user's own. This client's own
     * saves that the canvas does not show come here too (the updateScene hook in map-layer.ts);
     * lateOwn: one told from an earlier read. since: the count of this client's saves when it came in.
     */
    _mergeRemote(changes: any, lateOwn = false, since = this.saves) {
        // During a drag the tool holds the objects it moves; rebuilding them would leave it moving
        // copies no longer on the map, and the drop would save nothing. Take the save in after the drop.
        if (this.layer.interactionData?.isDragging) {
            this.deferredMerges.push({ changes, lateOwn, since });
            return;
        }
        // Torn down, not yet read again: the draw reads the Scene, this save included, once it loads.
        if (!this.loaded) return;
        // Without what this client has saved after it: since the read it was not told from (lateOwn),
        // or since it came in (a save deferred by a drag, which the drop saved after).
        const after = lateOwn ? this.readAt : since;
        if (after < this.saves && !(changes = this._withoutSavedAfter(changes, after))) return;
        const saved = readFlag(canvas.scene);
        const named = Object.keys(changes.objects ?? {}).map(k => k.replace(/^-=/, ""));
        // The whole map was replaced or removed, not single objects or the settings: the flag, or its
        // objects, removed or replaced whole (an operator, which names no object).
        const whole = (!changes.objects && !changes.map) || isOperator(changes) || isOperator(changes.objects);
        const state = this.layer._captureState();
        const theme = this.layer.theme;
        if (whole) {
            this.applyData(saved);
            this.baseline = structuredClone(this.serialized);
        } else {
            const merge = (data: LayerData, byId: Map<string, ObjectData>): LayerData => {
                const objects = data.objects.filter(o => !named.includes(o.id));
                for (const id of named) if (byId.has(id)) objects.push(structuredClone(byId.get(id)));
                const settings = changes.map ? settingsOf(saved) : {};
                return { ...data, ...settings, objects };
            };
            this.applyData(merge(structuredClone(this.serialized), new Map((saved?.objects ?? []).map(o => [o.id, o]))));
            // The baseline takes the objects as the canvas now serialises them, not as saved: the two
            // can differ in form, and a difference would be saved back by the next edit as this user's.
            const loaded = new Map(this.serialized.objects.map(o => [o.id, o]));
            this.baseline = merge(this.baseline ?? { objects: [], color: (this.layer.constructor as typeof MapLayer).defaultColor, isLightMode: false, symbolScale: 1 }, loaded);
        }
        this.layer.redraw();
        this.layer._stateInvalidated(state);
        if (whole || changes.map) {
            ScenePropertiesApp.refresh();
            LegendApp.refresh();
        }
        // Another Gamemaster picked another theme: an open symbol or line tool shows its sets.
        if (this.layer.theme !== theme) this.layer.showThemedTools();
    }

    /**
     * A save to take in, without the objects, and the settings, that this client has saved after the
     * given count of its saves (see saves). Those later saves hold the newer state; taking the older
     * one in put it back over them, on the canvas and in the baseline. The whole map replaced or
     * removed is kept as it is. Null: nothing is left.
     */
    _withoutSavedAfter(changes: any, count: number): any {
        if (isOperator(changes) || (!changes.objects && !changes.map)) return changes;
        const newer = (saved: number | undefined) => (saved ?? 0) > count;
        const left = { ...changes };
        if (changes.objects && !isOperator(changes.objects)) {
            const objects = Object.fromEntries(Object.entries(changes.objects).filter(([key]) => !newer(this.lastSaved.objects.get(key.replace(/^-=/, "")))));
            if (Object.keys(objects).length) left.objects = objects;
            else delete left.objects;
        }
        if (newer(this.lastSaved.map)) delete left.map;
        return left.objects || left.map ? left : null;
    }

    /**
     * Settles once the drag under way is dropped or cancelled, after the saves deferred during it
     * are taken in.
     */
    dragEnd(): Promise<void> {
        return new Promise(resolve => this.dragWaiters.push(resolve));
    }

    /** Take in the saves that came in during a drag; then the edits that waited for it go on. */
    _flushMerges() {
        try {
            const merges = this.deferredMerges.splice(0);
            for (const { changes, lateOwn, since } of merges) this._mergeRemote(changes, lateOwn, since);
        } finally {
            for (const resume of this.dragWaiters.splice(0)) resume();
        }
    }

    applyData(data: LayerData | undefined) {
        const layer = this.layer;
        const L = layer.constructor as typeof MapLayer;
        if (data) {
            layer.objects = buildObjects(data.objects ?? []);
            for (const o of layer.objects) {
                if (o instanceof UnknownObject && o.unreadable) console.warn(`${MODULE_ID} | The saved object ${o.id} could not be read and is kept as it is.`, o.unreadable);
            }
            layer.color = colorOf(data);
            layer.symbolScale = data.symbolScale ?? 1.0;
            // Maps saved before the setting existed get the default font.
            layer.labelFont = data.labelFont || L.defaultLabelFont;
            layer.halo = !!data.halo;
            layer.haloColor = haloColorOf(data.haloColor);
            const settings = settingsOf(data);
            layer.theme = settings.theme;
            layer.mapKind = settings.mapKind;
        } else {
            // A scene with no drawing yet starts from the defaults. The layer outlives scenes, so
            // without this the previous scene's color and scale showed here and were saved into
            // this scene on its first edit.
            layer.objects = [];
            layer.color = L.defaultColor;
            layer.symbolScale = 1.0;
            layer.labelFont = L.defaultLabelFont;
            layer.halo = false;
            layer.haloColor = null;
            layer.theme = null;
            layer.mapKind = null;
        }
    }
}
