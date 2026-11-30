// The card's Share button: the QR code it shows, where its LEDs sit, and how the card's pixels fly to them.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { QR_ROWS, HOLE, ease, qrLeds, pair } from "../card.js";

// The lit panel qrLeds lays out in a width × height viewport: the 33-module code inside a 4-module quiet zone, 41
// modules a side. Q is its side, (x0, y0) its top-left, m a module.
const box = (width, height) => {
  const Q = Math.min(width * 0.9, height * 0.72);
  return { Q, m: Q / 41, x0: (width - Q) / 2, y0: (height - Q) / 2 };
};

test("QR data is the scanned code", () => {
  // After any change to QR_ROWS, scan the code on screen: it must read https://www.netria.dev/card/. Only then update
  // this hash to match it.
  assert.equal(createHash("sha256").update(QR_ROWS.join("\n")).digest("hex"), "0a53b39dabfb133bb715becf259b0d535f52a3c0e035308ad6d714fff7b63e2d");
  assert.deepEqual(HOLE, { from: 12, size: 9 });
});

test("leds: a lit panel, one per light module and quiet-zone module outside the hole", () => {
  const leds = qrLeds(375, 812), { Q, m, x0, y0 } = box(375, 812);
  assert.equal(leds.length, 41 * 41 - 81 - 499); // the panel, less the moth's hole and the code's 499 dark modules
  for (const [x, y, size, r, g, b] of leds) {
    const cx = x + size / 2, cy = y + size / 2;
    assert.ok(cx >= x0 && cx <= x0 + Q && cy >= y0 && cy <= y0 + Q, `centre ${cx},${cy} outside the panel`);
    const inHole = cx > x0 + 16 * m && cx < x0 + 25 * m && cy > y0 + 16 * m && cy < y0 + 25 * m;
    assert.ok(!inHole, `centre ${cx},${cy} in the moth's hole`);
    const col = Math.floor((cx - x0) / m) - 4, row = Math.floor((cy - y0) / m) - 4;
    if (col >= 0 && col < 33 && row >= 0 && row < 33) assert.equal(QR_ROWS[row][col], "0", `module ${col},${row} is dark`);
    assert.ok(Math.abs(size - 0.86 * m) < 1e-9);
    assert.deepEqual([r, g, b], [99, 255, 114]);
  }
});

test("moth cells fill the centre", () => {
  const leds = qrLeds(375, 812, [[0, 0, 10, 20, 30], [23, 23, 200, 255, 255]]), { m, x0, y0 } = box(375, 812);
  assert.equal(leds.length, 41 * 41 - 81 - 499 + 2);
  const [first, second] = leds.slice(-2);
  assert.deepEqual(first.slice(3), [13.5, 27, 40.5]);
  assert.ok(first[0] > x0 + 16 * m && first[0] < x0 + 25 * m && first[1] > y0 + 16 * m && first[1] < y0 + 25 * m);
  assert.deepEqual(second.slice(3), [255, 255, 255]);
});

test("fits a landscape phone", () => {
  for (const [x, y, size] of qrLeds(812, 375)) {
    assert.ok(x >= 0 && y >= 0 && x + size <= 812 && y + size <= 375, `LED at ${x},${y} off screen`);
  }
});

test("ease: cubic-bezier(0.77, 0, 0.175, 1) from 0 to 1, never going back", () => {
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  // The curve isn't symmetric (0.77 in, 0.175 out), so halfway in time is 59.6% of the way: a 60-step solve gives 0.59597.
  assert.ok(Math.abs(ease(0.5) - 0.59597) < 1e-4);
  for (let i = 1; i <= 100; i++) assert.ok(ease(i / 100) >= ease((i - 1) / 100));
});

test("pair: the longer list sets the count and the shorter repeats in reading order", () => {
  const led = (x, y) => [x, y, 1, 0, 0, 0];
  const src = [led(0, 30), led(0, 10), led(0, 20)];
  const dst = [led(5, 9), led(1, 1), led(3, 5), led(2, 3), led(4, 7)];
  const pairs = pair(src, dst, () => 0.5);
  assert.equal(pairs.length, 5);
  assert.deepEqual(new Set(pairs.map((p) => p.to)), new Set(dst));
  assert.deepEqual(pairs.map((p) => p.from[1]), [10, 10, 20, 20, 30]);
  assert.deepEqual(pairs.map((p) => p.to[1]), [1, 3, 5, 7, 9]);
  for (const p of pairs) {
    assert.equal(p.delay, 0.225);
    assert.equal(p.bend, 0);
  }
});

test("pair: with no card pixels the LEDs start where they end, so nothing breaks", () => {
  const dst = [[1, 1, 1, 0, 0, 0], [2, 2, 1, 0, 0, 0]];
  const pairs = pair([], dst, () => 0.5);
  assert.equal(pairs.length, 2);
  for (const p of pairs) assert.deepEqual(p.from, p.to);
});
