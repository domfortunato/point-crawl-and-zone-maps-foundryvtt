import { Vec2 } from "../dto.js";
import { Zone } from "../objects/zone.js";
import { GridZone } from "../objects/grid-shape.js";
import { DrawAreaTool } from "./draw-area.js";
import { DrawTextTool, TextLook } from "./draw-text.js";
import { tip } from "../classes/tips.js";

/**
 * The zone tool: draws as the area tool did (drag a rectangle, or click corner by corner), and a
 * finished shape asks for the zone's name before it goes on the map, so making a named zone is one
 * edit (one undo step). Zones are solid by default, so they read as regions.
 */
export class DrawZoneTool extends DrawAreaTool {
    activePattern: string = CONFIG.pczm.patterns.solid ? "solid" : Object.keys(CONFIG.pczm.patterns)[0];

    /** What the next new zone's name starts with: the last one's font and size, until the page is reloaded. */
    look: TextLook = { font: null, size: 1 };

    /**
     * Ask for a new zone's name, with its font and size, and give it them; whether the zone goes on the
     * map. A closed box keeps it unnamed (the drawing is not lost, and the menu names it later); it does
     * not when another Scene was viewed meanwhile (the shape was drawn on the old one).
     */
    async nameZone(zone: Zone | GridZone): Promise<boolean> {
        const scene = canvas.scene;
        const named = await DrawTextTool.promptText("", this.look, { title: "pczm.ui.zoneNameTitle", button: "pczm.ui.zoneNameButton", hint: tip("pczm.ui.zoneHint", { adjust: "adjustTool" }) });
        if (scene !== canvas.scene) return false;
        if (named) {
            this.look = named.look;
            zone.name = Zone.cleanName(named.text);
            zone.font = named.look.font;
            zone.nameSize = named.look.size;
        }
        return true;
    }

    async createShape(points: Vec2[]): Promise<Zone | null> {
        const zone = new Zone();
        zone.construct(points, this.activePattern);
        return await this.nameZone(zone) ? zone : null;
    }

    get gridClass(): typeof GridZone {
        return GridZone;
    }

    async createGridShape(): Promise<GridZone | null> {
        const zone = new GridZone();
        return await this.nameZone(zone) ? zone : null;
    }
}
