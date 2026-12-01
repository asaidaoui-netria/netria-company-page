// Progressive enhancement for the Sterope self-refreshing map article figures.
// Without this script every figure stays readable in its static HTML form.

// 1. Live snapshot freshness / staleness gauge: reads /sterope/data.json on the same origin.
for (const root of document.querySelectorAll("[data-pl-live]")) {
    const stateEl = root.querySelector("[data-pl-live-state]");
    const timeEl = root.querySelector("[data-pl-live-time]");
    const marginEl = root.querySelector("[data-pl-live-margin]");
    const gaugeEl = root.querySelector("[data-pl-gauge]");
    const fillEl = root.querySelector("[data-pl-gauge-fill]");
    const overEl = root.querySelector("[data-pl-gauge-over]");
    const needleEl = root.querySelector("[data-pl-gauge-needle]");
    const tagEl = root.querySelector("[data-pl-gauge-tag]");

    const pad = (n) => String(n).padStart(2, "0");
    const fmtSpan = (sec) => {
        const hrs = Math.floor(sec / 3600);
        const mins = Math.floor((sec % 3600) / 60);
        const secs = sec % 60;
        if (hrs >= 48) return `${Math.floor(hrs / 24)} d ${hrs % 24} h ${pad(mins)} m ${pad(secs)} s`;
        return hrs > 0 ? `${hrs} h ${pad(mins)} m ${pad(secs)} s` : `${mins} m ${pad(secs)} s`;
    };
    const fmtShort = (sec) => {
        const hrs = Math.floor(sec / 3600);
        const mins = Math.floor((sec % 3600) / 60);
        if (hrs >= 48) return `${Math.floor(hrs / 24)} d ${hrs % 24} h`;
        return hrs > 0 ? `${hrs} h ${mins} m` : `${mins} m`;
    };

    let activeTs = Number(root.dataset.builtTs) || 0;
    let revealed = false;

    const applyAge = (ts, animate) => {
        const diffSec = Math.round(Date.now() / 1000 - ts);
        const hrs = diffSec / 3600;
        let tone = "pass";
        let badge = "";
        let margin = "";
        let tag = "";
        let pos = 0;

        if (diffSec < -3600) {
            tone = "fail";
            badge = "CLOCK SKEW";
            margin = `${fmtShort(-diffSec)} ahead (refused)`;
            tag = `−${fmtShort(-diffSec)}`;
            pos = 0;
        } else if (diffSec < 0) {
            tone = "pass";
            badge = "LIVE";
            margin = "Within 1 h clock skew";
            tag = "0 m 00 s";
            pos = 0;
        } else if (hrs <= 48) {
            tone = "pass";
            badge = "LIVE";
            margin = `${fmtShort(48 * 3600 - diffSec)} before 48 h limit`;
            tag = fmtSpan(diffSec);
            pos = (hrs / 48) * 72;
        } else {
            tone = "warn";
            badge = "STALE · BACKUP";
            margin = `${fmtShort(diffSec - 48 * 3600)} past 48 h (fallback copy)`;
            tag = fmtSpan(diffSec);
            pos = 72 + Math.min(25, Math.log2(hrs / 48) * 9.5);
        }

        if (stateEl) {
            stateEl.textContent = badge;
            stateEl.className = `pl-live-state is-${tone}`;
        }
        if (marginEl) {
            marginEl.textContent = margin;
            marginEl.className = `is-${tone}`;
        }
        if (needleEl) needleEl.style.left = `${pos.toFixed(2)}%`;
        if (tagEl) {
            tagEl.textContent = tag;
            tagEl.style.left = `${Math.min(86, Math.max(14, pos)).toFixed(2)}%`;
        }

        const fillScale = Math.min(1, pos / 72);
        const overScale = Math.max(0, (pos - 72) / 28);
        if (gaugeEl) gaugeEl.className = `pl-gauge is-${tone}${revealed ? " is-ready" : ""}`;
        if (animate && !revealed) {
            // Two rAFs ensure the initial scaleX(0) state paints before sweeping in on the compositor.
            requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                    revealed = true;
                    if (gaugeEl) gaugeEl.className = `pl-gauge is-${tone} is-ready`;
                    if (fillEl) fillEl.style.transform = `scaleX(${fillScale.toFixed(4)})`;
                    if (overEl) overEl.style.transform = `scaleX(${overScale.toFixed(4)})`;
                })
            );
        } else if (revealed) {
            if (fillEl) fillEl.style.transform = `scaleX(${fillScale.toFixed(4)})`;
            if (overEl) overEl.style.transform = `scaleX(${overScale.toFixed(4)})`;
        }
    };

    const start = () => {
        if (!activeTs) return;
        applyAge(activeTs, true);
        setInterval(() => applyAge(activeTs, false), 1000);
    };

    fetch("/sterope/data.json", { cache: "no-cache" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d) => {
            if (timeEl && d.meta?.time) timeEl.textContent = `${d.meta.time} UTC`;
            if (d.meta?.ts) activeTs = d.meta.ts;
        })
        .catch(() => {})
        .finally(() => {
            if ("IntersectionObserver" in window) {
                const io = new IntersectionObserver(
                    (entries) => {
                        if (entries.some((e) => e.isIntersecting)) {
                            io.disconnect();
                            start();
                        }
                    },
                    { threshold: 0.25 }
                );
                io.observe(root);
            } else {
                start();
            }
        });
}

