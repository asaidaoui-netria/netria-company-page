// Builds the repo's sterope/ from the Sterope prototype: node tools/build-sterope.mjs <rivers.html> <data.json>
// Strips the prototype's test hooks, gives it a page shell of its own (doctype, lang, viewport with viewport-fit=cover),
// share tags and a CSP, and points
// three.js and Chakra Petch at the copies in assets/vendor and assets/fonts, so the page loads from www.netria.dev alone.
// No visit counter: the owner left Sterope uncounted (D2), and /legal/ says so.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [src, data] = process.argv.slice(2);
// The daily refresh (tools/refresh-sterope.mjs) lays the data out again with tools/rgs's copies of the prototype's
// layout code, so a change to the prototype's copies that isn't carried over would be undone by the next deploy.
for (const f of ["prep.mjs", "orbits.mjs"]) {
    const theirs = join(dirname(src), f);
    if (!readFileSync(theirs).equals(readFileSync(join(import.meta.dirname, "rgs", f)))) {
        throw new Error(`${f} differs from tools/rgs/${f}: copy ${theirs} over, or the daily refresh undoes it`);
    }
}
let s = readFileSync(src, "utf8");
const once = (from, to) => {
    const n = s.split(from).length - 1;
    if (n !== 1) throw new Error(`expected one ${from}, found ${n}`);
    s = s.replace(from, to);
};
const onceRe = (re, to = "") => {
    const n = (s.match(new RegExp(re, "g")) ?? []).length;
    if (n !== 1) throw new Error(`expected one ${re}, found ${n}`);
    s = s.replace(re, to);
};

// The prototype's own head lines; the shell below replaces them.
once('<meta charset="utf-8">\n<title>Sterope Prototype</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n', "");
once('<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;600;700&display=swap">\n', "");
onceRe(/\n    window\.__l1 = .*/);
onceRe(/\n    window\.__agentTools = .*/);

// Same files as the prototype's jsDelivr URLs; their integrity attributes stay.
const CDN = "https://cdn.jsdelivr.net/npm/three@0.147.0/";
once(`src="${CDN}build/three.min.js"`, 'src="/assets/vendor/three@0.147.0/three.min.js"');
once(`src="${CDN}examples/js/controls/OrbitControls.js"`, 'src="/assets/vendor/three@0.147.0/OrbitControls.js"');
// The load-error line no longer names jsDelivr: the owner's words (D4).
once("Couldn't load three.js from cdn.jsdelivr.net. Check the connection and reload.", "Couldn't load three.js. Check the connection and reload.");

// Google's latin subset of Chakra Petch; the page's other characters (arrows, emoji) are in none of its subsets.
const LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const fonts = "<style>\n" + [400, 600, 700].map((w) => `@font-face { font-family: "Chakra Petch"; font-style: normal; font-weight: ${w}; font-display: swap; src: url(/assets/fonts/chakra-petch-${w}-latin.woff2) format("woff2"); unicode-range: ${LATIN}; }`).join("\n") + "\n</style>\n";

// The CSP hashes one inline script; a second one would be blocked in the browser with no error here.
const inlines = [...s.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (inlines.length !== 1) throw new Error(`expected one inline <script>, found ${inlines.length}`);
const inline = inlines[0][1];
const hash = createHash("sha256").update(inline).digest("base64");
const csp = [
    "default-src 'none'",
    `script-src 'self' 'sha256-${hash}'`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
].join("; ");

const URL = "https://www.netria.dev/sterope/";
const TITLE = "Sterope";
// The owner's share words and image (D3). The image shows ACINQ selected, its reach grown out to three hops, seen tilted
// (scratch/rgs-dump/harness/share-acinq.mjs).
const DESCRIPTION = "A 3D map of the public Lightning Network, refreshed daily: the largest nodes, their channels, and the cheapest route between any two.";
const IMAGE = "https://www.netria.dev/assets/og-sterope.png";
const IMAGE_ALT = "ACINQ's Lightning node low on a dark field, its channels rising from it as rivers of light to the nodes it reaches within three hops.";
// For agents: the data and its description, and what the page and the data are (schema.org; no licence yet, the owner's call).
const ORG = { "@type": "Organization", "@id": "https://www.netria.dev/#organization", name: "Netria", url: "https://www.netria.dev/" };
const LD = JSON.stringify({ "@context": "https://schema.org", "@graph": [
    { "@type": "WebApplication", "@id": `${URL}#app`, name: TITLE, url: URL, description: DESCRIPTION, applicationCategory: "Visualization",
        operatingSystem: "Any", browserRequirements: "Requires WebGL", isAccessibleForFree: true, creator: ORG, about: { "@id": `${URL}#data` } },
    { "@type": "Dataset", "@id": `${URL}#data`, name: "Lightning Network gossip snapshot (Sterope)", url: URL, isAccessibleForFree: true, creator: ORG,
        description: "The public Lightning Network as its nodes announce it, from LDK's Rapid Gossip Sync: every node with its channels, capacity, fees and addresses, and every channel's capacity and fee policy in both directions. One snapshot, refreshed daily; no balances or payments.",
        keywords: ["Lightning Network", "Bitcoin", "payment channels", "gossip", "network graph"],
        isBasedOn: "https://rapidsync.lightningdevkit.org/snapshot/v2/0",
        distribution: { "@type": "DataDownload", contentUrl: `${URL}data.json`, encodingFormat: "application/json" },
        subjectOf: { "@type": "TechArticle", name: "Sterope's data: what each field means", url: `${URL}data.md`, encodingFormat: "text/markdown" } },
] });
const head = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${TITLE}</title>
<meta name="description" content="${DESCRIPTION}">
<meta name="theme-color" content="#000000">
<link rel="canonical" href="${URL}">
<link rel="icon" type="image/x-icon" href="/assets/favicon.ico">
<link rel="alternate" type="text/markdown" href="/sterope/data.md">
<link rel="alternate" type="application/json" href="/sterope/data.json">
<script type="application/ld+json">${LD}</script>
<meta property="og:type" content="website">
<meta property="og:url" content="${URL}">
<meta property="og:title" content="${TITLE}">
<meta property="og:description" content="${DESCRIPTION}">
<meta property="og:image" content="${IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${IMAGE_ALT}">
<meta property="og:site_name" content="Netria">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${TITLE}">
<meta name="twitter:description" content="${DESCRIPTION}">
<meta name="twitter:image" content="${IMAGE}">
<meta name="twitter:image:alt" content="${IMAGE_ALT}">
${fonts}`;
const out = join(import.meta.dirname, "..", "sterope"); // the repo's, wherever the build is run from
mkdirSync(out, { recursive: true });
// The prototype is an artifact body with no <head>/<body> of its own; close the head explicitly, as the other pages do,
// for link-preview crawlers that look for </head>.
once('\n<canvas id="gl"', '</head>\n<body>\n<canvas id="gl"');
writeFileSync(join(out, "index.html"), head + s + "</body>\n</html>\n");
copyFileSync(data, join(out, "data.json"));
console.log(`sterope/index.html, script sha256-${hash}`);
