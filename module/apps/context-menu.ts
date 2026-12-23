import type { FontChoice } from "../classes/fonts.js";
import { Zone } from "../objects/zone.js";
import { templatePath } from "../constants.js";

const { api } = foundry.applications;

/** A row of choices under the menu: pick(key) gives the selection one. */
export interface ChoiceRow<T> {
    label: string,
    options: T[],
    pick: (key: string) => void
}

/** A row of looks (a line's styles, a symbol's kinds...). */
export type LookOption = ChoiceRow<{ key: string, label: string, image?: string, lineWidth: number, area: boolean, wide: boolean, active: boolean }>;

export interface MenuOption {
    icon: string,
    label: string,
    handler: () => void
}

/**
 * A slider under the menu's two buttons (size, rotation): input() on each step, commit() once, when
 * let go or closed. A double-click puts it back to `reset`.
 */
export interface SliderOption {
    name: string,
    label: string,
    icon: string,
    min: number,
    max: number,
    step: number,
    value: number,
    reset: number,
    /** Drawn longer, for a range with many steps. */
    long?: boolean,
    input: (value: number) => void,
    commit: () => void
}

/** A row of colors ("default": the scene's; "custom": ask). */
export type ColorOption = ChoiceRow<{ key: string, color: string, label: string, icon: string, active: boolean }>;

/** A row of arrowheads, for lines ("none", "start", "end", "both"). */
export type ArrowOption = ChoiceRow<{ key: string, label: string, icon: string, active: boolean }>;

/** A dropdown of fonts under the menu: pick(font) gives the selection one ("": the map's); the menu stays open. */
export interface FontOption {
    /** Whether the selection has several fonts: the dropdown says so until one is picked. */
    readonly several: boolean,
    readonly choices: FontChoice[],
    pick: (font: string) => void
}

/**
 * A zone's fields in the menu: its name (saved on Enter, when the field is left or when the menu closes) and its tags, each
 * with a × to remove it, and a field that adds one on Enter. Each change is one edit, and the menu
 * stays open showing it.
 */
export interface ZoneOption {
    readonly name: string,
    readonly tags: string[],
    rename: (name: string) => void,
    /** Whether the tag went on: not when the zone has it already (in any case) or has as many as it keeps. */
    addTag: (tag: string) => boolean,
    removeTag: (tag: string) => void
}

/** What the menu shows under its buttons, each one when the selection has it. */
export interface MenuRows {
    sliders?: SliderOption[],
    look?: LookOption,
    colors?: ColorOption,
    zone?: ZoneOption,
    font?: FontOption,
    arrows?: ArrowOption
}

/** A click on one of a row's choices (data-<data> names it): the menu closes, and the row gives the selection that one. */
function picks(row: "look" | "colors" | "arrows", data: string) {
    return function (this: ContextMenu, event: any, target: any) {
        this.close({ animate: false });
        this.rows[row]?.pick(target.dataset[data]);
    };
}

