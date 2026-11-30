// The contact card's Share button: the card breaks into LED pixels that fly into a full-screen QR code of its address,
// with the Netria moth in the middle, and back on a tap. The pure parts below are tested in Node
// (tests/card-share.test.mjs); the browser part runs only where there is a document.

// https://www.netria.dev/card/ at error-correction level H, 33×33 modules, "1" = dark. Made with macOS CoreImage.
// After any change, scan the code on screen: it must read the address above.
export const QR_ROWS = [
    "111111101000111110101011101111111",
    "100000100000000100100111001000001",
    "101110100111010010000011101011101",
    "101110101111111011000010101011101",
    "101110100110100111111000101011101",
    "100000100000000000000001101000001",
    "111111101010101010101010101111111",
    "000000000111010011011111000000000",
    "001011101111000000101100110001001",
    "011000010000010100000000101001001",
    "101100111101010011010100010011111",
    "010000000010011100111000111001001",
    "001101101110110001101001011010011",
    "101010010010100011010000111010011",
    "010111101001001110000100011000111",
    "101110011010010101100111100011010",
    "100110111011000011011110011000010",
    "011100011100010000101100001001111",
    "011101110110010111110110001010111",
    "010100000000001001010100000000011",
    "010000110101101111011100101001001",
    "011110001011011001001101100100011",
    "101110110001011110100011101101011",
    "010101011000010111001110110000000",
    "100010111010110100000101111111000",
    "000000001000001011110111100010101",
    "111111100011001100000011101010011",
    "100000101100100001100111100010001",
    "101110101011011111100010111110010",
    "101110100101000101000011100010100",
    "101110101000101000011111110111001",
    "100000100011001111010111101101010",
    "111111100001110010101101100110111",
];

// The centre 9×9 modules of the code stay dark: the moth sits there, and level H error correction covers them.
export const HOLE = { from: 12, size: 9 };
const QUIET = 4; // modules of lit panel around the code, so a camera finds its edge

export const GREEN = [99, 255, 114];
export const SPREAD = 0.45; // pixels set off over the first 45% of the run, so they don't move as one block
export const FORWARD = 1100, BACK = 800; // ms

// cubic-bezier(0.77, 0, 0.175, 1), the strong ease-in-out for movement on screen, solved by bisection.
const cubic = (t, a, b) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
export function ease(x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) / 2;
        if (cubic(mid, 0.77, 0.175) < x) lo = mid;
        else hi = mid;
    }
    return cubic((lo + hi) / 2, 0, 1);
}

// Every lit LED of the QR in a width × height viewport, in CSS px: [x, y, size, r, g, b], (x, y) its top-left. A lit
// panel with the code's modules dark (a normal, not inverted, code) and a quiet zone round it. The panel spans
// min(90% of the width, 72% of the height), centred; each LED is 86% of its module, so gaps show. moth is
// [x, y, r, g, b] cells on a grid × grid lattice, drawn over the centre 8×8 modules and brightened 1.35×.
export function qrLeds(width, height, moth = [], grid = 24) {
    const n = QR_ROWS.length, span = n + 2 * QUIET, Q = Math.min(width * 0.9, height * 0.72), m = Q / span;
    const x0 = (width - Q) / 2, y0 = (height - Q) / 2, led = m * 0.86, { from, size } = HOLE;
    const leds = [];
    for (let gy = 0; gy < span; gy++) {
        for (let gx = 0; gx < span; gx++) {
            const x = gx - QUIET, y = gy - QUIET;
            if (x >= from && x < from + size && y >= from && y < from + size) continue;
            if (QR_ROWS[y]?.[x] === "1") continue;
            leds.push([x0 + gx * m + (m - led) / 2, y0 + gy * m + (m - led) / 2, led, ...GREEN]);
        }
    }
    const p = ((size - 1) * m) / grid, mled = p * 0.86, mx = x0 + (from + QUIET + 0.5) * m, my = y0 + (from + QUIET + 0.5) * m;
    const up = (v) => Math.min(255, v * 1.35);
    for (const [x, y, r, g, b] of moth) leds.push([mx + x * p + (p - mled) / 2, my + y * p + (p - mled) / 2, mled, up(r), up(g), up(b)]);
    return leds;
}

