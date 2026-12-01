// Sterope's data refresh, run by .github/workflows/deploy.yml before the tests and the build, so the scheduled
// deploy publishes the latest Lightning Network: fetch LDK's Rapid Gossip Sync snapshot, decode it (rgs/rgs_dump.py),
// lay it out with the committed node names (rgs/prep.mjs), and replace sterope/data.json when the result is newer.
// Nothing is committed on main, so its history doesn't grow. It takes only a full v2 mainnet snapshot, and
// rgs/refuse.mjs turns away a layout unlike the committed one, a stale snapshot or a partial network. On any failure
// it tries FALLBACK_URL (if set) for the latest saved rolling snapshot, validates it as untrusted input against the
// committed baseline (allowing it to be older than 48 h), and otherwise keeps the committed data; either way it
// prints a GitHub warning and exits 1 so deploy.yml publishes the best data it has and then fails the run.
//   node tools/refresh-sterope.mjs <data.json>     (deploy.yml sets FALLBACK_URL; RGS_URL overrides the live source)
import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { refuse } from "./rgs/refuse.mjs";

const here = import.meta.dirname;
const out = process.argv[2]; // no default: a local run on the tracked file would leave fresh data to commit by mistake
if (!out) throw new Error("usage: node tools/refresh-sterope.mjs <data.json>");
const url = process.env.RGS_URL ?? "https://rapidsync.lightningdevkit.org/snapshot/v2/0";
const fallbackUrl = process.env.FALLBACK_URL || "";
const MAX_BYTES = 32 << 20; // the snapshot is about 2.2 MB
const MAX_FALLBACK_BYTES = 16 << 20; // data.json is about 2.3 MB
const LIMIT = { encoding: "utf8", timeout: 300_000 }; // a malformed snapshot must not hold the deploy for hours

const dir = mkdtempSync(join(tmpdir(), "sterope-rgs-"));
const staged = `${out}.next`; // renamed over out, so a failed write never leaves it half written
const why = (run) => { // spawn errors carry no stderr; a crash's error line, as Node ends with its version
    const err = run.stderr ?? "";
    return run.error?.message ?? err.match(/^\S*Error\b.*$/m)?.[0] ?? err.trim().split("\n").at(-1);
};
async function fetchBytes(src, maxBytes, timeoutMs, what) {
    const res = await fetch(src, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`${src} answered ${res.status}`);
    if (!res.body) throw new Error(`${src} returned an empty body`);
    const parts = [];
    let size = 0;
    for await (const part of res.body) { // counted as it arrives: fetch inflates gzip, so content-length bounds nothing
        if ((size += part.length) > maxBytes) throw new Error(`${what} is over ${maxBytes} bytes`);
        parts.push(part);
    }
    return Buffer.concat(parts);
}
const install = (raw) => {
    writeFileSync(staged, raw);
    renameSync(staged, out);
};
const nowData = JSON.parse(readFileSync(out, "utf8"));
try {
    writeFileSync(join(dir, "rgs"), await fetchBytes(url, MAX_BYTES, 60_000, "the snapshot"));

    const fd = openSync(join(dir, "snapshot.json"), "w");
    const decode = spawnSync("python3", ["-I", join(here, "rgs", "rgs_dump.py"), join(dir, "rgs")], { ...LIMIT, stdio: ["ignore", fd, "pipe"] });
    closeSync(fd);
    if (decode.error || decode.status !== 0) throw new Error(`the snapshot didn't decode: ${why(decode)}`);
    const snap = JSON.parse(readFileSync(join(dir, "snapshot.json"), "utf8"));
    const h = snap.header, noCapacity = snap.channels.filter((c) => c.capacity_sat == null).length;
    if (h.chain !== "bitcoin mainnet") throw new Error(`the snapshot is for ${h.chain}, not bitcoin mainnet`);
    // A delta against an earlier graph, capacities left out, or more updates than its count says (the rest are
    // ignored, so their channels would be left out as closed) would lay out as a partial or misleading map.
    const bad = h.format_version !== 2 || h.incremental_updates || h.updates_for_channels_not_announced_here || noCapacity || h.trailing_bytes_ignored;
    if (bad) {
        throw new Error(`not a full v2 snapshot: version ${h.format_version}, ${h.incremental_updates} incremental updates, `
            + `${h.updates_for_channels_not_announced_here} updates for channels it doesn't announce, ${noCapacity} channels without a capacity, `
            + `${h.trailing_bytes_ignored} bytes after its last update`);
    }

    const prep = spawnSync(process.execPath, [join(here, "rgs", "prep.mjs"), join(dir, "snapshot.json"), join(dir, "data.json"), join(here, "rgs", "top-names.json")], LIMIT);
    if (prep.error || prep.status !== 0) throw new Error(`the layout failed: ${why(prep)}`);
    const nextRaw = readFileSync(join(dir, "data.json"));
    const nextData = JSON.parse(nextRaw.toString("utf8"));
    const no = refuse(nextData, nowData);
    if (no) throw new Error(`the new layout was refused: ${no}`);
    const next = nextData.meta, now = nowData.meta;
    if (next.ts <= now.ts) {
        console.log(`Sterope's data is already current (${now.time} UTC).`);
    } else {
        install(nextRaw);
        console.log(`Sterope's data: ${now.time} → ${next.time} UTC, ${next.nodes} nodes, ${next.channels} channels.`);
    }
} catch (e) {
    let fellBack = false;
    let note = "";
    if (fallbackUrl) {
        try {
            const fbRaw = await fetchBytes(fallbackUrl, MAX_FALLBACK_BYTES, 30_000, "the rolling fallback");
            const fbData = JSON.parse(fbRaw.toString("utf8"));
            const no = refuse(fbData, nowData, Date.now() / 1000, { maxAge: Infinity });
            if (no) throw new Error(`refused: ${no}`);
            const fb = fbData.meta, now = nowData.meta;
            if (fb.ts <= now.ts) {
                note = `; rolling fallback (${fb.time} UTC) is not newer than the committed data`;
            } else {
                install(fbRaw);
                console.log(`::warning::Sterope's live refresh failed (${e.message}); fell back to saved snapshot from ${fb.time} UTC (${fb.nodes} nodes, ${fb.channels} channels).`);
                fellBack = true;
            }
        } catch (fbErr) {
            note = `; rolling fallback also failed (${fbErr.message})`;
        }
    }
    if (!fellBack) console.log(`::warning::Sterope kept its committed data: ${e.message}${note}`);
    process.exitCode = 1;
} finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(staged, { force: true });
}
