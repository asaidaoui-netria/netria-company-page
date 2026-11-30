// The contact card (/card/): printed QR codes and NFC tags lead there, and its vCard must say what the page says.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STATIC, VERSIONED } from "../eleventy.config.js";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");
const page = read("card.njk"), vcf = read("assets/abderrahman-said-alaoui.vcf");
const card = vcf.replace(/\r\n /g, ""); // unfolded

test("the address on printed QR codes and NFC tags still serves the card", () => {
  assert.match(page, /^permalink: \/card\/$/m);
  assert.match(read("assets/card-qr.svg"), /<title>https:\/\/www\.netria\.dev\/card\/<\/title>/);
  // The title is only a label. A changed QR code must be scanned (it must read https://www.netria.dev/card/) before
  // this hash is updated to match it.
  assert.equal(createHash("sha256").update(read("assets/card-qr.svg")).digest("hex"), "b547db9a20969694b4adde778e1aeacdcd36c5eaf6e43488b28aa470aa8c2a25");
  assert.match(read("eleventy.config.js"), /url: "https:\/\/www\.netria\.dev"/);
});

test("the vCard is version 3.0 with CRLF lines folded at 75 octets", () => {
  assert.ok(vcf.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\n"));
  assert.ok(vcf.endsWith("\r\nEND:VCARD\r\n"));
  assert.doesNotMatch(vcf, /(^|[^\r])\n/);
  for (const line of vcf.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line.slice(0, 40));
  assert.match(card, /^PHOTO;ENCODING=b;TYPE=JPEG:\/9j\//m); // a JPEG
});

test("the page and the vCard name the same person, email and links", () => {
  assert.match(page, /<h1>Abderrahman <span>Said-Alaoui<\/span><\/h1>\s*<p class="card-role">Netria<\/p>/);
  assert.match(card, /^FN:Abderrahman Said-Alaoui\r$/m);
  assert.match(card, /^ORG:Netria\r$/m);
  assert.doesNotMatch(card, /^TITLE:/m);

  assert.match(read("eleventy.config.js"), /email: "hello@netria\.dev"/);
  assert.match(page, /<li><a href="mailto:\{\{ site\.email \}\}[?"]/);
  assert.deepEqual([...card.matchAll(/^EMAIL[^:]*:(.+)\r$/gm)].map((m) => m[1]), ["hello@netria.dev"]);

  const pageLinks = [...page.matchAll(/<li><a href="((?!mailto:)[^"]+)"/g)].map((m) => new URL(m[1], "https://www.netria.dev/").href);
  const cardLinks = [...card.matchAll(/^item\d+\.URL:(.+)\r$/gm)].map((m) => m[1]);
  assert.equal(pageLinks.length, 3);
  assert.deepEqual(pageLinks.toSorted(), cardLinks.toSorted());
});

test("Save contact links the published vCard without a download attribute", () => {
  assert.ok(STATIC.includes("assets"));
  const save = page.match(/<a [^>]*href="\/assets\/abderrahman-said-alaoui\.vcf"[^>]*>/)?.[0];
  assert.ok(save, "no Save contact link");
  assert.doesNotMatch(save, /\bdownload\b/);
});

test("the page has a Share button and no static QR", () => {
  assert.match(page, /<button class="card-share" type="button" aria-label="Share this card as a QR code">/);
  assert.doesNotMatch(page, /card-qr\.svg/, "the Share button shows the QR; assets/card-qr.svg is the print file");
  assert.match(page, /<script type="module" src="\/card\.js"><\/script>/);
  assert.ok(STATIC.includes("card.js") && VERSIONED.includes("card.js"));
});

test("nothing fixed on the page covers the QR: the visit-count ask hides while the stage shows", () => {
  const css = read("styles.css");
  // The ask (count.js) sits above the stage (z-index 1400 against 1200); over a small or landscape screen it hides a
  // finder pattern and the code stops scanning.
  assert.match(css, /body:has\(> \.qr-stage\) \.count-ask \{\s*visibility: hidden;\s*\}/);
});

test("the header and footer fade whenever the QR stage shows, on the 2D fallback too", () => {
  // The fallback stage stops above iPhone Safari's floating toolbar; a footer that didn't fade showed beneath it.
  assert.match(read("styles.css"), /body:has\(> \.qr-stage\) \.site-header,\s*body:has\(> \.qr-stage\) \.footer \{\s*opacity: 0;/);
});

test("on the card, the header's Contact button stays dark on green: the current-page colour skips it", () => {
  const css = read("styles.css");
  assert.match(css, /\.nav-menu a\[aria-current="page"\]:not\(\.nav-contact\) \{\s*color: var\(--color-text\);/);
  assert.doesNotMatch(css, /\.nav-menu a\[aria-current="page"\] \{/);
});

test("the card gives no job title: not on the page, in its description or the agents' copy, nor in the vCard", () => {
  // founder-photo and founder.webp are the shared photo's class and file name, not words on the card.
  assert.doesNotMatch(page.replace(/founder-photo|founder\.webp/g, ""), /founder/i);
  assert.doesNotMatch(read("agents/card.njk"), /founder/i);
  assert.doesNotMatch(card, /founder/i);
});
