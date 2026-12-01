// Eleventy builds the articles; the homepage and its assets are copied through untouched.
// Only what is listed here or rendered from articles/ reaches the published site.
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { modelExplorer } from "./_includes/model-explorer.js";
import { closedChannelFilter, pipelineSimulator, scheduleTimeline, steropeLiveStatus } from "./_includes/pipeline-figures.js";

export const STATIC = ["index.html", "styles.css", "script.js", "signal.js", "pixels.js", "explorer.js", "pipeline.js", "count.js", "work.js", "card.js", "assets", "CNAME", "robots.txt", "sterope"];

// GitHub Pages lets browsers reuse these for 10 minutes; content-versioned URLs keep a deploy
// from pairing new HTML with an old cached stylesheet or script.
export const VERSIONED = ["styles.css", "script.js", "signal.js", "pixels.js", "explorer.js", "pipeline.js", "count.js", "work.js", "card.js"];
export const version = async (file) => createHash("sha256").update(await readFile(file)).digest("hex").slice(0, 10);

const SITE = { url: "https://www.netria.dev", name: "Netria", email: "hello@netria.dev" };

export default function (eleventyConfig) {
    STATIC.forEach((path) => eleventyConfig.addPassthroughCopy(path));
    ["README.md", "sterope/*.md", "docs/**", "tests/**", ".agents/**", ".claude/**", ".codex/**"].forEach((glob) => eleventyConfig.ignores.add(glob));

    eleventyConfig.addGlobalData("site", SITE);

    // The layer for agents: each page's Markdown copy (agents/), linked from its head, and llms-full.txt with all of them.
    // The works' words, for the Catalog's copy too.
    eleventyConfig.addGlobalData("work", async () => JSON.parse(await readFile("work.11tydata.json", "utf8")));
    eleventyConfig.addFilter("mdUrl", (url) => (url === "/" ? "/index.md" : url.replace(/\/$/, ".md")));
    eleventyConfig.addFilter("absUrl", (href) => new URL(href, `${SITE.url}/`).href);
    // An article's source as its copy; template tags (the model explorer) become a pointer to the page.
    eleventyConfig.addFilter("mdBody", (src) => src.replace(/\{%[\s\S]*?%\}/g, "*(Interactive on the web page.)*"));
    eleventyConfig.on("eleventy.after", async ({ directories, results }) => {
        const first = ["/index.md", "/catalog.md", "/sterope/data.md"];
        const rank = (url) => first.indexOf(url) + 1 || (url === "/legal.md" ? 9 : 5); // articles in their list's order
        const copies = results.filter((r) => r.url?.endsWith(".md")).map(({ url, content }) => ({ url, content }));
        copies.push({ url: "/sterope/data.md", content: await readFile("sterope/data.md", "utf8") });
        copies.sort((a, b) => rank(a.url) - rank(b.url));
        await writeFile(join(directories.output, "llms-full.txt"), copies.map((c) => c.content.trim()).join("\n\n---\n\n") + "\n");
    });
    // Preview: reload the page on changes instead of patching it in place, which would undo
    // what scripts like explorer.js set up after load.
    eleventyConfig.setServerOptions({ domDiff: false });
    // Curly quotes and apostrophes: Space Grotesk draws a straight " like a closing quote.
    eleventyConfig.amendLibrary("md", (md) => {
        md.set({ typographer: true });
        // Sections: each `##` gets an id and a link beside it, which script.js turns into
        // "copy link". Built here, not by script, so nothing shifts and it works without JS.
        // ponytail: two identical section titles in one article would share an id.
        const slugify = eleventyConfig.getFilter("slugify");
        const { heading_open: open = md.renderer.renderToken, heading_close: close = md.renderer.renderToken } = md.renderer.rules;
        md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
            if (tokens[idx].tag !== "h2") return open.call(self, tokens, idx, options, env, self);
            tokens[idx].attrSet("id", slugify(tokens[idx + 1].content));
            return `<div class="heading-anchor">${self.renderToken(tokens, idx, options)}`;
        };
        md.renderer.rules.heading_close = (tokens, idx, options, env, self) => {
            if (tokens[idx].tag !== "h2") return close.call(self, tokens, idx, options, env, self);
            const id = tokens[idx - 2].attrGet("id");
            const label = md.utils.escapeHtml(`Copy link to “${tokens[idx - 1].content}”`);
            return `</h2><a class="heading-link" href="#${id}" aria-label="${label}">#</a></div>\n`;
        };
    });
    // {% modelExplorer data %} in an article with `templateEngineOverride: njk,md`.
    eleventyConfig.addShortcode("modelExplorer", modelExplorer);
    eleventyConfig.addShortcode("steropeLiveStatus", steropeLiveStatus);
    eleventyConfig.addShortcode("pipelineSimulator", pipelineSimulator);
    eleventyConfig.addShortcode("closedChannelFilter", closedChannelFilter);
    eleventyConfig.addShortcode("scheduleTimeline", scheduleTimeline);

    eleventyConfig.on("eleventy.after", async ({ directories, runMode }) => {
        if (runMode !== "build") {
            return;
        }
        const v = Object.fromEntries(await Promise.all(VERSIONED.map(async (f) => [f, await version(f)])));
        const pattern = new RegExp(`(src|href)="(/?)(${VERSIONED.join("|").replaceAll(".", "\\.")})"`, "g");
        for (const file of await readdir(directories.output, { recursive: true })) {
            if (file.endsWith(".html")) {
                const path = join(directories.output, file);
                const html = await readFile(path, "utf8");
                await writeFile(path, html.replace(pattern, (_, attr, slash, name) => `${attr}="${slash}${name}?v=${v[name]}"`));
            }
        }
    });
    eleventyConfig.addCollection("articles", (api) => api.getFilteredByGlob("articles/*.md").reverse());

    // `draft: true` shows in `npm start` but never in the published build.
    eleventyConfig.addPreprocessor("drafts", "md", (data) => {
        if (data.draft && process.env.ELEVENTY_RUN_MODE === "build") {
            return false;
        }
    });

    eleventyConfig.addFilter("isoDate", (date) => date.toISOString());
    eleventyConfig.addFilter("readableDate", (date) =>
        date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    );
    // Reference widgets such as the model explorer are browsed, not read, and the Xift hook's frame
    // only acts out its caption: leave them out.
    eleventyConfig.addFilter("readingTime", (html) =>
        Math.max(
            1,
            Math.round(
                html
                    .replace(/<div class="(?:mx|fh-frame|pl-widget\b[^"]*)"[\s\S]*?<!--\/(?:mx|fh|pl)-->/g, " ")
                    .replace(/<[^>]+>/g, " ")
                    .split(/\s+/)
                    .filter(Boolean).length / 220
            )
        )
    );
}

export const config = {
    templateFormats: ["md", "njk"],
    // Articles are prose: `{{` in a post is text, not a template tag.
    markdownTemplateEngine: false,
};
