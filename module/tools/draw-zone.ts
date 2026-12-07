import { Vec2 } from "../dto.js";
import { Zone } from "../objects/zone.js";
import { GridZone } from "../objects/grid-shape.js";
import { DrawAreaTool } from "./draw-area.js";
import { DrawTextTool } from "./draw-text.js";

/**
 * The zone tool: draws as the area tool does (drag a rectangle, or click corner by corner), and a
 * finished shape asks for the zone's name before it goes on the map, so making a named zone is one
 * edit (one undo step). Zones are solid by default, so they read as regions.
 */
export class DrawZoneTool extends DrawAreaTool {
    activePattern: string = CONFIG.pczm.patterns.solid ? "solid" : Object.keys(CONFIG.pczm.patterns)[0];

    /**
     * The new zone's name, asked for; "" when the box is closed (the zone is kept unnamed: the drawing is
     * not lost, and the menu names it later), null when another Scene was viewed meanwhile (the shape
     * was drawn on the old one).
     */
    async promptName(): Promise<string | null> {
        const scene = canvas.scene;
        const name = await DrawTextTool.promptText("", { title: "pczm.ui.zoneNameTitle", button: "pczm.ui.zoneNameButton" });
        return scene === canvas.scene ? name ?? "" : null;
    }

    async createShape(points: Vec2[]): Promise<Zone | null> {
        const name = await this.promptName();
        if (name === null) return null;
        const zone = new Zone();
        zone.construct(points, this.activePattern, name);
        return zone;
    }

    get gridClass(): typeof GridZone {
        return GridZone;
    }

    async createGridShape(): Promise<GridZone | null> {
        const name = await this.promptName();
        if (name === null) return null;
        const zone = new GridZone();
        zone.name = Zone.cleanName(name);
        return zone;
    }
}
