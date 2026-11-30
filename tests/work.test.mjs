import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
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
const page = built("catalog/index.html");

const MOTIFS = ["app", "site", "feed", "writing", "flow", "code"];
const text = (s) => s.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const listAt = page.indexOf('<section id="all-work"');
const list = page.slice(listAt, page.indexOf("</section>", listAt));
const css = read("styles.css");
const workCss = css.slice(css.indexOf("/* Catalog page (/catalog/)"), css.indexOf("/* End of the Catalog page */"));
const tunnelAt = page.indexOf('<section class="work-tunnel"');
const tunnel = page.slice(tunnelAt, listAt);
const js = read("work.js");

test("All works lists every work with its words, links and notes", () => {
  assert.deepEqual(entries.map((e) => e.slug), ["sterope", "family-clinic", "xift", "decision-models"]);
  assert.match(page, /<h1>Catalog<\/h1>/);
  assert.ok(page.indexOf("<h1>Catalog</h1>") < listAt);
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
    assert.equal(li.includes(" data-video="), !!e.demo, `${e.name}: data-video`);
    if (e.demo) assert.ok(li.includes(`data-video="${e.demo.video}"`), `${e.name}: data-video value`);
    assert.equal(li.includes(" data-light"), !!e.demo?.light, `${e.name}: data-light`);
    assert.equal(li.includes(" data-cover="), !!e.cover, `${e.name}: data-cover`);
    if (e.cover) assert.ok(li.includes(`data-cover="${e.cover}"`), `${e.name}: data-cover value`);
    if (e.cover) assert.ok(MOTIFS.includes(e.cover), `${e.name}: ${e.cover}`);
  }
  assert.doesNotMatch(page, /<video/, "work.js creates the videos");
  assert.doesNotMatch(page, /<iframe/);
});

