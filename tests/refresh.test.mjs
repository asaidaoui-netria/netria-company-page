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
const data = () => JSON.parse(committed);
// rust-lightning's RGS test vectors, as tools/rgs/test_rgs_dump.py holds them: they decode, but they are no Lightning Network.
const vectors = readFileSync(join(root, "tools/rgs/test_rgs_dump.py"), "utf8");
const vector = (name) => Buffer.from(vectors.match(new RegExp(`^${name} = bytes\\.fromhex\\("(\\w+)"\\)`, "m"))[1], "hex");
const FULL = vector("V2_EXTRA").subarray(0, -23); // a full v2 snapshot with a capacity: V2_EXTRA without the bytes past its last update

// Serves live RGS on /0 and (when given) a rolling fallback on /fallback, runs the refresh on a copy of `start`, and returns its log, exit code, data and fallback hits.
async function refreshFrom(body, { status = 200, headers = {}, start = join(root, "sterope/data.json"), fallback = null } = {}) {
  let fallbackHits = 0;
  const server = await new Promise((ok) => {
    const s = createServer((req, res) => {
      if (req.url === "/fallback" && fallback) {
        fallbackHits++;
        return res.writeHead(fallback.status ?? 200, fallback.headers ?? {}).end(fallback.body ?? "");
      }
      res.writeHead(status, headers).end(body);
    }).listen(0, "127.0.0.1", () => ok(s));
  });
  const dir = mkdtempSync(join(tmpdir(), "sterope-refresh-")), out = join(dir, "data.json");
  copyFileSync(start, out);
  const env = { ...process.env, RGS_URL: `http://127.0.0.1:${server.address().port}/0` };
  if (fallback) env.FALLBACK_URL = `http://127.0.0.1:${server.address().port}/fallback`;
  else delete env.FALLBACK_URL;
  try {
    const r = await run(process.execPath, [join(root, "tools/refresh-sterope.mjs"), out], { env }).catch((e) => e);
    return { log: r.stdout + r.stderr, code: r.code ?? 0, data: readFileSync(out), fallbackHits };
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
    const fresh = await refreshFrom(dated(now), { start: at("data.json"), fallback: { status: 500, body: "unused" } });
    assert.match(fresh.log, /Sterope's data: .* → /);
    assert.equal(fresh.code, 0);
    assert.equal(fresh.fallbackHits, 0, "live success does not fetch the rolling fallback");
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

test("the refresh falls back to a validated rolling snapshot (even >48 h old) and still exits 1", async () => {
  const now = Math.floor(Date.now() / 1000);
  const dir = mkdtempSync(join(tmpdir(), "sterope-fb-")), start = join(dir, "baseline.json");
  const snapAt = (ts) => { const d = data(); d.meta.ts = ts; d.meta.time = new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " "); return d; };
  try {
    const baseBuf = Buffer.from(JSON.stringify(snapAt(now - 10 * 86400)));
    writeFileSync(start, baseBuf);
    const saved = Buffer.from(JSON.stringify(snapAt(now - 5 * 86400))); // >48 h old, still fresher than baseline
    const ok = await refreshFrom("down", { status: 503, start, fallback: { body: saved } });
    assert.equal(ok.code, 1);
    assert.equal(ok.fallbackHits, 1);
    assert.match(ok.log, /::warning::.*503.*fell back to saved snapshot/);
    assert.ok(ok.data.equals(saved));

    // Untrusted fallback failures all keep the committed baseline and exit 1
    const badShape = snapAt(now - 5 * 86400); delete badShape.hubs;
    const badBtc = snapAt(now - 5 * 86400); badBtc.meta.capacityBtc = 0;
    const future = snapAt(now + 2 * 3600);
    const older = snapAt(now - 11 * 86400);
    const cases = [
      ["http 404", { status: 404, body: "missing" }],
      ["gzip bomb", { body: gzipSync(Buffer.alloc(17 << 20)), headers: { "content-encoding": "gzip" } }],
      ["invalid json", { body: "{broken" }],
      ["non-object json", { body: "null" }],
      ["array json", { body: "[]" }],
      ["wrong shape", { body: JSON.stringify(badShape) }],
      ["implausible btc", { body: JSON.stringify(badBtc) }],
      ["future timestamp", { body: JSON.stringify(future) }],
      ["older than committed", { body: JSON.stringify(older) }],
    ];
    for (const [label, fallback] of cases) {
      const r = await refreshFrom("down", { status: 503, start, fallback });
      assert.equal(r.code, 1, label);
      assert.match(r.log, /::warning::Sterope kept its committed data/, label);
      assert.ok(r.data.equals(baseBuf), label);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("save-sterope-fallback creates and force-replaces a 1-commit orphan branch without touching main", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sterope-save-")), at = (f) => join(dir, f);
  const git = (cwd, args) => run("git", args, {
    cwd,
    env: { ...process.env, GIT_AUTHOR_NAME: "test", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "test", GIT_COMMITTER_EMAIL: "t@example.com" },
  });
  const save = (file, extraEnv = {}) => run(process.execPath, [join(root, "tools/save-sterope-fallback.mjs"), file], {
    cwd: at("work"),
    env: { ...process.env, ...extraEnv },
  });
  try {
    await git(dir, ["init", "--bare", at("remote.git")]);
    await git(dir, ["init", "-b", "main", at("work")]);
    await git(at("work"), ["remote", "add", "origin", at("remote.git")]);
    writeFileSync(at("work/README.md"), "hello\n");
    await git(at("work"), ["add", "README.md"]);
    await git(at("work"), ["commit", "-m", "init"]);
    await git(at("work"), ["push", "-u", "origin", "main"]);
    const mainHead = (await git(at("remote.git"), ["rev-parse", "refs/heads/main"])).stdout.trim();

    const makeSnap = (ts, time) => JSON.stringify({ meta: { ts, time, nodes: 100, channels: 200 } });
    writeFileSync(at("snap1.json"), makeSnap(1_700_000_000, "2023-11-14 22:13"));
    const first = await save(at("snap1.json"));
    assert.match(first.stdout, /2023-11-14 22:13 UTC/);
    const sha1 = (await git(at("remote.git"), ["rev-parse", "refs/heads/sterope-fallback"])).stdout.trim();
    assert.equal((await git(at("remote.git"), ["rev-list", "--count", "refs/heads/sterope-fallback"])).stdout.trim(), "1");
    assert.equal((await git(at("remote.git"), ["ls-tree", "--name-only", "refs/heads/sterope-fallback"])).stdout.trim(), "data.json");
    assert.equal((await git(at("remote.git"), ["show", "refs/heads/sterope-fallback:data.json"])).stdout, makeSnap(1_700_000_000, "2023-11-14 22:13"));
    assert.equal((await git(at("remote.git"), ["rev-parse", "refs/heads/main"])).stdout.trim(), mainHead);
    assert.equal((await git(at("work"), ["status", "--porcelain"])).stdout.trim(), "");

    // Same or older timestamp is a no-op
    const same = await save(at("snap1.json"));
    assert.match(same.stdout, /already current/);
    assert.equal((await git(at("remote.git"), ["rev-parse", "refs/heads/sterope-fallback"])).stdout.trim(), sha1);

    // Newer snapshot replaces the orphan branch in place (still 1 commit, zero history bloat)
    writeFileSync(at("snap2.json"), makeSnap(1_700_086_400, "2023-11-15 22:13"));
    const second = await save(at("snap2.json"));
    assert.match(second.stdout, /2023-11-14 22:13 → 2023-11-15 22:13 UTC/);
    const sha2 = (await git(at("remote.git"), ["rev-parse", "refs/heads/sterope-fallback"])).stdout.trim();
    assert.notEqual(sha2, sha1);
    assert.equal((await git(at("remote.git"), ["rev-list", "--count", "refs/heads/sterope-fallback"])).stdout.trim(), "1");
    assert.equal((await git(at("remote.git"), ["show", "refs/heads/sterope-fallback:data.json"])).stdout, makeSnap(1_700_086_400, "2023-11-15 22:13"));
    assert.equal((await git(at("remote.git"), ["rev-parse", "refs/heads/main"])).stdout.trim(), mainHead);

    // Invalid input or refusing to target main exits non-zero without altering remote
    writeFileSync(at("bad.json"), JSON.stringify({ meta: {} }));
    await assert.rejects(() => save(at("bad.json")));
    await assert.rejects(() => save(at("snap2.json"), { FALLBACK_BRANCH: "main" }));
    assert.equal((await git(at("remote.git"), ["rev-parse", "refs/heads/sterope-fallback"])).stdout.trim(), sha2);
    assert.equal((await git(at("remote.git"), ["rev-parse", "refs/heads/main"])).stdout.trim(), mainHead);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the deploy refreshes Sterope's data daily, before the tests", () => {
  const yml = readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8");
  assert.match(yml, /schedule:\n\s+- cron: "\d+ \d+ \* \* \*"/);
  const at = yml.indexOf("node tools/refresh-sterope.mjs sterope/data.json");
  assert.ok(at > 0 && at < yml.indexOf("npm test"), "the refresh runs before npm test");
  assert.match(yml, /FALLBACK_URL: https:\/\/raw\.githubusercontent\.com\/\$\{\{ github\.repository \}\}\/sterope-fallback\/data\.json/);
  assert.match(yml, /run: node tools\/refresh-sterope\.mjs sterope\/data\.json.*\n\s+continue-on-error: true.*\n\s+timeout-minutes: \d+/, "a crash or a hang keeps the data and still deploys");
  assert.doesNotMatch(yml.slice(0, yml.indexOf("steps:")), /timeout-minutes/, "no job limit to cut the publish short");
  assert.ok(yml.indexOf("if: steps.refresh.outcome != 'success'") > yml.indexOf("actions/deploy-pages"), "a stale map fails the run after publishing");
  // contents: write is isolated to the follow-up save-fallback job, gated on deploy success and main
  const saveAt = yml.indexOf("  save-fallback:");
  assert.ok(saveAt > 0, "save-fallback job exists");
  assert.doesNotMatch(yml.slice(0, saveAt), /contents:\s*write/, "deploy job keeps contents: read");
  const saveJob = yml.slice(saveAt);
  assert.match(saveJob, /needs:\s*deploy/);
  assert.match(saveJob, /github\.ref == 'refs\/heads\/main'/);
  assert.match(saveJob, /contents:\s*write/);
  assert.match(saveJob, /node tools\/save-sterope-fallback\.mjs/);
});

// refuse(next, now, clock) is the refresh's sanity check on a new layout against the committed one: a reason, or "".
const { refuse } = await import("../tools/rgs/refuse.mjs");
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

test("non-object JSON is refused, and maxAge: Infinity permits older snapshots while keeping other checks", () => {
  for (const bad of [null, [], "str", 42]) assert.match(refuse(bad, data(), at), /JSON object/);
  assert.equal(refuse(data(), data(), at + 30 * 86400, { maxAge: Infinity }), "");
  assert.match(refuse(data(), data(), at - 2 * 3600, { maxAge: Infinity }), /ahead/);
  const broken = data(); delete broken.hubs;
  assert.match(refuse(broken, data(), at + 30 * 86400, { maxAge: Infinity }), /fields/);
  const empty = data(); empty.meta.capacityBtc = 0;
  assert.match(refuse(empty, data(), at + 30 * 86400, { maxAge: Infinity }), /BTC/);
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
