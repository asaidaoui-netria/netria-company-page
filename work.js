// The Catalog's tunnel: one screen per work down an LED corridor, drawn with three.js (the global THREE,
// vendored r147), above the plain All works index. work.njk adds work-live before first paint wherever WebGL2,
// container queries and svh exist, and only then does this run. start() builds the scene; stop() takes all of it
// down and hands the page back to the list through workOff(), after a failed start, a frame that throws, or a
// context lost for good.
// Ported from the Tunnel prototype (scratch/work-page-prototypes/index.html).

const REDUCE = matchMedia("(prefers-reduced-motion: reduce)"); // read live: it can change while the page is open
const $ = (s) => document.querySelector(s);
const tunnel = $(".work-tunnel"), canvas = $(".work-tunnel canvas"), panel = $(".work-panel");
const prevButton = $(".work-prev"), nextButton = $(".work-next"), countText = $(".work-count span");
const ticks = [...document.querySelectorAll(".work-meter button")];
const entry = $(".work-entry"), more = $(".work-more"), say = $(".work-say");

// The works, read from All works: the index is the one source of their words and media.
const works = [...document.querySelectorAll(".work-index > li")].map((li) => ({
    li,
    slug: li.dataset.slug,
    name: li.querySelector(".work-name").textContent.trim(),
    kind: li.querySelector(".work-kind").textContent.replace(/ · [^·]*$/, ""), // "Web app · 2026" without the year
    video: li.dataset.video ?? null,
    poster: li.querySelector(".work-poster")?.getAttribute("src") ?? null,
    light: "light" in li.dataset,
    cover: li.dataset.cover ?? "app",
}));
// The work a hash names ("#xift"), or -1: the one way a hash is read, and it is only ever compared with the slugs.
const slugAt = (hash) => works.findIndex((w) => "#" + w.slug === hash);

const W_S = 2, H_S = 3; // a screen, in world units: 2:3 like the recordings
const S = 7, HW = 3.4, HH = 2.6; // works 7 units apart, in a corridor 6.8 wide and 5.2 high
const TAN = 2 * Math.tan((17.5 * Math.PI) / 180); // the camera's 35° field of view

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const pad = (n) => String(n).padStart(2, "0");
const hashStr = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- state
// s is the camera's position in works; target is where it settles; current is the work it is nearest.
const view = { s: -1.6, target: 0, current: 0, dragging: false };
const items = []; // one screen per work: { mesh, mat, focus }
const textures = []; // each screen's picture while it is near (poster or cover), so a recording can hand back to it
const time = { value: 0 }, still = { value: 0 }; // uniforms every screen shares: twinkle clock, reduced motion
const sway = { x: 0, y: 0, tx: 0, ty: 0 };
const why = { hidden: false, away: false, lost: false }; // what pauses rendering
const observers = [], ac = new AbortController(), { signal } = ac;
let renderer, scene, camera, walls, area = { x: 0, y: 0, w: 1, h: 1 }, W = 1, H = 1, dist = 12;
let paused = false, stopped = false, raf = 0, dirty = true, last = 0, lastS = view.s, settledOn = null, lossTimer;
const videos = []; // per work, once its recording has been asked for: { v, t }
const media = document.createElement("div"); // the videos sit here, 1px and clipped: display: none stops iOS decoding
let retryPlay = false, fade = 0, refocus = false, reduced = REDUCE.matches;

// Errors in listeners and timers hand back the list, as a throw inside a frame does.
const guard = (f) => (...a) => { try { return f(...a); } catch (e) { stop(e); } };

// ---------------------------------------------------------------- the panel and the recordings
// A new work in focus: More closes, every recording stops, and the panel's words crossfade to the new work's (at
// once with reduced motion, or for the work a link starts on, whose panel shows no other work first).
function onCurrent(i) {
    refocus ||= entry.contains(document.activeElement); // noted before More closes: a hidden note loses its focus
    setOpen(false);
    halt(i);
    clearTimeout(fade);
    if (REDUCE.matches || document.documentElement.classList.contains("work-hash")) return fill(i);
    entry.classList.add("is-out");
    fade = setTimeout(guard(() => fill(i)), 140);
}

// Settled on a work: say so (once: settling back on the same work isn't news), put it in the address (replacing
// the history entry, so Back isn't filled with steps), and play its recording.
function onSettle(i) {
    const text = `Work ${i + 1} of ${works.length}: ${works[i].name}`, hash = "#" + works[i].slug;
    if (say.textContent !== text) say.textContent = text;
    // Only the fragment changes (the hash is resolved against the page's own address, whatever a <base> says), and
    // the address is a convenience: where it can't be rewritten, the tunnel goes on. Until the page has loaded, a
    // link to another part of it (/catalog/#articles) keeps its hash: the browser may not have scrolled there yet,
    // and would look for the work's id instead (moved to data-slug, so the page would stay on the tunnel).
    const elsewhere = location.hash.length > 1 && slugAt(location.hash) < 0 && document.readyState !== "complete";
    if (location.hash !== hash && !elsewhere) try { history.replaceState(null, "", new URL(hash, location.href).href); } catch {}
    playFocused();
}

// The recording pauses and resumes with the tunnel (a hidden tab, the tunnel out of view, a lost context).
function onPaused(p) {
    try {
        if (p) videos.forEach(({ v }) => v.pause());
        else playFocused();
    } catch (e) {
        stop(e);
    }
}

