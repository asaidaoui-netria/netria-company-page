// node --test tests/orbits.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { channelPairs, orbitLayout } from '../tools/rgs/orbits.mjs';

test('channelPairs counts the channels of each pair of partners', () => {
  assert.deepEqual(channelPairs({ a: [0, 1, 1], b: [1, 0, 2] }, 3), [{ i: 0, j: 1, n: 2 }, { i: 1, j: 2, n: 1 }]);
});

test('orbitLayout: a node tied equally to two suns orbits the one with more channels, whatever the order', () => {
  // suns 0 and 1; 2-4 hang off 0 and 5 off 1; 6 has a channel with each sun; 7 has none with a sun, but one with 3 and one with 5 (3 has more)
  const N = 8, act = [...Array(N).keys()], disc = act.map((v) => (v < 2 ? 1 : 0.3)), cap = act.map(() => 1e6);
  for (const flip of [false, true]) {
    const P = [[0, 1, 9], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1], [0, 6, 1], [5, 7, 1], [3, 7, 1], [3, 4, 1]].map(([i, j, n]) => ({ i, j, n }));
    if (flip) P.reverse();
    const L = orbitLayout({ N, act, P, tie: Float64Array.from(P, (p) => p.n), disc, cap, suns: 2 }), d = (u, v) => Math.hypot(L.x[u] - L.x[v], L.y[u] - L.y[v]);
    assert.ok(d(6, 0) < d(6, 1), 'the node between the suns');
    assert.ok(d(7, 0) < d(7, 1), 'the node between their members');
  }
});

test('orbitLayout: satellites orbit their own sun, no overlaps, a cut-off pair rings outside every hub', () => {
  // 0 and 1 are suns tied to each other; 2-4 hang off 0, 5-7 off 1; 8-9 are tied only to each other
  const N = 10, act = [...Array(N).keys()];
  const P = [[0, 1, 10], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1], [1, 7, 1], [8, 9, 1]].map(([i, j, w]) => ({ i, j, w }));
  const tie = Float64Array.from(P, (p) => p.w);
  const disc = act.map((v) => (v < 2 ? 1 : 0.3)), cap = act.map((v) => (v < 2 ? 1e8 : 1e6));
  const L = orbitLayout({ N, act, P, tie, disc, cap, suns: 2 });
  const d = (u, v) => Math.hypot(L.x[u] - L.x[v], L.y[u] - L.y[v]);
  assert.deepEqual([...L.suns].sort(), [0, 1]);
  assert.equal(L.cutOff, 2);
  for (const v of [2, 3, 4]) assert.ok(d(v, 0) < d(v, 1), `node ${v} nearer sun 0`);
  for (const v of [5, 6, 7]) assert.ok(d(v, 1) < d(v, 0), `node ${v} nearer sun 1`);
  let overlaps = 0;
  for (const u of act) for (const v of act) if (u < v && d(u, v) < disc[u] + disc[v] - 1e-6) overlaps++;
  assert.equal(overlaps, 0);
  const fromC = (v) => Math.hypot(L.x[v], L.y[v]);
  assert.ok(Math.min(fromC(8), fromC(9)) > Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map(fromC)) + 5, 'cut-off nodes well outside every hub');
});

test('orbitLayout: suns by total tie, not size; strongest tie nearest its sun', () => {
  // node 1 is small but most tied; node 0 is biggest but barely tied. Of 1's partners, 4 has the strongest tie
  // and the smallest capacity, so "biggest nearest" would put 2 there instead.
  const N = 7, act = [...Array(N).keys()];
  const P = [[1, 2, 1], [1, 3, 1], [1, 4, 5], [1, 5, 1], [0, 6, 1]].map(([i, j, w]) => ({ i, j, w }));
  const tie = Float64Array.from(P, (p) => p.w);
  const cap = [1e9, 1e5, 5e6, 2e6, 1e5, 2e6, 1e5], disc = act.map((v) => (v === 0 ? 1.5 : 0.3));
  const L = orbitLayout({ N, act, P, tie, disc, cap, suns: 1 });
  const d = (u, v) => Math.hypot(L.x[u] - L.x[v], L.y[u] - L.y[v]);
  assert.deepEqual(L.suns, [1]);
  // the first few members all sit at the smallest radius, so 'nearest' means no farther than any other member
  assert.ok(d(4, 1) <= Math.min(d(2, 1), d(3, 1), d(5, 1)) + 1e-9, 'strongest tie nearest');
});

