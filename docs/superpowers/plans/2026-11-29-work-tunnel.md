# Work page tunnel: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Index layout of /work/ with a three.js LED tunnel that shows one work at a time, then a short index of every work and the usual footer.

**Architecture:** `work.njk` renders a full, plain list of works (the no-JS and no-WebGL page) and a tunnel section whose panel and meter are built at build time. Two inline lines switch the page into its tunnel state before first paint (`work-live` on `<html>`), and one undo function, `workOff()`, switches it back. `work.js` is one ES module, loaded after the vendored three.js, that draws the corridor, fills the panel from the list's entries, and handles gestures and links.

**Tech Stack:** Eleventy 3.1.7, Nunjucks, plain CSS in `styles.css`, the vendored three.js r147 global build, `node --test` contract tests, and Playwright 1.64 (from the npx cache, outside the repo) for browser checks.

**Spec:** `docs/superpowers/specs/2026-11-29-work-tunnel-design.md`, approved by the owner on 2026-11-29. Read it before each task: the plan argues from it and doesn't repeat it.

## Global Constraints

- No new npm packages. three.js is `assets/vendor/three@0.147.0/three.min.js` with `integrity="sha384-vV17nr/rMaJqmeZkFUzXLpHdQ+ME5QHKdydaqqN+3Ga39RJlNrTatJxHwGV4ml2C" crossorigin="anonymous"`, as at `sterope/index.html:391`.
- `work.js` stays in `STATIC` and `VERSIONED` (`eleventy.config.js:8, :12`), so the build rewrites its `src` to `/work.js?v=<10 hex>`.
- The header is fixed, with `--header-height` at 76px, or 68px at ≤900px (`styles.css:69, :835`). Pages pad their own top, so the tunnel starts at `margin-top: var(--header-height)`.
- Colours and fonts come from the `styles.css` tokens (`--color-bg`, `--color-surface`, `--color-text`, `--color-muted`, `--color-dim`, `--color-signal`, `--color-signal-dark`, `--color-border`, `--color-border-strong`, `--font-display`, `--font-pixel`). The prototype's `--signal` and similar map one to one.
- All Work page CSS lives between `/* Work page (/work/)` and `/* End of the Work page */` in `styles.css`. The tests slice on those two markers.
- Copy, exactly: heading `All works`; panel eyebrow `Work · 01 / 04` (two-digit, with the numbers in a `<span>`); buttons `Previous work` and `Next work` (aria-labels), `More` and `Less`; panel link `All works`; meter buttons `aria-label="Show <name>"`; live region text `Work 3 of 4: Xift`; gesture hint `Swipe up to fly forward` with a coarse pointer, `Scroll to fly forward` with a fine one.
- Device pixel ratio: `Math.min(devicePixelRatio, matchMedia("(pointer: fine)").matches ? 2 : 1.5)`, the line at `pixels.js:210`.
- Reduced motion (`matchMedia("(prefers-reduced-motion: reduce)")`, read live, never cached): jumps, no scrub, no momentum, no sway, no twinkle, no speed glow, no crossfade, no autoplay, and draws only on change.
- Recordings are 900×1350, 30 fps, under 3 MB, `muted` and `playsinline`.
- Commits go on branch `work-tunnel`, prefixed `Work page: `, with no `Co-Authored-By` or other trailers. Don't push.
- No change to any other page except `spa: false` in `count.js`.

## Review Focus

1. **Page partly scrolled with the tunnel half visible.** A wheel or swipe over the visible canvas must scroll the page, not fly the tunnel (the round-1 scroll trap). Check `partly-scrolled`, Task 5.
2. **Trackpad inertia reaching the last work.** The tail of one flick must not scroll the page into All works; the next gesture does. Check `wheel-inertia`, Task 5.
3. **Rotating a phone mid-visit.** The panel switches between sheet and column, the camera re-fits, and the current work stays. Check `rotate`, Task 3.
4. **Odd hashes** (`#%`, `#1`, `#%3Cscript%3E`, `#XIFT`, `#main`): no error thrown, the tunnel starts at the first work. Check `odd-hashes`, Task 6.
5. **The tab hidden, or the tunnel scrolled away, while a recording plays.** The video pauses, and resumes when the tunnel is back. Check `hidden-pauses`, Task 4.

## Files

| File | Responsibility |
| --- | --- |
| `work.11tydata.json` | Entries: gain `slug` and `cover`, lose `stage`; Xift gains `demo` (Task 7) |
| `work.njk` | The page: the inline lines, h1, tunnel section (panel, meter, hint, live region), All works list, scripts, JSON-LD (unchanged) |
| `work.js` | One ES module: lifecycle, scene, panel, recordings, gestures, links |
| `styles.css` (Work block) | Both page states, panel layouts, meter, compact list, count prompt override |
| `count.js` | `spa: false` in the beacon's config |
| `tests/work.test.mjs` | Rewritten contract tests |
| `README.md:47, :59, :63` | Describe the new page |
| `_includes/xift-hook.html` | Deleted |
| `assets/xift-demo.mp4`, `assets/xift-demo.jpg` | New (Task 7) |
| `~/Development/scratch/work-tunnel/check.mjs` | Browser checks, outside the repo |
| `~/Development/scratch/work-tunnel/xift-record.mjs` | The Xift recorder, outside the repo |

Before Task 1, commit the spec and this plan: `git add docs/superpowers && git commit -m "Work page: tunnel design and plan"`.

---

### Task 1: Data and the All works list, with the old page removed

**Files:**
- Modify: `work.11tydata.json`, `work.njk` (rewrite), `styles.css` (Work block, rewrite), `README.md:47, :59, :63`, `work.js` (emptied)
- Delete: `_includes/xift-hook.html`
- Test: `tests/work.test.mjs` (rewrite; keep the build header at lines 1-17 and the navigation test at lines 74-85)

