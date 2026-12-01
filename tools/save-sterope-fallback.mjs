// Saves a validated Sterope data.json to a single-commit orphan branch (sterope-fallback by default) via force-push.
// Uses git plumbing (hash-object, mktree, commit-tree) so HEAD, main, the index and the working tree are never touched,
// previous fallback commits are replaced in place with zero history bloat on main, and the push resets GitHub's 60-day
// public-repo schedule cutoff. Skips pushing when the remote fallback is already at the same or newer timestamp.
//   node tools/save-sterope-fallback.mjs <data.json>   (FALLBACK_REMOTE=origin, FALLBACK_BRANCH=sterope-fallback)
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const file = process.argv[2];
if (!file) throw new Error("usage: node tools/save-sterope-fallback.mjs <data.json>");
const remote = process.env.FALLBACK_REMOTE || "origin";
const branch = process.env.FALLBACK_BRANCH || "sterope-fallback";
if (branch === "main" || branch === "master") throw new Error(`refusing to force-push ${branch}`);

const dataPath = resolve(file);
const data = JSON.parse(readFileSync(dataPath, "utf8"));
if (!data || typeof data !== "object" || Array.isArray(data) || !Number.isFinite(data.meta?.ts) || typeof data.meta?.time !== "string" || !data.meta.time) {
    throw new Error("data.json is missing a valid meta.ts or meta.time");
}
const next = data.meta;

const GIT_ENV = {
    ...process.env,
    GIT_AUTHOR_NAME: "github-actions[bot]",
    GIT_AUTHOR_EMAIL: "41898282+github-actions[bot]@users.noreply.github.com",
    GIT_COMMITTER_NAME: "github-actions[bot]",
    GIT_COMMITTER_EMAIL: "41898282+github-actions[bot]@users.noreply.github.com",
};
const git = (args, { input, allowFail = false } = {}) => {
    const r = spawnSync("git", args, { encoding: "utf8", input, env: GIT_ENV, maxBuffer: 32 << 20, timeout: 60_000 });
    if (r.error) throw r.error;
    if (r.status !== 0 && !allowFail) throw new Error(`git ${args[0]} failed: ${(r.stderr || r.stdout).trim()}`);
    return r;
};

let prev = null;
const ls = git(["ls-remote", "--heads", remote, `refs/heads/${branch}`]);
if (ls.stdout.trim()) {
    git(["fetch", "--depth=1", "--no-tags", remote, `refs/heads/${branch}`]);
    const shown = git(["show", "FETCH_HEAD:data.json"], { allowFail: true });
    if (shown.status === 0) {
        try {
            const parsed = JSON.parse(shown.stdout);
            if (Number.isFinite(parsed?.meta?.ts)) prev = parsed.meta;
        } catch { /* overwrite a corrupt remote fallback */ }
    }
}

if (prev && next.ts <= prev.ts) {
    console.log(`Sterope's rolling fallback is already current (${prev.time ?? prev.ts} UTC).`);
} else {
    const blob = git(["hash-object", "-w", "--", dataPath]).stdout.trim();
    const tree = git(["mktree"], { input: `100644 blob ${blob}\tdata.json\n` }).stdout.trim();
    const commit = git(["commit-tree", tree, "-m", `Sterope fallback ${next.time} UTC (${next.ts})`]).stdout.trim();
    git(["push", "--force", remote, `${commit}:refs/heads/${branch}`]);
    const span = prev?.time ? `${prev.time} → ${next.time}` : next.time;
    console.log(`Sterope's rolling fallback: ${span} UTC (${next.nodes} nodes, ${next.channels} channels).`);
}
