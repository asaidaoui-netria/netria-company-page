# Netria Company Page

Custom software and workflow automation, presented through a lightweight static homepage for Netria, plus articles built with [Eleventy](https://www.11ty.dev/).

## Positioning

Netria helps teams turn product ideas and operational friction into dependable software. The homepage presents two equal capability paths:

- build a custom digital product;
- improve an operation through automation and connected systems.

The authored content is English-only and uses semantic HTML so browser-native translation remains available.

## Design

The **Quiet Signal** identity combines:

- a near-black canvas;
- signal-green highlights;
- the Netria pixel moth;
- self-hosted type (Fusion Pixel bitmap headings, Space Grotesk text, JetBrains Mono labels), so no page calls Google;
- CRT scanlines, dithered textures, pixel-cut corners, and hard offset shadows;
- restrained grids, particles, and squared orbital geometry;
- moth pixels that follow the visitor down the page (plain WebGL2): the hero moth's LED pixels scatter as you scroll, draw an app window and a node diagram behind the two frosted capability cards, pour into the four process dividers and rebuild the moth at the contact. The cursor pushes them aside. They run only with WebGL2 and motion allowed; otherwise the static page stays;
- a live WebGPU oscilloscope trace via [shaders](https://github.com/shader-effects-inc/shaders) that spikes when you reach for the email link. It loads lazily and only with WebGPU, a fine pointer and motion allowed;
- an ordinary scrolling page, so section links, the keyboard and reduced motion behave as browsers expect.

## Contact

Visitors contact Netria directly at [hello@netria.dev](mailto:hello@netria.dev). Every homepage email link opens with three short prompts (what, when, budget), and a Copy address button helps visitors whose browser opens no mail app. Every article ends with the same enquiry box, whose email subject names the article, so enquiries show which post brought them in.

The contact card at `/card/` lists every way to reach the founder, with a **Save contact** button for the vCard (`assets/abderrahman-said-alaoui.vcf`, vCard 3.0 with CRLF lines) and a **Share** button: the card breaks into LED pixels that fly into a full-screen QR code of its address, with the moth in the middle, for another phone to scan (`card.js`; a 2D fade without WebGL2 or with reduced motion). The QR data in `card.js` and the print file `assets/card-qr.svg` are pinned by hash in the tests: scan any new code before updating its hash. Printed QR codes and NFC tags hold `https://www.netria.dev/card/`, so the card's details can change freely but the address must never move. Change a link on the page and in the vCard together: the tests check they agree.

## Writing Articles

Articles are Markdown files in `articles/`, published at `/articles/<slug>/`:

1. Copy `articles/2026-10-06-article-template.md` to `articles/YYYY-MM-DD-short-slug.md`. The date is the publish date; the rest of the name becomes the address.
2. Set `title` and `description` (the description is the summary shown in the Catalog, search results and link previews).
3. Write, preview with `npm start`, then remove `draft: true` and push to `main`.

Posts marked `draft: true` show in `npm start` but are never published. Optional front matter: `author:` with `name`, `role` and `url` adds a byline and names that person in the structured data (set `url: https://www.netria.dev/#founder` to link the byline to the founder block on the homepage) (without it, articles are credited to Netria); `updated: YYYY-MM-DD` shows an Updated date and sets the modified date for search engines and the sitemap; `image:` and `imageAlt:` set a dedicated 1200x630 PNG share image (otherwise the site-wide one is used). Markdown can include plain HTML (keep it free of blank lines). Each `##` section gets an id from its title and a "#" link beside it that copies the section's address, so keep section titles unique within an article. The decision-models article's interactive model explorer is built from `articles/2026-10-08-decision-models.11tydata.json`, with logos in `assets/logos/`: edit that file, including its `asOf` date, as models change. The Catalog's article list, feed (`/articles/feed.xml`), sitemap and search and share metadata update automatically.

## Project Structure

```text
.
├── .github/workflows/       # Build and deploy to GitHub Pages
├── _includes/               # Page templates
├── articles/                # Markdown articles and their feed
├── assets/                  # Logos, favicons, fonts, and social artwork
├── docs/superpowers/        # Approved design and implementation plan (not published)
├── tests/                   # Node contract tests (not published)
├── sterope/                 # Sterope, the Lightning Network map, as built by tools/build-sterope.mjs (don't edit by hand)
├── tools/                   # build-sterope.mjs rebuilds sterope/ from the prototype; refresh-sterope.mjs, save-sterope-fallback.mjs and rgs/ refresh its data (not published)
├── CNAME                    # Custom-domain configuration
├── eleventy.config.js       # What gets built and published
├── index.html               # Semantic page content and metadata
├── robots.txt               # Points crawlers at the sitemap
├── card.njk                 # Contact card (/card/), where printed QR codes (assets/card-qr.svg) and NFC tags lead; its vCard is assets/abderrahman-said-alaoui.vcf
├── legal.njk                # Legal notice and privacy page (/legal/)
├── work.njk                 # Catalog page (/catalog/): the works one at a time down an LED tunnel, then an index of them all, then the articles; entries in work.11tydata.json, recordings in assets/*-demo.mp4 (re-record one when its work's look changes)
├── moved.njk                # /work/ and /articles/, now forwarding to the Catalog (a link to /work/#xift keeps its work)
├── llms.njk                 # Generates llms.txt, a site summary for AI answer engines
├── sitemap.njk              # Generates sitemap.xml
├── script.js                # Mobile navigation and copy buttons
├── card.js                  # Contact card's Share button: the card's pixels fly into its QR code (WebGL2, 2D fallback)
├── work.js                  # Catalog page: the three.js tunnel, its panel, gestures and links; without it the page is the plain list
├── count.js                 # Visit counter: Cloudflare Web Analytics, asks first in the EU/EEA
├── pixels.js                # Moth pixels that follow the scroll (progressive)
├── signal.js                # Live WebGPU oscilloscope traces (progressive)
└── styles.css               # Quiet Signal visual system
```

## Local Development

From the project root:

```bash
npm install
npm start
```

Open `http://localhost:8080`. Pages reload as you edit, and drafts are visible. `npm run build` writes the published site to `_site/`.

## Validation

Run all contract tests (`npm test` runs the same command; the articles tests run a real build; Sterope's refresh tests need `python3`):

```bash
node --test tests/*.test.mjs
```

Check JavaScript syntax and whitespace:

```bash
node --check script.js
node --check signal.js
node --check count.js
node --check work.js
git diff --check
```

The pages should also be checked at 320px, 768px, 1024px, and 1440px widths, with keyboard navigation and reduced motion enabled.

## Deployment

**Sterope's data refreshes twice a day.** The deploy also runs on a schedule, every day at 07:30 and 19:30 UTC, two runs because GitHub may drop one. Before the tests, `tools/refresh-sterope.mjs` fetches LDK's latest Rapid Gossip Sync snapshot. It decodes the snapshot (`tools/rgs/rgs_dump.py`, stdlib Python, so the refresh and the tests need `python3`) and lays it out (`tools/rgs/prep.mjs`), which replaces `sterope/data.json` in the build only; nothing is committed to `main`.
- **What it refuses:** a snapshot that isn't a full v2 mainnet one (a delta, a channel without a capacity, bytes past its last update); then (`tools/rgs/refuse.mjs`) a layout whose fields, array lengths or kinds of value differ from the committed data's, a snapshot over two days old or dated ahead, or a map drawing under half the committed nodes or channels, or showing under half or over double its liquidity. The committed `sterope/data.json` on `main` stays the human-reviewed baseline so gradual upstream degradation cannot drift these floors.
- **Rolling fallback (`sterope-fallback`).** After a live refresh on `main` passes tests and publishes, a separate `save-fallback` job (the only job with `contents: write`) runs `tools/save-sterope-fallback.mjs` to force-push a single-commit orphan branch `sterope-fallback` holding only `data.json`, replacing the previous snapshot in place with zero history bloat on `main` (skipped when the snapshot timestamp hasn't advanced).
- **On any failure**, a crash included, `refresh-sterope.mjs` tries `FALLBACK_URL` (`sterope-fallback/data.json`), treating it as untrusted input (16 MB cap, JSON parse, and `refuse.mjs` shape, future-clock and plausibility checks against the committed baseline, while allowing it to be older than 48 h if RGS has been down) and using it only if it is newer than the committed file; otherwise the committed `sterope/data.json` stays. Either way the site still deploys with a warning, and the run then fails after publishing so GitHub emails a failure notice (for a scheduled run, to whoever last edited its cron line). To try again, use **Run workflow** in the Actions tab, not **Re-run**: a re-run deploys that run's commit, which may be older than `main`.
- **Node names.** They come from `tools/rgs/top-names.json`, fetched by hand from mempool.space; refreshing them stays manual.
- **Hub positions.** They can change from day to day, because hubs are seated by group size.
- **The schedule can stop.** GitHub disables scheduled workflows in a public repository after 60 days with no activity; force-pushing `sterope-fallback` resets that clock as long as refreshes succeed, and if they fail for 60 days straight with no other commits, re-enable the workflow in the Actions tab.
- **One layout code.** The refresh lays the data out with `tools/rgs/prep.mjs` and `orbits.mjs`, copies of the prototype's; `tools/build-sterope.mjs` refuses to build while the prototype's copies differ, so a layout change made there isn't undone by the next deploy. Copy them over with the rebuild.
- **Running it locally**, on a copy so nothing fresh gets committed: `cp sterope/data.json /tmp/sterope-data.json && node tools/refresh-sterope.mjs /tmp/sterope-data.json`.

Every push to `main` runs `.github/workflows/deploy.yml`: it installs dependencies, refreshes Sterope's data, runs the tests, builds with Eleventy, and publishes `_site/` to GitHub Pages. Only the files listed in `eleventy.config.js` (the homepage files and `sterope/`) and the rendered pages are published; a failing test stops the deploy. Built pages load `styles.css` and the scripts with a content hash (`?v=…`), so a deploy never pairs new HTML with a stylesheet a browser cached from the previous one. The repository's Pages source must be set to **GitHub Actions**, and the custom domain `www.netria.dev` is configured in the Pages settings.