test('orbitLayout: electron shells, strongest ties innermost, a clear unit between shells', () => {
  // sun 0 with 12 members, member k tied by 13 - k: shells of 2, 8 and the last 2
  const N = 13, act = [...Array(N).keys()];
  const P = act.slice(1).map((k) => ({ i: 0, j: k }));
  const tie = Float64Array.from(P, (p) => 13 - p.j);
  const disc = act.map((v) => (v ? 0.3 : 1)), cap = act.map((v) => (v ? 1e6 : 1e8));
  const L = orbitLayout({ N, act, P, tie, disc, cap, suns: 1 });
  const radii = [];
  for (let k = 0; k < L.rings.length; k += 2) { assert.equal(L.rings[k], 0); radii.push(L.rings[k + 1]); }
  assert.equal(radii.length, 3);
  const d = (v) => Math.hypot(L.x[v] - L.x[0], L.y[v] - L.y[0]);
  const shellOf = (v) => (v <= 2 ? 0 : v <= 10 ? 1 : 2);
  for (let v = 1; v < N; v++) assert.ok(Math.abs(d(v) - radii[shellOf(v)]) < 1e-6, `member ${v} on shell ${shellOf(v) + 1}`);
  for (let s = 1; s < radii.length; s++) assert.ok(radii[s] - radii[s - 1] - 2 * 0.3 >= 1 - 1e-9, `a clear unit between shells ${s} and ${s + 1}`);
});

// sun 0 of size sunDisc with members 1…, member k tied by 100 - k (so they take shells in order); returns each
// member's distance from the sun and the ring radii
function oneSun(sunDisc, memberDiscs) {
  const N = memberDiscs.length + 1, act = [...Array(N).keys()];
  const P = act.slice(1).map((k) => ({ i: 0, j: k })), tie = Float64Array.from(P, (p) => 100 - p.j);
  const disc = [sunDisc, ...memberDiscs], cap = act.map((v) => (v ? 1e6 : 1e8));
  const L = orbitLayout({ N, act, P, tie, disc, cap, suns: 1 });
  return { d: act.map((v) => Math.hypot(L.x[v] - L.x[0], L.y[v] - L.y[0])), radii: L.rings.filter((_, k) => k % 2) };
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);

test('orbitLayout: small members sit at the shell targets, sun + 1 + 0.4·(n² − 1), shells of 2, 8, 18', () => {
  // 29 members of size 0.01 round a sun of 1: shells 1–4 hold 2, 8, 18, 1; shell 1 is pushed 0.01 out by the unit gap
  const { d, radii } = oneSun(1, Array(29).fill(0.01)), want = [2.01, 3.2, 5.2, 8];
  radii.forEach((r, s) => near(r, want[s], `shell ${s + 1}`));
  assert.equal(radii.length, 4);
  for (let v = 1; v <= 29; v++) near(d[v], want[v <= 2 ? 0 : v <= 10 ? 1 : v <= 28 ? 2 : 3], `member ${v}`);
});

test('orbitLayout: a shell too full for its ring spills onto one 0.6 clear outside it', () => {
  // two tiny members, then eight of size 2: shell 2's ring (4.4) takes five before 85% of it is used, the rest
  // spill to 4.4 + 2 + 0.6 + 2 = 9
  const { d, radii } = oneSun(0.3, [0.05, 0.05, ...Array(8).fill(2)]), want = [1.35, 4.4, 9];
  assert.equal(radii.length, 3);
  radii.forEach((r, s) => near(r, want[s], `ring ${s + 1}`));
  for (let v = 1; v <= 10; v++) near(d[v], want[v <= 2 ? 0 : v <= 7 ? 1 : 2], `member ${v}`);
});

