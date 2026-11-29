import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Eleventy from "@11ty/eleventy";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");
const data = JSON.parse(read("work.11tydata.json"));
const { entries } = data;

// One real production build.
const out = mkdtempSync(join(tmpdir(), "netria-site-"));
process.chdir(root);
await new Eleventy(".", out, { quietMode: true, configPath: "eleventy.config.js" }).write();
const built = (path) => readFileSync(join(out, path), "utf8");
const page = built("work/index.html");

const MOTIFS = ["app", "site", "feed", "writing", "flow", "code"];
const text = (s) => s.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const listAt = page.indexOf('<section id="all-work"');
const list = page.slice(listAt, page.indexOf("</section>", listAt));
const css = read("styles.css");
const workCss = css.slice(css.indexOf("/* Work page (/work/)"), css.indexOf("/* End of the Work page */"));

test("All works lists every work with its words, links and notes", () => {
  assert.deepEqual(entries.map((e) => e.slug), ["sterope", "family-clinic", "xift", "decision-models"]);
  assert.match(page, /<h1>Work<\/h1>/);
  assert.ok(page.indexOf("<h1>Work</h1>") < listAt);
  assert.ok(text(list).includes(data.description), "the intro opens All works");
  for (const e of entries) {
    assert.ok(text(list).includes(`<a href="#${e.slug}">${e.name}</a>`), e.name);
    assert.ok(text(list).includes(e.line), `${e.name}: line`);
    for (const l of [...e.links, ...(e.notes ?? [])]) assert.ok(text(list).includes(`<a href="${l.href}">${l.label}</a>`), l.href);
    assert.ok(!("stage" in e), `${e.name}: no stage field`);
  }
});

test("every local reference resolves and every fragment link reaches an id", () => {
  const refs = [...page.matchAll(/(?:src|href|poster|data-video)="(\/[^"#?]*)/g)].map((m) => m[1]);
  for (const ref of new Set(refs)) {
    const path = ref.replace(/^\//, "");
    assert.ok(existsSync(join(out, path)) && (path.includes(".") || existsSync(join(out, path, "index.html"))), ref);
  }
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  for (const [, frag] of page.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(frag), `#${frag}`);
  for (const e of entries) assert.match(e.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});

test("recordings stay light, and every work without one has a known cover", () => {
  for (const e of entries) {
    if (e.demo) {
      assert.ok(readFileSync(join(root, e.demo.video.slice(1))).length < 3e6, `${e.name}: under 3 MB`);
      assert.match(list, new RegExp(`<img class="work-poster" src="${e.demo.poster.replaceAll(".", "\\.")}"[^>]*loading="lazy"`));
    } else assert.ok(e.cover, `${e.name}: a cover`);
    const li = list.slice(list.indexOf(`<li id="${e.slug}"`), list.indexOf(">", list.indexOf(`<li id="${e.slug}"`)));
    assert.equal(li.includes(`data-video="${e.demo?.video}"`), !!e.demo, `${e.name}: data-video`);
    assert.equal(li.includes(" data-light"), !!e.demo?.light, `${e.name}: data-light`);
    assert.equal(li.includes(`data-cover="${e.cover}"`), !!e.cover, `${e.name}: data-cover`);
    if (e.cover) assert.ok(MOTIFS.includes(e.cover), `${e.name}: ${e.cover}`);
  }
  assert.doesNotMatch(page, /<video/, "work.js creates the videos");
  assert.doesNotMatch(page, /<iframe/);
});

test("All works lands below the fixed header, and the footer follows it", () => {
  assert.match(workCss, /#all-work,\s*\.work-index > li \{[^}]*scroll-margin-top: var\(--header-height\);/);
  assert.ok(page.indexOf('<footer class="footer">') > listAt);
  assert.ok(!existsSync(join(root, "_includes/xift-hook.html")));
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
