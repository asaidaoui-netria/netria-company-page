import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const run = promisify(execFile);
const committed = readFileSync(join(root, "sterope/data.json"));
// rust-lightning's RGS test vectors, as tools/rgs/test_rgs_dump.py holds them: they decode, but they are no Lightning Network.
const vectors = readFileSync(join(root, "tools/rgs/test_rgs_dump.py"), "utf8");
const vector = (name) => Buffer.from(vectors.match(new RegExp(`^${name} = bytes\\.fromhex\\("(\\w+)"\\)`, "m"))[1], "hex");
const FULL = vector("V2_EXTRA").subarray(0, -23); // a full v2 snapshot with a capacity: V2_EXTRA without the bytes past its last update

// Serves one body, runs the refresh against it on a copy of `start` (the committed data), returns its log, exit code and the copy.
async function refreshFrom(body, { status = 200, headers = {}, start = join(root, "sterope/data.json") } = {}) {
  const server = await new Promise((ok) => { const s = createServer((_, res) => res.writeHead(status, headers).end(body)).listen(0, "127.0.0.1", () => ok(s)); });
  const dir = mkdtempSync(join(tmpdir(), "sterope-refresh-")), out = join(dir, "data.json");
  copyFileSync(start, out);
  try {
    const r = await run(process.execPath, [join(root, "tools/refresh-sterope.mjs"), out], { env: { ...process.env, RGS_URL: `http://127.0.0.1:${server.address().port}/0` } }).catch((e) => e);
    return { log: r.stdout + r.stderr, code: r.code ?? 0, data: readFileSync(out) };
  } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
}

test("the refresh keeps the committed data when the snapshot can't be fetched", async () => {
  const { log, code, data } = await refreshFrom("down", { status: 503 });
  assert.match(log, /::warning::.*503/);
  assert.ok(data.equals(committed));
  assert.equal(code, 1); // deploy.yml carries on, then fails the run after publishing
});

test("the refresh keeps the committed data when the snapshot doesn't decode", async () => {
  const { log, data } = await refreshFrom("not a snapshot");
  assert.match(log, /::warning::/);
  assert.ok(data.equals(committed));
});

test("the refresh keeps the committed data when the snapshot isn't a full v2 one", async () => {
  // RGS v1 has no capacities; V2_NODES's channel lacks its capacity blob; V2_EXTRA has bytes past its last update
  for (const name of ["V1_VALID", "V2_NODES", "V2_EXTRA"]) {
    const { log, data } = await refreshFrom(vector(name));
    assert.match(log, /::warning::.*not a full v2 snapshot/, name);
    assert.ok(data.equals(committed), name);
  }
});

test("the refresh keeps the committed data when the snapshot decodes but isn't today's network", async () => {
  const { log, data } = await refreshFrom(FULL);
  assert.match(log, /::warning::.*refused/);
  assert.ok(data.equals(committed));
});

