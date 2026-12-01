// Interactive figures for the Sterope self-refreshing map article.
// Every figure renders a complete, readable no-JS view at build time; pipeline.js enhances it.
// Outputs never contain blank lines so Markdown passes each block through cleanly.
import { readFileSync } from "node:fs";

const esc = (value) =>
    String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const fmtInt = (n) => Number(n).toLocaleString("en-US");

function readSteropeStats() {
    const d = JSON.parse(readFileSync("sterope/data.json", "utf8"));
    const drawn = d.deg.filter((v) => v > 0).length;
    const kept = d.meta.channels;
    const dropped = d.meta.disabledLeftOut ?? 0;
    return {
        time: d.meta.time,
        ts: d.meta.ts,
        drawn,
        nodes: d.meta.nodes,
        channels: kept,
        dropped,
        rawChannels: kept + dropped,
        capacityBtc: Math.round(d.meta.capacityBtc),
    };
}

const hexPattern = (id) =>
    `<pattern id="${id}" width="24" height="20.78" patternUnits="userSpaceOnUse">` +
    `<path d="M6 0 H18 L24 10.39 L18 20.78 H6 L0 10.39 Z" fill="none" stroke="rgba(99,255,114,0.048)" stroke-width="0.75"/>` +
    `</pattern>`;

const reticles = (w, h) =>
    `<g class="plc-reticles" aria-hidden="true">` +
    `<path d="M4 14 V4 H14 M${w - 14} 4 H${w - 4} V14 M4 ${h - 14} V${h - 4} H14 M${w - 14} ${h - 4} H${w - 4} V${h - 14}"/>` +
    `</g>`;

// 1. Live Sterope snapshot freshness / staleness gauge.
// Visualizes the refuse.mjs 48 h acceptance window with segmented LED telemetry bars.
export function steropeLiveStatus() {
    const s = readSteropeStats();
    const out = [
        `<figure class="decision-figure df-still pl-live pl-console" data-pl-live data-built-ts="${s.ts}">`,
        `<div class="pl-widget">`,
        `<div class="pl-live-head"><span class="df-label"><b class="pl-idx">01 //</b> LIVE MONITOR · <a href="/sterope/data.json">/sterope/data.json</a></span><span class="pl-live-state" data-pl-live-state>${esc(s.time)} UTC</span></div>`,
        `<div class="pl-gauge" data-pl-gauge>`,
        `<div class="pl-gauge-head" aria-hidden="true"><span class="pl-gauge-tag" data-pl-gauge-tag style="left:0%">—</span></div>`,
        `<div class="pl-gauge-track">`,
        `<div class="pl-gauge-zone is-ok" aria-hidden="true"></div>`,
        `<div class="pl-gauge-zone is-stale" aria-hidden="true"></div>`,
        `<div class="pl-gauge-fill" data-pl-gauge-fill></div>`,
        `<div class="pl-gauge-over" data-pl-gauge-over></div>`,
        `<div class="pl-gauge-scan" aria-hidden="true"></div>`,
        `<div class="pl-gauge-segs" aria-hidden="true"></div>`,
        `<span class="pl-gauge-tick is-cadence" style="left:18%" aria-hidden="true"></span>`,
        `<span class="pl-gauge-tick" style="left:36%" aria-hidden="true"></span>`,
        `<span class="pl-gauge-tick" style="left:54%" aria-hidden="true"></span>`,
        `<span class="pl-gauge-wall" style="left:72%" aria-hidden="true"></span>`,
        `<span class="pl-gauge-needle" data-pl-gauge-needle style="left:0%" aria-hidden="true"></span>`,
        `</div>`,
        `<div class="pl-gauge-axis" aria-hidden="true">`,
        `<span class="is-start" style="left:0%">0 h</span>`,
        `<span style="left:18%">12 h</span>`,
        `<span style="left:36%">24 h</span>`,
        `<span style="left:54%">36 h</span>`,
        `<span class="is-wall" style="left:72%">48 h refuse</span>`,
        `<span class="is-end" style="left:100%">stale</span>`,
        `</div>`,
        `</div>`,
        `<div class="pl-live-meta">`,
        `<span>Served snapshot <strong data-pl-live-time>${esc(s.time)} UTC</strong></span>`,
        `<span>Gate <strong data-pl-live-margin>≤ 48 h old, ≤ 1 h ahead</strong></span>`,
        `</div>`,
        `</div><!--/pl-->`,
        `</figure>`,
    ];
    return out.join("\n");
}