// The panel's words and links come from the work's All works entry. If focus was on a link that goes (and has
// not moved on elsewhere since), it moves to the panel.
function fill(i) {
    const li = works[i].li, had = refocus || entry.contains(document.activeElement);
    refocus = false;
    for (const k of ["kind", "name", "line"]) entry.querySelector(".work-" + k).textContent = li.querySelector(".work-" + k).textContent.trim();
    entry.querySelector(".work-links").replaceWith(li.querySelector(".work-links").cloneNode(true));
    entry.querySelector(".work-notes")?.remove();
    const notes = li.querySelector(".work-notes");
    if (notes) entry.append(notes.cloneNode(true));
    entry.classList.remove("is-out");
    fitLine();
    if (had && document.activeElement === document.body) panel.focus({ preventScroll: true });
}

// The closed panel shows as many whole lines of the description as the space it has left holds (none, if a long
// name takes it all: then it takes no room but stays for screen readers), up to the stylesheet's cap. Open, the
// description is shown in full.
function fitLine() {
    const line = entry.querySelector(".work-line");
    line.style.removeProperty("-webkit-line-clamp");
    line.style.removeProperty("max-height");
    if (panel.classList.contains("is-open")) return;
    const n = Math.floor(line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight) + 0.02);
    if (n) line.style.setProperty("-webkit-line-clamp", n);
    else line.style.maxHeight = "0";
}

function setOpen(open) {
    panel.classList.toggle("is-open", open);
    more.textContent = open ? "Less" : "More";
    more.setAttribute("aria-expanded", String(open));
    fitLine();
}

// The settled work's recording plays, unless motion is reduced or the tunnel is paused; it is made the first
// time it may play. A refused play() (iOS Low Power Mode, some in-app browsers) is tried again on the next tap
// or swipe.
function playFocused() {
    const i = settledOn, w = works[i];
    if (!w?.video || REDUCE.matches || paused) return;
    const { v } = (videos[i] ??= recording(i));
    if (!v.hasAttribute("src")) v.src = w.video;
    v.play().catch((e) => { if (e.name === "NotAllowedError") retryPlay = true; });
}

// The screen keeps its picture until the video is playing.
function recording(i) {
    const v = document.createElement("video"), t = new THREE.VideoTexture(v);
    v.muted = true;
    v.playsInline = true;
    v.loop = true;
    v.preload = "auto";
    // halt() pauses every recording when the work in focus changes, so a playing one for the work in focus is its
    // own, even if the tunnel has moved a little since (a step there and back) and not settled again.
    v.addEventListener("playing", guard(() => {
        if (view.current !== i) return;
        t.needsUpdate = true; // its current frame now: three.js would otherwise wait for the first frame callback
        items[i].mat.uniforms.map.value = t;
        requestDraw();
    }), { signal });
    media.append(v);
    return { v, t };
}

// Every recording stops and its screen shows its picture again; those more than one work from i let go of
// their file and their GPU copy (three.js uploads it again when it next plays).
function halt(i = view.current) {
    videos.forEach(({ v, t }, k) => {
        v.pause();
        const u = items[k].mat.uniforms;
        if (u.map.value === t) u.map.value = textures[k];
        if (Math.abs(k - i) > 1 && v.hasAttribute("src")) {
            v.removeAttribute("src");
            v.load();
            t.dispose();
        }
    });
}

