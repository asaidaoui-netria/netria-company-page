// Sterope's data refresh, run by .github/workflows/deploy.yml before the tests and the build, so the scheduled
// deploy publishes the latest Lightning Network: fetch LDK's Rapid Gossip Sync snapshot, decode it (rgs/rgs_dump.py),
// lay it out with the committed node names (rgs/prep.mjs), and replace sterope/data.json when the result is newer.
// Nothing is committed, so the repo doesn't grow. It takes only a full v2 mainnet snapshot, and rgs/refuse.mjs turns away
// a layout unlike the committed one, a stale snapshot or a partial network. On any failure it keeps the data it has,
// prints a GitHub warning and exits 1; deploy.yml carries on with the committed data, then fails the run after
// publishing, so a stale map doesn't go unnoticed.
//   node tools/refresh-sterope.mjs <data.json>     (deploy.yml passes sterope/data.json; RGS_URL overrides the source)
import { spawnSync } from "node:child_process";
import { closeSync, copyFileSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { refuse } from "./rgs/refuse.mjs";

const here = import.meta.dirname;
const out = process.argv[2]; // no default: a local run on the tracked file would leave fresh data to commit by mistake
if (!out) throw new Error("usage: node tools/refresh-sterope.mjs <data.json>");
const url = process.env.RGS_URL ?? "https://rapidsync.lightningdevkit.org/snapshot/v2/0";
const MAX_BYTES = 32 << 20; // the snapshot is about 2.2 MB
const LIMIT = { encoding: "utf8", timeout: 300_000 }; // a malformed snapshot must not hold the deploy for hours

const dir = mkdtempSync(join(tmpdir(), "sterope-rgs-"));
const staged = `${out}.next`; // renamed over out, so a failed copy never leaves it half written
const why = (run) => { // spawn errors carry no stderr; a crash's error line, as Node ends with its version
    const err = run.stderr ?? "";
    return run.error?.message ?? err.match(/^\S*Error\b.*$/m)?.[0] ?? err.trim().split("\n").at(-1);
};
try {
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    const parts = [];
    let size = 0;
    for await (const part of res.body) { // counted as it arrives: fetch inflates gzip, so content-length bounds nothing
        if ((size += part.length) > MAX_BYTES) throw new Error(`the snapshot is over ${MAX_BYTES} bytes`);
        parts.push(part);
    }
    writeFileSync(join(dir, "rgs"), Buffer.concat(parts));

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
    const nextData = JSON.parse(readFileSync(join(dir, "data.json"), "utf8")), nowData = JSON.parse(readFileSync(out, "utf8"));
    const no = refuse(nextData, nowData);
    if (no) throw new Error(`the new layout was refused: ${no}`);
    const next = nextData.meta, now = nowData.meta;
    if (next.ts <= now.ts) {
        console.log(`Sterope's data is already current (${now.time} UTC).`);
    } else {
        copyFileSync(join(dir, "data.json"), staged);
        renameSync(staged, out);
        console.log(`Sterope's data: ${now.time} → ${next.time} UTC, ${next.nodes} nodes, ${next.channels} channels.`);
    }
} catch (e) {
    console.log(`::warning::Sterope kept its committed data: ${e.message}`);
    process.exitCode = 1;
} finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(staged, { force: true });
}
