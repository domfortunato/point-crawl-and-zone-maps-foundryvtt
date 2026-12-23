import { ToolHotkey } from "../classes/tool.js";
import type { Tool } from "../classes/tool.js";
import type { MapLayer } from "../map-layer.js";
import { DrawLineTool } from "./draw-line.js";
import { DrawSymbolTool } from "./draw-symbol.js";
import { DrawWaypointTool } from "./draw-waypoint.js";
import { DrawZoneTool } from "./draw-zone.js";
import { DrawTextTool } from "./draw-text.js";
import { DrawImageTool } from "./draw-image.js";
import { SelectTool } from "./select-tool.js";
import { AdjustTool } from "./adjust-tool.js";
import { GM_KEYS } from "../constants.js";
import { MapAccess } from "../classes/access.js";
import { toolCard } from "../classes/tips.js";

/** One of the layer's tools, with its scene-control button and the keybinding that selects it. */
interface ToolRow {
    /** The key in layer.tools and the control tool's name (title pczm.tools.<name>). */
    name: string;
    /** The keybinding's action id (name pczm.keybindings.<action>). */
    action: string;
    /** The keybinding's default key. */
    key: string;
    icon: string;
    cls: new (layer: MapLayer) => Tool;
}

/** The eight tools, in the order of their buttons (order = index + 1) and of their keybindings. */
export const TOOLS: ToolRow[] = [
    { name: "selectObject", action: "selectTool", key: "KeyV", icon: "fas fa-arrow-pointer", cls: SelectTool },
    { name: "adjustObject", action: "adjustTool", key: "KeyA", icon: "fas fa-up-down-left-right", cls: AdjustTool },
    { name: "drawLine", action: "drawLineTool", key: "KeyL", icon: "fas fa-slash", cls: DrawLineTool },
    { name: "drawSymbol", action: "drawSymbolTool", key: "KeyS", icon: "fas fa-shapes", cls: DrawSymbolTool },
    { name: "drawWaypoint", action: "drawWaypointTool", key: "KeyW", icon: "fas fa-circle-nodes", cls: DrawWaypointTool },
    { name: "drawZone", action: "drawZoneTool", key: "KeyZ", icon: "fas fa-vector-square", cls: DrawZoneTool },
    { name: "drawText", action: "drawTextTool", key: "KeyT", icon: "fas fa-text", cls: DrawTextTool },
    { name: "drawImage", action: "drawImageTool", key: "KeyG", icon: "fas fa-image", cls: DrawImageTool }
];

/** The keys sent to the active tool: [action, default key, hotkey], in two runs around finishArea. */
export const HOTKEYS_BEFORE_FINISH: [string, string, ToolHotkey][] = [
    ["revealObjects", "KeyR", ToolHotkey.reveal],
    ["hideObjects", "KeyH", ToolHotkey.hide],
    ["reverseWaypointDirection", "KeyD", ToolHotkey.reverse],
    ["boldText", "KeyB", ToolHotkey.bold],
    ["italicText", "KeyI", ToolHotkey.italic]
];
export const HOTKEYS_AFTER_FINISH: [string, string, ToolHotkey][] = [
    ["growObjects", "BracketRight", ToolHotkey.grow],
    ["shrinkObjects", "BracketLeft", ToolHotkey.shrink]
];

// The arrow keys nudge the Point Crawl and Zone Maps selection a pixel, ten with Shift, linked objects following.
// With nothing selected they fall through to core, which pans the canvas.
export const NUDGES: [string, string, [number, number]][] = [
    ["nudgeUp", "ArrowUp", [0, -1]], ["nudgeDown", "ArrowDown", [0, 1]],
    ["nudgeLeft", "ArrowLeft", [-1, 0]], ["nudgeRight", "ArrowRight", [1, 0]]
];

/**
 * The module's keybindings as [action, data] pairs, in registration order (which is the order
 * Configure Controls lists them in). R and H (GM_KEYS) are restricted: revealing and hiding are the
 * Gamemaster's. The others are registered open, and MapAccess.restrictKeys (classes/access.ts) restricts
 * them again for a player the Gamemaster has not picked to draw. A fresh array of fresh data objects on
 * every call, since core keeps and changes each data object it registers.
 */
