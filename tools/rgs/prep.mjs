// Build Sterope's data.json from rgs_dump.py output:
// per-node metrics, each channel's policy in both directions, node features as a table of distinct
// feature sets, k-core numbers and the Orbit view's layout (orbits.mjs).
// Optional further inputs: node names from mempool.space (RGS carries none), either
//   { fetched?, names: { pubkey: alias } } (fetch-names.mjs output, or the site's tools/rgs/top-names.json: top 100 by channels), or
//   https://mempool.space/api/v1/lightning/nodes/world  (rows [lon, lat, pubkey, alias, ...]); later files win
//   node prep.mjs <snapshot.json> <data.json> [names.json ...]
// The prototype (viz/) and the site (tools/rgs/) hold the same file, as tools/build-sterope.mjs checks; so does orbits.mjs.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { HOLE, SUNS, channelPairs, orbitLayout } from './orbits.mjs';

const [, , src, out, ...nameSrcs] = process.argv;
const snap = JSON.parse(readFileSync(src, 'utf8'));
const N = snap.nodes.length;
const idx = new Map(snap.nodes.map((n, i) => [n.node_id, i]));
const median = (a) => {
  if (!a.length) return -1;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const cap = new Array(N).fill(0), deg = new Array(N).fill(0), oldest = new Array(N).fill(-1);
const outFees = Array.from({ length: N }, () => []), adj = Array.from({ length: N }, () => new Set());
// per direction (1: node1 to node2, set by node1; 2: the reverse): fee ppm, base fee, CLTV delta, HTLC min and max (msat); -1 if missing
const ch = { a: [], b: [], cap: [], blk: [], p1: [], p2: [], f1: [], f2: [], c1: [], c2: [], m1: [], m2: [], x1: [], x2: [], en: [] };
// Gossip has no "closed" message: a channel stays in it until a node sees its funding output spent or it ages
// out, so a snapshot still lists channels closed days ago. Those are announced disabled in both directions on the
// way out (sampled 2026-11-23: 12 of 12 such channels were closed on-chain), so leave out every channel with no
// enabled direction. ponytail: a heuristic; checking each funding output on-chain would be exact.
const closed = { channels: 0, sat: 0 };
for (const c of snap.channels) {
  if (c.announced_here === false) continue; // delta-only stubs carry no endpoints
  const a = idx.get(c.node1), b = idx.get(c.node2), sat = c.capacity_sat ?? 0;
  const blk = +c.scid.split('x')[0]; // scid_int is > 2^53, JSON.parse rounds it
  const d1 = c.node1_to_node2, d2 = c.node2_to_node1;
  if (!d1?.enabled && !d2?.enabled) { closed.channels++; closed.sat += sat; continue; }
  ch.a.push(a); ch.b.push(b); ch.cap.push(sat); ch.blk.push(blk);
  ch.p1.push(d1 ? d1.fee_proportional_millionths : -1); ch.p2.push(d2 ? d2.fee_proportional_millionths : -1);
  ch.f1.push(d1 ? d1.fee_base_msat : -1); ch.f2.push(d2 ? d2.fee_base_msat : -1);
  ch.c1.push(d1 ? d1.cltv_expiry_delta : -1); ch.c2.push(d2 ? d2.cltv_expiry_delta : -1);
  ch.m1.push(d1 ? d1.htlc_minimum_msat : -1); ch.m2.push(d2 ? d2.htlc_minimum_msat : -1);
  ch.x1.push(d1 ? d1.htlc_maximum_msat : -1); ch.x2.push(d2 ? d2.htlc_maximum_msat : -1);
  ch.en.push((d1?.enabled ? 1 : 0) | (d2?.enabled ? 2 : 0));
  for (const [x, y, d] of [[a, b, d1], [b, a, d2]]) {
    cap[x] += sat; deg[x]++; adj[x].add(y);
    if (oldest[x] < 0 || blk < oldest[x]) oldest[x] = blk;
    if (d?.enabled) outFees[x].push(d.fee_proportional_millionths);
  }
}
const nbr = adj.map((s) => [...s]);

// k-core numbers by repeated removal of the lowest-degree node (simple graph, parallel channels merged)
const core = new Array(N).fill(0), kd = nbr.map((x) => x.length), gone = new Uint8Array(N);
const bins = Array.from({ length: Math.max(...kd) + 1 }, () => new Set());
kd.forEach((d, i) => bins[d].add(i));
for (let done = 0, k = 0, d = 0; done < N; done++) {
  d = 0;
  while (!bins[d].size) d++;
  const v = bins[d].values().next().value;
  bins[d].delete(v); gone[v] = 1; k = Math.max(k, d); core[v] = k;
  for (const u of nbr[v]) if (!gone[u]) { bins[kd[u]].delete(u); kd[u]--; bins[kd[u]].add(u); }
}

// Only nodes with a channel are laid out; the rest stay at the origin and the page hides them.
const act = [...Array(N).keys()].filter((i) => deg[i] > 0);
console.error(`left out ${closed.channels} channels (${(closed.sat / 1e8).toFixed(1)} BTC) with no enabled direction; max k-core ${Math.max(...core)}, nodes without channels ${deg.filter((d) => !d).length}`);

const flat = (X, Y) => { const o = []; for (let v = 0; v < N; v++) o.push(Math.round(X[v] * 20) / 20, Math.round(Y[v] * 20) / 20); return o; };

// Names and addresses are operator-chosen and untrusted: drop control, zero-width and bidi-override characters
// and cap their length; the page escapes them on display.
const clean = (s, max) => Array.from(s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim()).slice(0, max).join('');
const names = new Map();
for (const f of nameSrcs) {
  const raw = JSON.parse(readFileSync(f, 'utf8'));
  const pairs = Array.isArray(raw.nodes) ? raw.nodes.filter(Array.isArray).map((r) => [r[2], r[3]]) : Object.entries(raw.names || {});
  for (const [id, alias] of pairs) {
    if (typeof id !== 'string' || typeof alias !== 'string') continue;
    const alias32 = clean(alias, 32);
    if (alias32) names.set(id, alias32);
  }
}
const name = snap.nodes.map((n) => names.get(n.node_id) ?? null);
console.error(`names: ${name.filter((v, i) => v && deg[i] > 0).length} of ${deg.filter((d) => d > 0).length} drawn nodes`);

// ---- Orbit: the layout (orbits.mjs), in the units of the page's discs: each node is a disc whose area is
// proportional to its total channel capacity (0.5 units of radius per sqrt(BTC), at least 0.3 so the smallest stay visible).
const disc = cap.map((s) => Math.max(0.3, 0.5 * Math.sqrt(s / 1e8)));
const chPairs = channelPairs(ch, N), L = orbitLayout({ N, act, P: chPairs, tie: chPairs.map((p) => p.n), disc, cap });
const radii = (A) => A.map((v, k) => (k % 2 ? Math.round(v * 20) / 20 : v)); // [sun, radius, ...]
let overlaps = 0;
for (const i of act) for (const j of act) if (i < j && Math.hypot(L.x[j] - L.x[i], L.y[j] - L.y[i]) < disc[i] + disc[j] - 1e-6) overlaps++;
console.error(`orbit: ${new Set(L.hubs.filter((_, k) => k % 2)).size} hub rings, reach ${Math.max(...act.map((v) => Math.hypot(L.x[v], L.y[v]) + disc[v])).toFixed(0)}, ${act.filter((v) => Math.hypot(L.x[v], L.y[v]) - disc[v] < HOLE).length} in the block's hole, ${overlaps} overlaps, ${L.cutOff} cut off; suns ${L.suns.slice(0, 5).map((v) => name[v] || snap.nodes[v].node_id.slice(0, 8)).join(', ')}…`);

// node features as a table of the distinct bit lists plus one index per node (-1: no node details in the snapshot)
const fsetIdx = new Map(), fsets = [];
const feat = snap.nodes.map((n) => {
  if (!n.features) return -1;
  const k = n.features.join(',');
  if (!fsetIdx.has(k)) { fsetIdx.set(k, fsets.length); fsets.push(n.features); }
  return fsetIdx.get(k);
});

const h = snap.header;
writeFileSync(out, JSON.stringify({
  meta: { time: h.snapshot_time_utc, ts: h.snapshot_timestamp, nodes: N, channels: ch.a.length,
    capacityBtc: Math.round(ch.cap.reduce((s, v) => s + v, 0) / 1e6) / 100, disabledLeftOut: closed.channels, maxCore: Math.max(...core), suns: SUNS, hole: HOLE,
    namesFetched: nameSrcs.length ? new Date(Math.max(...nameSrcs.map((f) => Date.parse(JSON.parse(readFileSync(f, 'utf8')).fetched ?? '') || statSync(f).mtimeMs))).toISOString().slice(0, 10) : null },
  ids: snap.nodes.map((n) => n.node_id),
  name,
  addr: snap.nodes.map((n) => (n.addresses || []).map((a) => clean(typeof a === 'string' ? a : JSON.stringify(a), 100))),
  cap, deg, core, oldest, fee: outFees.map(median), ch,
  fsets, feat,
  rad: disc.map((r) => Math.round(r * 100) / 100),
  flat: flat(L.x, L.y),
  rings: radii(L.rings), // each sun's shells
  hubs: radii(L.hubs), // each sun's ring round the block
}));
