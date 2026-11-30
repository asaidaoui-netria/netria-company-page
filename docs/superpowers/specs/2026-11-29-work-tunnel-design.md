# Work page as a tunnel: design

Date: 2026-11-29
Status: Approved by the owner, 2026-11-29
Replaces: the Index layout of /work/ (built 2026-11-27, commits 90ab399, e5540b2, fee92ab)
Prototype: private artifact https://claude.ai/artifact/5f7XnpmU3HnyxenoGXAPjJ (Tunnel tab), source in
`~/Development/scratch/work-page-prototypes/index.html`

## Why

The Work page is Netria's portfolio, shown to potential clients during the client hunt. The owner finds the
current page (large names in a list, one pinned preview beside it) unattractive, and a long scrolling list
won't hold up as more works are added. They want every work shown on one screen, built with three.js and
shaders, attractive and engaging, and just as good on a phone as on a laptop.

## Goals

- One screen shows the works one at a time, down a 3D corridor of LED lights. You swipe, scroll or tap to fly
  to the next one. The work in front plays its recording.
- Reaching the 12th of 15 works takes a few seconds on a phone, without hunting.
- Adding a work stays one entry in `work.11tydata.json`, plus an optional recording.
- Phones get the same scene as laptops, held upright or sideways.

## Non-goals

- Changes to any other page, the header, the footer, the sitemap, `llms.txt` or the JSON-LD (it already lists
  every entry). The one shared change is `spa: false` in `count.js` (see "The rest of the site").
- New works. The four current entries stay as they are, in the same order.
- Filtering or grouping works by kind. If the list grows past about 20 works, that is a later change.

## Anti-goals (a failure even if it works)

- Taking over the page's scrolling. The homepage had a one-screen scene pager that was retired on 2026-10-14
  because it squeezed content out. Here only the tunnel handles swipes and the mouse wheel, and only while the
  page is at the top. The rest of the page scrolls normally.
- Noisy or laggy motion, which the owner has rejected before. The corridor's lights twinkle slowly and nothing
  flashes. Flights are short and eased.
- A page that is blank or broken without WebGL or JavaScript, while three.js is still loading, or for a screen
  reader, a search engine or an agent.
- New npm packages. three.js stays the vendored `assets/vendor/three@0.147.0/three.min.js` with its SRI hash,
  the same file Sterope uses.

## Approaches considered

All three were built as prototypes on one page and compared on a phone, each with 4 real and 15 sample works.

| Approach | How you reach work #12 | Trade-off |
| --- | --- | --- |
| Ring: screens on a turning drum, the front one plays | Swipe sideways or tap a tick in a strip | Easiest with one thumb, but a carousel is the most familiar look of the three |
| Constellation: works grouped by kind around hubs on a star field | Tap a light to fly to it | The most exploratory, but on a phone the overview shows 15 tiny panels |
| **Tunnel**: works hang one behind another down an LED corridor | Swipe up, scroll, or tap a tick in the depth meter | The most cinematic. It's a straight line, so the meter and the index below make jumping quick |

**Picked: Tunnel** (owner, 2026-11-29).

What sits below the tunnel:

- **A.** Nothing: the tunnel fills the page and this page has no footer.
- **B.** A short index of every work (one line each), then the usual footer.

**Picked: B** (owner, 2026-11-29). It keeps the footer the same on every page. It also gives a client who'd
rather skim a plain list of every work, and keeps every work's full text in the HTML for search engines and
agents.

## The design

### Page structure

1. **Header**: unchanged and fixed, with `--header-height` at 76px, or 68px on phones.
2. **`<h1>Work</h1>`**, first in `<main>`.
3. **The tunnel** (`<section class="work-tunnel">`): exactly `100svh` minus the header. It holds a `<canvas>`
   (aria-hidden), the text panel, the depth meter and a gesture hint that goes after the first move. The panel
   is rendered at build time with the first work, so the first screen has text before three.js arrives.
4. **All works** (`<section id="all-work">`): the heading, the intro sentence ("What Netria has built and
   published…"), then one `<li id="<slug>">` per work, in data order. Each entry has kind · year, the name (a
   link to `#<slug>`), the description, the links, the "how it was built" notes and the poster
   (`loading="lazy"`) if the work has one. It carries its recording's details as data attributes
   (`data-video`, `data-light`, `data-cover`); the poster is read from the entry's own `<img>`. The section and
   its entries get `scroll-margin-top: var(--header-height)`, the site's rule for anchor targets under the
   fixed header (styles.css:509).
