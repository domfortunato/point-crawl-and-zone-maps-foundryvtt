import { MODULE_ID } from "../constants.js";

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
            onChange: () => MapAccess.changed()
        });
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

    /** Whether this user has the map's tools now: a Gamemaster, or a picked player while a Gamemaster is online. */
    static toolsAvailable(): boolean {
        const user = game.user;
        if (!user) return false;
        if (user.isGM) return true;
        return MapAccess.canEdit(user) && !!game.users?.activeGM;
    }

    /** Whether this user edits through a Gamemaster's client: a player with the tools. */
    static get isPlayerEditor(): boolean {
        return !game.user?.isGM && MapAccess.toolsAvailable();
    }

    /**
     * The control follows a change of the setting, or a Gamemaster joining or leaving. A player losing it
     * while on the map layer is moved to the token layer first: core does not cope with the active control
     * going away.
     */
    static changed() {
        if (!game.ready || !ui.controls || game.user?.isGM) return;
        const had = !!ui.controls.controls?.pczm;
        const can = MapAccess.toolsAvailable();
        if (had === can) return;
        if (!can && canvas.pczm?.active) {
            canvas.pczm.cancelDrag?.();
            canvas.tokens?.activate();
        }
        ui.controls.render({ reset: true });
        const notice = can ? "pczm.access.granted" : MapAccess.canEdit(game.user) ? "pczm.access.noGamemaster" : "pczm.access.lost";
        ui.notifications.info(notice, { localize: true });
    }
}