test("All works lands below the fixed header, and the footer follows it", () => {
  assert.match(workCss, /#all-work,\s*#articles,\s*\.work-index > li \{[^}]*scroll-margin-top: var\(--header-height\);/);
  assert.ok(page.indexOf('<footer class="footer">') > listAt);
  assert.ok(!existsSync(join(root, "_includes/xift-hook.html")));
});

test("the header links the Catalog and Contact (the card), and the Catalog is also in every footer, the sitemap and llms.txt", () => {
  for (const path of ["index.html", "legal/index.html", "articles/decision-models/index.html", "catalog/index.html", "card/index.html"]) {
    const html = built(path);
    const header = html.slice(html.indexOf('id="navMenu"'), html.indexOf("</nav>"));
    const footer = html.slice(html.indexOf('<nav class="footer-nav"'));
    assert.deepEqual([...header.matchAll(/<a\b[^>]*>\s*([^<]*?)\s*<\/a>/g)].map((m) => m[1]), ["Catalog", "Contact"], `${path} header`);
    assert.match(header, /href="\/catalog\/"/, `${path} header`);
    assert.match(header, /<a class="nav-contact" href="\/card\/"/, `${path} header`);
    assert.doesNotMatch(header, /mailto:/, `${path} header`);
    for (const href of ["#approach", "#founder", "/catalog/"]) assert.match(footer, new RegExp(`href="(/)?${href}"`), `${path} footer: ${href}`);
    assert.doesNotMatch(footer, /href="\/(work|articles)\/"/, `${path} footer`);
  }
  assert.match(page.slice(page.indexOf('id="navMenu"')), /<a href="\/catalog\/" aria-current="page">Catalog<\/a>/);
  assert.match(built("card/index.html"), /<a class="nav-contact" href="\/card\/" aria-current="page">/, "the card marks Contact as the current page");
  assert.match(built("articles/decision-models/index.html"), /<a href="\/catalog\/" aria-current="page">Catalog<\/a>/, "an article is in the Catalog");
  assert.match(built("articles/decision-models/index.html"), /<a href="\/catalog\/#articles">Articles<\/a>/, "an article's way back");
  assert.ok(built("sitemap.xml").includes("<loc>https://www.netria.dev/catalog/</loc>"));
  assert.doesNotMatch(built("sitemap.xml"), /netria\.dev\/(work|articles)\/</);
  assert.match(built("llms.txt"), /\[Catalog\]\(https:\/\/www\.netria\.dev\/catalog\/\)/);
});

test("Articles follows All works with every published article, newest first", () => {
  const at = page.indexOf('<section id="articles">');
  assert.ok(at > listAt && page.indexOf('<footer class="footer">') > at);
  const section = page.slice(at, page.indexOf("</section>", at));
  assert.match(section, /<h2>Articles<\/h2>/);
  const posts = [...section.matchAll(/<a href="(\/articles\/[a-z0-9-]+\/)">\s*<time datetime="(\d{4}-\d\d-\d\d)[^"]*">[^<]+<\/time>\s*<h3>[^<]+<\/h3>\s*<p>[^<]+<\/p>/g)];
  const published = readdirSync(join(root, "articles")).filter((f) => /^\d{4}-\d\d-\d\d-.+\.md$/.test(f) && !/^draft: true$/m.test(read(`articles/${f}`)));
  assert.deepEqual(posts.map((m) => m[1]), published.sort().reverse().map((f) => `/articles/${f.slice(11, -3)}/`));
  assert.ok(posts.length >= 4, `${posts.length} articles`);
});

test("/work/ and /articles/ forward to the Catalog, keeping a work's hash", () => {
  for (const [path, hash] of [["work/index.html", ""], ["articles/index.html", "#articles"]]) {
    const html = built(path);
    const at = html.indexOf(`<script>location.replace("/catalog/" + location.search + (location.hash || "${hash}"));</script>`);
    assert.ok(at >= 0 && at < html.indexOf("<meta http-equiv"), `${path}: the script forwards first`);
    assert.match(html, new RegExp(`<meta http-equiv="refresh" content="0; url=/catalog/${hash}">`), path);
    assert.match(html, /<link rel="canonical" href="https:\/\/www\.netria\.dev\/catalog\/">/, path);
    assert.match(html, new RegExp(`<a href="/catalog/${hash}">Catalog</a>`), path);
  }
});

test("the page picks its state before first paint, and one function hands back the list", () => {
  const first = page.match(/<main id="main">\s*<script>([\s\S]*?)<\/script>/)[1];
  assert.match(first, /window\.WebGL2RenderingContext && CSS\.supports\("container-type: size"\) && CSS\.supports\("height: 1svh"\)/, "the tunnel needs WebGL2, container queries and svh");
  assert.ok(first.includes(`location.hash !== "#${entries[0].slug}"`), "a link to the first work keeps the panel's text in view");
  assert.match(first, /classList\.add\("work-live"\)/);
  assert.match(first, /function workOff\(\)/);
  assert.ok(tunnelAt > 0 && page.indexOf("<h1>Catalog</h1>") < tunnelAt && tunnelAt < listAt);
  assert.match(list, /<\/ol>\s*<script>[^<]*dataset\.slug[^<]*<\/script>/, "ids move right after the list");
  assert.match(page, /<script src="\/assets\/vendor\/three@0\.147\.0\/three\.min\.js" integrity="sha384-vV17nr\/rMaJqmeZkFUzXLpHdQ\+ME5QHKdydaqqN\+3Ga39RJlNrTatJxHwGV4ml2C" crossorigin="anonymous" defer onerror="workOff\(\)"><\/script>\s*<script src="\/work\.js\?v=[0-9a-f]{10}" type="module" onerror="workOff\(\)"><\/script>/);
  assert.doesNotMatch(page, /<script[^>]+src="https?:/, "no external scripts");
});

test("the tunnel's panel and meter are built with the first work", () => {
  assert.match(tunnel, /<canvas aria-hidden="true"><\/canvas>/);
  assert.match(tunnel, /<p class="work-count">Work · <span>01 \/ 04<\/span><\/p>/);
  assert.ok(text(tunnel).includes(`<h2 class="work-name">${entries[0].name}</h2>`));
  assert.equal(tunnel.split('aria-label="Show ').length - 1, entries.length);
  assert.match(tunnel, /<a class="work-all" href="#all-work">All works<\/a>\s*<a class="work-all" href="#articles">Articles<\/a>/);
  assert.match(tunnel, /aria-live="polite"/);
  assert.doesNotMatch(tunnel, /\sid="/, "the panel's copy adds no ids");
});

test("CSS: no tunnel without work-live; with it, one line per work and no pull-to-refresh", () => {
  assert.match(workCss, /\.work-tunnel \{[^}]*display: none;/);
  assert.match(workCss, /\.work-live \.work-tunnel \{[^}]*height: calc\(100svh - var\(--header-height\)\);/);
  assert.match(workCss, /\.work-live #all-work :is\(\.work-line, \.work-notes, \.work-poster, \.work-links li \+ li\) \{\s*display: none;/);
  assert.match(workCss, /html\.work-live \{[^}]*overscroll-behavior-y: none;/);
  assert.match(workCss, /@media \(pointer: coarse\) \{\s*html\.work-live \{\s*overscroll-behavior-y: none;\s*\}\s*\}/, "touch only: in Safari a mouse wheel scrolls nothing under it");
  assert.match(workCss, /\.work-live \.count-ask \{/);
  assert.match(workCss, /\.work-hash :is\(\.work-entry, \.work-count span\) \{\s*visibility: hidden;/, "a shared link shows no work until work.js picks it");
  assert.match(workCss, /\.work-live \.work-tunnel \{[^}]*container-type: size;/);
  assert.match(workCss, /@container \(min-aspect-ratio: 11\/10\)/, "landscape is the tunnel's own shape");
});

test("a settle leaves a link to another section (/catalog/#articles) its hash until the page has loaded", () => {
  const settle = js.slice(js.indexOf("function onSettle"), js.indexOf("function setCurrent"));
  assert.match(settle, /slugAt\(location\.hash\) < 0 && document\.readyState !== "complete"/);
  assert.match(settle, /if \(location\.hash !== hash && !elsewhere\)/);
});

test("work.js starts guarded, stops into the list, and survives a lost context", () => {
  assert.match(js, /classList\.contains\("work-live"\)[^\n]*start\(\)\.catch\(stop\)/, "nothing runs without the tunnel");
  assert.match(js, /function stop[\s\S]*?workOff\(\);/, "stop() hands back the list");
  assert.match(js, /failIfMajorPerformanceCaveat: true/);
  assert.match(js, /webglcontextlost/);
  assert.match(js, /webglcontextrestored/);
  assert.match(js, /renderer\.compile\(/);
  assert.doesNotMatch(js, /precision (?:high|medium|low)p/, "three.js picks the precision");
  assert.doesNotMatch(js, /powerPreference/);
  assert.ok(js.includes('Math.min(devicePixelRatio, matchMedia("(pointer: fine)").matches ? 2 : 1.5)'));
});

test("recordings start in work.js, muted and inline, and never with reduced motion", () => {
  assert.match(js, /prefers-reduced-motion: reduce[\s\S]*\.play\(\)/);
  assert.match(js, /muted = true/);
  assert.match(js, /playsInline = true/);
  assert.match(js, /aria-disabled/);
});

test("the tunnel leaves page pans and pinch zoom to the browser", () => {
  assert.match(workCss, /\.work-live \.work-tunnel \{[^}]*touch-action: pan-y pinch-zoom;/);
});

test("the beacon counts page loads only, not moves in the tunnel", () => {
  assert.ok(read("count.js").includes("JSON.stringify({ token: TOKEN, spa: false })"));
  assert.doesNotMatch(js, /scrollRestoration/);
  assert.doesNotMatch(js, /decodeURIComponent|querySelector\(location\.hash/);
});