// hubs with `kids[k]` orbiters each, hub k tied by 100 - k, round a block that keeps `hole` clear
function blockOf(kids, hole) {
  const N = kids.reduce((n, k) => n + 1 + k, 0), P = [], disc = [], cap = [];
  let v = kids.length;
  kids.forEach((n, h) => { disc[h] = 1; cap[h] = 1e8; for (let k = 0; k < n; k++, v++) { P.push({ i: h, j: v, w: (1000 - h) / n }); disc[v] = 0.3; cap[v] = 1e6; } });
  const act = [...Array(N).keys()];
  return { act, disc, kids, L: orbitLayout({ N, act, P, tie: Float64Array.from(P, (p) => p.w), disc, cap, suns: kids.length, hole }) };
}
const room = (L, kids, h) => reach(L, h) + 0.3 + 1.5 + 0.35 * Math.sqrt(kids[h]); // what a group keeps clear
const reach = (L, h) => Math.max(...L.rings.flatMap((v, k) => (k % 2 === 0 && v === h ? [L.rings[k + 1]] : [])));

test('orbitLayout: hubs ring the block and the hole stays clear', () => {
  const { act, disc, L } = blockOf(Array(30).fill(16), 50);
  for (const v of act) assert.ok(Math.hypot(L.x[v], L.y[v]) - disc[v] > 50, `node ${v} clear of the hole`);
  for (let k = 0; k < L.hubs.length; k += 2) near(Math.hypot(L.x[L.hubs[k]], L.y[L.hubs[k]]), L.hubs[k + 1], `hub ${L.hubs[k]} on its ring`);
  assert.equal(L.hubs.length, 60);
});

// the hubs of each ring, innermost ring first, and a hub's angle round the block
const ringsOf = (L) => { const m = new Map(); for (let k = 0; k < L.hubs.length; k += 2) { if (!m.has(L.hubs[k + 1])) m.set(L.hubs[k + 1], []); m.get(L.hubs[k + 1]).push(L.hubs[k]); } return [...m].sort((a, b) => a[0] - b[0]).map(([, hs]) => hs); };
const angle = (L, h) => Math.atan2(L.y[h], L.x[h]);

test('orbitLayout: bigger groups ring farther out, the 14 biggest together on the outermost ring', () => {
  const kids = Array.from({ length: 40 }, (_, k) => 2 + ((k * 17) % 40)), { L } = blockOf(kids, 50), rings = ringsOf(L); // 2 to 41, each once, shuffled
  assert.ok(rings.length > 2, 'more than two rings, or this shows nothing');
  rings.forEach((hs, k) => { if (k) assert.ok(Math.min(...hs.map((h) => kids[h])) > Math.max(...rings[k - 1].map((h) => kids[h])), `ring ${k} all bigger than ring ${k - 1}`); });
  assert.deepEqual(rings.at(-1).map((h) => kids[h]).sort((a, b) => a - b), Array.from({ length: 14 }, (_, k) => 28 + k));
});

test('orbitLayout: groups of one size spread evenly round their ring, right round the block', () => {
  const { L } = blockOf(Array(12).fill(9), 50), a = L.suns.map((h) => angle(L, h)).sort((x, y) => x - y);
  a.forEach((v, k) => near((v - (k ? a[k - 1] : a.at(-1)) + 2 * Math.PI) % (2 * Math.PI), Math.PI / 6, `gap before hub ${k}`));
});

test('orbitLayout: the innermost ring takes about as many groups as fit round the hole', () => {
  const { L } = blockOf(Array(100).fill(2), 50), [inner] = ringsOf(L), arc = inner.length * 2 * Math.asin(room(L, Array(100).fill(2), inner[0]) / Math.hypot(L.x[inner[0]], L.y[inner[0]]));
  assert.ok(arc > 0.68 * 2 * Math.PI && arc < 0.85 * 2 * Math.PI, `${inner.length} groups fill ${(arc / 2 / Math.PI).toFixed(2)} of the ring`);
});

test('orbitLayout: no nearly empty ring inside the giants, however many hubs are left for it', () => {
  for (let n = 15; n <= 60; n++) {
    const rings = ringsOf(blockOf(Array.from({ length: n }, (_, k) => 9 + (k % 3)), 50).L).slice(0, -1).map((hs) => hs.length);
    if (rings.length > 1) assert.ok(rings.at(-1) * 2 >= rings.at(-2), `${n} hubs: ${rings}`);
  }
});