// 2. Visual SVG circuit pipeline simulator (WAI-ARIA tabs + clickable gates + animated signal trace).
for (const root of document.querySelectorAll("[data-pl-sim]")) {
    const scenarios = JSON.parse(root.dataset.scenarios || "[]");
    const byId = new Map(scenarios.map((s) => [s.id, s]));
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const tablist = root.querySelector('[role="tablist"]');
    const replayBtn = root.querySelector("[data-plc-replay]");
    const triggers = [...root.querySelectorAll("[data-plc-trigger]")];

    const sourceEl = root.querySelector("[data-plc-source]");
    const rgsText = root.querySelector("[data-plc-rgs]");
    const switchEl = root.querySelector("[data-plc-switch]");
    const loopEl = root.querySelector("[data-plc-loop]");
    const siteEl = root.querySelector("[data-plc-site]");
    const siteText = root.querySelector("[data-plc-site-text]");
    const runEl = root.querySelector("[data-plc-run]");
    const runText = root.querySelector("[data-plc-run-text]");
    const calloutEl = root.querySelector("[data-plc-callout]");
    const calloutText = root.querySelector("[data-plc-callout-text]");
    const pulseEl = root.querySelector("[data-plc-pulse]");

    const nodeMap = new Map([...root.querySelectorAll("[data-plc-node]")].map((el) => [el.dataset.plcNode, el]));
    const wireMap = new Map([...root.querySelectorAll("[data-plc-wire]")].map((el) => [el.dataset.plcWire, el]));

    const NODE_CYCLES = {
        rgs: ["healthy"],
        fetch: ["gzip"],
        decode: ["testnet", "v1"],
        refuse: ["stale", "schema", "halved"],
        wait: ["race"],
        test: ["testfail"],
    };

    const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let currentId = tabs.find((t) => t.getAttribute("aria-selected") === "true")?.dataset.scId ?? scenarios[0]?.id;
    let runToken = 0;

    const setNode = (id, state) => {
        const el = nodeMap.get(id);
        if (!el) return;
        const base = id === "repo" ? "plc-repo" : el.hasAttribute("data-plc-trigger") ? "plc-node is-clickable" : "plc-node";
        el.setAttribute("class", `${base} is-${state}`);
    };

    const setWire = (id, state) => {
        const el = wireMap.get(id);
        if (!el) return;
        const extra = id === "wAlertLatch" ? " is-dashed" : id === "wTestFail" ? " is-quiet" : id === "wFresh" || id === "wFallback" ? " is-plain" : "";
        el.setAttribute("class", `plc-wire${extra} is-${state}`);
    };

    const setSwitch = (mode) => switchEl?.setAttribute("class", `plc-switch is-${mode}`);

    const hidePulse = () => pulseEl?.setAttribute("class", "plc-pulse");

    const showCallout = (callout) => {
        if (!calloutEl || !callout) return;
        calloutEl.setAttribute("class", `plc-callout is-${callout.tone}`);
        calloutEl.setAttribute("transform", `translate(${callout.x}, 102)`);
        if (calloutText) calloutText.textContent = callout.text;
    };

    const hideCallout = () => calloutEl?.setAttribute("class", "plc-callout is-hidden");

    const renderFinal = (sc) => {
        if (!sc) return;
        hidePulse();
        sourceEl?.setAttribute("class", `plc-source is-clickable is-${sc.rgsTone}`);
        if (rgsText) rgsText.textContent = sc.rgs;
        for (const [id] of nodeMap) setNode(id, sc.nodes[id] || "idle");
        for (const [id] of wireMap) setWire(id, sc.wires[id] || "idle");
        setSwitch(sc.switchMode || "fresh");
        loopEl?.setAttribute("class", `plc-loop is-${sc.nodes.wait || "idle"}`);
        siteEl?.setAttribute("class", `plc-out is-${sc.site.tone}`);
        if (siteText) siteText.textContent = sc.site.text;
        runEl?.setAttribute("class", `plc-out is-${sc.run.tone}`);
        if (runText) runText.textContent = sc.run.text;
        showCallout(sc.callout);
    };

    const sleep = (ms, token) =>
        new Promise((resolve) => {
            setTimeout(() => resolve(token === runToken), ms);
        });

    const travel = (wireId, tone, ms, token) =>
        new Promise((resolve) => {
            const path = wireMap.get(wireId);
            if (!path || !pulseEl || typeof path.getTotalLength !== "function") {
                resolve(token === runToken);
                return;
            }
            const total = path.getTotalLength();
            const t0 = performance.now();
            pulseEl.setAttribute("class", `plc-pulse is-on is-${tone}`);
            const frame = (now) => {
                if (token !== runToken) return resolve(false);
                const p = Math.min(1, (now - t0) / ms);
                const pt = path.getPointAtLength(total * p);
                pulseEl.setAttribute("cx", pt.x.toFixed(1));
                pulseEl.setAttribute("cy", pt.y.toFixed(1));
                if (p < 1) requestAnimationFrame(frame);
                else resolve(true);
            };
            requestAnimationFrame(frame);
        });

    const animateTrace = async (sc, token) => {
        if (!sc) return;
        if (reducedMotion()) {
            renderFinal(sc);
            return;
        }

        // Reset circuit to idle pre-run state.
        hidePulse();
        hideCallout();
        sourceEl?.setAttribute("class", `plc-source is-clickable is-${sc.rgsTone}`);
        if (rgsText) rgsText.textContent = sc.rgs;
        for (const [id] of nodeMap) setNode(id, id === "repo" ? "idle" : "skip");
        for (const [id] of wireMap) setWire(id, "idle");
        setSwitch("fresh");
        loopEl?.setAttribute("class", "plc-loop is-idle");
        siteEl?.setAttribute("class", "plc-out is-idle");
        if (siteText) siteText.textContent = "···";
        runEl?.setAttribute("class", "plc-out is-idle");
        if (runText) runText.textContent = "···";

        // 1. Refresh zone.
        const refreshSteps = [
            ["w1", "fetch"],
            ["w2", "decode"],
            ["w3", "prep"],
            ["w4", "refuse"],
        ];
        let caughtInRefresh = false;
        for (const [w, n] of refreshSteps) {
            const tone = sc.wires[w] === "warn" ? "warn" : "pass";
            setWire(w, tone);
            if (!(await travel(w, tone, 85, token))) return;
            setNode(n, sc.nodes[n]);
            if (sc.caughtAt === n) {
                caughtInRefresh = true;
                showCallout(sc.callout);
                setWire("wAlertLatch", "fail");
                hidePulse();
                if (!(await sleep(170, token))) return;
                // Flip SPDT switch down to fallback and drive repo data.json into test.
                setSwitch("fallback");
                setNode("repo", "warn");
                setWire("wFallback", "warn");
                if (!(await travel("wFallback", "warn", 190, token))) return;
                setWire("wMuxOut", "warn");
                if (!(await travel("wMuxOut", "warn", 60, token))) return;
                break;
            }
        }

        if (!caughtInRefresh) {
            setWire("wFresh", "pass");
            if (!(await travel("wFresh", "pass", 55, token))) return;
            setWire("wMuxOut", "pass");
            if (!(await travel("wMuxOut", "pass", 55, token))) return;
        }

        // 2. Deploy zone.
        setNode("test", sc.nodes.test);
        if (sc.caughtAt === "test") {
            showCallout(sc.callout);
            siteEl?.setAttribute("class", "plc-out is-fail");
            if (siteText) siteText.textContent = sc.site.text;
            setWire("wTestFail", "fail");
            if (!(await travel("wTestFail", "fail", 250, token))) return;
            runEl?.setAttribute("class", "plc-out is-fail");
            if (runText) runText.textContent = sc.run.text;
            hidePulse();
            return;
        }

        const deployHops = [
            ["w5", "build"],
            ["w6", "wait"],
            ["w7", "deploy"],
        ];
        for (const [w, n] of deployHops) {
            const wTone = sc.wires[w] || "pass";
            setWire(w, wTone);
            if (!(await travel(w, wTone, 85, token))) return;
            setNode(n, sc.nodes[n]);
            if (n === "wait" && sc.caughtAt === "wait") {
                loopEl?.setAttribute("class", "plc-loop is-poll");
                showCallout(sc.callout);
                hidePulse();
                if (!(await sleep(320, token))) return;
            }
        }

        const outTone = sc.wires.w8 || "pass";
        setWire("w8", outTone);
        if (!(await travel("w8", outTone, 85, token))) return;
        siteEl?.setAttribute("class", `plc-out is-${sc.site.tone}`);
        if (siteText) siteText.textContent = sc.site.text;

        // 3. Post-deploy report / CI run result.
        if (sc.switchMode === "fallback") {
            setWire("wAlertTrig", "fail");
            if (!(await travel("wAlertTrig", "fail", 170, token))) return;
            setNode("report", "fail");
            setWire("wAlertOut", "fail");
            if (!(await travel("wAlertOut", "fail", 80, token))) return;
            runEl?.setAttribute("class", `plc-out is-${sc.run.tone}`);
            if (runText) runText.textContent = sc.run.text;
        } else {
            if (sc.id === "healthy") showCallout(sc.callout);
            runEl?.setAttribute("class", `plc-out is-${sc.run.tone}`);
            if (runText) runText.textContent = sc.run.text;
        }
        hidePulse();
    };

    const select = (scId, { focus = false, animate = true } = {}) => {
        const sc = byId.get(scId);
        if (!sc) return;
        currentId = scId;
        runToken += 1;
        for (const t of tabs) {
            const on = t.dataset.scId === scId;
            t.setAttribute("aria-selected", String(on));
            t.tabIndex = on ? 0 : -1;
            if (on && focus) t.focus();
        }
        if (animate) animateTrace(sc, runToken);
        else renderFinal(sc);
    };

    tablist?.addEventListener("click", (event) => {
        const tab = event.target.closest('[role="tab"]');
        if (tab) select(tab.dataset.scId, { focus: false, animate: true });
    });

    tablist?.addEventListener("keydown", (event) => {
        const i = tabs.indexOf(document.activeElement);
        const moves = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 };
        if (i < 0 || !(event.key in moves)) return;
        event.preventDefault();
        const nextTab = tabs[(moves[event.key] + tabs.length) % tabs.length];
        select(nextTab.dataset.scId, { focus: true, animate: true });
    });

    replayBtn?.addEventListener("click", () => select(currentId, { focus: false, animate: true }));

    const activateNode = (el) => {
        const cycle = NODE_CYCLES[el.dataset.plcTrigger];
        if (!cycle?.length) return;
        const idx = cycle.indexOf(currentId);
        const nextId = cycle[(idx + 1) % cycle.length];
        select(nextId, { focus: false, animate: true });
    };

    for (const el of triggers) {
        el.addEventListener("click", () => activateNode(el));
        el.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                activateNode(el);
            }
        });
    }

    select(currentId, { focus: false, animate: false });
    root.classList.add("is-ready");
}

