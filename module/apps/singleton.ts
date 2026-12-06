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

        /** Render the window again, if it is open. */
        static refresh() {
            if (this.instance?.rendered) this.instance.render();
        }

        /** Open the window (made the first time) and bring it to the front. */
        static activate() {
            this.instance = this.instance ?? new this();
            this.instance.render({ force: true });
        }
    };
}