// 2. Visual SVG circuit "Break the Refresh" pipeline simulator.
export function pipelineSimulator() {
    const scenarios = [
        {
            id: "healthy",
            label: "Healthy",
            tabTone: "pass",
            rgs: "2 MB v2",
            rgsTone: "pass",
            switchMode: "fresh",
            caughtAt: null,
            nodes: { fetch: "pass", decode: "pass", prep: "pass", refuse: "pass", repo: "idle", test: "pass", build: "pass", wait: "pass", deploy: "pass", report: "skip" },
            wires: { w1: "pass", w2: "pass", w3: "pass", w4: "pass", wFresh: "pass", wMuxOut: "pass", wFallback: "idle", w5: "pass", w6: "pass", w7: "pass", w8: "pass", wAlertLatch: "idle", wAlertTrig: "idle", wAlertOut: "idle", wTestFail: "idle" },
            callout: { x: 274, text: "all checks pass", tone: "pass" },
            site: { text: "FRESH", tone: "pass" },
            run: { text: "PASS", tone: "pass" },
            caughtBy: "None",
        },
        {
            id: "gzip",
            label: ">32 MB",
            tabTone: "warn",
            rgs: ">32 MB!",
            rgsTone: "warn",
            switchMode: "fallback",
            caughtAt: "fetch",
            nodes: { fetch: "caught", decode: "skip", prep: "skip", refuse: "skip", repo: "warn", test: "pass", build: "pass", wait: "pass", deploy: "pass", report: "fail" },
            wires: { w1: "warn", w2: "dead", w3: "dead", w4: "dead", wFresh: "dead", wMuxOut: "warn", wFallback: "warn", w5: "pass", w6: "pass", w7: "pass", w8: "warn", wAlertLatch: "fail", wAlertTrig: "fail", wAlertOut: "fail", wTestFail: "idle" },
            callout: { x: 101, text: "stream cap >32 MB", tone: "warn" },
            site: { text: "FALLBACK", tone: "warn" },
            run: { text: "ALERT", tone: "fail" },
            caughtBy: "fetch cap",
        },
        {
            id: "testnet",
            label: "Testnet",
            tabTone: "warn",
            rgs: "testnet",
            rgsTone: "warn",
            switchMode: "fallback",
            caughtAt: "decode",
            nodes: { fetch: "pass", decode: "caught", prep: "skip", refuse: "skip", repo: "warn", test: "pass", build: "pass", wait: "pass", deploy: "pass", report: "fail" },
            wires: { w1: "pass", w2: "warn", w3: "dead", w4: "dead", wFresh: "dead", wMuxOut: "warn", wFallback: "warn", w5: "pass", w6: "pass", w7: "pass", w8: "warn", wAlertLatch: "fail", wAlertTrig: "fail", wAlertOut: "fail", wTestFail: "idle" },
            callout: { x: 166, text: "chain ≠ mainnet", tone: "warn" },
            site: { text: "FALLBACK", tone: "warn" },
            run: { text: "ALERT", tone: "fail" },
            caughtBy: "header check",
        },
        {
            id: "v1",
            label: "RGS v1",
            tabTone: "warn",
            rgs: "v1 file",
            rgsTone: "warn",
            switchMode: "fallback",
            caughtAt: "decode",
            nodes: { fetch: "pass", decode: "caught", prep: "skip", refuse: "skip", repo: "warn", test: "pass", build: "pass", wait: "pass", deploy: "pass", report: "fail" },
            wires: { w1: "pass", w2: "warn", w3: "dead", w4: "dead", wFresh: "dead", wMuxOut: "warn", wFallback: "warn", w5: "pass", w6: "pass", w7: "pass", w8: "warn", wAlertLatch: "fail", wAlertTrig: "fail", wAlertOut: "fail", wTestFail: "idle" },
            callout: { x: 166, text: "v1: no capacity", tone: "warn" },
            site: { text: "FALLBACK", tone: "warn" },
            run: { text: "ALERT", tone: "fail" },
            caughtBy: "header check",
        },
        {
            id: "stale",
            label: "Stale >48h",
            tabTone: "warn",
            rgs: "old ts",
            rgsTone: "warn",
            switchMode: "fallback",
            caughtAt: "refuse",
            nodes: { fetch: "pass", decode: "pass", prep: "pass", refuse: "caught", repo: "warn", test: "pass", build: "pass", wait: "pass", deploy: "pass", report: "fail" },
            wires: { w1: "pass", w2: "pass", w3: "pass", w4: "warn", wFresh: "dead", wMuxOut: "warn", wFallback: "warn", w5: "pass", w6: "pass", w7: "pass", w8: "warn", wAlertLatch: "fail", wAlertTrig: "fail", wAlertOut: "fail", wTestFail: "idle" },
            callout: { x: 274, text: "age > 48 h", tone: "warn" },
            site: { text: "FALLBACK", tone: "warn" },
            run: { text: "ALERT", tone: "fail" },
            caughtBy: "refuse.mjs (age)",
        },
        {
            id: "schema",
            label: "Bad shape",
            tabTone: "warn",
            rgs: "≠ shape",
            rgsTone: "warn",
            switchMode: "fallback",
            caughtAt: "refuse",
            nodes: { fetch: "pass", decode: "pass", prep: "pass", refuse: "caught", repo: "warn", test: "pass", build: "pass", wait: "pass", deploy: "pass", report: "fail" },
            wires: { w1: "pass", w2: "pass", w3: "pass", w4: "warn", wFresh: "dead", wMuxOut: "warn", wFallback: "warn", w5: "pass", w6: "pass", w7: "pass", w8: "warn", wAlertLatch: "fail", wAlertTrig: "fail", wAlertOut: "fail", wTestFail: "idle" },
            callout: { x: 274, text: "schema ≠ repo", tone: "warn" },
            site: { text: "FALLBACK", tone: "warn" },
            run: { text: "ALERT", tone: "fail" },
            caughtBy: "refuse.mjs (shape)",
        },
        {
            id: "halved",
            label: "Halved net",
            tabTone: "warn",
            rgs: "½ nodes",
            rgsTone: "warn",
            switchMode: "fallback",
            caughtAt: "refuse",
            nodes: { fetch: "pass", decode: "pass", prep: "pass", refuse: "caught", repo: "warn", test: "pass", build: "pass", wait: "pass", deploy: "pass", report: "fail" },
            wires: { w1: "pass", w2: "pass", w3: "pass", w4: "warn", wFresh: "dead", wMuxOut: "warn", wFallback: "warn", w5: "pass", w6: "pass", w7: "pass", w8: "warn", wAlertLatch: "fail", wAlertTrig: "fail", wAlertOut: "fail", wTestFail: "idle" },
            callout: { x: 274, text: "nodes < 50%", tone: "warn" },
            site: { text: "FALLBACK", tone: "warn" },
            run: { text: "ALERT", tone: "fail" },
            caughtBy: "refuse.mjs (bounds)",
        },
        {
            id: "race",
            label: "Upload race",
            tabTone: "warn",
            rgs: "2 MB v2",
            rgsTone: "pass",
            switchMode: "fresh",
            caughtAt: "wait",
            nodes: { fetch: "pass", decode: "pass", prep: "pass", refuse: "pass", repo: "idle", test: "pass", build: "pass", wait: "poll", deploy: "pass", report: "skip" },
            wires: { w1: "pass", w2: "pass", w3: "pass", w4: "pass", wFresh: "pass", wMuxOut: "pass", wFallback: "idle", w5: "pass", w6: "pass", w7: "warn", w8: "pass", wAlertLatch: "idle", wAlertTrig: "idle", wAlertOut: "idle", wTestFail: "idle" },
            callout: { x: 508, text: "poll API · 10 s", tone: "warn" },
            site: { text: "FRESH", tone: "pass" },
            run: { text: "PASS", tone: "pass" },
            caughtBy: "wait loop",
        },
        {
            id: "testfail",
            label: "Test fails",
            tabTone: "fail",
            rgs: "2 MB v2",
            rgsTone: "pass",
            switchMode: "fresh",
            caughtAt: "test",
            nodes: { fetch: "pass", decode: "pass", prep: "pass", refuse: "pass", repo: "idle", test: "fail", build: "skip", wait: "skip", deploy: "skip", report: "skip" },
            wires: { w1: "pass", w2: "pass", w3: "pass", w4: "pass", wFresh: "pass", wMuxOut: "pass", wFallback: "idle", w5: "dead", w6: "dead", w7: "dead", w8: "dead", wAlertLatch: "idle", wAlertTrig: "idle", wAlertOut: "idle", wTestFail: "fail" },
            callout: { x: 382, text: "hard stop", tone: "fail" },
            site: { text: "BLOCKED", tone: "fail" },
            run: { text: "FAIL", tone: "fail" },
            caughtBy: "npm test",
        },
    ];

    const CLICK_HINTS = {
        fetch: "Click to inject >32 MB download",
        decode: "Click to cycle Testnet / RGS v1 faults",
        refuse: "Click to cycle Stale / Bad shape / Halved faults",
        test: "Click to inject failing site test",
        wait: "Click to inject Pages upload race",
    };

    const chamfer = (x, y, w, h, c = 7) =>
        `${x + c},${y} ${x + w},${y} ${x + w},${y + h - c} ${x + w - c},${y + h} ${x},${y + h} ${x},${y + c}`;

    const def = scenarios.find((x) => x.id === "stale");
    const box = (id, x, y, w, h, label) => {
        const st = def.nodes[id];
        const hint = CLICK_HINTS[id];
        const clickAttrs = hint
            ? ` data-plc-trigger="${id}" role="button" tabindex="0" aria-label="${esc(hint)}"`
            : "";
        return (
            `<g class="plc-node${hint ? " is-clickable" : ""} is-${st}" data-plc-node="${id}"${clickAttrs}>` +
            `<polygon class="plc-frame" points="${chamfer(x, y, w, h, 5)}"/>` +
            `<text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle">${label}</text>` +
            `<g class="plc-badge" transform="translate(${x + w - 2}, ${y + 2})" aria-hidden="true"><circle r="6"/><text y="3" text-anchor="middle">×</text></g>` +
            `</g>`
        );
    };

    const svg = [
        `<svg class="plc-svg" viewBox="0 0 700 258" role="img" aria-label="Interactive workflow circuit showing refresh gates, mechanical fallback switch, deploy pipeline, and post-deploy alert">`,
        `<defs>`,
        hexPattern("plc-hex"),
        `<pattern id="plc-haz-warn" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="#ffb84d"/></pattern>`,
        `<pattern id="plc-haz-fail" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="#ff6b6b"/></pattern>`,
        `<marker id="plc-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 1 L7 4 L0 7 Z" fill="context-stroke"/></marker>`,
        `</defs>`,
        `<rect width="700" height="258" fill="url(#plc-hex)"/>`,
        reticles(700, 258),
        `<polygon class="plc-zone" points="${chamfer(10, 12, 322, 112, 8)}"/>`,
        `<text class="plc-zone-lbl" x="22" y="26">SYS-01 // REFRESH · continue-on-error</text>`,
        `<text class="plc-zone-lbl is-strict" x="358" y="26">SYS-02 // DEPLOY · strict</text>`,
        `<path class="plc-wire is-${def.wires.w1}" data-plc-wire="w1" d="M62 66 H75"/>`,
        `<path class="plc-wire is-${def.wires.w2}" data-plc-wire="w2" d="M126 66 H139"/>`,
        `<path class="plc-wire is-${def.wires.w3}" data-plc-wire="w3" d="M192 66 H205"/>`,
        `<path class="plc-wire is-${def.wires.w4}" data-plc-wire="w4" d="M252 66 H265"/>`,
        `<path class="plc-wire is-plain is-${def.wires.wFresh}" data-plc-wire="wFresh" d="M324 66 H334"/>`,
        `<path class="plc-wire is-plain is-${def.wires.wFallback}" data-plc-wire="wFallback" d="M276 164 H338.7 V77.3"/>`,
        `<path class="plc-wire is-${def.wires.wMuxOut}" data-plc-wire="wMuxOut" d="M350 66 H357"/>`,
        `<path class="plc-wire is-${def.wires.w5}" data-plc-wire="w5" d="M406 66 H419"/>`,
        `<path class="plc-wire is-${def.wires.w6}" data-plc-wire="w6" d="M470 66 H483"/>`,
        `<path class="plc-wire is-${def.wires.w7}" data-plc-wire="w7" d="M532 66 H545"/>`,
        `<path class="plc-wire is-${def.wires.w8}" data-plc-wire="w8" d="M602 66 H619"/>`,
        `<path class="plc-wire is-dashed is-${def.wires.wAlertLatch}" data-plc-wire="wAlertLatch" d="M74 124 V210 H545"/>`,
        `<path class="plc-wire is-${def.wires.wAlertTrig}" data-plc-wire="wAlertTrig" d="M574 82 V193"/>`,
        `<path class="plc-wire is-${def.wires.wAlertOut}" data-plc-wire="wAlertOut" d="M602 210 H619"/>`,
        `<path class="plc-wire is-quiet is-${def.wires.wTestFail}" data-plc-wire="wTestFail" d="M382 82 V246 H655 V235"/>`,
        `<text class="plc-wire-lbl" x="150" y="204">if refresh failed</text>`,
        `<text class="plc-wire-lbl" x="580" y="143">after</text>`,
        `<text class="plc-wire-lbl" x="580" y="154">deploy</text>`,
        `<g class="plc-switch is-${def.switchMode}" data-plc-switch>`,
        `<circle class="plc-term is-top" cx="334" cy="66" r="2.4"/>`,
        `<circle class="plc-term is-bot" cx="338.7" cy="77.3" r="2.4"/>`,
        `<line class="plc-lever" x1="350" y1="66" x2="334" y2="66"/>`,
        `<circle class="plc-pivot" cx="350" cy="66" r="2.8"/>`,
        `</g>`,
        `<g class="plc-source is-clickable is-${def.rgsTone}" data-plc-source data-plc-trigger="rgs" role="button" tabindex="0" aria-label="Click to reset to Healthy snapshot"><polygon class="plc-frame" points="${chamfer(18, 48, 44, 36, 6)}"/><text class="plc-src-k" x="40" y="63" text-anchor="middle">RGS</text><text class="plc-src-v" data-plc-rgs x="40" y="76" text-anchor="middle">${esc(def.rgs)}</text></g>`,
        box("fetch", 76, 50, 50, 32, "fetch"),
        box("decode", 140, 50, 52, 32, "decode"),
        box("prep", 206, 50, 46, 32, "prep"),
        box("refuse", 266, 50, 58, 32, "refuse"),
        box("test", 358, 50, 48, 32, "test"),
        box("build", 420, 50, 50, 32, "build"),
        box("wait", 484, 50, 48, 32, "wait"),
        box("deploy", 546, 50, 56, 32, "deploy"),
        box("report", 546, 194, 56, 32, "report"),
        `<path class="plc-loop is-${def.nodes.wait}" data-plc-loop d="M498 48 A11 11 0 1 1 518 48"/>`,
        `<g class="plc-repo is-${def.nodes.repo}" data-plc-node="repo"><polygon class="plc-frame" points="${chamfer(138, 146, 138, 36, 7)}"/><rect class="plc-file-ic" x="149" y="157" width="11" height="14" rx="1"/><line class="plc-file-ln" x1="152" y1="162" x2="157" y2="162"/><line class="plc-file-ln" x1="152" y1="166" x2="157" y2="166"/><text x="218" y="162" text-anchor="middle">sterope-fallback</text><text class="plc-sub" x="218" y="175" text-anchor="middle">or repo data.json</text></g>`,
        `<g class="plc-out is-${def.site.tone}" data-plc-site><polygon class="plc-frame" points="${chamfer(620, 42, 70, 48, 8)}"/><rect class="plc-haz" x="628" y="43" width="61" height="4"/><circle class="plc-led" cx="631" cy="58" r="2.4"/><text class="plc-out-k" x="657" y="61" text-anchor="middle">SITE</text><text class="plc-out-v" data-plc-site-text x="655" y="79" text-anchor="middle">${esc(def.site.text)}</text></g>`,
        `<g class="plc-out is-${def.run.tone}" data-plc-run><polygon class="plc-frame" points="${chamfer(620, 186, 70, 48, 8)}"/><rect class="plc-haz" x="628" y="187" width="61" height="4"/><circle class="plc-led" cx="631" cy="202" r="2.4"/><text class="plc-out-k" x="657" y="205" text-anchor="middle">CI RUN</text><text class="plc-out-v" data-plc-run-text x="655" y="223" text-anchor="middle">${esc(def.run.text)}</text></g>`,
        `<g class="plc-callout is-${def.callout.tone}" data-plc-callout transform="translate(${def.callout.x}, 102)"><polygon class="plc-frame" points="-50,-11 54,-11 54,5 50,9 -54,9 -54,-7"/><text x="0" y="3" text-anchor="middle" data-plc-callout-text>${esc(def.callout.text)}</text></g>`,
        `<circle class="plc-pulse" data-plc-pulse cx="40" cy="66" r="4"/>`,
        `</svg>`,
    ].join("");

    const out = [
        `<figure class="decision-figure df-still pl-sim-fig pl-console">`,
        `<div class="pl-widget pl-sim" data-pl-sim data-scenarios="${esc(JSON.stringify(scenarios))}">`,
        `<div class="pl-gossip-head"><span class="df-label"><b class="pl-idx">02 //</b> DEPLOY CIRCUIT · pick a fault or click a gate</span><button type="button" class="pl-replay" data-plc-replay aria-label="Replay signal trace">↻ Replay</button></div>`,
        `<div class="pl-tabs" role="tablist" aria-label="Pipeline fault scenarios">`,
    ];

    scenarios.forEach((sc) => {
        const on = sc.id === def.id;
        out.push(
            `<button type="button" role="tab" class="pl-tab is-tone-${sc.tabTone}" data-sc-id="${sc.id}" aria-selected="${on}" tabindex="${on ? 0 : -1}">${esc(sc.label)}</button>`
        );
    });
    out.push(`</div>`);
    out.push(svg);

    out.push(`<div class="pl-nojs-table mx-table-wrap"><table class="mx-table">`);
    out.push(`<thead><tr><th scope="col">Fault</th><th scope="col">Caught by</th><th scope="col">Site</th><th scope="col">CI run</th></tr></thead><tbody>`);
    for (const sc of scenarios) {
        out.push(`<tr><th scope="row">${esc(sc.label)}</th><td>${esc(sc.caughtBy)}</td><td>${esc(sc.site.text)}</td><td>${esc(sc.run.text)}</td></tr>`);
    }
    out.push(`</tbody></table></div>`);
    out.push(`</div><!--/pl-->`);
    out.push(`</figure>`);
    return out.join("\n");
}

