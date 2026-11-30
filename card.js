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

// The centre 9×9 modules carry no code LEDs: the moth sits there, and level H error correction covers them.
export const HOLE = { from: 12, size: 9 };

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

// Every lit LED of the QR in a width × height viewport, in CSS px: [x, y, size, r, g, b], (x, y) its top-left. The
// code spans min(90% of the width, 72% of the height), centred; each LED is 86% of its module, so gaps show. moth is
// [x, y, r, g, b] cells on a grid × grid lattice, drawn over the centre 8×8 modules and brightened 1.35×.
export function qrLeds(width, height, moth = [], grid = 24) {
    const n = QR_ROWS.length, Q = Math.min(width * 0.9, height * 0.72), m = Q / n;
    const x0 = (width - Q) / 2, y0 = (height - Q) / 2, led = m * 0.86, { from, size } = HOLE;
    const leds = [];
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            if (QR_ROWS[y][x] !== "1") continue;
            if (x >= from && x < from + size && y >= from && y < from + size) continue;
            leds.push([x0 + x * m + (m - led) / 2, y0 + y * m + (m - led) / 2, led, ...GREEN]);
        }
    }
    const p = ((size - 1) * m) / grid, mled = p * 0.86, mx = x0 + (from + 0.5) * m, my = y0 + (from + 0.5) * m;
    const up = (v) => Math.min(255, v * 1.35);
    for (const [x, y, r, g, b] of moth) leds.push([mx + x * p + (p - mled) / 2, my + y * p + (p - mled) / 2, mled, up(r), up(g), up(b)]);
    return leds;
}

// Card pixels to QR LEDs, both read top to bottom, so the card's top lands in the QR's top; the shorter list repeats.
export function pair(src, dst, random = Math.random) {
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