export function keybindingSpecs(): [string, any][] {
    const selectTool = (tool: string) => {
        if (canvas.pczm?.active) {
            ui.controls.activate({ tool })
            return true;
        }
    }
    const sendHotkey = (key: ToolHotkey) => {
        if (canvas.pczm?.active) {
            canvas.pczm.hotkeyPressed(key);
            return true;
        }
    }
    // A binding with one default key. A `held` one takes the key's repeats too, and on this layer
    // consumes them without acting, so a held key acts once. Core gives a binding no repeats unless it
    // asks for them, and passes them on to the next: core's movement, on A, S, W and D.
    const simple = (action: string, key: string, onDown: () => any, held = false): [string, any] => [action, {
        restricted: GM_KEYS.includes(action),
        name: `pczm.keybindings.${action}`,
        editable: [
            { key }
        ],
        onDown: held ? (context: any) => context?.repeat ? !!canvas.pczm?.active : onDown() : onDown,
        repeat: held,
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    }];
    return [
        ...TOOLS.map(t => simple(t.action, t.key, () => selectTool(t.name), true)),
        ...HOTKEYS_BEFORE_FINISH.map(([action, key, hotkey]) => simple(action, key, () => sendHotkey(hotkey), true)),
        simple("finishArea", "Enter", () => {
            // Only while a line, an area or a zone is being drawn corner by corner: Enter goes on to everything else otherwise.
            const tool: any = canvas.pczm?.active ? canvas.pczm.tools[game.activeTool] : null;
            if (!tool?.drafting || typeof tool.finish !== "function") return false;
            if (!MapAccess.refusePaused()) tool.finish();
            return true;
        }),
        ...HOTKEYS_AFTER_FINISH.map(([action, key, hotkey]) => simple(action, key, () => sendHotkey(hotkey), true)),
        simple("toggleLinked", "KeyN", () => {
            // Only on the Point Crawl and Zone Maps layer, so N still reaches core and other packages elsewhere.
            if (!canvas.pczm?.active) return;
            // Through the toggle, so the button follows and its onChange sets adjustLinked
            // (ui.controls.initialize() is deprecated and never updated the button).
            ui.controls.activate({ toggles: { adjustLinked: !canvas.pczm.adjustLinked } });
            return true;
        }),
        ["undo", {
            restricted: false,
            name: "KEYBINDINGS.Undo",
            uneditable: [
                { key: "KeyZ", modifiers: ["Control"] }
            ],
            onDown: (event: any) => {
                if (canvas.pczm?.active) {
                    canvas.pczm.undo().catch((err: any) => console.error(err));
                    return true;
                }
            },
            precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
        }],
        ...NUDGES.map(([action, key, [dx, dy]]): [string, any] => [action, {
            restricted: false,
            name: `pczm.keybindings.${action}`,
            editable: [{ key }, { key, modifiers: ["Shift"] }],
            repeat: true,
            onDown: (context: any) => {
                if (!canvas.pczm?.active) return false;
                const step = context.isShift ? 10 : 1;
                return canvas.pczm.tools.selectObject?.nudge([dx * step, dy * step]) ?? false;
            },
            precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
        }]),
        // Core has no redo. Ctrl+Y and Ctrl+Shift+Z, as most editors (Control is Cmd on a Mac).
        ["redo", {
            restricted: false,
            name: "pczm.keybindings.redo",
            uneditable: [
                { key: "KeyY", modifiers: ["Control"] },
                { key: "KeyZ", modifiers: ["Control", "Shift"] }
            ],
            onDown: (event: any) => {
                if (canvas.pczm?.active) {
                    canvas.pczm.redo().catch((err: any) => console.error(err));
                    return true;
                }
            },
            precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
        }]
    ];
}

/** The eight tools' scene-control entries, made fresh on every call (core changes them). */
export function toolControls(): Record<string, any> {
    return Object.fromEntries(TOOLS.map((t, i) => [t.name, {
        order: i + 1,
        name: t.name,
        title: `pczm.tools.${t.name}`,
        icon: t.icon,
        visible: true,
        toolclip: toolCard(t.name, t.action),
        onChange: (event, active) => { active && canvas.pczm.activateTool(t.name); }
    }]));
}