test('orbitLayout: on the outermost ring the biggest group is flanked by ever smaller ones', () => {
  const kids = Array.from({ length: 14 }, (_, k) => 10 * (1 + ((k * 5) % 14))), { L } = blockOf(kids, 50); // 10 to 140
  const turn = ringsOf(L).at(-1).sort((a, b) => angle(L, a) - angle(L, b)), top = turn.indexOf(kids.indexOf(140));
  const sizes = turn.map((_, k) => kids[turn[(top + k) % 14]]); // going round from the biggest
  assert.equal(sizes.length, 14);
  for (let k = 2; k < 8; k++) assert.ok(sizes[k] < sizes[k - 1], `one way round: ${sizes}`);
  for (let k = 13; k > 8; k--) assert.ok(sizes[k - 1] < sizes[k], `the other: ${sizes}`);
});

test('orbitLayout: the biggest group starts at the lower left, however many hubs there are', () => {
  for (const n of [1, 2, 13, 14, 15, 40]) {
    const kids = Array.from({ length: n }, (_, k) => 4 + ((k * 11) % n)), { L } = blockOf(kids, 50);
    near((angle(L, kids.indexOf(Math.max(...kids))) + 2 * Math.PI) % (2 * Math.PI), 3.75, `${n} hubs`);
  }
});

test('orbitLayout: a ring whose groups would not fit side by side grows until they do', () => {
  const { L, kids } = blockOf(Array(14).fill(300), 10); // 14 groups some 25 across round a hole of 10
  assert.equal(ringsOf(L).length, 1);
  for (const a of L.suns) for (const b of L.suns) if (a < b) assert.ok(Math.hypot(L.x[a] - L.x[b], L.y[a] - L.y[b]) >= reach(L, a) + reach(L, b) + 0.6, `hubs ${a} and ${b} clear`);
  assert.equal(kids.length, 14);
});

test('orbitLayout: fewer hubs than fill the outermost ring still ring the block', () => {
  const one = blockOf([5], 50).L, three = blockOf([5, 9, 2], 50).L;
  assert.equal(ringsOf(one).length, 1);
  assert.equal(ringsOf(three).length, 1);
  for (const L of [one, three]) for (const v of L.x.keys()) assert.ok(Math.hypot(L.x[v], L.y[v]) > 50 && Number.isFinite(L.x[v]), `node ${v} clear of the hole`);
});

test('orbitLayout: turned to any angles, hubs on different rings never meet', () => {
  const { L, kids } = blockOf([60, ...Array(29).fill(9)], 50), R = new Map();
  for (let k = 0; k < L.hubs.length; k += 2) R.set(L.hubs[k], L.hubs[k + 1]);
  const bands = new Map(); // ring radius -> how far in and out its groups and their room reach
  for (const [h, r] of R) { const g = room(L, kids, h), b = bands.get(r) || [Infinity, 0]; bands.set(r, [Math.min(b[0], r - g), Math.max(b[1], r + g)]); }
  const list = [...bands.values()].sort((a, b) => a[0] - b[0]);
  list.forEach((b, k) => { if (k) assert.ok(b[0] > list[k - 1][1] - 1e-6, `ring ${k} clear of ring ${k - 1}`); });
  assert.ok(list.length > 1);
});

test('orbitLayout: on a ring, each group keeps 1.5 and a third of a unit times √orbiters clear round it', () => {
  const { L, kids } = blockOf([16, 4, 2, 25, 9, 16, 4, 2], 5); // a hole so small that their room sets the ring
  let same = 0;
  for (const a of L.suns) for (const b of L.suns) if (a < b) {
    const d = Math.hypot(L.x[a] - L.x[b], L.y[a] - L.y[b]);
    assert.ok(d >= room(L, kids, a) + room(L, kids, b) - 1e-6, `hubs ${a} and ${b}: ${d.toFixed(2)} apart, need ${(room(L, kids, a) + room(L, kids, b)).toFixed(2)}`);
    if (Math.abs(Math.hypot(L.x[a], L.y[a]) - Math.hypot(L.x[b], L.y[b])) < 1e-6) same++;
  }
  assert.ok(same > 0, 'some hubs share a ring, or this shows nothing');
});
