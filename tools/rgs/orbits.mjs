// Orbit layouts for the atlas's Orbit view, DOM-free so prep.mjs and the tests share it.
// Channel partners are tied by the number of channels they share. The 100 nodes with the most channels are suns; every
// other node sits on an electron shell round the sun it is most tied to. The suns in turn ring the L1 block at the origin by the size of their groups, the small ones innermost
// and the giants together on the outermost ring, and groups with no path to any sun ring them all.
// node --test orbits.test.mjs   (viz/ in the prototype, tests/ in the site)

export const SUNS = 100;
export const HOLE = 58; // kept clear round the block, whose corners reach 43

// Channel pairs (i < j) with n, how many channels they share. `ch` is data.json's ch.
export function channelPairs(ch, N) {
  const byKey = new Map();
  for (let m = 0; m < ch.a.length; m++) {
    const i = Math.min(ch.a[m], ch.b[m]), j = Math.max(ch.a[m], ch.b[m]), key = i * N + j, p = byKey.get(key);
    if (p) p.n++; else byKey.set(key, { i, j, n: 1 });
  }
  return [...byKey.values()];
}

// Push overlapping discs apart, the bigger one moving less, until none overlap or the passes run out.
// C holds one coordinate array per axis. ponytail: O(n²) per pass, fine at ~4k nodes; a grid if the graph grows 10x.
export function separate(ids, C, r, pad, passes, rnd = Math.random) {
  const dim = C.length, dv = new Float64Array(dim);
  for (let p = 0; p < passes; p++) {
    let hit = 0;
    for (let a = 0; a < ids.length; a++) {
      const i = ids[a];
      for (let b = a + 1; b < ids.length; b++) {
        const j = ids[b], min = r[i] + r[j] + pad;
        let d2 = 0;
        for (let k = 0; k < dim; k++) { dv[k] = C[k][j] - C[k][i]; d2 += dv[k] * dv[k]; }
        if (d2 >= min * min) continue;
        hit++;
        let d = Math.sqrt(d2);
        if (d < 1e-6) { d2 = 0; for (let k = 0; k < dim; k++) { dv[k] = rnd() - 0.5; d2 += dv[k] * dv[k]; } d = Math.sqrt(d2); }
        const push = (min - d) / d, wi = r[j] ** 2 / (r[i] ** 2 + r[j] ** 2);
        for (let k = 0; k < dim; k++) { C[k][i] -= dv[k] * push * wi; C[k][j] += dv[k] * push * (1 - wi); }
      }
    }
    if (!hit) return;
  }
}

const PAD = 0.15, GA = Math.PI * (3 - Math.sqrt(5)); // gap between discs; golden angle
// Electron shells: shell n's radius grows by A0 per n² - 1 (Bohr), at least GAP clear of the shell inside it; a shell
// too full for its ring (members fill at most FILL of it) spills onto rings SUBGAP clear outside it.
const A0 = 0.4, GAP = 1.0, SUBGAP = 0.6, FILL = 0.85;
const CLEAR = 1.5, ZONE = 0.35; // each group keeps CLEAR + ZONE·√orbiters clear round it, so busier suns get more room
const GIANTS = 14, RING_FILL = 0.72, FIRST = 3.75; // the biggest groups share the outermost ring, the biggest of all starting at angle FIRST (lower left); the other rings take groups up to RING_FILL of a turn