**Interfaces:**
- Produces, used by every later task:
  - Entry fields: `slug` (`sterope`, `family-clinic`, `xift`, `decision-models`), and `cover` (Xift `feed` until Task 7, Decision models `writing`). Motifs: `app`, `site`, `feed`, `writing`, `flow`, `code`.
  - Macro `workText(e, inPanel)` in `work.njk`, which renders, in order:
    - `<p class="work-kind">{{ e.kind }} · {{ e.year }}</p>`;
    - the name: `<h3 class="work-name"><a href="#{{ e.slug }}">…</a></h3>` in the list, or `<h2 class="work-name">…</h2>` when `inPanel`;
    - `<p class="work-line">`;
    - `<ul class="work-links">` (one `<li><a href>` per link, primary first);
    - `<ul class="work-notes" aria-label="How {{ e.name }} was built">` when the entry has notes.
  - List markup:
    - `<section id="all-work">` holds `<h2>All works</h2>`, the intro paragraph, and `<ol class="work-index">`.
    - Each work is one `<li id="{{ e.slug }}" data-video="…" data-light data-cover="…">` (`data-video` only with a demo, `data-light` only when `demo.light`, `data-cover` only when `cover` is set). It holds `workText(e, false)`, then `<img class="work-poster" src="{{ e.demo.poster }}" alt="" width="900" height="1350" loading="lazy">` when the work has a demo.

- [ ] **Step 1: Write the failing tests**

Replace tests 1-5 of `tests/work.test.mjs`, keeping the build header and the navigation test. Add `const data = JSON.parse(read("work.11tydata.json"))`, then these slices and helpers:

```js
const MOTIFS = ["app", "site", "feed", "writing", "flow", "code"];
const text = (s) => s.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const listAt = page.indexOf('<section id="all-work"');
const list = page.slice(listAt, page.indexOf("</section>", listAt));
const css = read("styles.css");
const workCss = css.slice(css.indexOf("/* Work page (/work/)"), css.indexOf("/* End of the Work page */"));
```

Then write these tests:

```js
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
```

- [ ] **Step 2: Run the tests to make sure they fail**

Run: `npm test 2>&1 | grep -E "^(not ok|ok)|# (pass|fail)"`
Expected: the four new tests FAIL (no `slug`, no `#all-work`); every other test passes.

- [ ] **Step 3: Update the data**

In `work.11tydata.json`: add `slug` to each entry; add `"cover": "feed"` to Xift and `"cover": "writing"` to Decision models; delete every `stage` key. Keep the order and all other fields.

- [ ] **Step 4: Rewrite `work.njk` as the list only**

- Write the header comment, then `<h1>{{ title }}</h1>`, the `workText` macro, and the All works section as in Interfaces, with the intro paragraph (`{{ description }}`, class `work-intro`) after its heading.
- Keep the JSON-LD block (current lines 63-74) unchanged.
- Remove the stage macro, the pane and the `work.js` script tag. Task 2 adds the scripts back. Empty `work.js` but keep the file (`STATIC` and `VERSIONED` name it), so Task 2 doesn't run the old script against the new markup; Task 3 rewrites it.

- [ ] **Step 5: Replace the Work CSS block and the rest of the old page**

- Between the markers (current `styles.css:2480-2671`), replace the old rules with the full list's styles: the page's top padding as in the current `.work` rule, entries in one column, and `.work-name` in the pixel font. Give `#all-work, .work-index > li` `scroll-margin-top: var(--header-height)`. Keep the start marker's comment line, rewritten to describe the tunnel page.
- Delete `_includes/xift-hook.html`.
- Update the README:
  - the comment on `_includes/` (`:47`) becomes `# Page templates`;
  - the comment on `work.njk` (`:59`) becomes `# Work page (/work/): the works one at a time down an LED tunnel, then an index of them all; entries in work.11tydata.json, recordings in assets/*-demo.mp4 (re-record one when its work's look changes)`;
  - the comment on `work.js` (`:63`) becomes `# Work page: the three.js tunnel, its panel, gestures and links; without it the page is the plain list`.

- [ ] **Step 6: Run the tests to make sure they pass**

Run: `npm test 2>&1 | grep -E "^# (pass|fail)"`
Expected: `# fail 0`. If `tests/readme.test.mjs` or `tests/agents.test.mjs` fail, fix the wording or markup they pin, never the test.

- [ ] **Step 7: Commit**

```bash
git add -A work.11tydata.json work.njk work.js styles.css README.md tests/work.test.mjs _includes/xift-hook.html
git commit -m "Work page: an index of every work, with slugs and covers, in place of the pinned preview"
```

---

### Task 2: The two page states, the tunnel's markup, and the browser-check harness

**Files:**
- Modify: `work.njk`, `styles.css` (Work block)
- Create: `~/Development/scratch/work-tunnel/check.mjs`
- Test: `tests/work.test.mjs`

**Interfaces:**
- Consumes: Task 1's list markup and `workText`.
- Produces:
  - Global `workOff()`, defined in the first inline script. It removes `work-live` and `work-hash` from `<html>`, sets `li.id = li.dataset.slug` for every `.work-index > li[data-slug]` (none have one when the ids never moved), and, if `location.hash === "#" + slug` for one of them, calls `scrollIntoView()` on it.
  - The `work-live` class, plus `work-hash` (set with `work-live` when `location.hash.length > 1`; Task 6 removes it).
  - Tunnel markup, built at build time with entry 0:

    ```
    section.work-tunnel[aria-label="Works, one at a time"]
      canvas[aria-hidden="true"]
      div.work-panel[tabindex="-1"]
        div.work-panel-top
          p.work-count  "Work · <span>01 / 04</span>"
          div.work-steps
            button.work-prev[aria-label="Previous work"][aria-disabled="true"]
            button.work-next[aria-label="Next work"]
        div.work-entry  = workText(entries[0], true)
        button.work-more[aria-expanded="false"]  "More"
        a.work-all[href="#all-work"]  "All works"
      div.work-meter[role="group"][aria-label="Works"]
        one button[type="button"][aria-label="Show <name>"] per work; the first has aria-current="true"
      p.work-hint  (both hint texts in spans, shown by pointer media query)
      p.work-say[aria-live="polite"]  (visually hidden, empty)
    ```
  - Check harness: `node ~/Development/scratch/work-tunnel/check.mjs <chromium|webkit> [name,...]`. It builds the worktree's site with Eleventy into a temp dir, serves it on `127.0.0.1:8796` with `node:http`, runs the named checks (all if none are named), and prints `PASS <name>` or `FAIL <name>: <message>`. It exits 1 on any failure. Chromium is system Chrome (`channel: "chrome"`), so H.264 plays. Headless Chrome can fall back to its software renderer, which `failIfMajorPerformanceCaveat` refuses, and the page would quietly show the list: launch with the GPU on (`args: ["--use-angle=metal"]`, or headed if that isn't enough).
  - Harness helpers that later tasks use:
    - `open(path, { slowThree?: ms, blockThree?: bool, noWebGL2?: bool, reduce?: bool, viewport?: {width, height}, touch?: bool })` returns a page and collects `pageerror`s, which fail the check. It routes `**/beacon.min.js` to abort unless a check opts in.
    - `count(page)` returns the 0-based index read from `.work-count span`.
    - `lit(page)` returns the number of canvas pixels with green > 80, from a canvas screenshot decoded in the page.
    - `scrollY(page)`.
    - `wheel(page, deltas, gapMs)`.
    - `swipe(page, x, y0, y1, ms)`, using CDP `Input.dispatchTouchEvent`, Chromium only.

