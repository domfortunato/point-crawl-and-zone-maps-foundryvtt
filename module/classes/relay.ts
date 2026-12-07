import { FLAG_OBJECTS, MODULE_ID } from "../constants.js";
import { buildObjects, checkObject, deletion, isOperator, readFlag, validId } from "../map-data.js";
import type { ObjectData } from "./object.js";
import { MapAccess } from "./access.js";

/** The query a player's save goes through, answered by a Gamemaster's client. */
export const SAVE_QUERY = `${MODULE_ID}.save`;

/** The most objects one save may name. */
const MAX_OBJECTS = 5000;

/** How long a player waits for a Gamemaster's client to answer a save, and then for the Scene to show it. */
const QUERY_TIMEOUT = 10000;
const ECHO_TIMEOUT = 3000;

/** A player's save, as sent. */
export interface RelayRequest {
    v: 1;
    sceneId: string;
    /** The objects saved, whole, by id; null: deleted. */
    objects: Record<string, ObjectData | null>;
    /** The sending client's session (MapRelay.session) and its count of saves, so a save is applied once. */
    session: string;
    seq: number;
    /** The read of the map the save was told from (MapStore.generation), echoed back in the Scene update. */
    generation: number;
}

export interface RelayResult {
    applied: string[];
    refused: string[];
}

/** A save that never reached the Scene, for a reason the player is told of (no Gamemaster, no answer). */
export class RelayFailed extends Error {}

/**
 * A player's saves. A player may not update the Scene, so their client sends what it would save to a
 * Gamemaster's client (Foundry's user queries), which checks it against the map as the Scene holds it and
 * saves what passes: objects players can see, saved revealed, never a hidden object changed, removed or
 * made, never a document link changed. Each object is taken or refused on its own; the player's client
 * puts the refused ones back as the Scene holds them.
 */
export class MapRelay {
    /** This client's session, telling its saves' echoes (the Scene updates they make) from others'. */
    static session = foundry.utils.randomID(16);
    static seq = 0;
    /** The echoes awaited, by seq. */
    static echoes = new Map<number, () => void>();
    /** On a Gamemaster's client: the last seq applied for each session, and the chain saves are applied on. */
    static applied = new Map<string, number>();
    static chain: Promise<unknown> = Promise.resolve();

    /** Whether a save of this user's to a Scene must go through a Gamemaster's client. */
    static mustRelay(scene: any): boolean {
        return !game.user.isGM && !scene?.canUserModify?.(game.user, "update");
    }

    /**
     * Send a save (a flag update, as MapStore makes one) through a Gamemaster's client, and wait until
     * the Scene shows it (echoed: false when it did not in time). The map's settings are never sent:
     * they are the Gamemaster's. Nor is an object the Scene holds hidden (a link of it released by
     * this edit): it is the Gamemaster's client that saves that, and it is put back as the Scene holds it.
     */
    static async send(scene: any, update: Record<string, any>, generation: number): Promise<RelayResult & { echoed: boolean }> {
        const objects: Record<string, ObjectData | null> = {};
        const kept: string[] = [];
        const hidden = new Set((readFlag(scene)?.objects ?? []).filter(o => o.isRevealed !== true).map(o => o.id));
        const prefix = `${FLAG_OBJECTS}.`;
        for (const [key, value] of Object.entries(update)) {
            if (!key.startsWith(prefix)) continue;
            const id = key.slice(prefix.length);
            if (hidden.has(id)) kept.push(id);
            else objects[id] = isOperator(value) ? null : value;
        }
        if (!Object.keys(objects).length) return { applied: [], refused: kept, echoed: true };
        const gm = game.users.activeGM;
        if (!gm) throw new RelayFailed("pczm.access.noGamemaster");
        const seq = ++MapRelay.seq;
        // Settled by echo(), which can come before the answer does.
        const echo = new Promise<boolean>(resolve => MapRelay.echoes.set(seq, () => resolve(true)));
        const request: RelayRequest = { v: 1, sceneId: scene.id, objects, session: MapRelay.session, seq, generation };
        let result: RelayResult;
        try {
            result = await gm.query(SAVE_QUERY, request, { timeout: QUERY_TIMEOUT });
        } catch (err) {
            MapRelay.echoes.delete(seq);
            throw new RelayFailed("pczm.access.notSaved");
        }
        const applied = Array.isArray(result?.applied) ? result.applied : [];
        const refused = Array.isArray(result?.refused) ? result.refused : [];
        const echoed = !applied.length || await Promise.race([echo, new Promise<boolean>(r => setTimeout(() => r(false), ECHO_TIMEOUT))]);
        MapRelay.echoes.delete(seq);
        return { applied, refused: [...refused, ...kept], echoed };
    }

    /** A Scene update this client's save made, seen in the updateScene hook. */
    static echo(seq: number) {
        MapRelay.echoes.get(seq)?.();
        MapRelay.echoes.delete(seq);
    }

    /** A save applied (by this client or another Gamemaster's): noted, so a second copy of it is not applied. */
    static noteApplied(session: string, seq: number) {
        if (typeof session === "string" && Number.isInteger(seq) && seq > (MapRelay.applied.get(session) ?? 0)) MapRelay.applied.set(session, seq);
    }