// ---------------------------------------------------------------- covers
// A work without a recording gets a cover drawn as an LED panel: a motif for its kind, then its kind and name.
// 50×75 LEDs at 12 px, like the homepage moth's pixels.
function drawCover(w) {
    const c = Object.assign(document.createElement("canvas"), { width: 600, height: 900 });
    const g = c.getContext("2d"), U = 12, r = rng(hashStr(w.name));
    g.fillStyle = "#060907"; g.fillRect(0, 0, 600, 900);
    g.fillStyle = "rgba(99,255,114,0.06)";
    for (let y = 0; y < 75; y++) for (let x = 0; x < 50; x++) g.fillRect(x * U + 3, y * U + 3, U - 6, U - 6);
    const lit = (x, y, a = 0.9) => { g.fillStyle = `rgba(99,255,114,${a})`; g.fillRect(x * U + 1, y * U + 1, U - 2, U - 2); };
    const h = (x0, x1, y, a) => { for (let x = x0; x <= x1; x++) lit(x, y, a); };
    const v = (x, y0, y1, a) => { for (let y = y0; y <= y1; y++) lit(x, y, a); };
    const box = (x0, y0, x1, y1, a) => { h(x0, x1, y0, a); h(x0, x1, y1, a); v(x0, y0, y1, a); v(x1, y0, y1, a); };
    const fill = (x0, y0, x1, y1, a) => { for (let y = y0; y <= y1; y++) h(x0, x1, y, a); };
    const motifs = {
        app() {
            box(5, 8, 44, 52, 0.5); h(5, 44, 12, 0.5); [7, 9, 11].forEach((x) => lit(x, 10, 0.95));
            v(15, 13, 51, 0.35); [16, 19, 22, 25].forEach((y, i) => h(7, 9 + ((i * 3) % 4), y, 0.55));
            [16, 19].forEach((y) => h(18, 18 + 10 + Math.floor(r() * 14), y, 0.8));
            const base = 49;
            for (let k = 0; k < 6; k++) { const bh = 5 + Math.floor(r() * 16); fill(19 + k * 4, base - bh, 20 + k * 4, base, k === 3 ? 1 : 0.7); }
            h(18, 42, base + 1, 0.4);
        },
        site() {
            box(5, 8, 44, 52, 0.5); h(5, 44, 12, 0.5); fill(7, 9, 9, 11, 0.95);
            [[29, 31], [33, 35], [37, 42]].forEach(([a, b]) => h(a, b, 10, 0.5));
            fill(8, 16, 36, 18, 0.95); fill(8, 20, 27, 22, 0.95);
            h(8, 32, 25, 0.4); h(8, 28, 27, 0.4); fill(8, 30, 16, 32, 0.9);
            [8, 20, 32].forEach((x) => { box(x, 37, x + 10, 49, 0.45); fill(x + 2, 39, x + 8, 42, 0.6); h(x + 2, x + 7, 45, 0.35); });
        },
        feed() {
            let y = 7;
            while (y < 50) {
                if (r() < 0.45) { fill(6, y, 13, y, 0.85); h(15, 43, y, 0.2); y += 3; }
                else { box(6, y, 43, y + 6, 0.45); fill(8, y + 2, 9, y + 3, 0.95); h(12, 30 + Math.floor(r() * 10), y + 2, 0.75); h(12, 22 + Math.floor(r() * 12), y + 4, 0.5); y += 9; }
            }
        },
        writing() {
            fill(6, 8, 34, 9, 0.95);
            for (let y = 13; y <= 28; y += 3) h(6, 30 + Math.floor(r() * 13), y, 0.5);
            const cx = 25, cy = 50, R = 13, score = 0.78;
            for (let k = 0; k <= 60; k++) { const a = Math.PI * (1 - k / 60); lit(Math.round(cx + Math.cos(a) * R), Math.round(cy - Math.sin(a) * R), k / 60 <= score ? 0.95 : 0.25); }
            const na = Math.PI * (1 - score);
            for (let k = 0; k < R - 3; k++) lit(Math.round(cx + Math.cos(na) * k), Math.round(cy - Math.sin(na) * k), 0.9);
        },
        flow() {
            const nodes = [[6, 10], [34, 10], [20, 24], [6, 38], [34, 38]];
            const hot = Math.floor(r() * nodes.length);
            const mid = ([x, y]) => [x + 4, y + 3];
            [[0, 2], [1, 2], [2, 3], [2, 4]].forEach(([a, b]) => { const [x0, y0] = mid(nodes[a]), [x1, y1] = mid(nodes[b]); v(x0, Math.min(y0, y1), Math.max(y0, y1), 0.3); h(Math.min(x0, x1), Math.max(x0, x1), y1, 0.3); });
            nodes.forEach(([x, y], i) => (i === hot ? fill : box)(x, y, x + 8, y + 6, i === hot ? 0.95 : 0.6));
        },
        code() {
            const indent = [0, 1, 2, 2, 1, 2, 3, 3, 2, 1, 0, 1, 2, 1, 0];
            indent.forEach((d, i) => { const y = 8 + i * 3, x = 6 + d * 3; lit(x, y, 0.95); h(x + 2, x + 6 + Math.floor(r() * 18), y, 0.55); });
        },
    };
    (motifs[w.cover] || motifs.app)();
    g.textBaseline = "alphabetic";
    g.fillStyle = "#63ff72"; g.font = '24px "Fusion Pixel", monospace';
    g.fillText(w.kind.toUpperCase(), 48, 708);
    g.fillStyle = "#f2f5f1"; g.font = '48px "Fusion Pixel", monospace';
    const lines = [];
    let cur = "";
    for (const word of w.name.split(" ")) { const t = cur ? cur + " " + word : word; if (g.measureText(t).width > 504 && cur) { lines.push(cur); cur = word; } else cur = t; }
    lines.push(cur);
    lines.slice(0, 3).forEach((l, i) => g.fillText(l, 48, 768 + i * 54));
    return c;
}

// ---------------------------------------------------------------- screens and the corridor
// The one screen shader. Out of focus a work is a green LED panel sampled from its picture; in focus it resolves
// into the picture itself. A light page's LEDs are inverted (uInvert), so its text lights up, not its background.
const SCREEN_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SCREEN_FRAG = `
uniform sampler2D map; uniform float uFocus, uTime, uSeed, uAlpha, uDim, uReduce, uInvert;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
    vec2 uv = vUv;
    float f = clamp(uFocus, 0.0, 1.0);
    float cells = mix(24.0, 220.0, f * f);
    vec2 grid = vec2(cells, cells * 1.5);
    vec2 cell = floor(uv * grid);
    vec2 cuv = (cell + 0.5) / grid;
    vec3 tex = texture2D(map, mix(cuv, uv, smoothstep(0.55, 1.0, f))).rgb;
    float lum = dot(tex, vec3(0.299, 0.587, 0.114));
    vec2 fr = abs(fract(uv * grid) - 0.5);
    float led = 1.0 - smoothstep(0.30, 0.42, max(fr.x, fr.y));
    float tw = mix(0.78 + 0.22 * sin(uTime * 1.5 + hash(cell + uSeed) * 6.283), 1.0, uReduce);
    vec3 green = vec3(0.388, 1.0, 0.447);
    float l = mix(lum, 1.0 - lum, uInvert);
    vec3 ledCol = green * (0.05 + 0.9 * pow(l, 0.7)) * mix(led, 1.0, smoothstep(0.2, 0.6, f)) * tw;
    vec3 col = mix(ledCol, tex, smoothstep(0.35, 0.95, f));
    vec2 e = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.0, 0.01, min(e.x * 1.5, e.y));
    col += green * border * (0.22 + 0.4 * (1.0 - f));
    gl_FragColor = vec4(col * uDim, uAlpha);
}`;