export class ContextMenu extends api.HandlebarsApplicationMixin(
	api.ApplicationV2
) {
	static DEFAULT_OPTIONS = {
		id: "pczm-context-menu",
        classes: ['pczm-menu'],
        window: {
            frame: false
        },
		actions: {
			selectOption: ContextMenu.selectOption,
			selectLook: picks("look", "look"),
			selectColor: picks("colors", "color"),
			selectArrows: picks("arrows", "arrows"),
			removeTag: ContextMenu.removeTag
		}
	};

	static PARTS = {
		main: {
			template: templatePath("context-menu")
		}
	};

    menuOptions: Record<string, MenuOption>;

    rows: MenuRows;

    /** The field to put the cursor back in after the menu shows a change. */
    _refocus?: string;
    /** Watches the pointer while the menu is open (_attachFrameListeners), so the menu closes when it goes away. */
    _onPointerMove?: (event: any) => void;

    /** How far, in screen pixels, the pointer may stray from every part of the menu before it closes. */
    static REACH = 24;

    constructor(menuOptions: Record<string, MenuOption>, rows: MenuRows = {}, options = {}) {
        super(options);
        this.menuOptions = menuOptions;
        this.rows = rows;
    }

    get sliders(): SliderOption[] {
        return this.rows.sliders ?? [];
    }

    _prepareContext(options) {
        // Left and right are the two big buttons; any others go in a row of small ones above them.
        const option = (key: string) => ({ key, ...this.menuOptions[key] });
        const sides = ["left", "right"].filter(key => this.menuOptions[key]).map(option);
        const extras = Object.keys(this.menuOptions).filter(key => key !== "left" && key !== "right").map(option);
        const { look, colors, font, arrows } = this.rows;
        const zone = this.rows.zone ? { name: this.rows.zone.name, tags: [...this.rows.zone.tags] } : null;
        return { sides, extras, sliders: this.sliders, look, colors, font, arrows, zone, below: !!(this.sliders.length || look || colors || font || arrows || zone) };
    }

    _onRender(context, options) {
        super._onRender?.(context, options);
        for (const option of this.sliders) {
            const slider = this.element.querySelector(`input[name="${option.name}"]`);
            if (!slider) continue;
            slider.addEventListener("input", () => option.input(Number(slider.value)));
            slider.addEventListener("change", () => option.commit());
            slider.addEventListener("dblclick", () => {
                slider.value = String(option.reset);
                option.input(option.reset);
                option.commit();
            });
        }
        /**
         * Core leaves Escape to a field that has the focus: here it closes the menu. The key stops here:
         * the menu closes within the key's own dispatch (nothing in its close waits), so the key went on
         * to core with no field focused any more, and opened the main menu.
         */
        const escapes = (e: any) => {
            if (e.key !== "Escape") return false;
            e.stopPropagation();
            this.close({ animate: false });
            return true;
        };
        const fonts = this._fontList;
        let byKey = false;
        fonts?.addEventListener("pointerdown", () => { byKey = false; });
        fonts?.addEventListener("change", () => {
            this.rows.font?.pick(fonts.value);
            // Picked with the pointer: its leaving the menu closes it again. With the arrow keys the list keeps
            // the focus: the next arrow went to the map, and moved the label.
            if (!byKey) fonts.blur();
        });
        fonts?.addEventListener("keydown", (e) => {
            byKey = true;
            escapes(e);
        });
        // A field's Enter (and its Escape, which closes the menu).
        const onEnter = (field: any, act: () => void) => field.addEventListener("keydown", (e: any) => {
            if (escapes(e) || e.key !== "Enter") return;
            e.preventDefault();
            act();
        });
        const zone = this.rows.zone;
        const nameField = this.element.querySelector('input[name="zoneName"]');
        const tagField = this.element.querySelector('input[name="zoneTag"]');
        if (zone && nameField) {
            // From Enter, the menu is drawn again with the cursor back in the field. From a change event the
            // cursor has moved on, to the tag field or to a slider: the field shows the name already, and
            // drawing the menu again pulled the cursor back and replaced the slider under the pointer.
            onEnter(nameField, () => { if (this._saveName(nameField)) this._show("zoneName"); });
            nameField.addEventListener("change", () => this._saveName(nameField));
        }
        if (zone && tagField) {
            onEnter(tagField, () => {
                if (!tagField.value.trim()) return;
                if (zone.addTag(tagField.value)) {
                    this._show("zoneTag");
                    return;
                }
                // Refused: say why, and leave the text to be changed.
                const full = zone.tags.length >= Zone.MaxTags;
                // The tag goes in as a format value, which core escapes: formatted here, its text was read as HTML.
                if (full) ui.notifications.warn("pczm.menu.tagsFull", { format: { max: Zone.MaxTags } });
                else ui.notifications.warn("pczm.menu.tagRepeated", { format: { tag: tagField.value.trim() } });
            });
        }
        if (this._refocus) {
            this.element.querySelector(`input[name="${this._refocus}"]`)?.focus();
            this._refocus = undefined;
        }
    }

    /**
     * Opened low on the screen, the menu moves up until its last row is on it: a zone's reaches 400 px
     * below the pointer, and its colors were out of reach.
     */
    _updatePosition(position) {
        const next = super._updatePosition(position);
        const below = this.element?.querySelector(".pczm-menu-below");
        if (!below || !Number.isFinite(next.top)) return next;
        const reach = below.getBoundingClientRect().bottom - this.element.getBoundingClientRect().top;
        const { clientHeight } = this.element.ownerDocument.documentElement;
        return { ...next, top: Math.min(next.top, Math.max(clientHeight - reach - 4, 0)) };
    }

    /** Show the menu again with a change made from it, the cursor back in the field it came from. */
    _show(field?: string) {
        this._refocus = field;
        if (this.rendered) this.render();
    }

    /**
     * A zone name typed without Enter is saved as the menu closes, while its field is still there: Firefox
     * fires no blur, so no change, when a focused field is removed. Renaming to the name it has is no edit,
     * so the change event Chromium fires afterwards changes nothing.
     */
    async _preClose(options) {
        await super._preClose?.(options);
        this._saveName(this.element?.querySelector('input[name="zoneName"]'));
    }

    /** The zone's name field saved, when it holds a name other than the zone's; whether it was. */
    _saveName(field: any): boolean {
        const zone = this.rows.zone;
        if (!zone || !field || field.value.trim() === zone.name) return false;
        zone.rename(field.value);
        return true;
    }

    /** A slide the pointer carried off the menu closes it before any change event: record it now. */
    _onClose(options) {
        super._onClose?.(options);
        if (this._onPointerMove) document.removeEventListener("pointermove", this._onPointerMove);
        this._onPointerMove = undefined;
        for (const option of this.sliders) option.commit();
    }

    /**
     * The menu closes when the pointer goes away from it, not the moment it leaves one of its parts: the
     * circle round the click, its buttons and its rows leave gaps between them, and the straight way from
     * the click to an outer button of the top row crosses one.
     */
    _attachFrameListeners() {
        super._attachFrameListeners();
        this._onPointerMove = (event: any) => {
            // Over the open list of fonts, which is drawn outside the menu, the pointer has left it too: the
            // menu stays until one is picked, or the pointer goes well away (SelectTool.closeMenuIfAway).
            if (this._fontList && this._fontList === document.activeElement) return;
            const away = this.distanceTo({ x: event.clientX, y: event.clientY });
            if (away !== null && away > ContextMenu.REACH) this.close({ animate: false });
        };
        document.addEventListener("pointermove", this._onPointerMove, { passive: true });
        // Out of the browser's window: no more pointer moves come, so it closes now.
        this.element.addEventListener("mouseleave", (event: any) => {
            if (event.relatedTarget) return;
            if (this._fontList && this._fontList === document.activeElement) return;
            this.close({ animate: false });
        });
    }

    /** The dropdown of fonts, when the menu shows one. */
    get _fontList(): any {
        return this.element?.querySelector('select[name="font"]') ?? null;
    }

    /**
     * How far a point of the screen is from what the menu shows, measured to its nearest part (the circle
     * round the click, a button, a row): 0 on one, null before it is drawn. The box round all of them would
     * keep the menu open over the empty corners of a wide menu.
     */
    distanceTo(pt: { x: number, y: number }): number | null {
        const parts = [...(this.element?.querySelectorAll(":scope > div, .pczm-menu-item, .pczm-menu-extras, .pczm-menu-below") ?? [])] as any[];
        if (!parts.length) return null;
        return Math.min(...parts.map(el => {
            const b = el.getBoundingClientRect();
            return Math.hypot(Math.max(b.left - pt.x, pt.x - b.right, 0), Math.max(b.top - pt.y, pt.y - b.bottom, 0));
        }));
    }

    static selectOption(event, target) {
        this.close({ animate: false });
        this.menuOptions[target.dataset.option]?.handler();
    }

    static removeTag(event, target) {
        this.rows.zone?.removeTag(target.dataset.tag);
        this._show();
    }

}
