import { MODULE_ID } from "../constants.js";

/**
 * The tips in the interface: the cards shown over the tools (Foundry's own "toolclips", without a video), and
 * the keys the tooltips name. A key is read when it is shown, so one changed in Configure Controls is right.
 */

/** A key binding as it is now ("T", "Control + T"), this module's or another's, or null when it has none. */
export function keyOf(action: string, namespace = MODULE_ID): string | null {
    const binding = game.keybindings.get(namespace, action)?.[0];
    return binding ? foundry.applications.sidebar.apps.ControlsConfig.humanizeBinding(binding) : null;
}

/** A name with its key after it: "Draw text (T)"; the name alone when it has no key. */
export function withKey(name: string, action: string): string {
    const key = keyOf(action);
    return key ? game.i18n.format("pczm.tips.withKey", { name: game.i18n.localize(name), key }) : game.i18n.localize(name);
}

/** A text naming keys: each {placeholder} in it is the key of that action now. */
export function tip(text: string, actions: Record<string, string> = {}): string {
    const keys = Object.entries(actions).map(([name, action]) => [name, keyOf(action) ?? game.i18n.localize("pczm.tips.noKey")]);
    return game.i18n.format(text, Object.fromEntries(keys));
}

/** What each tool's card says (pczm.tips.<tool>.<item>.what and .how), in order. */
const ITEMS: Record<string, string[]> = {
    selectObject: ["select", "add", "move", "options", "reveal", "route"],
    adjustObject: ["reshape", "remove", "attach", "name", "several"],
    drawLine: ["draw", "attach", "corners", "arrows", "more"],
    drawSymbol: ["place", "kind", "options"],
    drawWaypoint: ["place", "flip", "route"],
    drawZone: ["rectangle", "corners", "name", "reshape", "more"],
    drawText: ["write", "newLine", "edit", "style", "options"],
    drawImage: ["place", "resize", "fit"],
    adjustLinked: ["on", "off"]
};

/** The actions whose keys the cards name, by their placeholder. */
const KEYS: Record<string, string> = {
    select: "selectTool", adjust: "adjustTool", reveal: "revealObjects", hide: "hideObjects", flip: "reverseWaypointDirection",
    finish: "finishArea", bold: "boldText", italic: "italicText"
};

/** A tool's card, for its scene-control entry: `action` picks the tool. Core reads it each time the button is drawn and hovered. */
export function toolCard(tool: string, action: string): any {
    return {
        get heading() { return withKey(`pczm.tips.${tool}.title`, action); },
        get items() {
            // Revealing and hiding are the Gamemaster's.
            return ITEMS[tool].filter(item => item !== "reveal" || game.user.isGM).map(item => ({
                heading: `pczm.tips.${tool}.${item}.what`,
                content: tip(`pczm.tips.${tool}.${item}.how`, KEYS)
            }));
        }
    };
}

/** Whether Foundry shows such cards (its Show Toolclips setting). */
export function cardsShown(): boolean {
    return !!game.settings.get("core", "showToolclips");
}

/** A card as HTML, from core's template. */
export async function cardHtml(card: any): Promise<string> {
    return foundry.applications.handlebars.renderTemplate("templates/ui/toolclip.hbs", { heading: card.heading, items: card.items });
}