- [ ] **Step 1: Write the failing tests**

Add to `tests/work.test.mjs`:

```js
const tunnelAt = page.indexOf('<section class="work-tunnel"');
const tunnel = page.slice(tunnelAt, listAt);

test("the page picks its state before first paint, and one function hands back the list", () => {
  const first = page.match(/<main id="main">\s*<script>([\s\S]*?)<\/script>/)[1];
  assert.match(first, /WebGL2RenderingContext/);
  assert.match(first, /classList\.add\("work-live"\)/);
  assert.match(first, /function workOff\(\)/);
  assert.ok(tunnelAt > 0 && page.indexOf("<h1>Work</h1>") < tunnelAt && tunnelAt < listAt);
  assert.match(list, /<\/ol>\s*<script>[^<]*dataset\.slug[^<]*<\/script>/, "ids move right after the list");
  assert.match(page, /<script src="\/assets\/vendor\/three@0\.147\.0\/three\.min\.js" integrity="sha384-vV17nr\/rMaJqmeZkFUzXLpHdQ\+ME5QHKdydaqqN\+3Ga39RJlNrTatJxHwGV4ml2C" crossorigin="anonymous" defer onerror="workOff\(\)"><\/script>\s*<script src="\/work\.js\?v=[0-9a-f]{10}" type="module" onerror="workOff\(\)"><\/script>/);
  assert.doesNotMatch(page, /<script[^>]+src="https?:/, "no external scripts");
});

test("the tunnel's panel and meter are built with the first work", () => {
  assert.match(tunnel, /<canvas aria-hidden="true"><\/canvas>/);
  assert.match(tunnel, /<p class="work-count">Work · <span>01 \/ 04<\/span><\/p>/);
  assert.ok(text(tunnel).includes(`<h2 class="work-name">${entries[0].name}</h2>`));
  assert.equal(tunnel.split('aria-label="Show ').length - 1, entries.length);
  assert.match(tunnel, /<a class="work-all" href="#all-work">All works<\/a>/);
  assert.match(tunnel, /aria-live="polite"/);
  assert.doesNotMatch(tunnel, /\sid="/, "the panel's copy adds no ids");
});

test("CSS: no tunnel without work-live; with it, one line per work and no pull-to-refresh", () => {
  assert.match(workCss, /\.work-tunnel \{[^}]*display: none;/);
  assert.match(workCss, /\.work-live \.work-tunnel \{[^}]*height: calc\(100svh - var\(--header-height\)\);/);
  assert.match(workCss, /\.work-live #all-work :is\(\.work-line, \.work-notes, \.work-poster, \.work-links li \+ li\) \{\s*display: none;/);
  assert.match(workCss, /html\.work-live \{[^}]*overscroll-behavior-y: none;/);
  assert.match(workCss, /\.work-live \.count-ask \{/);
  assert.match(workCss, /\.work-live \.work-tunnel \{[^}]*container-type: size;/);
  assert.match(workCss, /@container \(min-aspect-ratio: 11\/10\)/, "landscape is the tunnel's own shape");
});
```

Create `check.mjs` with the harness and these checks:
- `fallback-no-three` (`blockThree`): `<html>` lacks `work-live`; `.work-tunnel` has `display: none`; every `.work-line` is visible; the list items' ids are exactly the four slugs, in order.
- `fallback-hash` (`blockThree`, path `/work/#xift`): `scrollY > 0`, and `#xift`'s top is within 2px of the header's height.
- `no-webgl2` (`noWebGL2`): the same as `fallback-no-three`, and no request for a `-demo.mp4`.
- `count-prompt`: with `timezoneId: "Europe/Paris"` and empty storage (so `count.js` asks), at 390×844, 844×390 and 1440×900, `.count-ask`'s rect overlaps neither `.work-meter` nor any button or link in `.work-panel`, and its computed `z-index` is below `.site-header`'s. The owner's time zone never shows the prompt, so this check is the only one that sees it.
- `compact` (three.js loads): `<html>` has `work-live`; the tunnel's height equals `innerHeight` minus the header; `.work-line` inside `#all-work` is hidden; the h1 is visually hidden (its bounding box is 1×1).

- [ ] **Step 2: Run them to make sure they fail**

Run: `npm test 2>&1 | grep -E "^# fail"` and `node ~/Development/scratch/work-tunnel/check.mjs chromium fallback-no-three,fallback-hash,no-webgl2,compact,count-prompt`
Expected: the three new contract tests FAIL, and the five checks FAIL.

- [ ] **Step 3: Write the markup and the two inline scripts in `work.njk`**

- The first thing in the content is the inline script, then the h1, then the tunnel as in Interfaces, then All works.
- Right after `</ol>` comes the id-moving script: while `work-live` is on, for each `.work-index > li`, set `li.dataset.slug = li.id` and remove `id`.
- End the content with the two script tags, exactly as the test pins.

