import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Eleventy from "@11ty/eleventy";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");
const { entries } = JSON.parse(read("work.11tydata.json"));

// One real production build.
const out = mkdtempSync(join(tmpdir(), "netria-site-"));
process.chdir(root);
await new Eleventy(".", out, { quietMode: true, configPath: "eleventy.config.js" }).write();
const built = (path) => readFileSync(join(out, path), "utf8");
const page = built("work/index.html");

test("the Work page lists every work with its links", () => {
  assert.match(page, /<title>Work — Netria<\/title>/);
  assert.match(page, /<link rel="canonical" href="https:\/\/www\.netria\.dev\/work\/">/);
  assert.deepEqual(entries.map((e) => e.name), ["Sterope", "Family Clinic", "Xift", "Decision models: a System 1 for software"]);
  for (const e of entries) {
    assert.ok(page.includes(`>${e.name}</h2>`), e.name);
    for (const l of [...e.links, ...(e.notes ?? [])]) assert.ok(page.includes(`<a href="${l.href}">${l.label}</a>`), l.href);
  }
});

test("every local link on the Work page reaches a built page", () => {
  const refs = [...page.matchAll(/(?:src|href|poster)="(\/[^"#?]*)/g)].map((m) => m[1]);
  for (const ref of new Set(refs)) {
    const path = ref.replace(/^\//, "");
    assert.ok(existsSync(join(out, path)) && (path.includes(".") || existsSync(join(out, path, "index.html"))), ref);
  }
});

test("each preview is shown once: pinned beside the list on wide screens with a pointer, under its work elsewhere", () => {
  const pane = page.slice(page.indexOf('<div class="work-pane">'));
  const list = page.slice(page.indexOf('<ol class="work-list">'), page.indexOf('<div class="work-pane">'));
  for (const stage of ['href="/sterope/" tabindex="-1"', "feed-hook", 'href="https://www.familyclinic.doctor/" tabindex="-1"']) {
    assert.equal(list.split(stage).length - 1, 1, `${stage} under its work`);
    assert.equal(pane.split(stage).length - 1, 1, `${stage} in the pane`);
  }
  const css = read("styles.css");
  const work = css.slice(css.indexOf("/* Work page (/work/)"), css.indexOf("/* End of the Work page */"));
  assert.match(work, /\.work-pane \{\s*display: none;/);
  assert.match(work, /@media \(min-width: 900px\) and \(hover: hover\) \{[\s\S]*\.js \.work-stage \{\s*display: none;[\s\S]*\.js \.work-pane \{\s*display: grid;[\s\S]*\.js \.work-pane > div:not\(\.is-on\) \{\s*visibility: hidden;/);
});

test("Sterope and Family Clinic are recorded demos that open the work and play only with motion allowed", () => {
  assert.doesNotMatch(page, /<iframe/);
  for (const [href, name, light] of [["/sterope/", "sterope", ""], ["https://www.familyclinic.doctor/", "clinic", " stage-demo-light"]]) {
    const at = new RegExp(`<a class="stage stage-demo${light}" href="${href.replaceAll(".", "\\.")}" tabindex="-1" aria-hidden="true">\\s*<video muted loop playsinline preload="metadata" poster="/assets/${name}-demo\\.jpg" width="900" height="1350">\\s*<source src="/assets/${name}-demo\\.mp4" type="video/mp4">`);
    assert.match(page, at, name);
    for (const file of [`assets/${name}-demo.mp4`, `assets/${name}-demo.jpg`]) assert.ok(existsSync(join(out, file)), file);
    assert.ok(readFileSync(join(root, `assets/${name}-demo.mp4`)).length < 3e6, `${name}: the demo stays a light download`);
  }
  assert.doesNotMatch(page, /<video[^>]*autoplay/, "work.js starts them, so reduced motion keeps the posters");
  assert.match(read("work.js"), /prefers-reduced-motion: no-preference[\s\S]*video\.play\(\)/);
  assert.match(read("work.js"), /querySelectorAll\("\.stage-demo video"\)/);
  assert.match(page, /<script src="\/work\.js\?v=[0-9a-f]{10}" defer><\/script>/);
  const css = read("styles.css");
  const work = css.slice(css.indexOf("/* Work page (/work/)"), css.indexOf("/* End of the Work page */"));
  assert.match(work, /\.stage-demo \{[^}]*height: calc\(100svh - var\(--header-height\) - 4rem\);/);
  assert.doesNotMatch(work, /animation:/, "the page's own CSS animates nothing; the Xift loop's rules sit with its article");
});

test("the Xift preview is the same loop as its article's", () => {
  const article = read("articles/2026-10-18-decision-model-x-feed.md");
  const hook = article.slice(article.indexOf('<figure class="feed-hook">'), article.indexOf("</figure>") + "</figure>".length);
  assert.equal(read("_includes/xift-hook.html").trim(), hook);
});

test("the Work page is linked from every page's navigation, the sitemap and llms.txt", () => {
  for (const path of ["index.html", "articles/index.html", "legal/index.html", "work/index.html"]) {
    const html = built(path);
    const header = html.slice(html.indexOf('id="navMenu"'), html.indexOf("</nav>"));
    const footer = html.slice(html.indexOf('<nav class="footer-nav"'));
    assert.match(header, /href="\/work\/"/, `${path} header`);
    assert.match(footer, /href="\/work\/"/, `${path} footer`);
  }
  assert.match(page.slice(page.indexOf('id="navMenu"')), /<a href="\/work\/" aria-current="page">Work<\/a>/);
  assert.ok(built("sitemap.xml").includes("<loc>https://www.netria.dev/work/</loc>"));
  assert.match(built("llms.txt"), /\[Work\]\(https:\/\/www\.netria\.dev\/work\/\)/);
});
