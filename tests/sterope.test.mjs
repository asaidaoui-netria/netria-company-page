import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Eleventy from "@11ty/eleventy";
import { STATIC } from "../eleventy.config.js";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");
const tracked = new Set(execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n"));
const page = read("sterope/index.html");

// One real production build, so the CSP test sees the page after eleventy.after's rewrite.
const out = mkdtempSync(join(tmpdir(), "netria-site-"));
process.chdir(root);
await new Eleventy(".", out, { quietMode: true, configPath: "eleventy.config.js" }).write();

test("vendored three.js is the exact 0.147.0 build the page's SRI names", () => {
  const sri = (p) => "sha384-" + createHash("sha384").update(readFileSync(join(root, p))).digest("base64");
  assert.equal(sri("assets/vendor/three@0.147.0/three.min.js"), "sha384-vV17nr/rMaJqmeZkFUzXLpHdQ+ME5QHKdydaqqN+3Ga39RJlNrTatJxHwGV4ml2C");
  assert.equal(sri("assets/vendor/three@0.147.0/OrbitControls.js"), "sha384-I0DMsfimAPIqWT8lF+oA997gRgdUi3jhidoTq3fN0zmn35smXZukD01FLnsPRU9i");
  assert.match(read("assets/vendor/three@0.147.0/LICENSE"), /The MIT License/);
});

test("Chakra Petch is self-hosted with its licence", () => {
  for (const w of [400, 600, 700]) {
    assert.equal(readFileSync(join(root, `assets/fonts/chakra-petch-${w}-latin.woff2`)).subarray(0, 4).toString(), "wOF2", `${w}`);
  }
  assert.match(read("assets/fonts/OFL-chakra-petch.txt"), /SIL OPEN FONT LICENSE/);
});

test("Sterope loads nothing from another host", () => {
  // canonical and og:url; the node card's outbound links (rel="noopener noreferrer") are links, not loads
  for (const [, url] of page.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)) assert.match(url, /^https:\/\/(www\.netria\.dev|mempool\.space|amboss\.space)\//, url);
  for (const [, url] of page.matchAll(/src="(https?:\/\/[^"]+)"/g)) assert.fail(`loads ${url}`);
  assert.doesNotMatch(page, /url\(["']?https?:|@import/);
  assert.doesNotMatch(page, /jsdelivr|googleapis|gstatic/i); // not even in the load-error text (D4)
});

test("every local file the page references is tracked and published", () => {
  const refs = [...page.matchAll(/(?:src|href)="(\/[^"?#]+)/g), ...page.matchAll(/url\((\/assets\/[^)]+)\)/g)].map((m) => m[1].slice(1));
  assert.ok(refs.length >= 6, refs.join(" ")); // favicon, two three.js files, three fonts
  for (const ref of refs) {
    assert.ok(tracked.has(ref), `${ref} does not match a tracked file's exact name`);
    assert.ok(existsSync(join(out, ref)), `${ref} is missing from the build`);
  }
});

test("the CSP hash matches the inline script, as served", () => {
  const served = readFileSync(join(out, "sterope/index.html"), "utf8");
  const inlines = [...served.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(inlines.length, 1, "the CSP hashes one inline script");
  const inline = inlines[0][1];
  const csp = served.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(csp.includes(`'sha256-${createHash("sha256").update(inline).digest("base64")}'`));
  assert.doesNotMatch(csp, /jsdelivr|googleapis|gstatic/);
});

test("Sterope has the shell, no test hooks, and its data", () => {
  assert.match(page, /^<!doctype html>\n<html lang="en">/);
  assert.match(page, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.doesNotMatch(page, /window\.__l1|window\.__agentTools|Sterope Prototype|claude:viewport/);
  assert.ok(JSON.parse(read("sterope/data.json")).ids.length >= 1000); // under tools/rgs/refuse.mjs's floor (half the committed map), so the daily data never fails it
  assert.ok(STATIC.includes("sterope"));
});

test("the built site publishes Sterope and lists it", () => {
  assert.ok(existsSync(join(out, "sterope/index.html")) && existsSync(join(out, "sterope/data.json")));
  assert.match(readFileSync(join(out, "sterope/index.html"), "utf8"), /src="\/count\.js\?v=[0-9a-f]{10}"|^(?![\s\S]*count\.js)/); // versioned, or absent per D2
  assert.ok(readFileSync(join(out, "sitemap.xml"), "utf8").includes("https://www.netria.dev/sterope/"));
  assert.match(readFileSync(join(out, "llms.txt"), "utf8"), /\[Sterope\]\(https:\/\/www\.netria\.dev\/sterope\/\)/);
  const legal = readFileSync(join(out, "legal/index.html"), "utf8");
  for (const fact of ["Sterope", "mempool.space", "amboss.space", "Rapid Gossip Sync"]) assert.ok(legal.includes(fact), fact);
});

test("Sterope is not counted (D2)", () => {
  assert.doesNotMatch(page, /count\.js|cloudflareinsights/);
});

test("Sterope's share tags point at a tracked 1200x630 PNG", () => {
  const img = page.match(/<meta property="og:image" content="https:\/\/www\.netria\.dev(\/[^"]+)"/)[1];
  assert.ok(tracked.has(img.slice(1)));
  const png = readFileSync(join(root, img));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  for (const tag of ['property="og:image:alt"', 'name="twitter:card" content="summary_large_image"', 'name="twitter:title"', 'name="twitter:description"', 'name="twitter:image"', 'property="og:image:width" content="1200"']) assert.ok(page.includes(tag), tag);
  // the share tags sit in an explicit <head>, closed before the page's body, like the other pages
  const [h, b] = [page.indexOf("</head>\n<body>"), page.indexOf('<canvas id="gl"')];
  assert.ok(h > page.indexOf('name="twitter:image:alt"') && h < b, "</head><body> before the canvas, after the share tags");
  assert.ok(page.endsWith("</body>\n</html>\n"));
  assert.doesNotMatch(page, /PLACEHOLDER/);
});

test("the build refuses a prototype whose layout code differs from the daily refresh's", () => {
  const proto = mkdtempSync(join(tmpdir(), "sterope-proto-"));
  copyFileSync(join(root, "tools/rgs/orbits.mjs"), join(proto, "orbits.mjs"));
  writeFileSync(join(proto, "prep.mjs"), "// tuned\n");
  const run = spawnSync(process.execPath, [join(root, "tools/build-sterope.mjs"), join(proto, "rivers.html"), join(proto, "data.json")], { encoding: "utf8" });
  rmSync(proto, { recursive: true, force: true });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /prep\.mjs differs from tools\/rgs\/prep\.mjs/);
});

test("data.md describes every field of data.json, is published as it is, and llms.txt links it", () => {
  const doc = read("sterope/data.md"), data = JSON.parse(read("sterope/data.json"));
  for (const k of [...Object.keys(data), ...Object.keys(data.meta), ...Object.keys(data.ch)]) assert.ok(doc.includes("`" + k + "`"), `data.md doesn't name ${k}`);
  assert.equal(readFileSync(join(out, "sterope/data.md"), "utf8"), doc);
  assert.ok(!existsSync(join(out, "sterope/data/index.html")), "Eleventy rendered data.md as a page");
  assert.match(readFileSync(join(out, "llms.txt"), "utf8"), /\]\(https:\/\/www\.netria\.dev\/sterope\/data\.md\)/);
});
