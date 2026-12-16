import { GM_KEYS, MODULE_ID } from "../constants.js";

/** The world setting that lists the players who may draw on the map, by user id. */
export const EDITORS = "editors";

/**
 * Who may use the map's tools: a Gamemaster (an Assistant Gamemaster too), or a player the Gamemaster
 * picked in the editors setting, while a Gamemaster is online to save their edits (classes/relay.ts).
 * A player may draw and change what players can see; hiding, revealing, document links, the scene
 * settings, export and "delete all" stay the Gamemaster's.
 */
export class MapAccess {
    /** The editors setting, a multi-select of the players in Configure Settings. */
    static register() {
        const { SetField, StringField } = foundry.data.fields;
        game.settings.register(MODULE_ID, EDITORS, {
            name: "pczm.access.setting",
            hint: "pczm.access.settingHint",
            scope: "world",
            config: true,
            type: new SetField(new StringField({
                required: true,
                blank: false,
                // Asked when Configure Settings is drawn and when the setting is saved: the players there are then.
                choices: () => Object.fromEntries(game.users.filter((u: any) => !u.isGM).map((u: any) => [u.id, u.name]))
            })),
            default: [],
            onChange: () => MapAccess.refresh()
        });
    }

    /**
     * Who may draw follows the editors setting, a Gamemaster joining or leaving, Foundry's role
     * permissions (Query Users) and a user's role: the keys and the control are brought in line.
     */
    static refresh() {
        MapAccess.restrictKeys();
        MapAccess.changed();
    }

    /** Once the game is ready: the keys for this user, and what the notices compare against. */
    static start() {
        MapAccess.restrictKeys();
        MapAccess.#had = game.user?.isGM ? null : MapAccess.toolsAvailable();
    }

    /** Whether this player had the map's tools when last told, for the notices (null: not known yet). */
    static #had: boolean | null = null;

    /**
     * The map's keys for this user: open to whoever may draw, restricted (as R and H always are) for a
     * player not picked, who then has their keys as without this module. Core reads a key's restriction
     * when it builds its key map, so the map is built again when one changes.
     */
    static restrictKeys() {
        const actions = game.keybindings?.actions;
        if (!actions || !game.user) return;
        const open = MapAccess.canEdit(game.user);
        let changed = false;
        for (const [id, action] of actions) {
            if (!id.startsWith(`${MODULE_ID}.`)) continue;
            const restricted = !open || GM_KEYS.includes(id.slice(MODULE_ID.length + 1));
            if (action.restricted === restricted) continue;
            action.restricted = restricted;
            changed = true;
        }
        if (changed) game.keybindings.initialize();
    }

    /** The ids of the players picked (a user since deleted may still be listed: it matches no one). */
    static editors(): Set<string> {
        let value: any;
        try { value = game.settings.get(MODULE_ID, EDITORS); } catch { value = null; }
        return new Set(value ? [...value].filter((id: any) => typeof id === "string") : []);
    }

    /** Whether a user may edit the map: a Gamemaster, or a picked player allowed to query users. */
    static canEdit(user: any): boolean {
        if (!user) return false;
        if (user.isGM) return true;
        return MapAccess.editors().has(user.id) && user.hasPermission("QUERY_USER");
    }

    /** Whether this user may change nothing for now: a player, while the game is paused, as on core's own layers. */
    static get paused(): boolean {
        return !!game.paused && !game.user?.isGM;
    }

    static #toldPaused = 0;

    /** Refuse an edit of a player's while the game is paused, in core's words; whether it was. A held key is told once. */
    static refusePaused(): boolean {
        if (!MapAccess.paused) return false;
        if (Date.now() - MapAccess.#toldPaused > 1000) ui.notifications.warn("GAME.PausedWarning", { localize: true });
        MapAccess.#toldPaused = Date.now();
        return true;
    }

    /** Whether this user has the map's tools now: a Gamemaster, or a picked player while a Gamemaster is online. */
    static toolsAvailable(): boolean {
        const user = game.user;
        if (!user) return false;
        if (user.isGM) return true;
        return MapAccess.canEdit(user) && !!game.users?.activeGM;
    }

    /**
     * The control follows a change of who may draw (refresh). Core cannot take away the active control:
     * a player losing it while it is active is moved to the tokens first. While the canvas is being
     * drawn the controls are left for core to rebuild once it is drawn, after the layer it puts back has
     * given way to the tokens (MapLayer.activate). Core rebuilds the controls itself on a change of the
     * role permissions, so the control may already be there or gone: the notice goes by what this player
     * had, the rebuild by what the controls hold.
     */
    static changed() {
        if (!game.ready || !ui.controls || game.user?.isGM) return;
        const can = MapAccess.toolsAvailable();
        const had = MapAccess.#had ?? !!ui.controls.controls?.pczm;
        MapAccess.#had = can;
        if (had !== can) {
            const notice = can ? "pczm.access.granted" : MapAccess.canEdit(game.user) ? "pczm.access.noGamemaster" : "pczm.access.lost";
            ui.notifications.info(notice, { localize: true });
        }
        if (!canvas.ready) return;
        if (!!ui.controls.controls?.pczm !== can) {
            if (!can && ui.controls.control?.name === "pczm") {
                canvas.pczm?.cancelDrag?.();
                canvas.tokens?.activate();
            }
            ui.controls.render({ reset: true });
        }
        // The Layers window's groups apply only with the tools (classes/groups.ts).
        if (had !== can) canvas.pczm?.groupsChanged?.();
    }

    /**
     * Whether a player who has lost the tools keeps the control for one rebuild of the controls: core
     * rebuilds them on changes of its own (the role permissions, on every client) and breaks when the
     * active control is gone. Kept while it is the active one, and the player is moved off it at once.
     */
    static keepActiveControl(): boolean {
        if (game.user?.isGM || !ui.controls?.controls?.pczm || ui.controls.control?.name !== "pczm") return false;
        setTimeout(() => MapAccess.refresh(), 0);
        return true;
    }
}