5. **Footer**: unchanged.

The All works entries are the one copy of the content. The panel's build-time copy comes from the same
template, and work.js fills the panel by copying the chosen entry's contents (without its poster, and with the
name as plain text rather than a link) and reading its data attributes. There is no separate JSON copy of the
data.

### When the tunnel runs

The page has two states, keyed on a `work-live` class on `<html>`, the way the homepage keys its moth on
`pixels-live` (index.html:9, :106; pixels.js `stop()`).

- An inline line just before the tunnel adds `work-live` when `window.WebGL2RenderingContext` exists, and
  `CSS.supports` passes container queries (`container-type: size`) and `svh`, which the layout is made of. It
  runs before first paint, so the page never jumps from one state to the other on a normal load.
- The same inline line defines one small undo function: it removes `work-live`, puts the entries' ids back (see
  the next point) and, if the hash names a work, scrolls to that entry. It is the only way back to the list.
- three.js and work.js load with `defer`, three.js first. Each script tag has an `onerror` that calls the undo
  function.
- An inline line right after the All works list, run while the page is still parsing, moves each entry's `id` to
  `data-slug` while `work-live` is on. The browser then has no entry to jump to when the page opens on
  `/work/#xift`. (In Chrome that jump comes after the deferred scripts have run, so a scroll back to the top from
  work.js can't undo it; two reviewers reproduced this.)
- work.js wraps its whole start (`start().catch(stop)`, as pixels.js:258) and has one `stop()`. It runs after a
  failed start, a frame that throws, or a lost WebGL context that isn't restored within about 3 seconds. It
  removes what start added (the canvas, the listeners, any video), then calls the undo function.
- A lost context first only pauses rendering, with the panel left as it is. three.js already asks for the
  context back (r147 handles `webglcontextrestored`), and work.js redraws once it returns, so switching apps on
  a phone doesn't swap the page to the list.
- work.js asks for the context with `failIfMajorPerformanceCaveat`, so a software renderer gets the list instead
  of a slow tunnel. three.js only logs a shader that fails to compile, so after start work.js compiles the scene
  (`renderer.compile`) and checks each program's diagnostics, as pixels.js:135 checks its link status, and calls
  `stop()` if one failed.
- **With `work-live`**, the tunnel shows at full height from the first paint, and the h1 is visually hidden
  (the panel's eyebrow, "Work · 03 / 04", names the page). Each All works entry shows as one line: kind · year,
  name and primary link. The rest of the entry (description, other links, notes, poster) is `display: none`, so
  there are no invisible tab stops and no posters fetched twice. The panel is the readable copy of each work
  for screen readers. Search engines still read the full HTML, and agents have `/work.md`.
- **Without it** (no JS, no WebGL, a failed load or start), the tunnel section is hidden. The h1, the intro and
  every entry show in full, posters included. Unlike today's page, the list shows stills, not recordings.

### The tunnel scene (as in the prototype)

- **Corridor**: rings of square LED points every ~0.9 units, a brighter "gate" ring between works, and a few
  rails along the floor, walls and ceiling. Fog fades it out about four works ahead. The lights brighten a
  little while you fly and twinkle slowly at rest.
- **Works**: one 2:3 screen per work, spaced 7 units apart. The current work is centred. The ones ahead step
  out to alternating sides and turn slightly, so you can see what's coming. A screen fades out just before the
  camera would pass through it.
- **Screen shader**, shared by every screen: out of focus, a work is a green LED panel sampled from its picture.
  In focus, it resolves into the picture itself and its recording plays. For a light page like Family Clinic,
  the LEDs are inverted, so text lights up instead of the white background. The shaders don't declare a
  precision; three.js picks what the GPU supports.
- **Covers**: a work with no recording gets a cover drawn at runtime as an LED panel. The cover has a motif for
  its kind (app window, site, feed, writing with a score dial, automation flow, code), then its kind and name in
  the pixel font, drawn once the font has loaded (`document.fonts.load`). Decision models uses the writing
  motif. A poster that fails to load falls back to a cover too.
- **Recordings**: only the work in focus plays, and only once the tunnel settles on it, so flying past a work
  loads nothing. Videos are `muted` and `playsinline`, and the poster stays until the video is `playing`. If
  `play()` is refused (iOS Low Power Mode, some in-app browsers), it is tried again on the visitor's next tap or
  swipe. A recording is released once its work is more than one away. Poster textures load only for works
  inside the fog (about four ahead and one behind) and are disposed when they leave it.

### Moving through it

- **Who gets the gesture**: while the page is at the top, with the tunnel filling the screen under the header,
  the whole tunnel (the canvas and the panel) takes the wheel and vertical swipes, as in the prototype. Taps on
  the panel's buttons and links work as usual, and the open "More" text scrolls on its own. Once the page has
  scrolled down, the wheel and swipes scroll the page as normal everywhere, and scrolling back up brings the
  tunnel back.
- **Mouse wheel and trackpad** fly forward and back, and settle on a work when you stop; a gesture that moves 2px
  or more steps at least one work, so one notch of a mouse wheel flies to the next. Past the last work, the
  page scrolls, but only on a new gesture: the rest of a flick that reached the last work is swallowed until the
  wheel has been quiet for about 180ms (the same lock as the homepage pager's, cefeefc). Coming back, the same
  holds: when a scroll brings the page back to the top, the tunnel takes the wheel only from the next gesture,
  so the tail of that scroll doesn't rewind it. At the first work, scrolling up does what it would anyway:
  nothing.
- **Zoom** stays the browser's: a trackpad pinch (a wheel event with `ctrlKey`) and two-finger touches pass
  through.
- **Touch**: a vertical swipe flies, with a little momentum, up to 3 works per flick. Only one direction is ever
  handed to the page: at the last work, the next swipe up scrolls the page, with the browser's own momentum,
  while a swipe down still flies back. At the first work, a swipe down does nothing. The direction is decided on
  the swipe's first move, so a swipe back is never taken by the browser. `overscroll-behavior-y: none` on
  /work/, for `(pointer: coarse)` only, keeps Android's pull-to-refresh from reloading the page. (In Safari it
  would stop a mouse wheel the tunnel lets through from scrolling the page: WebKit bug 281300.)
- **Tap** an upcoming screen to fly to it. Tap the screen in focus to open its primary link in the same tab, as
  the current page does. While the phone menu is open, a tap only closes the menu (script.js closes it on any
  outside click and lets the click through). A touch is a tap only with the page at rest at the top, so one that
  stops a scroll's momentum opens nothing; a mouse click counts however far the page has scrolled.
- **Depth meter** on the right: one tick per work, with the current work highlighted. Tap a tick, or slide a
  finger along the meter, to fly there. The whole strip is the target, so it still works at 15 to 20 works.
- **Panel**: previous and next buttons, plus an "All works" link to `#all-work`.
- **Keyboard**: the panel's buttons, the meter's ticks (buttons) and the links. There are no custom keys, so the
  arrow keys scroll the page as everywhere else (the prototype's arrow keys are dropped). Previous, Next, More
  and All works stay in place when the work changes, so they keep focus and Next can be pressed again. At the
  ends, Previous and Next use `aria-disabled` rather than `disabled`, and More is never hidden while focused. If the
  focused element is itself replaced (a link of the previous work), focus moves to the panel (`tabindex="-1"`).
- **Screen readers**: a polite live region announces only the settled work's count and name.
- **Links to a work**: every work has a `slug`, which is also the id of its All works entry in the built HTML,
  so `/work/#xift` works without the tunnel too. With the tunnel running:
  - The entries' ids have moved to `data-slug` (see "When the tunnel runs"), so the browser doesn't jump. If
    the page opens with a hash that names a work, the tunnel starts there, with no flight. work.js matches the
    hash only by comparing it with the slugs; it never uses it as a selector or decodes it.
  - So that a shared link doesn't show the first work's text before switching, the inline `work-live` line also
    notes a hash on load, and the panel's build-time text stays hidden until work.js has filled it.
  - A click on a name in All works is handled by a click listener, not `hashchange`: it scrolls to the top,
    flies to that work, and moves focus to the panel (`focus({ preventScroll: true })`), so the next Tab starts
    from the tunnel, not from the bottom of the list.
  - A `hashchange` to a work's slug (typed in the address bar) flies there too.
  - When the tunnel settles on a work, the hash is updated with `history.replaceState`, so the back button isn't
    filled with steps.
  - Scroll restoration stays the browser's default. Back after the panel's "All works" link returns to the
    tunnel, and a reload keeps its place.
  - Hashes that name no work (`#main`, `#all-work`) are left to the browser and never move the tunnel.

### Text panel

- When the tunnel is **landscape** (wider than 1.1:1), at any width, phones held sideways included: a left
  column, about a third of the width (260px to 440px). The scene's centre shifts right with the camera's view
  offset, so the screen in focus sits in the free space.
- When it is **portrait**: a bottom sheet, 36% of the tunnel's height, between 210px and 270px.
- It shows the count (`03 / 04`), kind · year, the name in the pixel font, the description, the links, and the
  "how it was built" notes. The panel never overflows: the description is clamped to fit, and the notes sit
  behind a "More" button that opens the full text over the scene. In a short tunnel (a phone held sideways),
  the column shows only the count, the name, the buttons and More.
- When the work changes, the text crossfades over about 140ms.

### Reduced motion

Each gesture, tap or tick moves to one work and jumps there. There is no flight, no scrubbing while you drag, no
momentum, no camera sway, no twinkle, no speed glow and no crossfade. Recordings don't autoplay, so the poster
stays. The scene draws only when something changes.

### Rendering and power

- Rendering pauses when the tab is hidden or the tunnel has scrolled out of view (IntersectionObserver), and the
  playing recording pauses with it.
- At rest, the scene draws at most about 30 frames a second, enough for the twinkle. The context keeps the
  default `powerPreference`, so it doesn't wake a laptop's discrete GPU.
- **Slow devices**: device pixel ratio is capped at 2 with a fine pointer and 1.5 otherwise, the same line as
  pixels.js:210. There is no measured step-down: if the first milestone shows a phone struggling, one is added
  then. The tunnel never swaps to the plain list for being slow, since All works is one scroll away.

### The rest of the site

- **The visit-count prompt** (`count.js`, shown to EU/EEA visitors) must not cover the panel's links or the
  meter. CSS scoped to /work/ insets it from the right edge by the meter's width and, on portrait phones, moves
  it to the top of the tunnel. There it covers part of the scene until it's answered, which is the trade the
  owner accepted. Its z-index drops below the header's (styles.css:178) so the open phone menu stays on top.
  The prompt's logic, text and the shared `.count-ask` rule stay as they are, so it stays as prominent.
- **`count.js` passes `spa: false`** to Cloudflare's beacon. By default the beacon counts every same-page URL
  change as a page view (it listens to the Navigation API's `navigate` event), so each work the tunnel settled
  on would count as a visit. The site has no client-side routes, so nothing else changes, except that fragment
  links such as the skip link stop counting as extra page views. This was read from the beacon's code on
  2026-11-29 (Cloudflare's docs describe only a `pushState` hook); confirm it at the first milestone.
- **Agent copy** (`agents/work.njk`), **JSON-LD** and **`llms-full.txt`**: unchanged. They read
  `work.11tydata.json`.
- `work.js` stays in `STATIC` and `VERSIONED` in `eleventy.config.js`, so its URL carries a content hash.

### Data (`work.11tydata.json`)

Each entry keeps `name`, `kind`, `year`, `line`, `links`, `notes` and `demo` (`video`, `poster`, `light`). It
gains:

- `slug`: the hash for a link to the work, for example `sterope`, `family-clinic`, `xift` or `decision-models`.
- `cover`: the motif for its generated cover (`app`, `site`, `feed`, `writing`, `flow` or `code`). Required on
  an entry with no `demo`; optional otherwise (a cover there is only the fallback for a poster that fails to
  load, and uses `app` when unset).

The `stage` field is removed. Xift gets a `demo` (see below). Decision models has neither a `demo` nor anything
else to show, so it gets `"cover": "writing"`.

### Xift recording

Record Xift's feed loop from the built article page, `/articles/decision-model-x-feed/` (its inline figure is
the only copy left once the include goes), as `assets/xift-demo.mp4` with a poster `assets/xift-demo.jpg`. Use
the same portrait 2:3 frame and size as the other two (900×1350) and keep it under 3 MB. Record it frame by
frame: before each screenshot, pause every animation from `document.getAnimations()` and set its
`currentTime` to k·T/N for frame k < N, so one full loop of length T is N frames with no doubled seam frame.
The poster is the still frame (the loop's base styles with its animations removed, styles.css:1484-1486), not
frame 0, which is blank (styles.css:1753-1757). Pipe the frames to ffmpeg as
`~/Development/scratch/rgs-dump/harness/clinic-demo-record.mjs` does, without its fades (the loop fades itself),
so it repeats seamlessly. The article keeps its live CSS loop.

### What goes away

- The pinned preview pane, the per-work stages and the hover-following script.
- `_includes/xift-hook.html`: only the Work page included it (the article has its own inline copy). Its sync
  test (`tests/work.test.mjs:68-72`) goes with it.
- The old Work page CSS between its markers in `styles.css`.
- The README lines for `_includes/`, `work.njk` and `work.js` are updated to describe the tunnel.

### Tests (`tests/work.test.mjs`, rewritten)

Contract tests in the existing style (one real build, regexes over the built HTML and the sources):

- Inside the `#all-work` section: every work's name, links and notes. On the whole page, every local `src`,
  `href`, `poster` and `data-video` resolves (three.min.js and work.js included), and every `href="#…"` points
  at an id that exists.
- Every id on the built page is unique, and every slug is present and URL-safe.
- Each video is under 3 MB. Each entry with a `demo` carries its poster with `loading="lazy"`. Every entry
  without a `demo` has a `cover`, and every `cover` is a known motif.
- CSS: without `work-live` the tunnel is hidden; with it, an entry's description, other links, notes and poster
  are `display: none`. `#all-work` and its entries have `scroll-margin-top`.
- work.js plays a recording only when reduced motion is off (today's pin, tests/work.test.mjs:58-59).
- `<h1>Work</h1>` comes before the tunnel, and the intro sentence sits inside All works.
- The inline `work-live` line comes before the tunnel, and the id-moving line comes right after the All works
  list. `overscroll-behavior-y: none` is scoped to /work/ and `(pointer: coarse)`. three.js loads from the
  vendored file with its SRI hash, `defer`, before work.js, and both script tags carry the `onerror`. There are
  no other external scripts and no iframes.
- The built page has no `<video>` (work.js creates them).
- The footer and the "All works" section come after the tunnel.
- `count.js` passes `spa: false`.
- The navigation, sitemap and `llms.txt` tests stay as they are.

## Left to the builder

- How `work.js` is organised, the exact shader and point-count numbers (start from the prototype), and how to
  draw the compact All works line.
- How to hand the forward swipe at the last work to the page with native momentum. For example, `touch-action:
  pan-y` on the tunnel at the last work only, with a non-passive `touchmove` that cancels a downward swipe on
  its first move. Or, if it proves simpler at the first milestone, a native scroll-snap container (one snap
  point per work) over the canvas: it brings native momentum and gesture latching, as long as the rules in
  "Moving through it" still hold.
- Where exactly the visit-count prompt sits on /work/.
- The Xift recording's composition within the 2:3 frame.

## Before merging

- **First milestone:** the bare scene (corridor, screens, one playing recording) goes to the owner's phone
  before the polish. That way a speed problem shows up early. *(Builder's call.)*
- The owner checks the finished branch on their own phone, upright and sideways (served from the Mac, or as a
  preview artifact). The prototype's phone speed was never measured, and the 1.5 pixel-ratio cap on touch
  screens is the only safety for phones the owner can't test.
- The owner's phone is Android, so also check WebKit: Playwright's WebKit on the Mac, plus an iPhone (Safari and
  X's in-app browser) if one is at hand. If not, the report names iOS as untested.
- **Browser checks** in Playwright, Chromium and WebKit, kept as a script beside the branch. The contract
  tests can't see these, and the design review could settle them only by running Chrome:
  - a cold load of `/work/#xift`, with three.js slowed, stays on the tunnel at Xift with no jump;
  - Back after the panel's "All works" link returns to the tunnel;
  - at the last work, a touch swipe up scrolls the page and a swipe down flies back, with no reload;
  - a lost context (`WEBGL_lose_context`) pauses the scene and recovers;
  - moving between works sends no extra page view to the beacon (`spa: false`).
- A code review of the branch, then the council call, as the owner's global instructions require.
- Merging to `main` deploys to www.netria.dev.