function screen(w) {
    const mat = new THREE.ShaderMaterial({
        uniforms: {
            map: { value: null }, uFocus: { value: 0 }, uTime: time, uSeed: { value: (hashStr(w.name) % 997) / 10 },
            uAlpha: { value: 1 }, uDim: { value: 1 }, uReduce: still, uInvert: { value: 0 },
        },
        vertexShader: SCREEN_VERT, fragmentShader: SCREEN_FRAG, transparent: true, depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W_S, H_S), mat);
    mesh.renderOrder = 1; // after the corridor, so the rails behind a screen don't show through it
    scene.add(mesh);
    return { mesh, mat, focus: 0 };
}

// Rings of square LED points every 0.9 units, a brighter gate ring between works, and rails along the floor,
// walls and ceiling. The points fade with distance, brighten while the camera flies (uBoost) and twinkle slowly:
// each dims by up to 30% and back over about 8 seconds, out of step with its neighbours (none with reduced
// motion). The fog fades the rails about four works ahead.
function corridor(n) {
    const pos = [], bright = [];
    const ring = (z, b, spacing) => {
        for (let x = -HW; x <= HW + 1e-6; x += spacing) { pos.push(x, -HH, z, x, HH, z); bright.push(b * 1.6, b * 0.6); }
        for (let y = -HH + spacing; y < HH; y += spacing) { pos.push(-HW, y, z, HW, y, z); bright.push(b, b); }
    };
    const zEnd = -(n - 1) * S - 40;
    for (let z = 14; z > zEnd; z -= 0.9) ring(z, 0.17, 0.4);
    for (let i = 0; i <= n; i++) ring(-i * S + S / 2, 0.85, 0.2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("aBright", new THREE.Float32BufferAttribute(bright, 1));
    const r = rng(bright.length);
    geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(bright.map(() => r()), 1));
    walls = new THREE.Points(geo, new THREE.ShaderMaterial({
        uniforms: { uSize: { value: 1.8 }, uBoost: { value: 0 }, uTime: time, uReduce: still },
        vertexShader: `attribute float aBright, aSeed; uniform float uSize, uTime, uReduce; varying float vA;
            void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z; gl_Position = projectionMatrix * mv;
            gl_PointSize = uSize * clamp(9.0 / d, 0.7, 2.4);
            float tw = 1.0 - (1.0 - uReduce) * 0.3 * (0.5 + 0.5 * sin(uTime * 0.8 + aSeed * 6.283));
            vA = aBright * tw * (1.0 - smoothstep(0.0, 36.0, d)) * smoothstep(0.3, 2.0, d); }`,
        fragmentShader: `uniform float uBoost; varying float vA; void main(){ gl_FragColor = vec4(0.388, 1.0, 0.447, vA * (1.0 + uBoost)); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const rails = [];
    for (let x = -HW; x <= HW + 1e-6; x += HW / 4) rails.push(x, -HH, 14, x, -HH, zEnd);
    for (const [x, y] of [[-HW, HH], [HW, HH], [-HW, 0], [HW, 0]]) rails.push(x, y, 14, x, y, zEnd);
    const railGeo = new THREE.BufferGeometry();
    railGeo.setAttribute("position", new THREE.Float32BufferAttribute(rails, 3));
    scene.add(walls, new THREE.LineSegments(railGeo, new THREE.LineBasicMaterial({ color: 0x63ff72, transparent: true, opacity: 0.22, depthWrite: false })));
    scene.fog = new THREE.Fog(0x050706, 6, 34);
}

// ---------------------------------------------------------------- pictures
function cover(w) {
    const t = new THREE.CanvasTexture(drawCover(w));
    t.anisotropy = 4;
    return t;
}

// A work's poster, or its cover when it has none or the poster fails to load. A light page is inverted only
// once its poster is in: inverted, a screen with nothing on it yet would glow solid green.
function picture(i) {
    const w = works[i], u = items[i].mat.uniforms;
    if (!w.poster) return cover(w);
    const t = new THREE.TextureLoader().load(w.poster, () => {
        if (textures[i] !== t) return; // it left the fog, or the tunnel stopped, while it loaded
        u.uInvert.value = +w.light;
        requestDraw();
    }, undefined, () => {
        if (textures[i] !== t) return;
        t.dispose();
        textures[i] = cover(w);
        if (u.map.value === t) u.map.value = textures[i];
        requestDraw();
    });
    t.anisotropy = 4;
    return t;
}

// Pictures load only for the works inside the fog, one behind to four ahead, and go when they leave it.
function loadPictures() {
    items.forEach(({ mat }, i) => {
        const d = i - view.current, near = d >= -1 && d <= 4;
        if (near && !textures[i]) mat.uniforms.map.value = textures[i] = picture(i);
        else if (!near && textures[i]) {
            textures[i].dispose();
            textures[i] = mat.uniforms.map.value = null;
            mat.uniforms.uInvert.value = 0;
        }
    });
}

// ---------------------------------------------------------------- layout
// Camera distance at which a w×h screen fills frac of the scene area.
const fitDistance = (w, h, frac) => Math.max((h * H) / (area.h * frac * TAN), (w * H) / (area.w * frac * TAN));

// The scene area is the part of the tunnel the panel leaves free: right of the column in a landscape tunnel, above
// the sheet in a portrait one. It is in CSS px from the canvas's top-left. The work in focus is centred in it, and
// the meter and the hint sit against it (--ax, --ay, --aw, --ah).
function computeArea() {
    const t = tunnel.getBoundingClientRect();
    if (!t.width || !t.height) return; // the tunnel is hidden
    setOpen(false); // the area is measured beside the closed panel, and the description fitted to it
    const p = panel.getBoundingClientRect();
    W = t.width;
    H = t.height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia("(pointer: fine)").matches ? 2 : 1.5));
    renderer.setSize(W, H, false);
    walls.material.uniforms.uSize.value = 1.8 * renderer.getPixelRatio();
    // Landscape by the panel's container query, min-aspect-ratio: 11/10 (inclusive).
    // At least 1px each way, should the sheet cover a tunnel under 210px tall.
    area = W * 10 >= H * 11 ? { x: p.right - t.left, y: 0, w: Math.max(1, t.right - p.right), h: H } : { x: 0, y: 0, w: W, h: Math.max(1, p.top - t.top) };
    camera.aspect = W / H;
    camera.setViewOffset(W, H, W / 2 - area.x - area.w / 2, H / 2 - area.y - area.h / 2, W, H);
    camera.updateProjectionMatrix();
    dist = fitDistance(W_S, H_S, 0.72);
    for (const [k, v] of Object.entries({ ax: area.x, ay: area.y, aw: area.w, ah: area.h })) tunnel.style.setProperty("--" + k, v + "px");
    if (!paused) draw(0); // setSize cleared the canvas: fill it now, so a resize shows no blank frame
    requestDraw();
}

// ---------------------------------------------------------------- moving
function goTo(i, { jump = REDUCE.matches } = {}) {
    view.target = clamp(i, 0, works.length - 1);
    if (jump) lastS = view.s = view.target; // a jump has no speed to glow with
    requestDraw();
}

// The count, the meter and the steps follow the work in focus.
function setCurrent(i) {
    view.current = i;
    countText.textContent = `${pad(i + 1)} / ${pad(works.length)}`;
    ticks.forEach((b, k) => b.setAttribute("aria-current", String(k === i)));
    prevButton.setAttribute("aria-disabled", String(i === 0));
    nextButton.setAttribute("aria-disabled", String(i === works.length - 1));
    loadPictures();
    onCurrent(i);
}

function update(dt, reduce) {
    const n = works.length;
    if (!view.dragging) view.s = reduce || Math.abs(view.s - view.target) < 0.002 ? view.target : damp(view.s, view.target, 5, dt);
    const c = clamp(Math.round(view.s), 0, n - 1);
    if (c !== view.current) setCurrent(c);
    if (view.dragging || view.s !== view.target || !Number.isInteger(view.target)) settledOn = null;
    else if (settledOn !== view.target) onSettle((settledOn = view.target));
    // Motion reduced, or allowed again, while the page is open: the recording stops or plays. A frame notices,
    // not the change event, which Chrome skips when REDUCE.matches was read since the change (as each frame does).
    if (reduce !== reduced) (reduced = reduce) ? halt() : playFocused();

    // The work in focus is centred; the ones ahead step out to alternating sides and turn a little, and a screen
    // fades out just before the camera would pass through it.
    const camZ = -view.s * S + dist;
    items.forEach((it, i) => {
        const k = smooth(0, 1, Math.abs(i - view.s)), side = i % 2 ? 1 : -1, dz = camZ + i * S, u = it.mat.uniforms;
        it.mesh.position.set(side * 1.8 * k, 0, -i * S);
        it.mesh.rotation.y = -side * 0.38 * k;
        u.uAlpha.value = smooth(dist * 0.55, dist * 0.9, dz) * (1 - smooth(S * 3, S * 4.6, dz));
        u.uDim.value = 1 - 0.55 * smooth(dist, dist + S * 3, dz);
        it.focus = reduce ? +(i === view.current) : damp(it.focus, +(i === view.current), 5, dt);
        u.uFocus.value = it.focus;
    });
    // Reduced motion: no twinkle, no speed glow, no sway.
    time.value += reduce ? 0 : dt;
    still.value = +reduce;
    walls.material.uniforms.uBoost.value = reduce ? 0 : Math.min(1.2, (Math.abs(view.s - lastS) / Math.max(dt, 1e-3)) * 0.35);
    lastS = view.s;
    sway.x = reduce ? 0 : damp(sway.x, sway.tx, 3, dt);
    sway.y = reduce ? 0 : damp(sway.y, sway.ty, 3, dt);
    camera.position.set(sway.x * 0.45, 0.2 + sway.y * 0.3, camZ);
    camera.lookAt(sway.x * 0.1, 0, camZ - 14);
}

// ---------------------------------------------------------------- the loop
// While the camera moves, every frame draws; at rest about 30 a second, enough for the twinkle. With reduced
// motion only a change draws (requestDraw), and the loop sleeps in between. Nothing runs while paused.
function requestDraw() {
    dirty = true;
    if (!raf && !paused && !stopped) raf = requestAnimationFrame(frame);
}

function frame(now) {
    raf = 0;
    if (paused || stopped) return;
    const reduce = REDUCE.matches;
    if (dirty || reduce !== reduced || (!reduce && (view.dragging || view.s !== view.target || now - last > 30))) {
        draw(Math.min(0.05, (now - last) / 1000));
        last = now;
    }
    if (!reduce && !stopped) raf = requestAnimationFrame(frame);
}

// One update and render; a throw (a bug in a hook, say) hands back the list.
function draw(dt) {
    dirty = false;
    try {
        update(dt, REDUCE.matches);
        renderer.render(scene, camera);
    } catch (e) {
        stop(e);
    }
}

function setPaused(key, value) {
    why[key] = value;
    const p = why.hidden || why.away || why.lost;
    if (p === paused) return;
    paused = p;
    onPaused(p);
    requestDraw();
}

// ---------------------------------------------------------------- gestures
// While the page is at the top, the tunnel (canvas and panel alike) takes the wheel and vertical swipes; once the
// page has scrolled, they scroll it. The page also gets a gesture that goes on from the last work, a pinch (a
// wheel with ctrlKey, or two fingers), and the open panel while More's text has more to show (it scrolls on its
// own, overscroll-behavior: contain). A gesture's owner is decided on its first event and keeps it to the end, so
// the tail of a flick never changes hands.
const hint = $(".work-hint"), meter = $(".work-meter");
const pinned = () => scrollY < 1;
const atLast = () => Math.round(view.target) >= works.length - 1;
const onMore = (el) => el.closest(".work-panel.is-open") && panel.scrollHeight > panel.clientHeight;
let wheelMine = false, lastWheelAt = -Infinity, lastScrollAt = -Infinity, snap = 0, wheelFrom = 0;
let swipeMine = false, pull = null, down = null; // the touch swipe's owner, the drag, the press on the canvas

// Inputs move the tunnel through here, or drag it: the first move takes the hint away.
function fly(i, o) {
    hint.hidden = true;
    goTo(i, o);
}

// The screen under a point (client px), or -1; one still faint in the fog doesn't count.
function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera({ x: ((clientX - r.left) / r.width) * 2 - 1, y: 1 - ((clientY - r.top) / r.height) * 2 }, camera);
    const hit = ray.intersectObjects(items.map((it) => it.mesh), false).find((h) => h.object.material.uniforms.uAlpha.value > 0.3);
    return hit ? items.findIndex((it) => it.mesh === hit.object) : -1;
}

// A wheel gesture is a run of events under 180ms apart. The page's own scrolling counts as part of one, so a
// scroll that brings the page back to the top keeps its tail. One that starts mostly sideways stays the page's (a
// trackpad's Back and Forward). The tunnel moves target by deltaY / 280 and settles after 150ms of quiet on the
// nearest work, or, if that is the work it settled from, on the next one its way once it has gone 2px (ruling R23:
// one mouse notch, 100px or a slow Mac's few, steps a work; a 1px stray doesn't); the gesture goes on from there.
// With reduced motion a gesture jumps one work.
function onWheel(e) {
    if (e.ctrlKey) return;
    const fresh = e.timeStamp - Math.max(lastWheelAt, lastScrollAt) >= 180;
    lastWheelAt = e.timeStamp;
    if (fresh) {
        wheelMine = e.cancelable && pinned() && Math.abs(e.deltaX) <= Math.abs(e.deltaY) && !onMore(e.target) &&
            !(e.deltaY > 0 && atLast());
        wheelFrom = Math.round(view.target);
    }
    if (!wheelMine) return;
    e.preventDefault();
    if (REDUCE.matches) {
        if (fresh) fly(Math.round(view.target) + Math.sign(e.deltaY), { jump: true });
        return;
    }
    hint.hidden = true;
    view.target = clamp(view.target + (e.deltaY * (e.deltaMode ? 30 : 1)) / 280, -0.3, works.length - 0.7);
    requestDraw();
    clearTimeout(snap);
    snap = setTimeout(guard(() => {
        const d = view.target - wheelFrom, k = Math.round(view.target);
        goTo(k === wheelFrom && Math.abs(d) >= 2 / 280 ? wheelFrom + Math.sign(d) : k);
        wheelFrom = view.target;
    }), 150);
}

// A drag, by one finger or the mouse, once it has gone 6px: the camera follows it (half the scene area's height
// per work), then flings on with the speed it had in its last 80ms, up to 3 works. With reduced motion it jumps
// one work instead.
function dragFrom(y, t) {
    pull = { y, t, v: 0, moved: 0, jumped: false };
}

function dragTo(y, t) {
    const dy = y - pull.y;
    pull.v = pull.v * 0.7 + (dy / Math.max(1, t - pull.t)) * 1000 * 0.3;
    [pull.y, pull.t] = [y, t];
    if ((pull.moved += Math.abs(dy)) <= 6) return;
    hint.hidden = true;
    if (REDUCE.matches) {
        if (!pull.jumped) fly(Math.round(view.target) - Math.sign(dy), { jump: true });
        pull.jumped = true;
        return;
    }
    view.dragging = true;
    view.s = view.target = clamp(view.s - dy / (area.h * 0.5), -0.4, works.length - 0.6);
    requestDraw();
}

function dragEnd(t) {
    if (view.dragging) goTo(Math.round(view.s - clamp(((t - pull.t > 80 ? 0 : pull.v) / (area.h * 0.5)) * 0.22, -3, 3)));
    view.dragging = false;
    pull = null;
}

// A touch swipe is decided on its first move, and its drag runs here, on touch events: pointer events come before
// the touchmove that decides, and get pointercancel once the page takes a pan. A second finger, or a touch on the
// meter, is never the tunnel's.
function onTouchStart(e) {
    const one = e.touches.length === 1 && !e.target.closest(".work-meter");
    if (!one && swipeMine) dragEnd(e.timeStamp);
    swipeMine = one ? undefined : false;
    if (!one) return;
    dragFrom(e.touches[0].clientY, e.timeStamp);
    // A touch's events stay with the element it started on. When fill() takes that out of the page mid-swipe (the
    // panel's links), they stop reaching the tunnel, so the element gets listeners of its own that take over then.
    e.target.addEventListener("touchmove", strayMove, { signal, passive: false });
    e.target.addEventListener("touchend", strayEnd, { signal });
    e.target.addEventListener("touchcancel", strayEnd, { signal });
}

function onTouchMove(e) {
    if (e.touches.length > 1) { // a second finger can land outside the tunnel (the header), unseen by onTouchStart
        if (swipeMine) dragEnd(e.timeStamp);
        swipeMine = false;
    }
    if (swipeMine === false || !pull) return;
    const y = e.touches[0].clientY;
    swipeMine ??= e.cancelable && pinned() && !onMore(e.target) && !(y < pull.y && atLast());
    if (!swipeMine) return;
    e.preventDefault();
    dragTo(y, e.timeStamp);
}

function onTouchEnd(e) {
    if (!e.touches.length) dragEnd(e.timeStamp);
}

const strayMove = guard((e) => e.currentTarget.isConnected || onTouchMove(e));
const strayEnd = guard((e) => e.currentTarget.isConnected || onTouchEnd(e));

// A press on the canvas (the panel, over it, keeps its own): a tap, under 6px and 500ms, flies to the screen under
// it, or opens the one in focus in this tab; with the phone menu open it only closes the menu (script.js). A touch
// or pen is a tap only with the page at the top and still for 150ms, so one that stops a scroll's momentum isn't
// (ruling R27: a mouse click is deliberate, and counts anywhere). The mouse drags the tunnel here.
function onPress(e) {
    if (e.button) return;
    const quiet = e.pointerType === "mouse" || (e.timeStamp - lastScrollAt > 150 && pinned());
    down = { x: e.clientX, y: e.clientY, t: e.timeStamp, quiet, menu: document.body.classList.contains("menu-open") };
    if (e.pointerType !== "mouse") return;
    canvas.setPointerCapture(e.pointerId);
    dragFrom(e.clientY, e.timeStamp);
}

function onRelease(e) {
    const tap = e.type === "pointerup" && down?.quiet && !down.menu && !view.dragging && e.timeStamp - down.t < 500 &&
        Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6;
    down = null;
    if (e.pointerType === "mouse") dragEnd(e.timeStamp);
    if (!tap) return;
    const i = pick(e.clientX, e.clientY);
    if (i === view.current) {
        const link = works[i].li.querySelector(".work-links a");
        if (link) location.assign(link.href);
    } else if (i >= 0) fly(i);
}

// The meter flies to the tick under the pointer: on a press and, unless motion is reduced, as it slides along.
function scrub(e) {
    const r = meter.getBoundingClientRect();
    fly(clamp(Math.floor(((e.clientY - r.top) / r.height) * works.length), 0, works.length - 1));
}

function gestures() {
    const on = (el, type, f, passive) => el.addEventListener(type, guard(f), { signal, passive });
    on(window, "scroll", (e) => {
        lastScrollAt = e.timeStamp;
        wheelMine = false;
    }, true);
    on(tunnel, "wheel", onWheel, false);
    on(tunnel, "touchstart", onTouchStart, true);
    on(tunnel, "touchmove", onTouchMove, false);
    on(tunnel, "touchend", onTouchEnd);
    on(tunnel, "touchcancel", onTouchEnd);
    on(canvas, "pointerdown", onPress);
    on(canvas, "pointermove", (e) => e.pointerType === "mouse" && pull && canvas.hasPointerCapture(e.pointerId) && dragTo(e.clientY, e.timeStamp));
    on(canvas, "pointerup", onRelease);
    on(canvas, "pointercancel", onRelease);
    on(meter, "pointerdown", (e) => {
        meter.setPointerCapture(e.pointerId);
        scrub(e);
    });
    on(meter, "pointermove", (e) => meter.hasPointerCapture(e.pointerId) && !REDUCE.matches && scrub(e));
}

// ---------------------------------------------------------------- start and stop
async function start() {
    await document.fonts.load('48px "Fusion Pixel"').catch(() => {}); // for the covers; without it they use the fallback
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, failIfMajorPerformanceCaveat: true }); // a software GL throws
    renderer.setClearColor(0x050706, 1);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(35, 1, 0.1, 300);
    corridor(works.length);
    items.push(...works.map(screen));
    // three.js only logs a shader that fails to compile: compile everything now, and give up if a program can't run.
    renderer.compile(scene, camera);
    if (renderer.info.programs.some((p) => p.diagnostics?.runnable === false)) throw new Error("a shader failed to compile");

    media.className = "work-media";
    media.setAttribute("aria-hidden", "true");
    tunnel.append(media);
    // A link to a work (/catalog/#xift) starts the tunnel there, with no flight: the first frame fills the panel.
    const linked = slugAt(location.hash);
    if (linked >= 0) goTo(linked, { jump: true });
    computeArea(); // draws the first frame
    if (stopped) return; // it threw
    // The panel can take its new size a frame after the tunnel's (its sizes are in container units), so it is
    // watched too; but not while More has it open, since opening More resizes it.
    const resize = new ResizeObserver(guard((es) => {
        if (es.some((e) => e.target === tunnel) || !panel.classList.contains("is-open")) computeArea();
    }));
    // Out of view counts the fixed header (77px with its border) as covered: at the foot of the page the
    // tunnel's last row stays under it.
    const sight = new IntersectionObserver((es) => setPaused("away", !es.at(-1).isIntersecting), { rootMargin: "-80px 0px 0px" });
    resize.observe(tunnel);
    resize.observe(panel);
    sight.observe(tunnel);
    observers.push(resize, sight);
    // A lost context (a phone switching apps) only pauses: three.js asks for it back and re-inits on restore (which
    // drops the clear colour: set again here), and the pictures upload again. One not back within 3 seconds of the
    // page being visible hands back the list; while hidden nothing counts, since a browser may only give the context
    // back once the page is shown again.
    const lossCount = () => {
        clearTimeout(lossTimer);
        if (why.lost && !why.hidden) lossTimer = setTimeout(() => stop(new Error("WebGL context not restored")), 3000);
    };
    const shown = () => {
        setPaused("hidden", document.visibilityState === "hidden");
        lossCount();
    };
    shown();
    document.addEventListener("visibilitychange", shown, { signal });
    canvas.addEventListener("webglcontextlost", () => {
        setPaused("lost", true);
        lossCount();
    }, { signal });
    canvas.addEventListener("webglcontextrestored", () => {
        renderer.setClearColor(0x050706, 1);
        for (const t of textures) if (t?.image) t.needsUpdate = true;
        setPaused("lost", false);
        lossCount();
    }, { signal });
    REDUCE.addEventListener("change", requestDraw, { signal });
    canvas.addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse") [sway.tx, sway.ty] = [(e.offsetX / W) * 2 - 1, 1 - (e.offsetY / H) * 2];
    }, { signal });
    canvas.addEventListener("pointerleave", () => (sway.tx = sway.ty = 0), { signal });
    prevButton.addEventListener("click", () => fly(Math.round(view.target) - 1), { signal });
    nextButton.addEventListener("click", () => fly(Math.round(view.target) + 1), { signal });
    ticks.forEach((b, i) => b.addEventListener("click", () => fly(i), { signal }));
    gestures();
    more.addEventListener("click", guard(() => setOpen(!panel.classList.contains("is-open"))), { signal });
    // A name in All works flies the tunnel to its work from the top of the page, and the next Tab starts from the
    // panel. A click with a modifier key keeps the link's own behaviour (a new tab, say).
    $(".work-index").addEventListener("click", guard((e) => {
        const a = e.target.closest('.work-name a[href^="#"]'), i = a ? slugAt(a.getAttribute("href")) : -1;
        if (i < 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        scrollTo({ top: 0 });
        settledOn = null; // settles (and writes its hash) again, even on the work already in focus
        goTo(i);
        panel.focus({ preventScroll: true });
    }), { signal });
    // A work's hash in the address bar (typed, or Back to it) flies there; any other hash is the browser's.
    addEventListener("hashchange", guard(() => {
        const i = slugAt(location.hash);
        if (i >= 0) goTo(i);
    }), { signal });
    // A touch grants a play() only on its way up (pointerup), a mouse on its way down.
    const retry = guard(() => {
        if (!retryPlay) return;
        retryPlay = false;
        playFocused();
    });
    tunnel.addEventListener("pointerdown", retry, { signal });
    tunnel.addEventListener("pointerup", retry, { signal });
    // A font that arrives late (they swap in) can re-wrap the name and the links: fit the description again.
    document.fonts.ready.then(guard(() => stopped || fitLine()));

    loadPictures();
    document.documentElement.classList.remove("work-hash"); // the panel holds the linked work (or work 0's own text)
    requestDraw();
}

// The list comes back whatever happens here (finally), and the reason, if any, goes to the console.
function stop(reason) {
    if (stopped) return;
    stopped = true;
    if (reason) console.error("work.js:", reason);
    try {
        cancelAnimationFrame(raf);
        clearTimeout(lossTimer);
        clearTimeout(fade);
        clearTimeout(snap);
        ac.abort();
        videos.forEach(({ v, t }) => {
            v.pause();
            v.removeAttribute("src");
            v.load();
            t.dispose();
        });
        media.remove();
        for (const o of observers) o.disconnect();
        for (const t of textures) t?.dispose();
        textures.length = 0; // a poster still loading finds itself gone and does nothing
        scene?.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
        // dispose() keeps the context and its drawing buffer: give them back. (On a lost context three.js would only
        // warn that the extension is missing.)
        if (renderer && !renderer.getContext().isContextLost()) renderer.forceContextLoss();
        renderer?.dispose();
        canvas.remove();
    } finally {
        workOff();
    }
}

if (document.documentElement.classList.contains("work-live")) start().catch(stop);