// Card pixels to QR LEDs, both read top to bottom, so the card's top lands in the QR's top; the shorter list repeats.
// With no card pixels (nothing of the card on screen), the LEDs start where they end.
export function pair(src, dst, random = Math.random) {
    if (!src.length) src = dst;
    const byRow = (a, b) => a[1] - b[1] || a[0] - b[0];
    src = [...src].sort(byRow);
    dst = [...dst].sort(byRow);
    const n = Math.max(src.length, dst.length);
    return Array.from({ length: n }, (_, i) => ({
        from: src[Math.floor((i * src.length) / n)],
        to: dst[Math.floor((i * dst.length) / n)],
        delay: random() * SPREAD,
        bend: random() - 0.5,
    }));
}

// The browser part: sample the card, fly its pixels on WebGL2 (or show the finished QR on a 2D canvas), and the
// Share / go-back controls.
if (typeof document !== "undefined") {
    const share = document.querySelector(".card-share"), card = document.querySelector(".card");
    if (share && card) controls(share, card);
}

// The moth as lit cells on a grid × grid lattice, [x, y, r, g, b], cropped to its outline. qrLeds brightens them.
function mothGrid(img, grid = 24) {
    const full = document.createElement("canvas");
    full.width = img.naturalWidth;
    full.height = img.naturalHeight;
    const fctx = full.getContext("2d");
    fctx.drawImage(img, 0, 0);
    const a = fctx.getImageData(0, 0, full.width, full.height).data;
    let x0 = full.width, y0 = full.height, x1 = 0, y1 = 0;
    for (let i = 3; i < a.length; i += 4) {
        if (a[i] < 128) continue;
        const x = ((i - 3) / 4) % full.width, y = Math.floor((i - 3) / 4 / full.width);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    const side = Math.max(x1 - x0, y1 - y0) + 1, cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
    const c = document.createElement("canvas");
    c.width = c.height = grid;
    const ctx = c.getContext("2d");
    ctx.drawImage(full, cx - side / 2, cy - side / 2, side, side, 0, 0, grid, grid);
    const d = ctx.getImageData(0, 0, grid, grid).data, lit = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) lit.push([(i / 4) % grid, Math.floor(i / 4 / grid), d[i], d[i + 1], d[i + 2]]);
    return lit;
}

const alphaOf = (color) => {
    const parts = color.match(/rgba?\(([^)]+)\)/)?.[1].split(/[\s,/]+/).filter(Boolean);
    return !parts ? 0 : parts.length > 3 ? parseFloat(parts[3]) : 1;
};

// The card as it looks on screen, redrawn on a canvas (backgrounds, borders, images, the share glyph, every word in
// its own font) and sampled every `pitch` CSS px: [x, y, size, r, g, b] for each pixel bright enough to see.
function sampleCard(root, pitch = 2) {
    const W = innerWidth, H = innerHeight;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    for (const el of [root, ...root.querySelectorAll("*")]) {
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        if (!r.width || r.bottom < 0 || r.top > H) continue;
        if (alphaOf(s.backgroundColor) > 0.01) {
            ctx.fillStyle = s.backgroundColor;
            ctx.fillRect(r.left, r.top, r.width, r.height);
        }
        for (const side of ["Top", "Bottom", "Left", "Right"]) {
            const bw = parseFloat(s[`border${side}Width`]);
            if (!(bw > 0) || s[`border${side}Style`] === "none" || alphaOf(s[`border${side}Color`]) < 0.05) continue;
            ctx.fillStyle = s[`border${side}Color`];
            if (side === "Top") ctx.fillRect(r.left, r.top, r.width, bw);
            if (side === "Bottom") ctx.fillRect(r.left, r.bottom - bw, r.width, bw);
            if (side === "Left") ctx.fillRect(r.left, r.top, bw, r.height);
            if (side === "Right") ctx.fillRect(r.right - bw, r.top, bw, r.height);
        }
        // A photo that failed to load can't be drawn (drawImage throws): leave it out.
        if (el instanceof HTMLImageElement && el.complete && el.naturalWidth) ctx.drawImage(el, r.left, r.top, r.width, r.height);
        if (el.tagName === "path") {
            const svg = el.ownerSVGElement, box = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
            ctx.save();
            ctx.translate(box.left, box.top);
            ctx.scale(box.width / vb.width, box.height / vb.height);
            ctx.fillStyle = s.color;
            ctx.fill(new Path2D(el.getAttribute("d")), "evenodd");
            ctx.restore();
        }
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange();
    ctx.textBaseline = "middle";
    for (let node; (node = walker.nextNode()); ) {
        const s = getComputedStyle(node.parentElement);
        ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        ctx.fillStyle = s.color;
        if ("letterSpacing" in ctx) ctx.letterSpacing = s.letterSpacing === "normal" ? "0px" : s.letterSpacing;
        const put = (text, start) => {
            range.setStart(node, start);
            range.setEnd(node, start + text.length);
            const rects = range.getClientRects();
            // A word that wraps (at its hyphen) has a box per line: draw it letter by letter instead.
            if (rects.length > 1 && text.length > 1) return [...text].forEach((ch, k) => put(ch, start + k));
            const r = rects[0];
            if (!r?.width || r.bottom < 0 || r.top > H) return;
            ctx.fillText(s.textTransform === "uppercase" ? text.toUpperCase() : text, r.left, r.top + r.height / 2);
        };
        for (const m of node.data.matchAll(/\S+/g)) put(m[0], m.index);
    }
    const d = ctx.getImageData(0, 0, W, H).data, out = [];
    for (let y = pitch / 2; y < H; y += pitch) {
        for (let x = pitch / 2; x < W; x += pitch) {
            const i = (Math.min(H - 1, Math.round(y)) * W + Math.min(W - 1, Math.round(x))) * 4;
            if (d[i + 3] < 100 || 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] < 18) continue;
            out.push([x - pitch * 0.4, y - pitch * 0.4, pitch * 0.8, d[i], d[i + 1], d[i + 2]]);
        }
    }
    return out;
}

