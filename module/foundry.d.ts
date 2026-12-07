declare const foundry: any;
declare const Hooks: any;
declare const game: any;
declare const canvas: any;
declare const CONFIG: any;
declare const CONST: any;
declare const ui: any;
declare const console: any;
declare const PIXI: any;
declare const structuredClone: any;
declare const crypto: any;
declare function btoa(arg: string): string;
declare function setTimeout(...args: any[]): any;
declare function clearTimeout(...args: any[]): any;
declare function fromUuid(uuid: string): Promise<any>;
declare function fromUuidSync(uuid: string, options?: { relative?: any, invalid?: boolean, strict?: boolean }): any;
declare const document: any;
declare const performance: any;
declare const window: any;
declare const URL: any;
/** An image file in memory (the export). */
type Blob = any;
type HTMLCanvasElement = any;

/**
 * The part of core's InteractionLayer that MapLayer uses, with what it inherits from CanvasLayer and
 * PIXI.Container. A type only: at run time MapLayer extends foundry.canvas.layers.InteractionLayer.
 */
interface InteractionLayer {
    /** InteractionLayer: whether this is the active layer (a getter over a private field). */
    readonly active: boolean;
    /** PIXI.DisplayObject. */
    visible: boolean;
    parent: any;
    readonly worldTransform: any;
    /** PIXI.Container: adds the children and returns the first. */
    addChild<T>(child: T, ...more: any[]): T;
    /** CanvasLayer: removes and destroys every child. */
    _tearDown(options?: any): Promise<void>;
    /** InteractionLayer: whether a Dismiss key press was handled (false). */
    _onDismissKey(event: any): boolean;
    /** InteractionLayer: make this the active layer, with its scene control. */
    activate(options?: any): any;
}

interface InteractionLayerConstructor {
    new (): InteractionLayer;
    readonly layerOptions: { name: string, baseClass: any, zIndex: number };
}
