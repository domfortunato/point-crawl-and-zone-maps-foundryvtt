import { MODULE_ID, templatePath } from "../constants.js";
import { singletonApp } from "./singleton.js";

const { api } = foundry.applications;

/** One section of the guide: its title, its slug (the id its heading has on GitHub), and its text. */
interface GuideSection {
    slug: string;
    title: string;
    html: string;
    /** Its words, lower case, for the search. */
    text: string;
    /** The slugs of every heading in it, for links to a heading inside it. */
    ids: string[];
}

/** The prefix of the guide's heading ids, so none can clash with an id elsewhere on the page. */
const ID_PREFIX = "pczm-guide-";

/**
 * The guide, in a window: how to draw and run maps with the tools, every key and setting. Its text is
 * the Markdown guide shipped with the module (guide/<language>.md, English when there is no copy in the
 * user's language), drawn with the Markdown converter core ships for journal pages, and read once a
 * session. A list of its sections beside the one shown; a link to another section shows that one, and a
 * search narrows the list to the sections that mention the words. Opened from the Guide button at the end
 * of the tools, and from Configure Settings.
 */
export class GuideApp extends singletonApp(api.HandlebarsApplicationMixin(api.ApplicationV2)) {
    static DEFAULT_OPTIONS = {
        id: "pczm-guide",
        classes: ["pczm-guide"],
        window: {
            title: "pczm.guide.title",
            icon: "fas fa-circle-question",
            resizable: true
        },
        position: { width: 760, height: 640 },
        actions: {
            section: GuideApp.onSection
        }
    };

    static PARTS = {
        main: {
            template: templatePath("guide"),
            scrollable: [".pczm-guide-nav ol"]
        }
    };

    static instance: GuideApp;

    /** The guide's sections, read once (again after a failed read). */
    static sections: Promise<GuideSection[]> | undefined;

    /** The section shown, by slug (the first when unset). */
    section = "";
    /** A heading inside it to scroll to once it is shown. */
    anchor = "";
    /** The search typed, kept across renders. */
    query = "";

    /** The guide's sections, read from the module's folder: the user's language, else English. */
    static load(): Promise<GuideSection[]> {
        if (!this.sections) {
            this.sections = this._read().then(markdown => this.parse(markdown));
            this.sections.catch(() => { this.sections = undefined; });
        }
        return this.sections;
    }

    static async _read(): Promise<string> {
        for (const lang of new Set([game.i18n.lang, "en"])) {
            const response = await window.fetch(foundry.utils.getRoute(`modules/${MODULE_ID}/guide/${lang}.md`)).catch(() => null);
            if (response?.ok) return response.text();
        }
        throw new Error(game.i18n.localize("pczm.guide.failed"));
    }

    /** A heading's id as GitHub makes it, so a link to "#settlement-maps" works on GitHub and here alike. */
    static slug(text: string): string {
        return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
    }

    /**
     * The guide split at its second-level headings (what comes before the first is the opening section,
     * under the title), each drawn as HTML. Headings inside a code block are not headings.
     */
    static parse(markdown: string): GuideSection[] {
        const converter = new window.showdown.Converter({
            tables: true,
            strikethrough: true,
            openLinksInNewWindow: true,
            noHeaderId: true
        });
        const chunks: string[][] = [];
        let fence = false;
        for (const line of markdown.split(/\r?\n/)) {
            if (/^\s*(```|~~~)/.test(line)) fence = !fence;
            if (!chunks.length || (!fence && /^##\s/.test(line))) chunks.push([]);
            chunks[chunks.length - 1].push(line);
        }
        return chunks.map(lines => {
            const template = document.createElement("template");
            template.innerHTML = converter.makeHtml(lines.join("\n"));
            const ids: string[] = [];
            for (const heading of template.content.querySelectorAll("h1, h2, h3, h4")) {
                const slug = GuideApp.slug(heading.textContent ?? "");
                heading.id = `${ID_PREFIX}${slug}`;
                ids.push(slug);
            }
            // A link to another section stays in this window.
            for (const link of template.content.querySelectorAll('a[href^="#"]')) {
                link.removeAttribute("target");
                link.removeAttribute("rel");
            }
            const title = (template.content.querySelector("h1, h2")?.textContent ?? "").trim();
            return { slug: GuideApp.slug(title), title, html: template.innerHTML, text: (template.content.textContent ?? "").toLowerCase(), ids };
        }).filter(s => s.title);
    }

    async _prepareContext(options: any) {
        let sections: GuideSection[];
        try {
            sections = await GuideApp.load();
        } catch (err) {
            return { error: err?.message ?? String(err), sections: [] };
        }
        const current = sections.find(s => s.slug === this.section) ?? sections[0];
        this.section = current?.slug ?? "";
        const q = this.query.trim().toLowerCase();
        const shown = sections.map(s => ({ slug: s.slug, title: s.title, active: s === current, hidden: !!q && !s.text.includes(q) }));
        return { sections: shown, html: current?.html ?? "", query: this.query, none: shown.every(s => s.hidden) };
    }

    _onRender(context: any, options: any) {
        super._onRender?.(context, options);
        const search = this.element.querySelector('input[type="search"]');
        search?.addEventListener("input", () => this._filter(search.value));
        this.element.querySelector(".pczm-guide-body")?.addEventListener("click", (event: any) => {
            const link = event.target?.closest?.('a[href^="#"]');
            if (!link) return;
            event.preventDefault();
            this._follow(link.getAttribute("href").slice(1));
        });
        if (this.anchor) {
            this.element.querySelector(`[id="${ID_PREFIX}${this.anchor}"]`)?.scrollIntoView({ block: "start" });
            this.anchor = "";
        }
    }

    /** Narrow the list to the sections that mention the search, without drawing the window again. */
    async _filter(query: string) {
        this.query = query;
        const q = query.trim().toLowerCase();
        const sections = await GuideApp.load().catch(() => [] as GuideSection[]);
        let any = false;
        for (const item of this.element.querySelectorAll(".pczm-guide-nav li[data-section]")) {
            const section = sections.find(s => s.slug === item.dataset.section);
            const hide = !!q && !section?.text.includes(q);
            item.hidden = hide;
            any ||= !hide;
        }
        const none = this.element.querySelector(".pczm-guide-none");
        if (none) none.hidden = any;
    }

    /** Show the section a link names (a section, or a heading inside one). */
    async _follow(id: string) {
        const sections = await GuideApp.load().catch(() => [] as GuideSection[]);
        const target = sections.find(s => s.slug === id) ?? sections.find(s => s.ids.includes(id));
        if (target) this._open(target.slug, target.slug === id ? "" : id);
    }

    /** Show a section, scrolled to a heading inside it when one is named. */
    _open(slug: string, anchor = "") {
        this.section = slug;
        this.anchor = anchor;
        this.render();
    }

    static onSection(this: GuideApp, event: any, target: any) {
        const slug = target.dataset.section;
        if (slug && slug !== this.section) this._open(slug);
    }
}

/**
 * Configure Settings' Open the guide button. Core makes a new window of the menu's type at each click; this
 * one opens the guide's own window instead, so there is never a second.
 */
export class GuideMenu extends api.ApplicationV2 {
    async render(): Promise<any> {
        GuideApp.activate();
        return this;
    }
}
