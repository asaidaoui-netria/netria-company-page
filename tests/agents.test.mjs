// The layer for agents: a Markdown copy of every page, all of them in llms-full.txt, and structured data.
// It must say what the pages say, so each copy is checked against its page or its source.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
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
const pages = [...built("sitemap.xml").matchAll(/<loc>https:\/\/www\.netria\.dev(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
const html = (url) => built(url.replace(/\/$/, "/index.html").slice(1));
const mdOf = (url) => html(url).match(/<link rel="alternate" type="text\/markdown" href="([^"]+)">/)?.[1];

// Words only, so markup and punctuation differ freely between a page and its copy; links keep their text.
const words = (s) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
const mdWords = (md) => words(md.replace(/\]\([^)]*\)/g, "]"));
// The text of every heading, paragraph and list item in a page's <main>, decorative parts left out.
const blocks = (page) => {
  const main = page.match(/<main[^>]*>([\s\S]*?)<\/main>/)[1]
    .replace(/<(\w+)\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g, "")
    .replace(/<button\b[\s\S]*?<\/button>/g, "")
    .replace(/<span>\d+<\/span>/g, ""); // the numbers before eyebrows and steps
  const found = [];
  for (const re of [/<(h[1-3])\b[^>]*>([\s\S]*?)<\/h[1-3]>/g, /<(p)\b[^>]*>([\s\S]*?)<\/p>/g, /<(li)\b[^>]*>([\s\S]*?)(?=<\/li>|<ul\b|<ol\b)/g]) {
    for (const [, tag, inner] of main.matchAll(re)) {
      if (tag === "li" && /<(h\d|p|div)\b/.test(inner)) continue; // its headings and paragraphs are checked themselves
      const text = words(inner.replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
      if (text) found.push(text);
    }
  }
  return found;
};

test("every page in the sitemap links one Markdown copy, and it is built", () => {
  assert.ok(pages.length >= 8, pages.join(" "));
  for (const url of pages) {
    const links = html(url).match(/<link rel="alternate" type="text\/markdown"/g) ?? [];
    assert.equal(links.length, 1, url);
    const md = mdOf(url);
    assert.ok(existsSync(join(out, md)), `${url} → ${md} is not built`);
    assert.match(built(md), /^# \S/, `${md} starts with its title`);
  }
  assert.equal(mdOf("/"), "/index.md");
  assert.equal(mdOf("/catalog/"), "/catalog.md");
  assert.equal(mdOf("/sterope/"), "/sterope/data.md");
});

test("the copies of the home, legal and contact card pages say everything their pages say", () => {
  for (const [url, least] of [["/", 10], ["/legal/", 10], ["/card/", 6]]) {
    const md = mdWords(built(mdOf(url))), found = blocks(html(url));
    assert.ok(found.length >= least, `${url}: ${found.length} blocks`);
    for (const b of found) assert.ok(md.includes(b), `${mdOf(url)} lacks: ${b}`);
  }
});

test("the Catalog copy has every work and every article, with their words and links", () => {
  const md = built("catalog.md"), page = html("/catalog/");
  for (const e of entries) {
    assert.ok(md.includes(`### ${e.name}\n`), e.name);
    assert.ok(mdWords(md).includes(words(e.line)), e.name);
    for (const l of [...e.links, ...(e.notes ?? [])]) assert.ok(md.includes(`](${new URL(l.href, "https://www.netria.dev/").href})`), l.href);
  }
  // Articles: the section's words (its intro, and each article's title and description) and links.
  const section = page.slice(page.indexOf('<section id="articles">'), page.indexOf("</section>", page.indexOf('<section id="articles">')));
  const said = blocks(`<main>${section}</main>`), copy = mdWords(md.slice(md.indexOf("## Articles")));
  assert.ok(said.length >= 9, `${said.length} blocks`);
  for (const b of said) assert.ok(copy.includes(b), `catalog.md lacks: ${b}`);
  for (const [, href] of section.matchAll(/<a href="([^"]+)">/g)) assert.ok(md.includes(`](https://www.netria.dev${href})`), href);
});

test("each article's copy is its Markdown source, with the interactive parts named", () => {
  const sources = readdirSync(join(root, "articles")).filter((f) => /^\d{4}-\d\d-\d\d-.+\.md$/.test(f));
  let checked = 0;
  for (const f of sources) {
    const src = read(`articles/${f}`), slug = f.slice(11, -3);
    if (/^draft: true$/m.test(src)) { assert.ok(!existsSync(join(out, `articles/${slug}.md`)), `draft ${slug} published`); continue; }
    const md = built(`articles/${slug}.md`), body = src.replace(/^---\n[\s\S]*?\n---\n/, "");
    const title = src.match(/^title: "?(.*?)"?$/m)[1].replace(/\\"/g, '"');
    assert.ok(md.startsWith(`# ${title}\n`), slug);
    assert.ok(!md.includes("{%"), `${slug}: template tags left in`);
    for (const part of body.split(/\{%[\s\S]*?%\}/)) assert.ok(md.includes(part.trim()), `${slug}: part of its source is missing`);
    checked++;
  }
  assert.ok(checked >= 4, `${checked} articles`);
});

test("llms-full.txt holds every copy and Sterope's data page, and llms.txt points to it", () => {
  const full = built("llms-full.txt");
  for (const url of pages) assert.ok(full.includes(built(mdOf(url)).trim()), mdOf(url));
  assert.match(built("llms.txt"), /\]\(https:\/\/www\.netria\.dev\/llms-full\.txt\)/);
});

test("structured data parses on every page and describes Sterope, its data, the works and the services", () => {
  const ld = (url) => [...html(url).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => {
    const d = JSON.parse(m[1]);
    return d["@graph"] ?? [d];
  });
  for (const url of pages) ld(url);

  const sterope = ld("/sterope/");
  const app = sterope.find((n) => n["@type"] === "WebApplication"), data = sterope.find((n) => n["@type"] === "Dataset");
  assert.equal(app?.url, "https://www.netria.dev/sterope/");
  assert.equal(data?.distribution?.contentUrl, "https://www.netria.dev/sterope/data.json");
  assert.equal(data.distribution.encodingFormat, "application/json");
  assert.ok(data.description.length >= 50 && data.creator?.name === "Netria", "Dataset Search needs a description of 50+ characters and a named creator");

  const list = ld("/catalog/").find((n) => n["@type"] === "ItemList");
  assert.deepEqual(list?.itemListElement.map((i) => [i.position, i.item.name, i.item.url]),
    entries.map((e, k) => [k + 1, e.name, new URL(e.links[0].href, "https://www.netria.dev/").href]));

  // each Service is a capability card: its name, its paragraph and its list
  const services = ld("/").filter((n) => n["@type"] === "Service").map((s) => [s.name, words(s.description), s.serviceType]);
  const cards = [...html("/").matchAll(/<article class="capability-card"[\s\S]*?<\/article>/g)].map(([c]) =>
    [c.match(/<h3>([^<]+)<\/h3>/)[1], words(c.match(/<p>([\s\S]*?)<\/p>/)[1]), [...c.matchAll(/<li>([^<]+)<\/li>/g)].map((m) => m[1])]);
  assert.equal(cards.length, 2);
  assert.deepEqual(services, cards);
});

test("Sterope's head links its data for agents", () => {
  assert.match(html("/sterope/"), /<link rel="alternate" type="application\/json" href="\/sterope\/data\.json">/);
});