// Sizes a canvas to the viewport at the device's pixel ratio, capped at 2; returns that ratio.
function fit(canvas, W, H) {
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    return dpr;
}

// The flight on the GPU: each pair is a point that leaves its card pixel after its delay, bends off the straight
// line, and fades from its colour to its LED's. null if WebGL2 or the shaders fail.
const VS = `#version 300 es
in vec4 aFrom;  // x, y, size, delay
in vec4 aTo;    // x, y, size, bend
in vec3 aColFrom; in vec3 aColTo;
uniform vec2 uRes; uniform float uG, uSpread, uDpr;
out vec3 vCol;
float cubic(float t, float a, float b) { float u = 1. - t; return 3. * u * u * t * a + 3. * u * t * t * b + t * t * t; }
// cubic-bezier(0.77, 0, 0.175, 1), solved by bisection like ease()
float ease(float x) {
    float lo = 0., hi = 1.;
    for (int i = 0; i < 16; i++) { float m = (lo + hi) * .5; if (cubic(m, .77, .175) < x) lo = m; else hi = m; }
    return cubic((lo + hi) * .5, 0., 1.);
}
void main() {
    float t = ease(clamp(uG * (1. + uSpread) - aFrom.w, 0., 1.));
    vec2 d = aTo.xy - aFrom.xy;
    float arc = sin(3.14159265 * t) * aTo.w * .25, s = mix(aFrom.z, aTo.z, t);
    vec2 p = aFrom.xy + d * t + vec2(-d.y, d.x) * arc + s * .5;
    gl_Position = vec4(p / uRes * 2. - 1., 0, 1);
    gl_Position.y *= -1.;
    gl_PointSize = s * uDpr;
    vCol = mix(aColFrom, aColTo, t) / 255.;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vCol; out vec4 o;
void main() { o = vec4(vCol, 1.); }`;

function webgl() {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false });
    if (!gl) return null;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    for (const [name, size, offset] of [["aFrom", 4, 0], ["aTo", 4, 4], ["aColFrom", 3, 8], ["aColTo", 3, 11]]) {
        const loc = gl.getAttribLocation(prog, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 56, offset * 4);
    }
    const u = (name) => gl.getUniformLocation(prog, name);
    let count = 0;
    return {
        canvas,
        set({ W, H, pairs }) {
            const dpr = fit(canvas, W, H), data = new Float32Array(pairs.length * 14);
            pairs.forEach(({ from: [fx, fy, fs, fr, fg, fb], to: [tx, ty, ts, tr, tg, tb], delay, bend }, i) =>
                data.set([fx, fy, fs, delay, tx, ty, ts, bend, fr, fg, fb, tr, tg, tb], i * 14));
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            count = pairs.length;
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform2f(u("uRes"), W, H);
            gl.uniform1f(u("uSpread"), SPREAD);
            gl.uniform1f(u("uDpr"), dpr);
        },
        draw(g) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform1f(u("uG"), g);
            gl.drawArrays(gl.POINTS, 0, count);
        },
    };
}

// The fallback: the finished QR drawn once on a 2D canvas; the stage fades it in and out.
function flat() {
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
    return {
        canvas,
        set({ W, H, leds }) {
            const dpr = fit(canvas, W, H);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            for (const [x, y, size, r, g, b] of leds) {
                ctx.fillStyle = `rgb(${r} ${g} ${b})`;
                ctx.fillRect(x, y, size, size);
            }
        },
        draw() {},
    };
}