// 3. Closed-channel heuristic interactive graph (clickable channels + live payment route probe).
export function closedChannelFilter() {
    const s = readSteropeStats();
    const pct = ((s.dropped / s.rawChannels) * 100).toFixed(1);
    // Planar 10-node, 19-channel Lightning subgraph (zero crossings).
    // Node 0 = SRC (left), Node 4 = DST (right). Center shortcut 0-5-6-4 is 3 hops via ghost channel 5-6;
    // with ghost channels pruned, live paths route in 4 hops around the top or bottom.
    const nodes = [
        [56, 118],
        [166, 42],
        [320, 36],
        [474, 42],
        [584, 118],
        [218, 118],
        [422, 118],
        [166, 194],
        [320, 200],
        [474, 194],
    ];
    const edges = [
        [0, 1, "both"],
        [1, 2, "both"],
        [2, 3, "both"],
        [3, 4, "both"],
        [0, 5, "both"],
        [5, 6, "none"],
        [6, 4, "both"],
        [0, 7, "both"],
        [7, 8, "one"],
        [8, 9, "both"],
        [9, 4, "both"],
        [1, 5, "one"],
        [2, 5, "both"],
        [2, 6, "both"],
        [3, 6, "one"],
        [5, 7, "both"],
        [5, 8, "none"],
        [6, 8, "both"],
        [6, 9, "both"],
    ];

    const svgEdges = edges
        .map(([a, b, state], idx) => {
            const [x1, y1] = nodes[a];
            const [x2, y2] = nodes[b];
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const ax = x1 + (x2 - x1) * 0.22;
            const ay = y1 + (y2 - y1) * 0.22;
            const bx = x1 + (x2 - x1) * 0.78;
            const by = y1 + (y2 - y1) * 0.78;
            const badge = state === "both" ? "⇄" : state === "one" ? "→" : "×";
            return (
                `<g class="pl-edge is-${state}" data-edge-idx="${idx}" data-edge-a="${a}" data-edge-b="${b}" data-edge-state="${state}" data-edge-init="${state}" role="button" tabindex="0" aria-label="Channel ${a} to ${b}, ${state === "both" ? "both ends forward" : state === "one" ? "one end forwards" : "neither end forwards"}. Click to cycle forwarding flags.">` +
                `<line class="pl-edge-hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>` +
                `<line class="pl-edge-ln" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>` +
                `<circle class="pl-end is-a" cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="2.4"/>` +
                `<circle class="pl-end is-b" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2.4"/>` +
                `<polygon class="pl-edge-box" points="${mx - 8},${my - 9} ${mx + 10},${my - 9} ${mx + 10},${my + 6} ${mx + 7},${my + 9} ${mx - 10},${my + 9} ${mx - 10},${my - 6}"/>` +
                `<text x="${mx}" y="${my + 4}" text-anchor="middle">${badge}</text>` +
                `</g>`
            );
        })
        .join("");

    const hexNode = (cx, cy, idx, r = 7.2) => {
        const pts = [];
        for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k - Math.PI / 6;
            pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
        }
        const label = idx === 0 ? "SRC" : idx === 4 ? "DST" : "";
        return (
            `<g class="pl-node-wrap${label ? ` is-${label.toLowerCase()}` : ""}" data-gnode="${idx}" role="button" tabindex="0" aria-label="Node ${idx}. Click to set payment destination.">` +
            `<circle class="pl-node-hit" cx="${cx}" cy="${cy}" r="14"/>` +
            `<text class="pl-node-lbl" x="${cx}" y="${cy - 12}" text-anchor="middle">${label}</text>` +
            `<polygon class="pl-node" points="${pts.join(" ")}"/>` +
            `</g>`
        );
    };
    const svgNodes = nodes.map(([x, y], i) => hexNode(x, y, i)).join("");

    const out = [
        `<figure class="decision-figure df-still pl-gossip-fig pl-console">`,
        `<div class="pl-widget pl-gossip is-filtered" data-pl-gossip data-kept="${s.channels}" data-dropped="${s.dropped}" data-raw="${s.rawChannels}" data-nodes="${esc(JSON.stringify(nodes))}">`,
        `<div class="pl-gossip-head">`,
        `<span class="df-label"><b class="pl-idx">03 //</b> GOSSIP FILTER · click channels or nodes</span>`,
        `<button type="button" class="pl-replay pl-gossip-reset is-clean" data-gossip-reset aria-label="Reset channels and endpoints">↻ Reset</button>`,
        `</div>`,
        `<div class="pl-gossip-bar">`,
        `<div class="pl-seg" role="group" aria-label="Channel filter view">`,
        `<button type="button" class="pl-seg-btn" data-gossip-mode="raw" aria-pressed="false">Raw gossip (${fmtInt(s.rawChannels)})</button>`,
        `<button type="button" class="pl-seg-btn is-active" data-gossip-mode="filtered" aria-pressed="true">Sterope map (${fmtInt(s.channels)})</button>`,
        `</div>`,
        `<button type="button" class="pl-probe-btn" data-gossip-probe>⚡ Probe route</button>`,
        `</div>`,
        `<svg class="pl-graph" viewBox="0 0 640 238" role="img" aria-label="Interactive Lightning subgraph showing channels where both ends forward, one end forwards, or neither end forwards payments">`,
        `<defs>${hexPattern("plg-hex")}</defs>`,
        `<rect width="640" height="238" fill="url(#plg-hex)"/>`,
        reticles(640, 238),
        `<text class="pl-hud-l" x="18" y="20" data-gossip-hud>17 / 19 KEPT · 2 DROPPED</text>`,
        `<text class="pl-hud-r" x="622" y="20" text-anchor="end" data-gossip-status>FILTER ACTIVE</text>`,
        svgEdges,
        `<path class="pl-route-line" data-gossip-route d=""/>`,
        svgNodes,
        `<circle class="pl-shock" data-gossip-shock cx="320" cy="118" r="10"/>`,
        `<circle class="pl-probe-dot" data-gossip-dot cx="56" cy="118" r="4.5"/>`,
        `</svg>`,
        `<div class="pl-gossip-legend" role="group" aria-label="Highlight channel states">`,
        `<button type="button" class="pl-leg is-both" data-gossip-focus="both" aria-pressed="false"><i aria-hidden="true">⇄</i> Both forward <span>kept</span></button>`,
        `<button type="button" class="pl-leg is-one" data-gossip-focus="one" aria-pressed="false"><i aria-hidden="true">→</i> One forwards <span>kept</span></button>`,
        `<button type="button" class="pl-leg is-none" data-gossip-focus="none" aria-pressed="false"><i aria-hidden="true">×</i> Neither forwards <span>${fmtInt(s.dropped)} dropped (${pct}%)</span></button>`,
        `</div>`,
        `</div><!--/pl-->`,
        `</figure>`,
    ];
    return out.join("\n");
}

