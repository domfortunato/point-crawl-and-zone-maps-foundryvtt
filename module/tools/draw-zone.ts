import { Vec2 } from "../dto.js";
import { Zone } from "../objects/zone.js";
import { GridZone } from "../objects/grid-shape.js";
import { DrawAreaTool } from "./draw-area.js";

/**
 * The zone tool: draws as the area tool did (drag a rectangle, or click corner by corner). A finished
 * shape goes straight on the map, unnamed: its name and tags are in its right-click menu. Zones are
 * solid by default, so they read as regions.
 */
export class DrawZoneTool extends DrawAreaTool {
    activePattern: string = CONFIG.pczm.patterns.solid ? "solid" : Object.keys(CONFIG.pczm.patterns)[0];

    createShape(points: Vec2[]): Zone {
        const zone = new Zone();
        zone.construct(points, this.activePattern);
        return zone;
    }

    get gridClass(): typeof GridZone {
        return GridZone;
    }

    createGridShape(): GridZone {
        return new GridZone();
    }
}