- [ ] **Step 4: Write both states' CSS in the Work block**

- `.work-tunnel { display: none }`. `.work-live .work-tunnel`: shown, `position: relative`, `overflow: clip`, `margin-top: var(--header-height)`, `container-type: size`, height as tested.
- `.work-live` h1 and `.work-say`: visually hidden, in one rule (absolutely positioned 1×1 and clipped; the site has no utility class for it). Without `work-live`, the list page keeps Task 1's top padding; with it, the padding moves to the tunnel's margin.
- Panel layouts, from the prototype's `.panel` rules:
  - portrait (default) is a sheet, `height: clamp(210px, 36cqh, 270px)`;
  - `@container (min-aspect-ratio: 11/10)` is a left column, `width: clamp(260px, 34cqw, 440px)`;
  - `@container (min-aspect-ratio: 11/10) and (max-height: 500px)` shows only the count, name, steps and More until `.work-panel.is-open`.
  - The description is clamped to 3 lines in the sheet and to fit in the column.
- Meter, from the prototype's `.meter` rules: on the right of the scene area, using the custom properties `--ax`, `--ay`, `--aw`, `--ah` (set by Task 3; defaults put it on the right edge, vertically centred).
- The compact list rule as tested; `html.work-live { overscroll-behavior-y: none; }`.
- `.work-hash .work-entry { visibility: hidden; }`.
- Count prompt: `.work-live .count-ask` gets `right: calc(1rem + 44px)` and `z-index: 900`. Under `@media (max-width: 600px) and (orientation: portrait)` it goes to `top: calc(var(--header-height) + 0.75rem); bottom: auto`. Don't touch the shared `.count-ask` rule.
- Under `prefers-reduced-motion: reduce`, no transitions on `.work-entry` or the meter.

- [ ] **Step 5: Run the tests and the checks to make sure they pass**

Run: `npm test 2>&1 | grep -E "^# fail"` and the check command from Step 2.
Expected: `# fail 0`, and five `PASS` lines.

- [ ] **Step 6: Commit**

```bash
git add work.njk styles.css tests/work.test.mjs
git commit -m "Work page: the tunnel's markup and the two page states, decided before first paint"
```

---

### Task 3: The scene and its lifecycle (`work.js`)

**Files:**
- Modify: `work.js` (rewrite as an ES module)
- Test: `tests/work.test.mjs`, `check.mjs`

**Interfaces:**
- Consumes: Task 2's markup, `workOff()`, `work-live`, the global `THREE`.
- Produces, all module-internal and used by Tasks 4-6:
  - `const REDUCE = matchMedia("(prefers-reduced-motion: reduce)")`.
  - `const works`: one object per `.work-index > li`, `{ li, slug, name, kind, video: string|null, poster: string|null, light: boolean, cover: string }`. `poster` is `li.querySelector(".work-poster")?.getAttribute("src") ?? null`; `cover` is `li.dataset.cover ?? "app"`.
  - `const view = { s, target, current, dragging }`. `s` is the camera's position in works (float), `target` is where it settles, and `current` is `clamp(Math.round(s), 0, n - 1)`.
  - `items[i]`: `{ mesh, mat, focus }`, where `mat.uniforms.map` is the screen's texture.
  - `camera`, `renderer`, `area` (`{ x, y, w, h }`, in canvas px).
  - `goTo(i, { jump = REDUCE.matches } = {})`: clamps `i` and sets `view.target`; `jump` also sets `view.s`. It calls `requestDraw()`.
  - `requestDraw()`: wakes the loop when it is idle.
  - `paused` (boolean): true while the tab is hidden, the tunnel is out of view, or the context is lost.
  - Hooks with empty bodies here, filled later: `onCurrent(i)`, called when `view.current` changes; `onSettle(i)`, called once when `|s - target| < 0.002` and `target` is whole; and `onPaused(p)`, called whenever `paused` changes.
  - `start()` (async) and `stop()`.

- [ ] **Step 1: Write the failing tests**

Contract tests, using `const js = read("work.js")`:

```js
test("work.js starts guarded, stops into the list, and survives a lost context", () => {
  assert.match(js, /classList\.contains\("work-live"\)[^\n]*start\(\)\.catch\(stop\)/, "nothing runs without the tunnel");
  assert.match(js, /workOff\(\)/);
  assert.match(js, /failIfMajorPerformanceCaveat: true/);
  assert.match(js, /webglcontextlost/);
  assert.match(js, /webglcontextrestored/);
  assert.match(js, /renderer\.compile\(/);
  assert.doesNotMatch(js, /precision (?:high|medium|low)p/, "three.js picks the precision");
  assert.doesNotMatch(js, /powerPreference/);
  assert.ok(js.includes('Math.min(devicePixelRatio, matchMedia("(pointer: fine)").matches ? 2 : 1.5)'));
});
```

Checks in `check.mjs`:
- `scene-renders`: `lit(page) > 2000`; `work-live` is kept; no page errors.
- `buttons`: clicking `.work-next` gives `count === 1`; clicking the third meter button gives `count === 2`; clicking `.work-prev` gives `count === 1`.
- `context-loss`: `loseContext()` via `WEBGL_lose_context` keeps `work-live`; `restoreContext()` 500ms later gives `lit > 2000` again. A second run that loses the context and never restores it has, 3.5s later, no `work-live` and every `.work-line` visible.
- `rotate` (Review Focus 3): at 390×844, go to work 2, then resize to 844×390. `count` stays 2; the panel's width is between 260 and 440px and its left edge is at 0. Resize back: the panel spans the full width.
- `reduced-draws` (`reduce`): with `requestAnimationFrame` wrapped by an init script to count calls, fewer than 5 calls in 1s at rest.

- [ ] **Step 2: Run them to make sure they fail**

Run: `npm test 2>&1 | grep -E "^# fail"` and `node ~/Development/scratch/work-tunnel/check.mjs chromium scene-renders,buttons,context-loss,rotate,reduced-draws`
Expected: the contract test FAILS (old work.js), and the five checks FAIL.

