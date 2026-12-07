import { FLAG_OBJECTS, MODULE_ID } from "../constants.js";
import { buildObjects, checkObject, deletion, isOperator, readFlag, validId } from "../map-data.js";
import type { ObjectData } from "./object.js";
import { MapAccess } from "./access.js";

/** The query a player's save goes through, answered by a Gamemaster's client. */
export const SAVE_QUERY = `${MODULE_ID}.save`;

/** The most objects one save may name. */
const MAX_OBJECTS = 5000;

/**
 * How long a player waits for a Gamemaster's client to answer a save (and, with a margin, for the answer
 * to come back), and then for the Scene to show it.
 */
const QUERY_TIMEOUT = 10000;
const ANSWER_MARGIN = 2000;
const ECHO_TIMEOUT = 3000;

/** How many times a request's objects are checked again after a refusal took out what others link to. */
const MAX_ROUNDS = 8;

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
    /**
     * Saved otherwise than sent, or saved with the request though not in it: a link to a hidden object
     * pinned where it was, an object linked to one removed. The player's client reads them back.
     */
    adjusted: string[];
}

/** A save that never reached the Scene, for a reason the player is told of (no Gamemaster, no answer, refused). */
export class RelayFailed extends Error {}

/**
 * A player's saves. A player may not update the Scene, so their client sends what it would save to a
 * Gamemaster's client (Foundry's user queries), which checks it against the map as the Scene holds it and
 * saves what passes: objects players can see, saved revealed, never a hidden object changed, removed or
 * made, never a document link changed, never a new link to a hidden object (it is pinned where it is).
 * Each object is taken or refused on its own; the player's client puts the refused ones back as the
 * Scene holds them.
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
        if (!Object.keys(objects).length) return { applied: [], refused: kept, adjusted: [], echoed: true };
        const gm = game.users.activeGM;
        if (!gm) throw new RelayFailed("pczm.access.noGamemaster");
        const seq = ++MapRelay.seq;
        // Settled by echo(), which can come before the answer does.
        const echo = new Promise<boolean>(resolve => MapRelay.echoes.set(seq, () => resolve(true)));
        const request: RelayRequest = { v: 1, sceneId: scene.id, objects, session: MapRelay.session, seq, generation };
        let result: RelayResult | null;
        let timer: any;
        try {
            // The server's timeout is not counted on alone: it sets none while the Gamemaster has no connection,
            // and the saves queued behind this one would wait for good.
            const late = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), QUERY_TIMEOUT + ANSWER_MARGIN); });
            result = await Promise.race([gm.query(SAVE_QUERY, request, { timeout: QUERY_TIMEOUT }), late]);
            if (!result) throw new Error("no answer in time");
        } catch (err) {
            MapRelay.echoes.delete(seq);
            // Why, for whoever looks: the Gamemaster's client's refusal, or no answer. A warning: the player is told.
            console.warn("Point Crawl and Zone Maps: a map save sent to the Gamemaster's client was not saved:", err);
            throw new RelayFailed("pczm.access.notSaved");
        } finally {
            clearTimeout(timer);
        }
        const list = (v: any): string[] => Array.isArray(v) ? v.filter((id: any) => typeof id === "string") : [];
        const applied = list(result.applied);
        const echoed = !applied.length || await Promise.race([echo, new Promise<boolean>(r => setTimeout(() => r(false), ECHO_TIMEOUT))]);
        MapRelay.echoes.delete(seq);
        return { applied, refused: [...list(result.refused), ...kept], adjusted: list(result.adjusted), echoed };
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
    static handle(data: any, context: { user?: any, timeout?: number } = {}): Promise<RelayResult> {
        // The player stops waiting after the query's timeout and reads the map again: a save written after
        // that would land after they were told it was lost.
        const timeout = Number(context.timeout);
        const deadline = Number.isFinite(timeout) && timeout > 0 ? Date.now() + timeout : Infinity;
        const run = MapRelay.chain.then(() => MapRelay.apply(data, context.user, deadline));
        MapRelay.chain = run.catch(() => {});
        return run;
    }

    /** Check a player's save against the map as the Scene holds it, and save what passes. */
    static async apply(data: any, user: any, deadline = Infinity): Promise<RelayResult> {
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
        // The same save again: the query sent again, or answered first by another tab of this Gamemaster,
        // whose Scene update has come in. Two tabs that get it at the same moment may both write it: the same
        // objects, so the second write changes nothing unless another edit of them came in between.
        if (data.seq <= (MapRelay.applied.get(data.session) ?? 0)) return { applied: [], refused: [], adjusted: [] };

        const savedObjects = readFlag(scene)?.objects ?? [];
        const current = new Map(savedObjects.map(o => [o.id, o]));
        const refused: string[] = [];
        const removed = new Set<string>();
        const accepted = new Map<string, ObjectData>();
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
            accepted.set(id, value);
        }
        let before: any[];
        try {
            before = buildObjects(structuredClone(savedObjects));
        } catch {
            return { applied: [], refused: Object.keys(data.objects), adjusted: [] };
        }
        const beforeById = new Map(before.map(o => [o.id, o]));
        // The hidden objects an object is linked to: a player may keep such a link, never make one.
        const hiddenLinks = (o: any) => new Set<string>((o?.constrainedPoints ?? []).filter((cp: any) => cp?.sourceObject && !cp.sourceObject.isRevealed).map((cp: any) => cp.sourceObject.id));
        // Each object built and checked with the map as it will be: what the request removes gone, what it
        // saves in. A refused object takes its links away from the objects linked to it, so the map is built
        // again until nothing more is refused, and nothing lands linked to an object that is not there.
        let built = new Map<string, any>();
        const pinned = new Set<string>();
        for (let round = 0, refusing = true; refusing; round++) {
            refusing = false;
            // Not what a player's client sends: refuse what is left.
            if (round === MAX_ROUNDS) {
                refused.push(...accepted.keys());
                accepted.clear();
                break;
            }
            const after = [...savedObjects.filter(o => !removed.has(o.id) && !accepted.has(o.id)), ...accepted.values()];
            try {
                built = new Map(buildObjects(structuredClone(after)).map(o => [o.id, o]));
            } catch {
                return { applied: [], refused: Object.keys(data.objects), adjusted: [] };
            }
            pinned.clear();
            for (const [id, value] of accepted) {
                const o = built.get(id);
                try {
                    if (!o) throw new Error();
                    // A new link to a hidden object (an undo puts back one the player's edit dropped) is pinned
                    // where the hidden object puts it.
                    const had = hiddenLinks(beforeById.get(id));
                    for (const cp of o.constrainedPoints) {
                        if (!cp?.sourceObject || cp.sourceObject.isRevealed || had.has(cp.sourceObject.id)) continue;
                        cp.release();
                        pinned.add(id);
                    }
                    checkObject(o, value);
                } catch {
                    accepted.delete(id);
                    refused.push(id);
                    refusing = true;
                }
            }
        }
        const update: Record<string, any> = {};
        const applied: string[] = [];
        for (const id of accepted.keys()) {
            update[`${FLAG_OBJECTS}.${id}`] = built.get(id).serialized;
            applied.push(id);
        }
        for (const id of removed) {
            Object.assign(update, deletion(FLAG_OBJECTS, id));
            applied.push(id);
        }
        // Objects linked to what was removed that the request does not save itself are pinned where they are:
        // a hidden one, which the player's client could not save, and a revealed one it left out.
        const released: string[] = [];
        if (removed.size) {
            const gone = new Set(before.filter(o => removed.has(o.id)));
            for (const o of before) {
                if (gone.has(o) || accepted.has(o.id)) continue;
                const was = JSON.stringify(o.serialized);
                o.releaseConstraints(gone);
                if (JSON.stringify(o.serialized) === was) continue;
                update[`${FLAG_OBJECTS}.${o.id}`] = o.serialized;
                released.push(o.id);
            }
        }
        if (Object.keys(update).length) {
            // The player has stopped waiting (see handle): their client already shows the map without this save.
            if (Date.now() > deadline - ANSWER_MARGIN / 2) throw new Error("Point Crawl and Zone Maps: the map save came too late to be saved");
            const options = { diff: false, render: false, pczmRelay: { userId: user.id, session: data.session, seq: data.seq, generation: data.generation } };
            if (!(await scene.update(update, options))) throw new Error("Point Crawl and Zone Maps: the map was not saved: the Scene update was refused");
        }
        MapRelay.noteApplied(data.session, data.seq);
        return { applied, refused, adjusted: [...pinned, ...released] };
    }
}
