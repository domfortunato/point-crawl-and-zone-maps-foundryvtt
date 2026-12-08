import { templatePath } from "../constants.js";
import { singletonApp } from "./singleton.js";

const { api } = foundry.applications;

/**
 * The Layers window: a row per group of objects (images, areas, lines, symbols and waypoints, labels),
 * each with an eye that hides the group and a lock that makes it unclickable, for this user only: the
 * map, and what players see, stay as they are. Kept in a client setting, so it survives a reload.
 */
export class LayersApp extends singletonApp(api.HandlebarsApplicationMixin(api.ApplicationV2)) {
    static DEFAULT_OPTIONS = {
        id: 'pczm-layers',
        classes: ['pczm-layers'],
        window: {
            title: 'pczm.layers.title',
            icon: 'fas fa-layer-group'
        },
        position: { width: 280 },
        actions: {
            toggleHidden: LayersApp.toggleHidden,
            toggleLocked: LayersApp.toggleLocked
        }
    };

    static PARTS = {
        main: {
            template: templatePath("layers")
        }
    };

    static instance: LayersApp;

    /** A row per group, for this window and for the palette's layers: its name, and whether it is hidden or locked. */
    static groupRows(): any[] {
        const { hidden, locked } = canvas.pczm.groups;
        return (canvas.pczm.constructor as any).Groups.map((group: string) => ({
            group,
            label: `pczm.layers.${group}`,
            hidden: hidden.includes(group),
            locked: locked.includes(group)
        }));
    }

    async _prepareContext(options: any) {
        return { groups: LayersApp.groupRows() };
    }

    static async toggleHidden(event: any, target: any) {
        const group = target.closest("[data-group]")?.dataset.group;
        if (group) await canvas.pczm.setGroup(group, "hidden", !canvas.pczm.groups.hidden.includes(group));
    }

    static async toggleLocked(event: any, target: any) {
        const group = target.closest("[data-group]")?.dataset.group;
        if (group) await canvas.pczm.setGroup(group, "locked", !canvas.pczm.groups.locked.includes(group));
    }
}