- [ ] **Step 3: Implement the scene in `work.js`**

Port from the prototype (`~/Development/scratch/work-page-prototypes/index.html`): the helpers at 239-253, `drawCover` at 305-370, the shader and textures at 392-470, `makePoints` at 472-490, `fitDistance` at 498, `Tunnel()` at 745-809 (corridor, screens, `update`), `computeArea` at 812-829, and `frame` at 918-929. Leave out Ring, Constellation, hover and reflections (`makeItem`'s `reflect`). Keep the mouse sway, the twinkle and the speed glow, each off while `REDUCE.matches`. Then change:
- `start()` wraps everything. The file ends with `if (document.documentElement.classList.contains("work-live")) start().catch(stop);`, so without the tunnel (no WebGL2) work.js fetches nothing and never calls `workOff()`.
- `stop()` disposes what start made (renderer, listeners, videos, canvas), then calls `workOff()`.
- Renderer: `new THREE.WebGLRenderer({ canvas, antialias: true, failIfMajorPerformanceCaveat: true })`. Pixel ratio as in Global Constraints.
- After building the scene, call `renderer.compile(scene, camera)`. Then, if any `renderer.info.programs[k].diagnostics?.runnable === false`, throw.
- Remove `precision highp float;` from the screen shader.
- Covers: `await document.fonts.load('48px "Fusion Pixel"')` before the first `drawCover`.
- Textures load only for works with `-1 <= i - view.current <= 4`, and are disposed when they leave that window. A poster's load error swaps in the cover.
- `computeArea` reads the tunnel's size (landscape when its width is over 1.1 times its height, the container query's rule) and the panel's `getBoundingClientRect()`, not fixed numbers. It runs from a `ResizeObserver` on `.work-tunnel`, and sets `--ax`, `--ay`, `--aw` and `--ah` on it.
- Loop:
  - `requestAnimationFrame` runs only while not `paused`, and draws at most every ~33ms when `s` is at `target`.
  - With `REDUCE.matches`, it draws only after `requestDraw()`.
  - `paused` is set by `document.visibilityState`, an `IntersectionObserver` on `.work-tunnel`, and a lost context.
  - The frame body runs in a `try`; a frame that throws calls `stop()`.
- Context: on `webglcontextlost`, pause and start a 3000ms timer that calls `stop()`. On `webglcontextrestored`, clear the timer, re-upload the textures by setting `needsUpdate`, and resume.
- `.work-prev`, `.work-next` and the meter buttons call `goTo(view.target ± 1)` or `goTo(i)`.
- The hooks are left as `function onCurrent(i) {}`, `function onSettle(i) {}` and `function onPaused(p) {}`.

- [ ] **Step 4: Run the tests and the checks to make sure they pass**

Same commands as Step 2. Expected: `# fail 0`, and five `PASS` lines.

- [ ] **Step 5: Commit**

```bash
git add work.js tests/work.test.mjs
git commit -m "Work page: the LED corridor in three.js, started guarded and stopped into the list"
```

---

### Task 4: The panel, focus and recordings

**Files:**
- Modify: `work.js`, `styles.css` (Work block, crossfade only)
- Test: `tests/work.test.mjs`, `check.mjs`

**Interfaces:**
- Consumes: `works`, `items`, `view`, `paused`, `REDUCE`, `requestDraw()` and the three hooks from Task 3.
- Produces: `onCurrent(i)`, which fills the panel and meter; `onSettle(i)`, which plays the recording and announces the work; and `onPaused(p)`, which pauses and resumes it. Task 6 adds the hash update to `onSettle`.

- [ ] **Step 1: Write the failing tests**

Contract test:

```js
test("recordings start in work.js, muted and inline, and never with reduced motion", () => {
  assert.match(js, /prefers-reduced-motion: reduce[\s\S]*\.play\(\)/);
  assert.match(js, /muted = true/);
  assert.match(js, /playsInline = true/);
  assert.match(js, /aria-disabled/);
});
```

Checks:
- `panel-text`: after Next, `.work-panel .work-name` is entry 1's name and `.work-line` its line; the panel has no `img` and no `a[href^="#"]` inside `.work-entry`; `.work-prev[aria-disabled="false"]`. At work 0, `.work-prev[aria-disabled="true"]`.
- `focus-next`: focus `.work-next`, press Enter twice. `count === 2`, and `document.activeElement` is `.work-next`.
- `more-toggle`: click More. The panel has `.is-open`, and More reads `Less` with `aria-expanded="true"`. Click Next: More reads `More` with `aria-expanded="false"`, the panel has no `.is-open`, and focus is still on Next.
- `recording-plays`: at work 0, settled, a `video` under `.work-tunnel` is playing within 3s. At work 3, no video is playing, and work 0's video has no `src`.
- `play-refused`: an init script makes the first `HTMLMediaElement.prototype.play` call reject with `NotAllowedError` and counts calls. At work 0 nothing throws and no video plays; after one tap on `.work-count` (not the canvas, where a tap opens the work), play has been called twice.
- `hidden-pauses` (Review Focus 5): at work 0 with the video playing, fake `visibilitychange` to hidden, and the video is paused. Back to visible, it plays. Scroll to All works: paused. Scroll back: it plays.
- `reduced-no-autoplay` (`reduce`): at work 0, no video plays after 3s.
- `say`: after Next settles, `.work-say` reads `Work 2 of 4: Family Clinic`.
- `panel-fits`: for each of the four works, at 390×844, 360×560, 844×390 and 1440×900, with More closed: `.work-panel`'s `scrollHeight` is at most its `clientHeight`, no element in it is wider than it, and Previous, Next and More lie inside its rect (All works too, except in the short sideways tunnel, which shows only the count, name, buttons and More). The longest name, Decision models, in the 210px sheet is the likely breaker.

- [ ] **Step 2: Run them to make sure they fail**

Run: `npm test 2>&1 | grep -E "^# fail"` and `node ~/Development/scratch/work-tunnel/check.mjs chromium panel-text,focus-next,more-toggle,recording-plays,play-refused,hidden-pauses,reduced-no-autoplay,say,panel-fits`
Expected: the contract test and the nine checks FAIL.