// Share opens the QR stage; a tap on it or Escape sends it back. g runs 0 (card) → 1 (QR) and can turn around
// mid-flight. Without WebGL2, with reduced motion, or after a lost context, the stage fades the finished QR instead.
function controls(share, card) {
    const html = document.documentElement, reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const mothImg = new Image();
    mothImg.src = "/assets/netria-logo-navbar-transparent.png";
    const el = document.createElement("div");
    el.className = "qr-stage";
    el.tabIndex = -1;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "QR code for www.netria.dev/card/. Tap or press Escape to go back.");
    for (const type of ["wheel", "touchmove"]) el.addEventListener(type, (e) => e.preventDefault(), { passive: false });
    let moth = null, fly, view = null, g = 0, goal = 0, last = null, raf = 0, busy = false, timer = 0, resized = 0;
    let sx = 0, sy = 0; // the page's scroll when the QR opened; the card must come back where it was

    // Everything but the stage leaves the keyboard and screen readers while it shows.
    const inert = (on) => { for (const child of document.body.children) if (child !== el) child.inert = on; };
    // Sized from the stage, not innerWidth, which counts a desktop scrollbar the fixed stage doesn't cover.
    const layout = () => {
        const W = el.clientWidth, H = el.clientHeight, leds = qrLeds(W, H, moth);
        view.set({ W, H, leds, pairs: view === fly ? pair(sampleCard(card), leds) : null });
    };
    const finish = () => {
        html.classList.remove("qr-on");
        inert(false);
        el.remove();
        el.className = "qr-stage";
        view = null;
        g = goal = 0;
        share.focus();
    };
    const tick = (t) => {
        const dt = last === null ? 16 : t - last;
        last = t;
        g = goal ? Math.min(1, g + dt / FORWARD) : Math.max(0, g - dt / BACK);
        view.draw(g);
        if (g !== goal) {
            raf = requestAnimationFrame(tick);
            return;
        }
        raf = 0;
        if (g === 0) finish();
    };
    const turn = (to) => {
        if (view === fly) {
            goal = to;
            if (!raf) {
                last = null;
                raf = requestAnimationFrame(tick);
            }
            return;
        }
        clearTimeout(timer);
        g = goal = to;
        el.classList.toggle("qr-faded", !to);
        if (to) return;
        html.classList.remove("qr-on"); // after a lost context: the card shows again under the fading stage
        timer = setTimeout(finish, 200);
    };

    share.addEventListener("click", async () => {
        if (busy || el.isConnected) return;
        busy = true;
        try {
            await document.fonts.ready;
            moth ??= await mothImg.decode().then(() => mothGrid(mothImg), () => []);
            if (fly === undefined && !reduced.matches) {
                fly = webgl();
                fly?.canvas.addEventListener("webglcontextlost", () => {
                    const flying = view === fly;
                    fly = null;
                    if (!flying) return;
                    // Jump to whichever end it was heading for, on the 2D canvas.
                    cancelAnimationFrame(raf);
                    raf = 0;
                    if (!goal) return finish();
                    view = flat();
                    el.classList.add("qr-flat");
                    el.replaceChildren(view.canvas);
                    g = 1;
                    layout();
                });
            }
            sx = scrollX;
            sy = scrollY;
            view = (!reduced.matches && fly) || flat();
            if (view !== fly) el.classList.add("qr-flat", "qr-faded");
            el.replaceChildren(view.canvas);
            document.body.append(el);
            layout();
            if (view === fly) {
                view.draw(0);
                html.classList.add("qr-on");
            }
            inert(true);
            el.focus();
            el.getBoundingClientRect(); // the fade starts from the faded state
            turn(1);
        } catch (error) {
            finish(); // never leave a stage behind that eats taps
            throw error;
        } finally {
            busy = false;
        }
    });
    el.addEventListener("click", () => turn(goal ? 0 : 1));
    addEventListener("keydown", (e) => e.key === "Escape" && el.isConnected && goal && turn(0));
    // The stage blocks wheel and touch; keys and a desktop scrollbar can still scroll the page under it, so hold it.
    addEventListener("scroll", () => el.isConnected && scrollTo({ left: sx, top: sy, behavior: "instant" }));
    // A rotated or resized screen: the card is laid out again, so sample it again and re-centre the QR.
    addEventListener("resize", () => {
        if (!el.isConnected || busy || resized) return;
        resized = requestAnimationFrame(() => {
            resized = 0;
            if (!view) return;
            layout();
            view.draw(g);
        });
    });
}
