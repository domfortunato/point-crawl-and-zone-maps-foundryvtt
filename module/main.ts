import { MapApi } from "./api.js";
import { MapLayer } from "./map-layer.js";
import { ToolHotkey } from "./classes/tool.js";
import { PaletteApp } from "./apps/palette.js";
import { MODULE_ID } from "./constants.js";
import { pczmConfig, registerFonts } from "./config.js";

// Every keybinding is restricted: each is a Gamemaster's action, and players have no Point Crawl and Zone Maps control.
Hooks.on("init", () => {
    CONFIG.Canvas.layers.pczm = { group: "primary", layerClass: MapLayer };
    // The floating tool palette (this browser): the Point Crawl and Zone Maps tools in a window you can drag anywhere.
    game.settings.register(MODULE_ID, "floatingPalette", {
        name: "pczm.palette.setting",
        hint: "pczm.palette.settingHint",
        scope: "client",
        config: true,
        type: Boolean,
        default: false,
        onChange: () => PaletteApp.sync()
    });
    game.settings.register(MODULE_ID, "palettePosition", {
        scope: "client",
        config: false,
        type: Object,
        default: {}
    });
    // Whenever the scene controls render (a tool, a toggle or a control changed), the palette follows.
    Hooks.on("renderSceneControls", () => PaletteApp.sync());
    // The groups this user hides or locks while editing (the Layers window): theirs only, in this browser.
    game.settings.register(MODULE_ID, "groups", {
        scope: "client",
        config: false,
        type: Object,
        default: { hidden: [], locked: [] },
        onChange: () => canvas.pczm?.groupsChanged()
    });
    Hooks.on("preUpdateScene", MapLayer.onPreUpdateScene);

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

    game.keybindings.register(MODULE_ID, "selectTool", {
        restricted: true,
        name: "pczm.keybindings.selectTool",
        editable: [
            { key: "KeyV" }
        ],
        onDown: () => {
            return selectTool("selectObject");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "adjustTool", {
        restricted: true,
        name: "pczm.keybindings.adjustTool",
        editable: [
            { key: "KeyA" }
        ],
        onDown: () => {
            return selectTool("adjustObject");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "drawLineTool", {
        restricted: true,
        name: "pczm.keybindings.drawLineTool",
        editable: [
            { key: "KeyL" }
        ],
        onDown: () => {
            return selectTool("drawLine");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "drawSymbolTool", {
        restricted: true,
        name: "pczm.keybindings.drawSymbolTool",
        editable: [
            { key: "KeyS" }
        ],
        onDown: () => {
            return selectTool("drawSymbol");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "drawWaypointTool", {
        restricted: true,
        name: "pczm.keybindings.drawWaypointTool",
        editable: [
            { key: "KeyW" }
        ],
        onDown: () => {
            return selectTool("drawWaypoint");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "drawAreaTool", {
        restricted: true,
        name: "pczm.keybindings.drawAreaTool",
        editable: [
            { key: "KeyP" }
        ],
        onDown: () => {
            return selectTool("drawArea");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "drawZoneTool", {
        restricted: true,
        name: "pczm.keybindings.drawZoneTool",
        editable: [
            { key: "KeyZ" }
        ],
        onDown: () => {
            return selectTool("drawZone");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "drawTextTool", {
        restricted: true,
        name: "pczm.keybindings.drawTextTool",
        editable: [
            { key: "KeyT" }
        ],
        onDown: () => {
            return selectTool("drawText");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "drawImageTool", {
        restricted: true,
        name: "pczm.keybindings.drawImageTool",
        editable: [
            { key: "KeyG" }
        ],
        onDown: () => {
            return selectTool("drawImage");
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "revealObjects", {
        restricted: true,
        name: "pczm.keybindings.revealObjects",
        editable: [
            { key: "KeyR" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.reveal);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "hideObjects", {
        restricted: true,
        name: "pczm.keybindings.hideObjects",
        editable: [
            { key: "KeyH" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.hide);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "reverseWaypointDirection", {
        restricted: true,
        name: "pczm.keybindings.reverseWaypointDirection",
        editable: [
            { key: "KeyD" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.reverse);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "boldText", {
        restricted: true,
        name: "pczm.keybindings.boldText",
        editable: [
            { key: "KeyB" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.bold);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "italicText", {
        restricted: true,
        name: "pczm.keybindings.italicText",
        editable: [
            { key: "KeyI" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.italic);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "finishArea", {
        restricted: true,
        name: "pczm.keybindings.finishArea",
        editable: [
            { key: "Enter" }
        ],
        onDown: () => {
            // Only while an area or a zone is being drawn corner by corner: Enter goes on to everything else otherwise.
            const tool = canvas.pczm?.active && ["drawArea", "drawZone"].includes(game.activeTool) ? canvas.pczm.tools[game.activeTool] : null;
            if (!tool?.drafting) return false;
            tool.finish();
            return true;
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "growObjects", {
        restricted: true,
        name: "pczm.keybindings.growObjects",
        editable: [
            { key: "BracketRight" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.grow);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "shrinkObjects", {
        restricted: true,
        name: "pczm.keybindings.shrinkObjects",
        editable: [
            { key: "BracketLeft" }
        ],
        onDown: () => {
            return sendHotkey(ToolHotkey.shrink);
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "toggleLinked", {
        restricted: true,
        name: "pczm.keybindings.toggleLinked",
        editable: [
            { key: "KeyN" }
        ],
        onDown: () => {
            // Only on the Point Crawl and Zone Maps layer, so N still reaches core and other packages elsewhere.
            if (!canvas.pczm?.active) return;
            // Through the toggle, so the button follows and its onChange sets adjustLinked
            // (ui.controls.initialize() is deprecated and never updated the button).
            ui.controls.activate({ toggles: { adjustLinked: !canvas.pczm.adjustLinked } });
            return true;
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    game.keybindings.register(MODULE_ID, "undo", {
        restricted: true,
        name: "KEYBINDINGS.Undo",
        uneditable: [
            { key: "KeyZ", modifiers: ["Control"] }
        ],
        onDown: (event: any) => {
            if (canvas.pczm?.active) {
                canvas.pczm.undo();
                return true;
            }
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });
    // The arrow keys nudge the Point Crawl and Zone Maps selection a pixel, ten with Shift, linked objects following.
    // With nothing selected they fall through to core, which pans the canvas.
    const nudges: [string, string, [number, number]][] = [
        ["nudgeUp", "ArrowUp", [0, -1]], ["nudgeDown", "ArrowDown", [0, 1]],
        ["nudgeLeft", "ArrowLeft", [-1, 0]], ["nudgeRight", "ArrowRight", [1, 0]]
    ];
    for (const [action, key, [dx, dy]] of nudges) {
        game.keybindings.register(MODULE_ID, action, {
            restricted: true,
            name: `pczm.keybindings.${action}`,
            editable: [{ key }, { key, modifiers: ["Shift"] }],
            repeat: true,
            onDown: (context: any) => {
                if (!canvas.pczm?.active) return false;
                const step = context.isShift ? 10 : 1;
                return canvas.pczm.tools.selectObject?.nudge([dx * step, dy * step]) ?? false;
            },
            precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
        });
    }

    // Core has no redo. Ctrl+Y and Ctrl+Shift+Z, as most editors (Control is Cmd on a Mac).
    game.keybindings.register(MODULE_ID, "redo", {
        restricted: true,
        name: "pczm.keybindings.redo",
        uneditable: [
            { key: "KeyY", modifiers: ["Control"] },
            { key: "KeyZ", modifiers: ["Control", "Shift"] }
        ],
        onDown: (event: any) => {
            if (canvas.pczm?.active) {
                canvas.pczm.redo();
                return true;
            }
        },
        precedence: CONST.KEYBINDING_PRECEDENCE.PRIORITY
    });

    // The label fonts shipped with the module, before the canvas draws.
    registerFonts();

    // The scripting API, for macros and other packages (README, "Scripting").
    const module = game.modules.get(MODULE_ID);
    if (module) module.api = new MapApi();

    CONFIG.pczm = pczmConfig();

});
