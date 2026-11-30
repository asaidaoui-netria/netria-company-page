# Card Share QR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Share button on `/card/` breaks the card into LED pixels that fly into a full-screen QR code of the card's address (moth in the middle), and back on a tap.

**Architecture:** One new browser module, `card.js`, loaded only by `card.njk`. Its pure parts (QR data, LED layout, pairing, easing) are exported and unit-tested in Node. Its browser parts (sampling the card, the WebGL renderer, the 2D fallback, the open/close controller) run only when `document` exists. WebGL2 draws the flight as points; a 2D canvas draws the finished QR when WebGL is missing or lost, or reduced motion is on.

**Tech Stack:** Eleventy 3 (Nunjucks), plain ES modules, WebGL2, Canvas 2D, `node --test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-30-card-share-qr-design.md`. Working prototype B: `~/Development/scratch/card-share-prototypes` (`shared.js` + `b.js`). Port from it rather than rewrite.

## Global Constraints

- **QR content:** `https://www.netria.dev/card/`, level H, 33×33 modules. Data from `~/Development/scratch/card-share-prototypes/qr.json`. `sha256(rows.join("\n"))` = `0a53b39dabfb133bb715becf259b0d535f52a3c0e035308ad6d714fff7b63e2d`.
- **Centre hole:** modules 12–20 of the code in both x and y (9×9) carry no LEDs. The moth is drawn at 24×24 over the centre 8×8 modules, from code module 12.5. Its colours are ×1.35, capped at 255.
- **QR size:** the panel is the 33-module code plus a 4-module quiet zone, 41 modules a side. `Q = min(0.9 × width, 0.72 × height)`, centred. Each LED is `0.86 × Q/41` and centred in its module.
- **Look (owner's change during Task 3):** a lit panel. LEDs in `#63ff72` (99, 255, 114) on the light modules and the quiet zone; the code's dark modules stay dark. Not the inverted lit-modules look.
- **Flight:**
  - Pixels sampled every 2 CSS px; skip any pixel with alpha < 100 or luminance (0.2126 R + 0.7152 G + 0.0722 B) < 18.
  - `SPREAD` 0.45. Forward 1100 ms, back 800 ms.
  - Each pixel's progress is `ease(clamp(g × 1.45 − delay))`, with `ease` = `cubic-bezier(0.77, 0, 0.175, 1)`.
  - Bend arc: `sin(π t) × bend × 0.25`.
  - Device pixel ratio capped at 2.
- **Fallback:** no WebGL2, a shader that fails, a lost context, or reduced motion → finished QR on a 2D canvas, 200 ms opacity fade in and out.
- **Share button:**
  - Glyph only, `aria-label="Share this card as a QR code"`, 54×50 px, beside Save contact.
  - Hidden under `html.no-js`.
- **QR layer:**
  - `role="dialog"`, `aria-modal="true"`, `aria-label="QR code for www.netria.dev/card/. Tap or press Escape to go back."`
  - Focus moves to it, and returns to Share when it closes.
- **Page while the QR shows:** header and footer fade (200 ms, `cubic-bezier(0.23, 1, 0.32, 1)`) and the card is hidden. The layer blocks `wheel` and `touchmove`.
- **No new npm packages.** `card.js` goes in `STATIC` and `VERSIONED` (single file, so the `?v=` hash covers it).
- **Commits:** no Co-Authored-By or Claude trailers.

## Review Focus

1. **Rotating or resizing while the QR shows:** the QR must re-centre and stay whole (Task 3: on `resize` while open, rebuild targets and redraw at the current `g`).
2. **Tapping Share with the page scrolled:** pixels come from what's on screen, and the card returns to the same spot (Task 3: sample viewport coordinates and block scrolling while open).
3. **A second tap on Share while it's preparing:** must not open two layers (Task 3: a `busy` guard; checked in the browser).
4. **Tapping before the web fonts finish loading:** sampling waits for `document.fonts.ready` (Task 3).
5. **A landscape phone (812×375):** the QR fits inside the viewport (Task 1 test `fits a landscape phone`).

---

### Task 1: QR data, layout, pairing and easing (pure, tested in Node)

**Files:**
- Create: `card.js`, holding the pure exports only; Task 3 adds the browser part.
- Create: `tests/card-share.test.mjs`

**Interfaces:**
- Produces:
  - `export const QR_ROWS: string[]`: 33 strings of 33 `"0"`/`"1"`, the contents of `qr.json`.
  - `export const HOLE = { from: 12, size: 9 }`
  - `export function ease(x: number): number`
  - `export function qrLeds(width: number, height: number, moth: [x, y, r, g, b][] = [], grid = 24): Led[]`. `Led = [x, y, size, r, g, b]` in CSS px. Moth cells are on a `grid`×`grid` lattice.
  - `export function pair(src: Led[], dst: Led[], random = Math.random): { from: Led, to: Led, delay: number, bend: number }[]`. Both lists are sorted by y then x. The length is the larger of the two, and the shorter list repeats proportionally. `delay = random() × 0.45`, `bend = random() − 0.5`.
  - `export const SPREAD = 0.45, FORWARD = 1100, BACK = 800`

- [ ] **Step 1: Write the failing tests** in `tests/card-share.test.mjs`. Import from `../card.js`.
  - `QR data is the scanned code`: the sha256 of `QR_ROWS.join("\n")` equals the pinned hash. The comment says that after any change the code must be scanned to read `https://www.netria.dev/card/`.
  - `leds: one per dark module outside the hole, inside the QR box`: `qrLeds(375, 812)` has length 499. Every LED's centre is within `[x0, x0 + Q]`, where `Q = min(337.5, 584.64)` and `x0 = (375 − Q) / 2`. No LED's centre falls in the hole, which runs from `x0 + 12m` to `x0 + 21m` with `m = Q/33`. Every size is `0.86m`, ±1e-9.
  - `moth cells fill the centre`: `qrLeds(375, 812, [[0, 0, 10, 20, 30], [23, 23, 200, 255, 255]])` adds 2 LEDs.
    - The first has colour `[13.5, 27, 40.5]` and its top-left is inside the hole.
    - The second has colour `[255, 255, 255]` (capped).
  - `fits a landscape phone`: every LED of `qrLeds(812, 375)` lies within 0…812 by 0…375.
  - `ease`: `ease(0) === 0`, `ease(1) === 1`, `|ease(0.5) − 0.5| < 0.01`, and it is monotonic over 101 steps.
  - `pair`: given 3 sources and 5 targets and a constant `random = () => 0.5`:
    - There are 5 pairs and every target is used once.
    - Sources repeat in y order.
    - `delay === 0.225` and `bend === 0`.
- [ ] **Step 2: Run `node --test tests/card-share.test.mjs`.** Expect FAIL: `card.js` doesn't exist.
- [ ] **Step 3: Implement the exports in `card.js`.** Port `ease`, `pair` and the layout half of `qrLayout` from the prototype's `shared.js`, with the hole fixed at 12–20.
  - **Moth placement:** a moth cell `[x, y]` sits at `x0 + 12.5m + x·p + (p − 0.86p)/2`, with `p = 8m/grid`.
  - **Loading:** `card.js` must import cleanly in Node, so nothing touches `document` at the top level.
- [ ] **Step 4: Run `node --test tests/card-share.test.mjs`.** Expect PASS.
- [ ] **Step 5: Commit:** `git add card.js tests/card-share.test.mjs && git commit -m "Card share: QR data, LED layout, pairing and easing, tested"`

### Task 2: The page: Share button, no static QR, styles, publishing

**Files:**
- Modify: `card.njk`
  - Wrap Save contact and the new button in `<div class="card-actions">`. The button uses the 13×13 glyph path from `make.mjs`.
  - Delete the `<figure class="card-qr">`.
  - Add `<script type="module" src="/card.js"></script>` at the end.
- Modify: `styles.css`. Card section:
  - Replace the `.card-qr` rules with `.card-actions`, `.card-share`, `html.no-js .card-share { display: none }` and `.qr-stage`.
  - Add `html.qr-on` rules for the fades and the hidden card, plus the reduced-motion fade. Take them from the prototype's `proto.css`, without the C rules.
- Modify: `eleventy.config.js`: add `"card.js"` to `STATIC` and `VERSIONED`.
- Modify: `tests/card.test.mjs`, `tests/articles.test.mjs` (its built-file list), `README.md` (the card's Contact paragraph and the structure line for `card.js`).

**Interfaces:**
- Consumes: nothing from Task 1 at build time.
- Produces: the DOM hooks Task 3 uses:
  - `.card` (article)
  - `.card-share` (button)
  - `html.qr-on` (class Task 3 toggles)
  - `.qr-stage` (class of the layer Task 3 creates)

- [ ] **Step 1: Update the failing tests.**
  - In `tests/card.test.mjs`:
    - `the page has a Share button and no static QR`: it matches `<button class="card-share" type="button" aria-label="Share this card as a QR code">`, has no `card-qr.svg`, and has `<script type="module" src="/card.js">`.
    - `STATIC` and `VERSIONED` both include `"card.js"`.
    - Keep the address test, but read the printed QR from `assets/card-qr.svg` only.
  - In `tests/articles.test.mjs`, add `"card.js"` to the built-file list.
- [ ] **Step 2: Run `npm test`.** Expect FAIL on the new assertions only.
- [ ] **Step 3: Make the markup, CSS, config and README changes** listed under Files.
- [ ] **Step 4: Run `npm test`.** Expect PASS. Then run `git diff --check`.
- [ ] **Step 5: Commit:** `git commit -am "Card share: a Share button beside Save contact replaces the static QR"`, adding new files explicitly.

### Task 3: The morph: sampling, WebGL flight, 2D fallback, controller

**Files:**
- Modify: `card.js`. Add the browser part below the pure exports, behind `if (typeof document !== "undefined")`.

**Interfaces:**
- Consumes (Task 1): `QR_ROWS`, `qrLeds`, `pair`, `ease`, `SPREAD`, `FORWARD`, `BACK`.
- Consumes (Task 2): `.card`, `.card-share`, `html.qr-on`, `.qr-stage`.
- Internal, not exported:
  - `mothGrid(img: HTMLImageElement, grid = 24): [x, y, r, g, b][]`: port of the prototype's, cropped to the outline. It returns raw colours, because `qrLeds` applies the ×1.35.
  - `sampleCard(root: Element, pitch = 2): Led[]`: port of the prototype's.
  - `webgl(canvas, pairs) → { draw(g) } | null`: `null` if WebGL2 or the shader fails. Port of `b.js`.
  - `flat(canvas, leds) → { draw() }`: draws the finished QR once.

- [ ] **Step 1: Port the controller from the prototype's `stage()`, with these changes.**
  - **Before sampling:** `await document.fonts.ready`, and decode the moth image.
  - **Missing WebGL:** if `webgl()` returns null, or `prefers-reduced-motion: reduce` matches, use `flat()`. In that case `g` jumps to the goal, and CSS fades the layer.
  - **Context lost** (`webglcontextlost`): switch to `flat()` and finish in the direction it was going.
  - **Resize while open:** recompute `qrLeds` for the new size, re-pair, and redraw. If WebGL is lost by then, use `flat()`.
  - **Double tap:** keep the `busy` guard against a second tap during preparation.
- [ ] **Step 2: Run `npm test`.** Expect PASS: Task 1's tests still import `card.js` in Node without touching the DOM. Then run `node --check card.js`.
- [ ] **Step 3: Check it in the browser** at 375×812, using the `netria-card` preview at `localhost:8792`.
  - Tap Share, wait 1.5 s, screenshot, and decode it with `qr.swift --decode` (scratchpad). It must print `https://www.netria.dev/card/`.
  - Tap the QR: the card returns.
  - Tap Share and, at about 500 ms, tap again: it turns around.
  - Press Escape: focus lands on Share.
- [ ] **Step 4: Check the fallbacks.**
  - **WebGL off:** call `HTMLCanvasElement.prototype.getContext` with a wrapper that returns `null` for `"webgl2"`, then reload. Tap Share; the QR fades in. Decode it.
  - **Reduced motion:** `matchMedia` override, or the pane's setting; the QR fades.
  - **Resize:** go to 812×375 while open; the QR re-centres. Decode it.
- [ ] **Step 5: iPhone simulator.** Open `/card/`, tap Share, and screenshot the QR. Decode it, then tap back.
- [ ] **Step 6: Commit:** `git commit -am "Card share: the card breaks into pixels that fly into its QR code, with a 2D fallback"`

### Task 4: Whole-branch review

- [ ] **Step 1:** One fresh reviewer reads the branch diff against `main` and this spec, and reports majors and minors.
- [ ] **Step 2:** Fix each minor that is small and inside the change, or drop it with a one-line reason. Re-run `npm test`.
- [ ] **Step 3:** Write the council call from `~/.agents/skills/adversarial-review-loop/when-to-convene.md`.
- [ ] **Step 4:** Commit the fixes.