- [ ] **Step 3: Implement `onCurrent(i)`**

- Set `.work-count span` to `pad(i + 1) / pad(n)`.
- Fill `.work-entry` by setting the text of the kind, name and line, and by replacing `.work-links` and `.work-notes` with clones of the entry's own.
- Crossfade by toggling `.is-out` for 140ms; with `REDUCE.matches`, swap at once.
- Set `aria-disabled` on Previous and Next at the ends, and `aria-current` on the meter.
- More's click toggles `.is-open` on the panel, its text between `More` and `Less`, and `aria-expanded`.
- On each change, keep More in the DOM: reset it to `More` and `aria-expanded="false"`, and close `.is-open`.
- If `document.activeElement` was inside `.work-entry` before the swap, call `panel.focus({ preventScroll: true })`.

- [ ] **Step 4: Implement `onSettle(i)` and the recordings**

- A `video` is created once per work, on the first settle there: `muted = true`, `playsInline = true`, `loop = true`, `preload = "auto"`, `src = work.video`. It goes into a 1px clipped `.work-media` element that work.js adds to the tunnel (not `display: none`, which stops iOS decoding it).
- The screen keeps its poster texture until the video fires `playing`.
- `play()` is called only when `!REDUCE.matches && !paused`. A rejection sets `retryPlay`; the next `pointerdown` on the tunnel retries once.
- `onPaused(p)`: when `p` is true, pause the current video; when it is false, play it again under the same conditions.
- Pause and drop `src` (`removeAttribute("src"); load()`) for videos whose work is more than one away from `view.current`.
- Set `.work-say` to `Work ${i + 1} of ${n}: ${name}`.

- [ ] **Step 5: Run the tests and the checks to make sure they pass**

Same commands as Step 2. Expected: `# fail 0`, and nine `PASS` lines.

- [ ] **Step 6: Commit**

```bash
git add work.js styles.css tests/work.test.mjs
git commit -m "Work page: the panel follows the tunnel, and the work in focus plays its recording"
```

- [ ] **Step 7: First milestone. Stop and wait for the owner.**

Build and serve, then give the owner the URL on their phone:
- `npx eleventy --output=/tmp/work-tunnel-site`
- `python3 -m http.server 8796 --bind 127.0.0.1 --directory /tmp/work-tunnel-site`
- `adb reverse tcp:8796 tcp:8796`, then the phone opens `http://localhost:8796/work/`.

Ask them to try the corridor, the screens and Sterope's recording, upright and sideways, and say whether it runs smoothly. Don't start Task 5 until they answer. If it's slow, add a measured step-down before going on; the spec allows one if the milestone shows a need.

---

### Task 5: Gestures

**Files:**
- Modify: `work.js`, `styles.css` (Work block: `touch-action`)
- Test: `tests/work.test.mjs`, `check.mjs`

**Interfaces:**
- Consumes: `view`, `goTo()`, `camera`, `items`, `area`, `requestDraw()` and `REDUCE`.
- Produces:
  - `pinned()`: `scrollY < 1`.
  - `pick(clientX, clientY)`: the index of the screen under the point, or -1 (raycast as at prototype 860-864).

- [ ] **Step 1: Write the failing tests**

Contract test:

```js
test("the tunnel leaves page pans and pinch zoom to the browser", () => {
  assert.match(workCss, /\.work-live \.work-tunnel \{[^}]*touch-action: pan-y pinch-zoom;/);
});
```

Checks, in Chromium, at a viewport of 1440×900 unless noted:
- `wheel-flies`: one `wheel(page, [300], 0)` over the canvas settles on `count === 1` with `scrollY === 0`.
- `wheel-inertia` (Review Focus 2): from work 0, 60 events 16ms apart with deltas `120 * 0.93^k`. It ends at `count === 3` and `scrollY === 0`. Then, after a 300ms pause, `wheel(page, [200], 0)` gives `scrollY > 0`.
- `wheel-reentry`: at work 3, scroll the page to All works. A burst of 60 wheel-up events of 120 over the visible list and then the canvas ends with `scrollY === 0` and `count === 3`.
- `partly-scrolled` (Review Focus 1): `scrollTo({ top: 300, behavior: "instant" })` (the page scrolls smoothly otherwise), then read `scrollY` as `y0`. A wheel up of 100 over the canvas's visible part gives `scrollY < y0` and an unchanged `count`. With touch at 390×844, a swipe down on the canvas does the same.
- `ctrl-wheel`: CDP `Input.dispatchMouseEvent` `mouseWheel` with `modifiers: 2` over the canvas leaves `count` unchanged, and a bubbling `wheel` listener sees `defaultPrevented === false`.
- `touch-swipe` (touch, 390×844):
  - a swipe up of 300px on the canvas gives `count === 1`;
  - at work 3, a swipe up gives `scrollY > 0`;
  - back at the top, at work 3, a swipe down gives `count === 2` with `scrollY === 0`;
  - at work 0, a swipe down leaves `count === 0` and `scrollY === 0`.
- `touch-on-sheet` (touch, 390×844): a swipe up starting on `.work-panel`, at the top, gives `count === 1` and `scrollY === 0`.
- `tap-focused`: a tap at the centre of the scene area at work 0 navigates to `/sterope/`.
- `tap-menu-open` (390×844): click `#navToggle`, then tap the canvas. The URL is still `/work/`, `body.menu-open` is gone, and `count === 0`.
- `meter-scrub` (touch, 390×844): a touch drag from the first meter button to the last gives `count === 3`.
- `reduced-one-step` (`reduce`): a burst of 20 wheel events of 120 gives `count === 1`.
- `hint-goes`: `.work-hint` is visible at load and hidden after the first flight.
- `more-scrolls` (390×600): at Xift with More open, a wheel down of 200 over `.work-entry` raises its `scrollTop` and leaves `count === 2`.

- [ ] **Step 2: Run them to make sure they fail**