// 3. Closed-channel gossip filter: clickable channel endpoints, selectable SRC/DST nodes + live BFS route probe.
for (const root of document.querySelectorAll("[data-pl-gossip]")) {
    const nodes = JSON.parse(root.dataset.nodes || "[]");
    const modeBtns = [...root.querySelectorAll("[data-gossip-mode]")];
    const focusBtns = [...root.querySelectorAll("[data-gossip-focus]")];
    const probeBtn = root.querySelector("[data-gossip-probe]");
    const resetBtn = root.querySelector("[data-gossip-reset]");
    const hudEl = root.querySelector("[data-gossip-hud]");
    const statusEl = root.querySelector("[data-gossip-status]");
    const routeEl = root.querySelector("[data-gossip-route]");
    const dotEl = root.querySelector("[data-gossip-dot]");
    const shockEl = root.querySelector("[data-gossip-shock]");
    const edgeEls = [...root.querySelectorAll(".pl-edge")];
    const nodeEls = [...root.querySelectorAll("[data-gnode]")];

    const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const NEXT_STATE = { both: "one", one: "none", none: "both" };
    const GLYPH = { both: "⇄", one: "→", none: "×" };

    let mode = "filtered";
    let activeFocus = "";
    let srcIdx = 0;
    let dstIdx = 4;
    let probeToken = 0;
    let hasProbed = false;

    const clearProbe = () => {
        probeToken += 1;
        routeEl?.setAttribute("d", "");
        routeEl?.setAttribute("class", "pl-route-line");
        dotEl?.setAttribute("class", "pl-probe-dot");
        shockEl?.setAttribute("class", "pl-shock");
        for (const el of edgeEls) el.classList.remove("is-dead-hit", "is-route-hit");
    };

    const setStatus = (text, tone = "idle") => {
        if (!statusEl) return;
        statusEl.textContent = text;
        statusEl.setAttribute("class", `pl-hud-r is-${tone}`);
    };

    const updateNodes = () => {
        for (const el of nodeEls) {
            const idx = Number(el.dataset.gnode);
            const isSrc = idx === srcIdx;
            const isDst = idx === dstIdx;
            el.setAttribute("class", `pl-node-wrap${isSrc ? " is-src" : isDst ? " is-dst" : ""}`);
            const lbl = el.querySelector(".pl-node-lbl");
            if (lbl) lbl.textContent = isSrc ? "SRC" : isDst ? "DST" : "";
        }
    };

    const updateHud = () => {
        const total = edgeEls.length;
        const dropped = edgeEls.filter((e) => e.dataset.edgeState === "none").length;
        const active = total - dropped;
        const dirty = srcIdx !== 0 || dstIdx !== 4 || edgeEls.some((e) => e.dataset.edgeState !== e.dataset.edgeInit);
        if (hudEl) {
            hudEl.textContent =
                mode === "filtered"
                    ? `${active} / ${total} KEPT · ${dropped} DROPPED`
                    : `${total} / ${total} ANNOUNCED · ${dropped} ${dropped === 1 ? "GHOST" : "GHOSTS"}`;
        }
        if (resetBtn) {
            resetBtn.classList.toggle("is-clean", !dirty);
            resetBtn.disabled = !dirty;
        }
    };

    const findPath = (src, dst, allowGhosts) => {
        const adj = Array.from({ length: nodes.length }, () => []);
        for (const el of edgeEls) {
            const a = Number(el.dataset.edgeA);
            const b = Number(el.dataset.edgeB);
            const st = el.dataset.edgeState;
            if (st === "both") {
                adj[a].push({ to: b, el, ghost: false });
                adj[b].push({ to: a, el, ghost: false });
            } else if (st === "one") {
                adj[a].push({ to: b, el, ghost: false });
            } else if (allowGhosts) {
                adj[a].push({ to: b, el, ghost: true });
                adj[b].push({ to: a, el, ghost: true });
            }
        }
        const q = [src];
        const prev = new Map([[src, null]]);
        while (q.length) {
            const u = q.shift();
            if (u === dst) break;
            for (const step of adj[u]) {
                if (!prev.has(step.to)) {
                    prev.set(step.to, { from: u, el: step.el, ghost: step.ghost });
                    q.push(step.to);
                }
            }
        }
        if (!prev.has(dst)) return null;
        const hops = [];
        let cur = dst;
        while (cur !== src) {
            const p = prev.get(cur);
            hops.push({ from: p.from, to: cur, el: p.el, ghost: p.ghost });
            cur = p.from;
        }
        return hops.reverse();
    };

    const runProbe = () => {
        clearProbe();
        hasProbed = true;
        const token = ++probeToken;
        const hops = findPath(srcIdx, dstIdx, mode === "raw");
        if (!hops) {
            setStatus("NO LIVE ROUTE", "fail");
            return;
        }

        const deadIdx = hops.findIndex((h) => h.ghost);
        const failed = deadIdx >= 0;
        const shown = failed ? hops.slice(0, deadIdx + 1) : hops;

        const pts = [nodes[shown[0].from]];
        for (let i = 0; i < shown.length; i++) {
            const h = shown[i];
            const [x1, y1] = nodes[h.from];
            const [x2, y2] = nodes[h.to];
            if (failed && i === shown.length - 1) {
                pts.push([(x1 + x2) / 2, (y1 + y2) / 2]);
            } else {
                pts.push([x2, y2]);
            }
        }
        const d = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
        const tone = failed ? "fail" : "pass";
        const endPt = pts[pts.length - 1];

        routeEl?.setAttribute("d", d);
        routeEl?.setAttribute("class", `pl-route-line is-${tone}`);

        const finish = () => {
            if (token !== probeToken) return;
            for (const h of shown) h.el.classList.add(h.ghost ? "is-dead-hit" : "is-route-hit");
            dotEl?.setAttribute("class", failed ? "pl-probe-dot is-on is-fail" : "pl-probe-dot");
            if (failed && shockEl && !reducedMotion()) {
                shockEl.setAttribute("cx", endPt[0].toFixed(1));
                shockEl.setAttribute("cy", endPt[1].toFixed(1));
                shockEl.setAttribute("class", "pl-shock is-pop");
            }
            setStatus(failed ? "DEAD HOP · CLOSED ON-CHAIN" : `ROUTE OK · ${hops.length} ${hops.length === 1 ? "HOP" : "HOPS"}`, tone);
        };

        if (reducedMotion() || !routeEl || !dotEl || typeof routeEl.getTotalLength !== "function") {
            dotEl?.setAttribute("cx", endPt[0].toFixed(1));
            dotEl?.setAttribute("cy", endPt[1].toFixed(1));
            finish();
            return;
        }

        setStatus("PROBING…", "warn");
        const total = routeEl.getTotalLength();
        const dur = failed ? 520 : 680;
        const t0 = performance.now();
        dotEl.setAttribute("class", `pl-probe-dot is-on is-${tone}`);
        const step = (now) => {
            if (token !== probeToken) return;
            const p = Math.min(1, (now - t0) / dur);
            const eased = 1 - Math.pow(1 - p, 2);
            const pt = routeEl.getPointAtLength(total * eased);
            dotEl.setAttribute("cx", pt.x.toFixed(1));
            dotEl.setAttribute("cy", pt.y.toFixed(1));
            if (p < 1) requestAnimationFrame(step);
            else finish();
        };
        requestAnimationFrame(step);
    };

    const setEdgeState = (el, st) => {
        el.dataset.edgeState = st;
        el.setAttribute("class", `pl-edge is-${st}`);
        const txt = el.querySelector("text");
        if (txt) txt.textContent = GLYPH[st];
        const a = el.dataset.edgeA;
        const b = el.dataset.edgeB;
        el.setAttribute(
            "aria-label",
            `Channel ${a} to ${b}, ${st === "both" ? "both ends forward" : st === "one" ? "one end forwards" : "neither end forwards"}. Click to cycle forwarding flags.`
        );
    };

    const setMode = (nextMode) => {
        mode = nextMode;
        const filtered = mode === "filtered";
        root.classList.toggle("is-filtered", filtered);
        root.classList.toggle("is-raw", !filtered);
        for (const btn of modeBtns) {
            const on = btn.dataset.gossipMode === mode;
            btn.classList.toggle("is-active", on);
            btn.setAttribute("aria-pressed", String(on));
        }
        updateHud();
        if (hasProbed) runProbe();
        else setStatus(filtered ? "FILTER ACTIVE" : "RAW GOSSIP", filtered ? "pass" : "warn");
    };

    const setFocus = (state) => {
        activeFocus = activeFocus === state ? "" : state;
        root.dataset.focusState = activeFocus;
        for (const btn of focusBtns) {
            const on = btn.dataset.gossipFocus === activeFocus;
            btn.classList.toggle("is-active", on);
            btn.setAttribute("aria-pressed", String(on));
        }
    };

    const toggleEdge = (el) => {
        setEdgeState(el, NEXT_STATE[el.dataset.edgeState] || "both");
        updateHud();
        if (hasProbed) runProbe();
        else clearProbe();
    };

    const pickNode = (idx) => {
        if (idx === dstIdx) {
            [srcIdx, dstIdx] = [dstIdx, srcIdx];
        } else if (idx === srcIdx) {
            [srcIdx, dstIdx] = [dstIdx, srcIdx];
        } else {
            dstIdx = idx;
        }
        updateNodes();
        updateHud();
        runProbe();
    };

    for (const el of edgeEls) {
        el.addEventListener("click", () => toggleEdge(el));
        el.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggleEdge(el);
            }
        });
    }

    for (const el of nodeEls) {
        const idx = Number(el.dataset.gnode);
        el.addEventListener("click", () => pickNode(idx));
        el.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                pickNode(idx);
            }
        });
    }

    for (const btn of modeBtns) btn.addEventListener("click", () => setMode(btn.dataset.gossipMode));
    for (const btn of focusBtns) btn.addEventListener("click", () => setFocus(btn.dataset.gossipFocus));
    probeBtn?.addEventListener("click", runProbe);
    resetBtn?.addEventListener("click", () => {
        srcIdx = 0;
        dstIdx = 4;
        for (const el of edgeEls) setEdgeState(el, el.dataset.edgeInit);
        updateNodes();
        updateHud();
        if (hasProbed) runProbe();
        else clearProbe();
    });

    updateNodes();
    updateHud();
    setStatus("FILTER ACTIVE", "pass");
    root.classList.add("is-ready");

    // Auto-probe once when scrolled into view so the live route is immediately visible.
    if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    io.disconnect();
                    if (!hasProbed) runProbe();
                }
            },
            { threshold: 0.35 }
        );
        io.observe(root);
    }
}