// 4. Interactive 72-hour schedule drift timeline (72h playhead sweep, cron rails, Day 3 hypothesis switcher + Table toggle).
export function scheduleTimeline() {
    const runs = [
        {
            id: "r1",
            schedLabel: "Day 1, 07:30",
            startLabel: "Day 1, 16:19",
            late: "8 h 49 min",
            gap: "First scheduled run",
            startAbs: 450,
            endAbs: 979,
            segs: [{ day: 1, from: 450, to: 979, dotStart: true, dotEnd: true }],
        },
        {
            id: "r2",
            schedLabel: "Day 1, 19:30",
            startLabel: "Day 2, 00:45",
            late: "5 h 15 min",
            gap: "8 h 26 min after prev",
            startAbs: 1170,
            endAbs: 1485,
            segs: [
                { day: 1, from: 1170, to: 1440, dotStart: true, dotEnd: false, wrapOut: true },
                { day: 2, from: 0, to: 45, dotStart: false, dotEnd: true, wrapIn: true },
            ],
        },
        {
            id: "r3",
            schedLabel: "Day 2, 07:30",
            startLabel: "Day 2, 16:26",
            late: "8 h 56 min",
            gap: "15 h 41 min after prev",
            startAbs: 1890,
            endAbs: 2426,
            segs: [{ day: 2, from: 450, to: 986, dotStart: true, dotEnd: true }],
        },
        {
            id: "r4",
            schedLabel: "Day 2, 19:30",
            startLabel: "Day 3, 01:30",
            late: "6 h 0 min",
            gap: "9 h 04 min after prev",
            startAbs: 2610,
            endAbs: 2970,
            segs: [
                { day: 2, from: 1170, to: 1440, dotStart: true, dotEnd: false, wrapOut: true },
                { day: 3, from: 0, to: 90, dotStart: false, dotEnd: true, wrapIn: true },
            ],
        },
        {
            id: "r5",
            schedLabel: "Day 3, 07:30 and 19:30",
            startLabel: "Day 3, 20:26",
            late: "One run (time unknown)",
            gap: "18 h 56 min after prev",
            startAbs: 3330,
            midAbs: 4050,
            endAbs: 4106,
            ambiguous: true,
            segs: [{ day: 3, from: 450, to: 1226, dotStart: true, dotMid: 1170, dotEnd: true, dashed: true }],
        },
    ];

    const pct = (m) => `${((m / 1440) * 100).toFixed(3)}%`;

    const out = [
        `<figure class="decision-figure df-still pl-sched-fig pl-console">`,
        `<div class="pl-widget pl-sched" data-pl-sched data-runs="${esc(JSON.stringify(runs))}">`,
        `<div class="pl-gossip-head">`,
        `<span class="df-label"><b class="pl-idx">04 //</b> CRON DRIFT · UTC · scrub tracks or click a run</span>`,
        `</div>`,
        `<div class="pl-gossip-bar">`,
        `<div class="pl-seg" role="group" aria-label="Schedule display mode">`,
        `<button type="button" class="pl-seg-btn is-active" data-sched-view="timeline" aria-pressed="true">Timeline</button>`,
        `<button type="button" class="pl-seg-btn" data-sched-view="table" aria-pressed="false">Table</button>`,
        `</div>`,
        `<span class="pl-sched-clock" data-sched-clock>0 / 5 ON TIME · 5–9 H LATE</span>`,
        `</div>`,
        `<div class="pl-tl-wrap" data-sched-panel="timeline">`,
        `<div class="pl-tl-axis" aria-hidden="true">`,
        `<span class="is-start" style="left:0%">00:00</span>`,
        `<span class="is-cron" style="left:31.25%">07:30</span>`,
        `<span style="left:50%">12:00</span>`,
        `<span class="is-cron" style="left:81.25%">19:30</span>`,
        `<span class="is-end" style="left:100%">24:00</span>`,
        `</div>`,
    ];

    for (const dayNum of [1, 2, 3]) {
        out.push(`<div class="pl-tl-row" data-tl-day="${dayNum}"><span class="pl-tl-day">DAY 0${dayNum}</span><div class="pl-tl-track">`);
        out.push(`<span class="pl-tl-grid" style="left:25%"></span><span class="pl-tl-grid" style="left:50%"></span><span class="pl-tl-grid" style="left:75%"></span>`);
        out.push(`<span class="pl-tl-rail" style="left:31.25%" aria-hidden="true"></span><span class="pl-tl-rail" style="left:81.25%" aria-hidden="true"></span>`);
        for (const r of runs) {
            for (const seg of r.segs) {
                if (seg.day !== dayNum) continue;
                const w = ((seg.to - seg.from) / 1440) * 100;
                const midPct = seg.dotMid ? (((seg.dotMid - seg.from) / (seg.to - seg.from)) * 100).toFixed(2) : "";
                out.push(
                    `<button type="button" class="pl-tl-span${seg.dashed ? " is-ambig" : ""}${seg.wrapOut ? " is-wrap-out" : ""}${seg.wrapIn ? " is-wrap-in" : ""}${r.id === "r1" ? " is-selected" : ""}" data-run="${r.id}" data-seg-day="${dayNum}" data-seg-from="${seg.from}" data-seg-to="${seg.to}" style="left:${pct(seg.from)};width:${w.toFixed(3)}%" aria-label="${esc(r.schedLabel)} to ${esc(r.startLabel)}: ${esc(r.late)}">` +
                        `<span class="pl-tl-bar" aria-hidden="true"></span>` +
                        (seg.dashed ? `<span class="pl-tl-sub" data-ambig-sub style="left:${midPct}%;width:${(100 - Number(midPct)).toFixed(2)}%" aria-hidden="true"></span>` : "") +
                        (seg.dotStart ? `<i class="pl-dot-sched" data-dot-sched="${r.id}" aria-hidden="true"></i>` : "") +
                        (seg.dotMid ? `<i class="pl-dot-sched is-mid" data-dot-mid="${r.id}" style="left:${midPct}%" aria-hidden="true"></i>` : "") +
                        (seg.dotEnd ? `<i class="pl-dot-run" data-dot-run="${r.id}" aria-hidden="true"></i>` : "") +
                        (seg.wrapOut ? `<i class="pl-wrap-mark is-out" aria-hidden="true">»</i>` : "") +
                        (seg.wrapIn ? `<i class="pl-wrap-mark is-in" aria-hidden="true">«</i>` : "") +
                        `</button>`
                );
            }
        }
        out.push(`<span class="pl-tl-head" data-tl-head="${dayNum}" aria-hidden="true"></span>`);
        out.push(`</div></div>`);
    }

    out.push(`<div class="pl-tl-key" aria-hidden="true"><span><i class="pl-dot-sched"></i> Trigger (07:30 / 19:30)</span><span><i class="pl-dot-run"></i> Run started</span><span><i class="pl-dot-miss"></i> Missed</span><span><i class="pl-key-dash"></i> Ambiguous</span></div>`);
    out.push(`<div class="pl-tl-detail" data-sched-detail>`);
    for (const r of runs) {
        if (r.ambiguous) {
            out.push(
                `<div class="pl-tl-info pl-tl-info--ambig" data-run-info="${r.id}">` +
                    `<div class="pl-tl-info-main"><strong>${esc(r.schedLabel)} → ${esc(r.startLabel)} UTC</strong> <span class="pl-tl-late" data-ambig-readout>${esc(r.late)}</span></div>` +
                    `<div class="pl-tl-info-sub pl-ambig-btns" role="group" aria-label="Day 3 trigger hypothesis">` +
                    `<button type="button" class="pl-ambig-btn is-active" data-ambig-mode="both" aria-pressed="true">Either</button>` +
                    `<button type="button" class="pl-ambig-btn" data-ambig-mode="early" aria-pressed="false">If 07:30 (12 h 56 m)</button>` +
                    `<button type="button" class="pl-ambig-btn" data-ambig-mode="late" aria-pressed="false">If 19:30 (56 m)</button>` +
                    `</div></div>`
            );
        } else {
            const delayMin = r.endAbs - r.startAbs;
            const share = Math.round((delayMin / 720) * 100);
            out.push(
                `<div class="pl-tl-info${r.id === "r1" ? " is-active" : ""}" data-run-info="${r.id}">` +
                    `<div class="pl-tl-info-main"><strong>${esc(r.schedLabel)} → ${esc(r.startLabel)} UTC</strong> <span class="pl-tl-late">${esc(r.late)}</span></div>` +
                    `<div class="pl-tl-info-sub pl-delay-meter"><span class="pl-delay-lbl">${esc(r.gap)}</span><span class="pl-delay-track" aria-hidden="true"><span class="pl-delay-fill" style="transform:scaleX(${(delayMin / 720).toFixed(3)})"></span></span><span class="pl-delay-pct">${share}% of 12 h</span></div>` +
                    `</div>`
            );
        }
    }
    out.push(`</div></div>`);

    out.push(`<div class="mx-table-wrap pl-sched-table" data-sched-panel="table">`);
    out.push(`<table class="mx-table"><thead><tr><th>Scheduled for (UTC)</th><th>Run started (UTC)</th><th>Late by</th></tr></thead><tbody>`);
    for (const r of runs) {
        out.push(`<tr><td>${esc(r.schedLabel)}</td><td>${esc(r.startLabel)}</td><td>${esc(r.late)}</td></tr>`);
    }
    out.push(`</tbody></table></div>`);
    out.push(`<script src="/pipeline.js" defer></script>`);
    out.push(`</div><!--/pl-->`);
    out.push(`</figure>`);
    return out.join("\n");
}