test("the refresh replaces the data with a newer full snapshot, then finds it current", async () => {
  const now = Math.floor(Date.now() / 1000), dated = (ts) => { const b = Buffer.from(FULL); b.writeUInt32BE(ts, 36); return b; }; // after "LDK", version, chain
  const dir = mkdtempSync(join(tmpdir(), "sterope-start-")), at = (f) => join(dir, f);
  try { // the data a run an hour ago would have published
    writeFileSync(at("rgs"), dated(now - 3600));
    writeFileSync(at("snapshot.json"), (await run("python3", ["-I", join(root, "tools/rgs/rgs_dump.py"), at("rgs")])).stdout);
    await run(process.execPath, [join(root, "tools/rgs/prep.mjs"), at("snapshot.json"), at("data.json"), join(root, "tools/rgs/top-names.json")]);
    const fresh = await refreshFrom(dated(now), { start: at("data.json") });
    assert.match(fresh.log, /Sterope's data: .* → /);
    assert.equal(fresh.code, 0);
    assert.equal(JSON.parse(fresh.data).meta.ts, now);
    writeFileSync(at("data.json"), fresh.data);
    const again = await refreshFrom(dated(now), { start: at("data.json") });
    assert.match(again.log, /already current/);
    assert.equal(again.code, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the refresh keeps the committed data when the snapshot inflates past its limit", async () => {
  const { log, data } = await refreshFrom(gzipSync(Buffer.alloc(33 << 20)), { headers: { "content-encoding": "gzip" } }); // 33 kB on the wire
  assert.match(log, /::warning::.*over \d+ bytes/);
  assert.ok(data.equals(committed));
});


test("the snapshot decoder passes rust-lightning's test vectors", async () => {
  const { stdout } = await run("python3", ["-I", join(root, "tools/rgs/test_rgs_dump.py")]);
  assert.equal(stdout.trim(), "ok");
});

test("the deploy refreshes Sterope's data daily, before the tests", () => {
  const yml = readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8");
  assert.match(yml, /schedule:\n\s+- cron: "\d+ \d+ \* \* \*"/);
  const at = yml.indexOf("node tools/refresh-sterope.mjs sterope/data.json");
  assert.ok(at > 0 && at < yml.indexOf("npm test"), "the refresh runs before npm test");
  assert.match(yml, /run: node tools\/refresh-sterope\.mjs sterope\/data\.json.*\n\s+continue-on-error: true.*\n\s+timeout-minutes: \d+/, "a crash or a hang keeps the data and still deploys");
  assert.doesNotMatch(yml.slice(0, yml.indexOf("steps:")), /timeout-minutes/, "no job limit to cut the publish short");
  assert.ok(yml.indexOf("if: steps.refresh.outcome != 'success'") > yml.indexOf("actions/deploy-pages"), "a stale map fails the run after publishing");
});

// refuse(next, now, clock) is the refresh's sanity check on a new layout against the committed one: a reason, or "".
const { refuse } = await import("../tools/rgs/refuse.mjs");
const data = () => JSON.parse(committed);
const at = data().meta.ts; // the clock when the committed snapshot was fresh

test("a fresh layout like the committed one is accepted", () => {
  assert.equal(refuse(data(), data(), at), "");
});

test("a layout whose fields differ from the committed one is refused, so the page never reads a missing field", () => {
  const next = data(); delete next.hubs;
  assert.match(refuse(next, data(), at), /fields/);
  const now = data(); now.meta.extra = 1;
  assert.match(refuse(data(), now, at), /fields/);
  const ch = data(); delete ch.ch.p1;
  assert.match(refuse(ch, data(), at), /fields/);
  const flat = data(); flat.flat = { cube: flat.flat }; // the v44 → v45 change, the other way round
  assert.match(refuse(flat, data(), at), /fields/);
});

test("a layout with holes or misaligned arrays is refused", () => {
  const hole = data(); hole.ch.f1[7] = null; // an incremental update's missing fee
  assert.match(refuse(hole, data(), at), /fields/);
  const short = data(); short.rad.pop();
  assert.match(refuse(short, data(), at), /fields/);
});

test("a snapshot over two days old or dated ahead of the clock is refused", () => {
  assert.match(refuse(data(), data(), at + 3 * 86400), /old/);
  assert.match(refuse(data(), data(), at - 2 * 3600), /ahead/);
});

test("a layout drawing a fraction of the network is refused, even when the snapshot looked big enough", () => {
  const next = data();
  next.deg = next.deg.map((d, i) => (i % 20 ? 0 : d)); // 1 node in 20 keeps its channels
  assert.match(refuse(next, data(), at), /nodes/);
  const few = data(); few.meta.channels = 1085;
  assert.match(refuse(few, data(), at), /channels/);
});

test("a layout without capacities, or with impossible ones, is refused", () => {
  const none = data(); none.meta.capacityBtc = 0; // RGS v1, or v2 without the capacity blob
  assert.match(refuse(none, data(), at), /BTC/);
  const huge = data(); huge.meta.capacityBtc *= 3;
  assert.match(refuse(huge, data(), at), /BTC/);
});