Run: `npm test 2>&1 | grep -E "^# fail"` and `node ~/Development/scratch/work-tunnel/check.mjs chromium wheel-flies,wheel-inertia,wheel-reentry,partly-scrolled,ctrl-wheel,touch-swipe,touch-on-sheet,tap-focused,tap-menu-open,meter-scrub,reduced-one-step,hint-goes,more-scrolls`
Expected: the contract test and the thirteen checks FAIL.

- [ ] **Step 3: Implement the wheel**

- A non-passive `wheel` listener on `.work-tunnel`.
- Ignore events while `!pinned()`, with `e.ctrlKey`, or over the open More text when it can scroll (inside `.work-panel.is-open .work-entry`); let them pass.
- A gesture is a run of events with gaps under 180ms.
- In one gesture, `target` moves by `deltaY / 280` (lines ×30) and is clamped to `[-0.3, n - 0.7]`. After 150ms of quiet it snaps to the nearest work, as at prototype 802-805. With `REDUCE.matches`, a gesture moves exactly one work, with `jump`.
- `preventDefault()` every event of a gesture that started while pinned, until it ends.
- A gesture that starts at the last work going down is let through.
- After the page scrolls back to `scrollY < 1`, events are let through until the first 180ms gap. Track `lastScrollAt` from a `scroll` listener.

- [ ] **Step 4: Implement touch, tap and the meter**

- `.work-live .work-tunnel` has `touch-action: pan-y pinch-zoom` at all times, so the page can pan whenever the tunnel lets a swipe go and two fingers still zoom (`touch-action: none` would block both). The meter has `touch-action: none`.
- On the first `touchmove` of a gesture, decide its owner:
  - if `!pinned()`, or the touch is on the open More text, the browser;
  - at the last work going up, the browser;
  - otherwise the tunnel, calling `preventDefault()` on this and every later move. This listener is non-passive.
- Two-finger touches are always the browser's.
- Touch drag and fling run in that same `touchmove` listener, not on pointer events: pointer events fire before the touch event that decides the owner, and get `pointercancel` once the browser takes a pan. A mouse drag can stay on pointer events. Both work as at prototype 865-901: `s -= dy / (area.h * 0.5)`, with the fling capped at ±3 works. Under `REDUCE`, one work per swipe with `jump`.
- A tap (moved under 6px, under 500ms) on a screen: if `document.body.classList.contains("menu-open")` was true at `pointerdown`, do nothing. Otherwise, `pick() === view.current` opens `works[i].li.querySelector(".work-links a").href` in the same tab, and another index calls `goTo()`.
- Taps on the panel's buttons and links keep their default behaviour; swipes that start on the panel follow the same owner rule.
- Meter: `pointerdown` captures the pointer, and `pointermove` maps the pointer's y within the meter's rect to an index, then calls `goTo`.
- The first flight, from any input, sets `hidden` on `.work-hint`.

- [ ] **Step 5: Run the checks to make sure they pass**

Same command as Step 2, then the full Chromium run: `node ~/Development/scratch/work-tunnel/check.mjs chromium`. Expected: every check `PASS`.

- [ ] **Step 6: Commit**

```bash
git add work.js styles.css tests/work.test.mjs
git commit -m "Work page: wheel, swipes, taps and the meter fly the tunnel, and hand the page back at the end"
```

---

### Task 6: Links to a work, and visit counts

**Files:**
- Modify: `work.js`, `count.js:37`
- Test: `tests/work.test.mjs`, `check.mjs`

**Interfaces:**
- Consumes: `works`, `goTo()`, `onSettle`, `work-hash`, and `workOff()`'s hash rule.
- Produces: nothing new for later tasks.

- [ ] **Step 1: Write the failing tests**

Contract test:

```js
test("the beacon counts page loads only, not moves in the tunnel", () => {
  assert.ok(read("count.js").includes("JSON.stringify({ token: TOKEN, spa: false })"));
  assert.doesNotMatch(js, /scrollRestoration/);
  assert.doesNotMatch(js, /decodeURIComponent|querySelector\(location\.hash/);
});
```

