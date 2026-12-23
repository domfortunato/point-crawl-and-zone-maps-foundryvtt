import { MODULE_ID } from "../constants.js";

/**
 * The base of a window that has one instance, kept in the class's own static `instance`: each
 * subclass declares it, with no initializer, so nothing is ever set on this base. The class is
 * unnamed on purpose: core calls the render, close and other application hooks for each named class
 * in a window's chain, and skips a class with no name, so this base adds no hooks. Static methods
 * only, and no DEFAULT_OPTIONS or PARTS: core takes those from the classes that own them.
 */
export function singletonApp<T extends new (...args: any[]) => any>(Base: T) {
    return class extends Base {
        declare static instance: any;
        /** Only a Gamemaster opens it (a subclass sets it). */
        declare static gmOnly: boolean;

        /** Render the window again, if it is open. */
        static refresh() {
            if (this.instance?.rendered) this.instance.render();
        }

        /** Open the window (made the first time) and bring it to the front. */
        static activate() {
            if (this.gmOnly && !game.user.isGM) return;
            this.instance = this.instance ?? new this();
            this.instance.render({ force: true });
        }
    };
}

/**
 * A window that floats over the canvas and keeps one instance (the palette, the key): it opens where it was
 * last dragged (a client setting, kept a moment after a drag), else at its defaultPosition; Escape leaves it
 * open; and closeForSync closes it with `pczmSync`, which its _onClose tells from its close button. Unnamed,
 * with no static initializers, as singletonApp is, so it adds no hooks: each subclass sets positionSetting
 * and defaultPosition, and its own instance.
 */
export function floatingApp<T extends new (...args: any[]) => any>(Base: T) {
    return class extends singletonApp(Base) {
        /** The client setting that keeps where it was dragged. */
        declare static positionSetting: string;
        /** Where it opens until it is dragged somewhere. */
        declare static defaultPosition: () => { left: number, top: number };

        constructor(...args: any[]) {
            const C = new.target as any;
            let saved: { left?: number, top?: number } = {};
            try { saved = game.settings.get(MODULE_ID, C.positionSetting) ?? {}; } catch { saved = {}; }
            const at = C.defaultPosition();
            const left = Number.isFinite(saved.left) ? saved.left : at.left;
            const top = Number.isFinite(saved.top) ? saved.top : at.top;
            super(foundry.utils.mergeObject({ position: { left, top } }, args[0] ?? {}));
        }

        /** Where it was dragged, kept for the next time (a client setting), a moment after the drag. */
        _savePosition = foundry.utils.debounce((left: number, top: number) => {
            game.settings.set(MODULE_ID, (this.constructor as any).positionSetting, { left: Math.round(left), top: Math.round(top) });
        }, 300);

        _onPosition(position: any) {
            super._onPosition?.(position);
            if (Number.isFinite(position?.left) && Number.isFinite(position?.top)) this._savePosition(position.left, position.top);
        }

        /**
         * Escape closes every framed window first, and would close this one before the layer saw the key
         * (dropping a drawing, closing the menu): it stays, as Foundry's own tools column does.
         */
        async close(options: any = {}) {
            if (options.closeKey) return this;
            return super.close(options);
        }

        _onClose(options: any) {
            super._onClose?.(options);
            const C = this.constructor as any;
            if (C.instance === this) C.instance = null;
        }

        /** Close it because it should not show now (the control was left, a setting or mode went off), not by its close button. */
        static closeForSync() {
            const app = this.instance;
            this.instance = null;
            void app?.close({ animate: false, pczmSync: true });
        }
    };
}
