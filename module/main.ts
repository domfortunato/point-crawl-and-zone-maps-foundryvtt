import { MapApi } from "./api.js";
import { MapLayer } from "./map-layer.js";
import { PaletteApp } from "./apps/palette.js";
import { LegendApp } from "./apps/legend.js";
import { GuideMenu } from "./apps/guide.js";
import { MODULE_ID } from "./constants.js";
import { pczmConfig, registerFonts } from "./config.js";
import { keybindingSpecs } from "./tools/registry.js";
import { MapAccess } from "./classes/access.js";
import { MapRelay, SAVE_QUERY } from "./classes/relay.js";
import { onPreUpdateScene } from "./map-data.js";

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
    // Whether the palette shows the layers under its tools (its Layers button), kept for the next time.
    game.settings.register(MODULE_ID, "paletteLayers", {
        scope: "client",
        config: false,
        type: Boolean,
        default: false,
        onChange: () => PaletteApp.refresh()
    });
    // Grimwild mode: players always see the map's key (apps/legend.ts). A world setting, Gamemasters only.
    game.settings.register(MODULE_ID, "grimwildMode", {
        name: "pczm.legend.setting",
        hint: "pczm.legend.settingHint",
        scope: "world",
        restricted: true,
        config: true,
        type: Boolean,
        default: false,
        // The key shows or goes; an open line or symbol tool shows the book's sets, or the whole ones again.
        onChange: () => {
            LegendApp.sync();
            canvas.pczm?.showThemedTools();
        }
    });
    // The key opened with the Key button (this browser), and where it was dragged.
    game.settings.register(MODULE_ID, "legendOpen", {
        scope: "client",
        config: false,
        type: Boolean,
        default: false,
        onChange: () => LegendApp.sync()
    });
    game.settings.register(MODULE_ID, "legendPosition", {
        scope: "client",
        config: false,
        type: Object,
        default: {}
    });
    // Whenever the scene controls render (a tool, a toggle or a control changed), the palette follows.
    Hooks.on("renderSceneControls", () => PaletteApp.sync());
    // A key changed in Configure Controls: the cards over the tools name it.
    Hooks.on("clientSettingChanged", (key: string) => { if (key === "core.keybindings" && canvas.pczm?.active) ui.controls.render(); });
    // The groups this user hides or locks while editing (the Layers window): theirs only, in this browser.
    game.settings.register(MODULE_ID, "groups", {
        scope: "client",
        config: false,
        type: Object,
        default: { hidden: [], locked: [] },
        onChange: () => canvas.pczm?.groupsChanged()
    });
    Hooks.on("preUpdateScene", onPreUpdateScene);
    // The players who may draw (classes/access.ts), and their saves through a Gamemaster's client (classes/relay.ts).
    MapAccess.register();
    CONFIG.queries[SAVE_QUERY] = (data: any, context: any) => MapRelay.handle(data, context);
    Hooks.on("userConnected", (user: any) => { if (user?.isGM) MapAccess.changed(); });
    // Foundry's role permissions (a player needs Query Users) and a user's role (a Gamemaster's, for activeGM).
    const permissionsChanged = (setting: any) => { if (setting?.key === "core.permissions") MapAccess.refresh(); };
    Hooks.on("createSetting", permissionsChanged);
    Hooks.on("updateSetting", permissionsChanged);
    Hooks.on("updateUser", (user: any, changes: any) => { if (changes && "role" in changes) MapAccess.refresh(); });
    Hooks.once("ready", () => MapAccess.start());
    Hooks.on("pauseGame", () => canvas.pczm?.gamePaused());
    // A Scene's map is on the canvas: the key shows for whoever should see it, with that Scene's words.
    Hooks.on("pczmReady", () => LegendApp.sync());
    // The guide (apps/guide.ts), from Configure Settings as well as the tools' Guide button.
    game.settings.registerMenu(MODULE_ID, "guide", {
        name: "pczm.guide.menuName",
        label: "pczm.guide.menuLabel",
        hint: "pczm.guide.menuHint",
        icon: "fas fa-circle-question",
        type: GuideMenu,
        restricted: false
    });

    // The keybindings (tools/registry.ts), in the order Configure Controls lists them.
    for (const [action, data] of keybindingSpecs()) {
        game.keybindings.register(MODULE_ID, action, data);
    }

    // The label fonts shipped with the module, before the canvas draws.
    registerFonts();

    // The scripting API, for macros and other packages (the guide, "Scripting").
    const module = game.modules.get(MODULE_ID);
    if (module) module.api = new MapApi();

    CONFIG.pczm = pczmConfig();

});