Checks:
- `hash-start`: `/work/#xift` with `slowThree: 2500`. `scrollY` sampled every 50ms until 1s after `load` stays 0. At 500ms, `.work-entry` has `visibility: hidden`. At the end, `count === 2`, `.work-entry` is visible, and `location.hash === "#xift"`.
- `odd-hashes` (Review Focus 4): for each of `#%`, `#1`, `#%3Cscript%3E`, `#XIFT` and `#main`, there is no page error and `count === 0`.
- `name-click`: scroll to All works and click the Xift name link. `scrollY` reaches 0 within 1.5s, `count === 2`, and `document.activeElement` is `.work-panel`.
- `back-after-all-works`: at work 2, click `.work-all`, so `scrollY > 0`. Then `page.goBack()` brings `scrollY` to 0 within 1.5s, with `count === 2`.
- `hash-settle`: Next settles and `location.hash === "#family-clinic"`; `history.length` is unchanged.
- `hashchange-flies`: `location.hash = "#decision-models"` gives `count === 3`.
- `beacon`:
  - Set the timezone to `America/New_York`, let `beacon.min.js` load, and route `**/cdn-cgi/rum**` to a 204 that counts requests.
  - The count 3s after load is at least 1, so the check can see a view at all. If the beacon never posts from `127.0.0.1`, serve the site under a name instead (Chrome's `--host-resolver-rules="MAP netria.test 127.0.0.1"`, then `http://netria.test:8796`).
  - Then press Next three times, 1s apart. 3s later the count is unchanged.

- [ ] **Step 2: Run them to make sure they fail**

Run: `npm test 2>&1 | grep -E "^# fail"` and `node ~/Development/scratch/work-tunnel/check.mjs chromium hash-start,odd-hashes,name-click,back-after-all-works,hash-settle,hashchange-flies,beacon`
Expected: the contract test and the checks FAIL, except three that may already pass: `odd-hashes`, `back-after-all-works` (the browser's own restoration), and `beacon` (nothing writes a hash yet).

- [ ] **Step 3: Implement the links**

- `slugAt(hash)` returns the index of the work whose `"#" + slug === hash`, or -1. It is the only way the hash is read.
- At start, `goTo(Math.max(0, slugAt(location.hash)), { jump: true })`. After the panel is filled, remove `work-hash`.
- A click listener on `.work-index`, for `a[href^="#"]` inside `.work-name`: `preventDefault()`, `scrollTo({ top: 0 })`, `goTo(i)`, and `panel.focus({ preventScroll: true })`.
- `hashchange`: `slugAt(location.hash) >= 0` calls `goTo` on it; other hashes are ignored.
- In `onSettle(i)`, when the hash differs, `history.replaceState(null, "", "#" + works[i].slug)`.
- Don't touch `scrollRestoration`.

- [ ] **Step 4: Confirm that the beacon counts the hash changes**

Run: `node ~/Development/scratch/work-tunnel/check.mjs chromium beacon`
Expected: FAIL, with extra views after the three moves. This is the spec's "confirm it": the premise for `spa: false` was read from the beacon's code, never run. If it passes, stop and tell the owner before Step 5.

- [ ] **Step 5: Pass `spa: false` in `count.js:37`**

Make it `beacon.dataset.cfBeacon = JSON.stringify({ token: TOKEN, spa: false });`.

- [ ] **Step 6: Run the tests and the checks to make sure they pass**

Same commands as Step 2, then the full Chromium run. Expected: `# fail 0`, and every check `PASS`.

- [ ] **Step 7: Commit**

```bash
git add work.js count.js tests/work.test.mjs
git commit -m "Work page: links to a work land in the tunnel, and moves aren't counted as visits"
```

---

### Task 7: Xift's recording

**Files:**
- Create: `~/Development/scratch/work-tunnel/xift-record.mjs`, `assets/xift-demo.mp4`, `assets/xift-demo.jpg`
- Modify: `work.11tydata.json` (Xift: `demo`, keep `cover: "feed"` as its poster fallback)
- Test: `tests/work.test.mjs` (Task 1's recording test covers it once Xift has a `demo`)

**Interfaces:**
- Consumes: the built article page `/articles/decision-model-x-feed/`, served by the harness's build and server code (import it from `check.mjs`, or copy its 20 lines).
- Produces: `"demo": { "video": "/assets/xift-demo.mp4", "poster": "/assets/xift-demo.jpg" }` on Xift.

- [ ] **Step 1: Add Xift's `demo` to the data and see the test fail**

Run: `npm test 2>&1 | grep -E "^not ok|^# fail"`
Expected: FAIL in "every local reference resolves…" and "recordings stay light…": the files don't exist.

- [ ] **Step 2: Write `xift-record.mjs` (`node xift-record.mjs <out-dir>`)**

- Load Playwright as `clinic-demo-record.mjs` does (line 6), use system Chrome, and abort `**/beacon.min.js`.
- Viewport 600×900 at device scale 1.5, giving 900×1350 frames. Frame the `figure.feed-hook` to fill the 2:3 frame; the composition is the builder's.
- Read the loop's length `T` (ms) from the longest `document.getAnimations()` entry's `effect.getComputedTiming().duration`. Then `N = Math.round(T / 1000 * 30)`.
- For each `k` in `0..N-1`, pause every animation, set `currentTime = k * T / N`, and take a screenshot.
- Encode with `ffmpeg -framerate 30 -i f%05d.png -c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p -movflags +faststart -an xift-demo.mp4`, with no fade filters.
- Poster: reload with `reducedMotion: "reduce"` (the loop only runs under `prefers-reduced-motion: no-preference`, styles.css:1708, so the base styles are the still frame), screenshot the same box, and convert it with `ffmpeg -i still.png -q:v 4 xift-demo.jpg`.

- [ ] **Step 3: Record, check by eye, and copy the files into `assets/`**

Run: `node ~/Development/scratch/work-tunnel/xift-record.mjs /tmp/xift && ls -l /tmp/xift`
Expected:
- `xift-demo.mp4` is under 3,000,000 bytes and `xift-demo.jpg` exists.
- `ffprobe` reports 900×1350 at 30 fps.
- Watched on repeat, the loop has no jump at the seam, and the poster shows the folded feed, not a blank grid.
- If the mp4 is over 3 MB, raise the CRF to 32.

- [ ] **Step 4: Run the tests and the `recording-plays` check**

Run: `npm test 2>&1 | grep -E "^# fail"` and `node ~/Development/scratch/work-tunnel/check.mjs chromium`
Expected: `# fail 0`, and every check `PASS`.

- [ ] **Step 5: Commit**

```bash
git add work.11tydata.json assets/xift-demo.mp4 assets/xift-demo.jpg
git commit -m "Work page: Xift's feed loop recorded for the tunnel"
```

---

### Task 8: Before merging

**Files:** none changed unless a check fails. Fix in the owning task's files, and commit with the same prefix.

- [ ] **Step 1: WebKit.** Ask the owner before downloading Playwright's WebKit build: `npx playwright@1.64.0 install webkit`. Then run `node ~/Development/scratch/work-tunnel/check.mjs webkit`. The CDP touch checks are Chromium only; the harness skips them in WebKit and says so. Expected: every other check `PASS`.
- [ ] **Step 2: The owner's phone.** Serve and reverse the port as in the Task 4 milestone. The owner tries:
  - upright and sideways;
  - a shared link, `/work/#xift`;
  - the last work's swipe up into All works, and back;
  - the visit-count prompt, if their time zone asks.
  
  If no iPhone is at hand, write "iOS untested" in the branch report.
- [ ] **Step 3: Review.** Run `npm test` (`# fail 0`) and the full Chromium check. Then use superpowers:requesting-code-review on the branch against `f901bc4`. After its reviewer reports, read `~/.agents/skills/adversarial-review-loop/when-to-convene.md` and write the "Council: yes/no, because …" call. The outside seats use the keychain item `openrouter-review`.
- [ ] **Step 4: Hand over.** Report to the owner:
  - the commits;
  - the check results in both engines;
  - what wasn't tested (iOS, if so);
  - the council call.
  
  Merging to `main` deploys www.netria.dev; that's the owner's call.
