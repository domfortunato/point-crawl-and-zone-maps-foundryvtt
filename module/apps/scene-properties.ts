import { templatePath } from "../constants.js";
import { singletonApp } from "./singleton.js";
import { LegendApp } from "./legend.js";

const { api } = foundry.applications;

export class ScenePropertiesApp extends singletonApp(api.HandlebarsApplicationMixin(
	api.ApplicationV2
)) {
    /** Only a Gamemaster changes the map's settings (a player picked to draw has no Settings button either). */
    static activate() {
        if (game.user.isGM) super.activate();
    }

	static DEFAULT_OPTIONS = {
		id: 'pczm-scene-properties',
        classes: ['pczm-scene-properties'],
        tag: 'form',
        window: {
            title: 'pczm.ui.propertiesTitle'
        },
        form: {
            submitOnChange: true,
            handler: ScenePropertiesApp.handleSubmit
        }
	};

	static PARTS = {
		main: {
			template: templatePath("scene-properties")
		}
	};

    _prepareContext(options: any) {
        const color = canvas.pczm.color;
        const symbolScale = canvas.pczm.symbolScale;
        const labelFont = canvas.pczm.labelFont;
        const labelFonts = Object.fromEntries((CONFIG.pczm.labelFonts as string[]).map(f => [f, f]));

        const halo = canvas.pczm.halo;
        const haloColor = canvas.pczm.haloColorShown;

        const theme = canvas.pczm.theme ?? "";
        const themes = {
            "": "pczm.themes.none",
            ...Object.fromEntries(Object.entries(CONFIG.pczm.themes ?? {}).map(([id, t]: [string, any]) => [id, t.label ?? id]))
        };

        const mapKind = canvas.pczm.mapKind ?? "region";
        const mapKinds = { region: "pczm.ui.mapKinds.region", site: "pczm.ui.mapKinds.site" };

        return { color, symbolScale, labelFont, labelFonts, halo, haloColor, theme, themes, mapKind, mapKinds };
    }

    static async handleSubmit(event, form, formData) {
        // A theme picked: it sets the other fields, which still show the values from before.
        const theme = String(form.elements.theme?.value ?? "");
        if (theme && theme !== canvas.pczm.theme && CONFIG.pczm.themes?.[theme]) {
            await canvas.pczm.applyTheme(theme);
            this.render();
            return;
        }
        const themeChanged = !theme && !!canvas.pczm.theme;
        if (!theme) canvas.pczm.theme = null;
        // An unfinished entry in the picker's text box is not a color: keep the one there was.
        // The halo color shown is the automatic one until another is picked: it stays automatic
        // (following the content color) unless the picker now holds a color it did not show.
        const shownHalo = canvas.pczm.haloColorShown;
        const color = String(form.elements.color?.value ?? "");
        if (/^#[0-9a-f]{6}$/i.test(color)) canvas.pczm.color = color.toLowerCase();
        if (form.elements.halo) canvas.pczm.halo = !!form.elements.halo.checked;
        const haloColor = String(form.elements.haloColor?.value ?? "").toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(haloColor) && haloColor !== shownHalo) canvas.pczm.haloColor = haloColor;
        // parseFloat gives NaN, never null, so `?? 1.0` could not fall back: check and clamp instead.
        const scale = Number(form.elements.symbolScale.value);
        canvas.pczm.symbolScale = Number.isFinite(scale) ? Math.min(Math.max(scale, 1), 2) : 1.0;
        const font = form.elements.labelFont?.value;
        if (CONFIG.pczm.labelFonts.includes(font)) canvas.pczm.labelFont = font;
        // The map kind: what the key names. Region is the default and saved as none.
        canvas.pczm.mapKind = form.elements.mapKind?.value === "site" ? "site" : null;
        canvas.pczm.redraw();
        await canvas.pczm.dataChanged();
        LegendApp.refresh();
        // No theme: an open symbol or line tool shows the plain sets, as picking a theme shows its own.
        if (themeChanged) canvas.pczm.showThemedTools();

        this.render();
    }

    /**
     * The window, once opened. Its refresh() (singletonApp) shows the viewed Scene's settings again:
     * after a canvas draw (another Scene, maybe) or another user's save of them. Each change saves
     * every field, so a window left showing a Scene's old values wrote them into the Scene now
     * viewed, or over another Gamemaster's change.
     */
    static instance: ScenePropertiesApp;
}
