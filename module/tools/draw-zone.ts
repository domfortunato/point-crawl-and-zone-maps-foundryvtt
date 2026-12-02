import { Vec2 } from "../dto.js";
import { Zone } from "../objects/zone.js";
import { DrawAreaTool } from "./draw-area.js";
import { DrawTextTool } from "./draw-text.js";

/**
 * The zone tool: draws as the area tool does (drag a rectangle, or click corner by corner), and a
 * finished shape asks for the zone's name before it goes on the map, so making a named zone is one
 * edit (one undo step). Zones are solid by default, so they read as regions.
 */
export class DrawZoneTool extends DrawAreaTool {
    activePattern: string = CONFIG.pczm.patterns.solid ? "solid" : Object.keys(CONFIG.pczm.patterns)[0];

    async createShape(points: Vec2[]): Promise<Zone | null> {
        const scene = canvas.scene;
        const name = await DrawTextTool.promptText("", { title: "pczm.ui.zoneNameTitle", button: "pczm.ui.zoneNameButton" });
        // Another Scene viewed while the box was open: the shape was drawn on the old one.
        if (scene !== canvas.scene) return null;
        // A closed box keeps the zone, unnamed: the drawing is not lost, and the menu names it later.
        const zone = new Zone();
        zone.construct(points, this.activePattern, name ?? "");
        return zone;
    }
}