// P: pairs ({ i, j }), tie: one strength per pair, disc: radii, cap: node capacity (breaks ties in orbit order).
export function orbitLayout({ N, act, P, tie, disc, cap, suns: maxSuns = SUNS, hole = HOLE }) {
  let seed = 7;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const peers = Array.from({ length: N }, () => []); // [partner, tie]
  P.forEach((p, e) => { peers[p.i].push([p.j, tie[e]]); peers[p.j].push([p.i, tie[e]]); });
  const total = new Float64Array(N);
  for (const v of act) for (const [, w] of peers[v]) total[v] += w;
  const suns = act.slice().sort((x, y) => total[y] - total[x] || cap[y] - cap[x]).slice(0, maxSuns);
  const isSun = new Uint8Array(N), anchor = new Int32Array(N).fill(-1), tieTo = new Float64Array(N);
  for (const h of suns) { isSun[h] = 1; anchor[h] = h; }
  const strongest = (v, ok) => { let best = -1, most = -1; for (const [u, w] of peers[v]) if (ok(u) && (w > most || (w === most && total[u] > total[best]))) { best = u; most = w; } return [best, most]; }; // of equal ties, the partner with more of its own
  for (const v of act) if (!isSun[v]) { const [u, w] = strongest(v, (x) => isSun[x]); if (u >= 0) { anchor[v] = u; tieTo[v] = w; } }
  for (let changed = true; changed;) { // no sun partner: the sun of its strongest partner that has one
    changed = false;
    for (const v of act) if (anchor[v] < 0) { const [u] = strongest(v, (x) => anchor[x] >= 0); if (u >= 0) { anchor[v] = anchor[u]; changed = true; } }
  }
  const X = new Float64Array(N), Y = new Float64Array(N), groupR = new Float64Array(N);
  const sunflower = (centre, members) => { // members around centre, relative to it; returns the group's radius
    let area = Math.PI * (disc[centre] + PAD) ** 2, outer = disc[centre];
    members.forEach((v, k) => {
      const need = (2 * disc[v] + PAD) ** 2 * 1.2;
      const rho = Math.max(disc[centre] + PAD + disc[v], Math.sqrt((area + need / 2) / Math.PI));
      area += need;
      X[v] = Math.cos(k * GA) * rho; Y[v] = Math.sin(k * GA) * rho;
      outer = Math.max(outer, rho + disc[v]);
    });
    return outer;
  };
  // members on rings round their sun, like electrons round a nucleus: shell n holds up to 2n², strongest ties
  // innermost, each member spread evenly round its ring by its size; returns the group's radius
  const rings = [];
  const shells = (h, members) => {
    let outer = disc[h], gap = GAP, ringNo = 0;
    for (let n = 1, k0 = 0; k0 < members.length; k0 += 2 * n * n, n++) {
      const S = members.slice(k0, k0 + 2 * n * n), target = disc[h] + 1 + A0 * (n * n - 1);
      for (let k = 0; k < S.length;) {
        const taken = [];
        let arc = 0, dmax = 0, r = 0;
        while (k < S.length) {
          const w = 2 * disc[S[k]] + PAD, dm = Math.max(dmax, disc[S[k]]), rr = Math.max(target, outer + gap + dm);
          if (taken.length && arc + w > 2 * Math.PI * rr * FILL) break;
          taken.push(S[k++]); arc += w; dmax = dm; r = rr;
        }
        let cum = 0;
        for (const v of taken) {
          const w = 2 * disc[v] + PAD, a = ringNo * GA + ((cum + w / 2) / arc) * 2 * Math.PI;
          cum += w; X[v] = Math.cos(a) * r; Y[v] = Math.sin(a) * r;
        }
        rings.push(h, r); ringNo++;
        outer = r + dmax; gap = SUBGAP;
      }
      gap = GAP;
    }
    return outer;
  };
  const members = new Map(suns.map((h) => [h, []]));
  for (const v of act.slice().sort((x, y) => tieTo[y] - tieTo[x] || cap[y] - cap[x])) if (!isSun[v] && anchor[v] >= 0) members.get(anchor[v]).push(v);
  for (const h of suns) groupR[h] = shells(h, members.get(h)) + CLEAR + ZONE * Math.sqrt(members.get(h).length);
  // the hubs round the block, smallest group first: a ring takes groups until they fill RING_FILL of it, then the next
  // lies clear outside, so each ring can turn at its own pace
  const CX = new Float64Array(N), CY = new Float64Array(N), hubs = [], bySize = suns.slice().sort((a, b) => groupR[a] - groupR[b]);
  const giants = bySize.splice(-GIANTS), arc = (hs, R) => hs.reduce((t, h) => t + 2 * Math.asin(groupR[h] / R), 0);
  let edge = hole, ringNo = 0;
  const ringOf = (hs, at = ringNo * GA) => { // spread round a ring in the order given, the first at angle `at`
    const wide = Math.max(...hs.map((h) => groupR[h]));
    let R = edge + wide;
    ringNo++;
    while (arc(hs, R) > 2 * Math.PI) R *= 1.01;
    const spare = (2 * Math.PI - arc(hs, R)) / hs.length;
    let a = at - (arc([hs[0]], R) + spare) / 2;
    for (const h of hs) { const half = (arc([h], R) + spare) / 2; a += half; CX[h] = Math.cos(a) * R; CY[h] = Math.sin(a) * R; a += half; hubs.push(h, R); }
    edge = R + wide;
  };
  const pack = (fill) => {
    const rings = [];
    for (let k = 0, inner = hole; k < bySize.length; inner += 2 * groupR[bySize[k - 1]]) {
      const hs = [bySize[k++]];
      while (k < bySize.length && arc([...hs, bySize[k]], inner + groupR[bySize[k]]) <= 2 * Math.PI * fill) hs.push(bySize[k++]);
      rings.push(hs);
    }
    return rings;
  };
  let fill = RING_FILL, packed = pack(fill);
  while (fill < 1 && packed.length > 1 && packed.at(-1).length * 2 < packed.at(-2).length) packed = pack(fill += 0.01); // a few left over: fuller rings instead
  packed.forEach(ringOf);
  const order = []; // the giants, the biggest first, sizes falling either way round from it
  giants.reverse().forEach((h, i) => (i % 2 ? order.push(h) : order.unshift(h)));
  ringOf(order.splice(order.indexOf(giants[0])).concat(order), FIRST);
  for (const h of suns) for (const v of [h, ...members.get(h)]) { X[v] = (v === h ? 0 : X[v]) + CX[h]; Y[v] = (v === h ? 0 : Y[v]) + CY[h]; }
  // each group cut off from every sun as a small sunflower round its biggest node, spread along a ring outside the pack
  const cut = act.filter((v) => anchor[v] < 0).sort((x, y) => cap[y] - cap[x]), seen = new Set(), comps = [];
  for (const v of cut) {
    if (seen.has(v)) continue;
    const comp = [v]; seen.add(v);
    for (let k = 0; k < comp.length; k++) for (const [u] of peers[comp[k]]) if (!seen.has(u)) { seen.add(u); comp.push(u); }
    comps.push(comp.sort((x, y) => cap[y] - cap[x]));
  }
  const ring = edge + 8;
  comps.forEach(([c, ...rest], k) => {
    sunflower(c, rest);
    const a = (k / comps.length) * 2 * Math.PI, x = Math.cos(a) * ring, y = Math.sin(a) * ring;
    for (const v of rest) { X[v] += x; Y[v] += y; }
    X[c] = x; Y[c] = y;
  });
  separate(act, [X, Y], disc, PAD, 40, rnd); // spaced apart...
  separate(act, [X, Y], disc, 0, 400, rnd); // ...then only until no two discs overlap, which takes a pass or two
  return { x: X, y: Y, suns, cutOff: cut.length, rings, hubs };
}