    /** CONFIG.queries handler: a player's save, applied one at a time on this Gamemaster's client. */
    static handle(data: any, context: { user?: any } = {}): Promise<RelayResult> {
        const run = MapRelay.chain.then(() => MapRelay.apply(data, context.user));
        MapRelay.chain = run.catch(() => {});
        return run;
    }

    /** Check a player's save against the map as the Scene holds it, and save what passes. */
    static async apply(data: any, user: any): Promise<RelayResult> {
        if (!game.user.isGM) throw new Error("Point Crawl and Zone Maps: only a Gamemaster's client saves a player's map edits");
        if (!user || user.isGM || !MapAccess.canEdit(user)) throw new Error("Point Crawl and Zone Maps: this user may not edit the map");
        if (data?.v !== 1 || typeof data.sceneId !== "string" || typeof data.session !== "string" || data.session.length > 64 ||
            !Number.isInteger(data.seq) || !Number.isInteger(data.generation) || !data.objects || typeof data.objects !== "object" ||
            Array.isArray(data.objects) || Object.keys(data.objects).length > MAX_OBJECTS) {
            throw new Error("Point Crawl and Zone Maps: a map save that cannot be read");
        }
        // The Scene the player views, the active one, or one they may see: players usually have no permission
        // on a Scene, and view the one the Gamemaster shows them.
        const scene = game.scenes.get(data.sceneId);
        if (!scene || !(scene.active || user.viewedScene === scene.id || scene.testUserPermission(user, "LIMITED"))) {
            throw new Error("Point Crawl and Zone Maps: no such Scene for this user");
        }
        // The same save again (another tab of this Gamemaster answered it too, or the query was sent again).
        if (data.seq <= (MapRelay.applied.get(data.session) ?? 0)) return { applied: [], refused: [] };

        const savedObjects = readFlag(scene)?.objects ?? [];
        const current = new Map(savedObjects.map(o => [o.id, o]));
        const update: Record<string, any> = {};
        const applied: string[] = [];
        const refused: string[] = [];
        const removed = new Set<string>();
        const incoming: [string, ObjectData][] = [];
        for (const [id, value] of Object.entries(data.objects as Record<string, any>)) {
            const now: any = current.get(id);
            // A hidden object is never touched; a document link never changed.
            if (!validId(id) || (now && now.isRevealed !== true)) { refused.push(id); continue; }
            if (value === null) {
                if (!now) { refused.push(id); continue; }
                removed.add(id);
                continue;
            }
            if (!value || typeof value !== "object" || Array.isArray(value) || value.id !== id || value.isRevealed !== true ||
                (now && now.type !== value.type) || (value.link ?? null) !== (now?.link ?? null)) { refused.push(id); continue; }
            incoming.push([id, value]);
        }
        // Each object built and checked with the map as it will be, so a link to an object saved with it reads.
        const changing = new Set([...removed, ...incoming.map(([id]) => id)]);
        const after = [...savedObjects.filter(o => !changing.has(o.id)), ...incoming.map(([, v]) => v)];
        let built: Map<string, any>, before: any[];
        try {
            built = new Map(buildObjects(structuredClone(after)).map(o => [o.id, o]));
            before = buildObjects(structuredClone(savedObjects));
        } catch {
            return { applied: [], refused: Object.keys(data.objects) };
        }
        const beforeById = new Map(before.map(o => [o.id, o]));
        // The hidden objects an object is linked to: a player may keep such a link, never make one.
        const hiddenLinks = (o: any) => new Set<string>((o?.constrainedPoints ?? []).filter((cp: any) => cp?.sourceObject && !cp.sourceObject.isRevealed).map((cp: any) => cp.sourceObject.id));
        for (const [id, value] of incoming) {
            const o = built.get(id);
            try {
                if (!o) throw new Error();
                checkObject(o, value);
                const had = hiddenLinks(beforeById.get(id));
                if ([...hiddenLinks(o)].some(h => !had.has(h))) throw new Error();
            } catch {
                refused.push(id);
                continue;
            }
            update[`${FLAG_OBJECTS}.${id}`] = o.serialized;
            applied.push(id);
        }
        for (const id of removed) {
            Object.assign(update, deletion(FLAG_OBJECTS, id));
            applied.push(id);
        }
        // Hidden objects linked to what was removed are pinned where they are: the player's client could not save them.
        if (removed.size) {
            const gone = new Set(before.filter(o => removed.has(o.id)));
            for (const o of before) {
                if (gone.has(o) || o.isRevealed) continue;
                const was = JSON.stringify(o.serialized);
                o.releaseConstraints(gone);
                if (JSON.stringify(o.serialized) !== was) update[`${FLAG_OBJECTS}.${o.id}`] = o.serialized;
            }
        }
        if (Object.keys(update).length) {
            const options = { diff: false, render: false, pczmRelay: { userId: user.id, session: data.session, seq: data.seq, generation: data.generation } };
            if (!(await scene.update(update, options))) throw new Error("Point Crawl and Zone Maps: the map was not saved: the Scene update was refused");
        }
        MapRelay.noteApplied(data.session, data.seq);
        return { applied, refused };
    }
}