// 4. 72-hour schedule drift timeline (interactive scrubbing, Day 3 hypothesis switcher + Table toggle).
for (const root of document.querySelectorAll("[data-pl-sched]")) {
    const runs = JSON.parse(root.dataset.runs || "[]");
    const viewBtns = [...root.querySelectorAll("[data-sched-view]")];
    const panels = [...root.querySelectorAll("[data-sched-panel]")];
    const clockEl = root.querySelector("[data-sched-clock]");
    const spans = [...root.querySelectorAll("[data-run]")];
    const infos = [...root.querySelectorAll("[data-run-info]")];
    const rows = [...root.querySelectorAll("[data-tl-day]")];
    const heads = new Map([...root.querySelectorAll("[data-tl-head]")].map((el) => [Number(el.dataset.tlHead), el]));
    const ambigBtns = [...root.querySelectorAll("[data-ambig-mode]")];
    const ambigReadout = root.querySelector("[data-ambig-readout]");

    const pad = (n) => String(n).padStart(2, "0");

    const resetScrub = () => {
        root.classList.remove("is-scrubbing");
        for (const h of heads.values()) h.classList.remove("is-on");
        for (const s of spans) {
            s.classList.remove("is-unreached", "is-live", "is-fired");
            const bar = s.querySelector(".pl-tl-bar");
            if (bar) bar.style.transform = "";
        }
        if (clockEl) {
            clockEl.textContent = "0 / 5 ON TIME · 5–9 H LATE";
            clockEl.className = "pl-sched-clock";
        }
    };

    const setView = (view) => {
        resetScrub();
        for (const btn of viewBtns) {
            const on = btn.dataset.schedView === view;
            btn.classList.toggle("is-active", on);
            btn.setAttribute("aria-pressed", String(on));
        }
        for (const panel of panels) {
            panel.hidden = panel.dataset.schedPanel !== view;
        }
    };

    const selectRun = (id) => {
        for (const s of spans) s.classList.toggle("is-selected", s.dataset.run === id);
        for (const info of infos) info.classList.toggle("is-active", info.dataset.runInfo === id);
    };

    const setAmbigMode = (mode) => {
        root.dataset.ambigMode = mode;
        for (const btn of ambigBtns) {
            const on = btn.dataset.ambigMode === mode;
            btn.classList.toggle("is-active", on);
            btn.setAttribute("aria-pressed", String(on));
        }
        if (ambigReadout) {
            ambigReadout.textContent =
                mode === "early"
                    ? "12 h 56 min late · 19:30 missed"
                    : mode === "late"
                      ? "56 min late · 07:30 missed"
                      : "One run (time unknown)";
        }
    };

    const renderAtMinute = (curMin) => {
        const clamped = Math.max(0, Math.min(4319.9, curMin));
        const curDay = Math.min(3, Math.floor(clamped / 1440) + 1);
        const dayMin = Math.floor(clamped % 1440);
        const hh = pad(Math.floor(dayMin / 60));
        const mm = pad(dayMin % 60);

        for (const [d, h] of heads) {
            const on = d === curDay;
            h.classList.toggle("is-on", on);
            if (on) h.style.left = `${((dayMin / 1440) * 100).toFixed(2)}%`;
        }

        let queued = null;
        let activeRunId = "r1";
        for (const r of runs) {
            if (clamped >= r.startAbs) activeRunId = r.id;
            if (clamped >= r.startAbs && clamped < r.endAbs) queued = r;
        }
        selectRun(activeRunId);

        if (clockEl) {
            if (queued) {
                const waitMin = Math.floor(clamped - queued.startAbs);
                clockEl.textContent = `DAY 0${curDay} ${hh}:${mm} · QUEUED +${Math.floor(waitMin / 60)}h ${pad(waitMin % 60)}m`;
                clockEl.className = "pl-sched-clock is-warn";
            } else {
                clockEl.textContent = `DAY 0${curDay} ${hh}:${mm} UTC`;
                clockEl.className = "pl-sched-clock is-pass";
            }
        }

        for (const s of spans) {
            const d = Number(s.dataset.segDay);
            const fromAbs = (d - 1) * 1440 + Number(s.dataset.segFrom);
            const toAbs = (d - 1) * 1440 + Number(s.dataset.segTo);
            const bar = s.querySelector(".pl-tl-bar");
            if (clamped < fromAbs) {
                s.classList.add("is-unreached");
                s.classList.remove("is-live", "is-fired");
                if (bar) bar.style.transform = "scaleX(0)";
            } else if (clamped < toAbs) {
                const frac = (clamped - fromAbs) / Math.max(1, toAbs - fromAbs);
                s.classList.remove("is-unreached", "is-fired");
                s.classList.add("is-live");
                if (bar) bar.style.transform = `scaleX(${frac.toFixed(4)})`;
            } else {
                s.classList.remove("is-unreached", "is-live");
                s.classList.add("is-fired");
                if (bar) bar.style.transform = "scaleX(1)";
            }
        }
    };

    // Interactive click/drag scrubbing on any day track.
    for (const row of rows) {
        const dayNum = Number(row.dataset.tlDay);
        const track = row.querySelector(".pl-tl-track");
        if (!track) continue;

        let pointerId = null;
        let startX = 0;
        let scrubbed = false;
        let downSpan = null;

        const scrubToClientX = (clientX) => {
            const rect = track.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
            const absMin = (dayNum - 1) * 1440 + frac * 1440;
            root.classList.add("is-scrubbing");
            renderAtMinute(absMin);
        };

        track.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            pointerId = event.pointerId;
            startX = event.clientX;
            downSpan = event.target.closest("[data-run]");
            scrubbed = !downSpan;
            track.setPointerCapture?.(pointerId);
            if (scrubbed) scrubToClientX(event.clientX);
        });

        track.addEventListener("pointermove", (event) => {
            if (event.pointerId !== pointerId) return;
            if (!scrubbed && Math.abs(event.clientX - startX) > 5) scrubbed = true;
            if (scrubbed) scrubToClientX(event.clientX);
        });

        const endScrub = (event) => {
            if (event.pointerId !== pointerId) return;
            pointerId = null;
            if (!scrubbed && downSpan) {
                resetScrub();
                selectRun(downSpan.dataset.run);
            }
            downSpan = null;
            scrubbed = false;
        };

        track.addEventListener("pointerup", endScrub);
        track.addEventListener("pointercancel", endScrub);
    }

    for (const btn of viewBtns) btn.addEventListener("click", () => setView(btn.dataset.schedView));
    for (const btn of ambigBtns) btn.addEventListener("click", () => setAmbigMode(btn.dataset.ambigMode));
    for (const s of spans) {
        s.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                resetScrub();
                selectRun(s.dataset.run);
            }
        });
        s.addEventListener("focus", () => {
            if (!root.classList.contains("is-scrubbing")) selectRun(s.dataset.run);
        });
    }

    setView("timeline");
    setAmbigMode("both");
    selectRun("r1");
    root.classList.add("is-ready");
}
