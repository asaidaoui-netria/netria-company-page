---
title: "Static site, live data: refreshing a Lightning map on GitHub Actions"
description: "Sterope rebuilds its static Lightning Network map on GitHub Pages twice a day on a schedule and on every push, with no backend. Running it taught me four things: refuse plausible bad data before replacing anything, filter closed channels gossip leaves behind, publish the fallback before failing loudly when the refresh fails, and work around GitHub Actions upload races and five-to-nine-hour schedule delays."
# Share image: edit assets/og-self-refreshing-map.svg, then re-export the PNG at 1200x630.
image: /assets/og-self-refreshing-map.png
imageAlt: "Static site, live data: refreshing a Lightning map. A deploy circuit showing a refused RGS snapshot switching to sterope-fallback through test, build and deploy, publishing SITE FALLBACK while raising CI RUN ALERT."
templateEngineOverride: njk,md
author:
    name: Abderrahman Said-Alaoui
    url: https://www.netria.dev/#founder
---

[Sterope](/sterope/) maps the Lightning Network, the payment network on top of bitcoin. It places about 4,000 nodes across 21,000 payment channels and estimates what a payment from one node to another would cost. Channels open and close daily and nodes change fees freely, so a static build drifts every week. A GitHub Actions job keeps it current by rebuilding the map's single data file, running the site's tests and publishing in about half a minute.

{% steropeLiveStatus %}

The snapshot comes from [Lightning Dev Kit](https://lightningdevkit.org/) (LDK), an open-source library for building Lightning wallets and nodes. Nodes share channel and fee updates in messages called gossip, and LDK's public server publishes a compact summary in the [Rapid Gossip Sync](https://docs.rs/lightning-rapid-gossip-sync/latest/lightning_rapid_gossip_sync/) format, as a roughly 2 MB binary file several times a day, for phone wallets too slow to follow gossip themselves. I wrote a decoder for that format and verified it against LDK's own test vectors.

A download timeout turns the run red on its own. The real risk is a file that arrives cleanly and is still wrong: a stalled server, bitcoin's test network, a delta, or the older format missing channel capacities. Before replacing anything, the job treats the stream as hostile, capping unpacked bytes as they arrive, bounds-checking every read, and timing out each step. It then verifies the decoded file against the committed copy: full mainnet v2 with no trailing bytes, the same schema, and a timestamp up to two days old and at most an hour ahead. Crude size bounds catch the rest, requiring at least half the committed nodes and channels and total capacity between half and double. The network doesn't halve, and if it ever does, a person should look first.

When the live refresh fails, the job fetches the last saved snapshot from a dedicated `sterope-fallback` branch, validates it against the committed baseline without the 48-hour cap, and falls back to the committed copy only if that fails too. It then runs the tests, publishes the site anyway, and exits red afterward. Only the refresh step has `continue-on-error`, so an external server never holds up unrelated changes like this article while a failing site test still blocks the deploy.

{% pipelineSimulator %}

After a clean deploy, a follow-up job force-pushes the fresh `data.json` to `sterope-fallback` as a single-commit orphan branch, replacing the previous snapshot in place so `main` never accumulates a 2.4 MB file on every run. Tests feed broken, partial and stale files into the refresh script to verify both fallback paths hold, though no live run has refused a snapshot yet.

Closed channels still get past every check above. Gossip has no close message: a channel ends on-chain when its locked bitcoin is spent, then lingers in snapshots for days until nodes notice or it expires. Sterope filters out channels where neither side advertises forwarding (all 12 I checked had already closed), dropping about one in nine. Verifying every channel on the blockchain would be exact, at much higher cost for a step that now takes seconds. I'm looking for a cheap way to add on-chain data so Sterope can verify closes directly and show blockchain details on the map too.

{% closedChannelFilter %}

Early GitHub Pages deploys failed seconds after a clean upload: the deploy step looked for the build artifact before GitHub's API listed it. Re-running the failed job made it worse by attaching a second artifact to the same run, which fails deploy again. Polling the artifacts API until the upload appears fixed the race, and most runs now pass on the first check.

Cron schedules had their own timing problem. Three hours past the first 07:30 UTC slot, no job had started. [GitHub's docs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) warn that schedules lag under heavy load and that "some queued jobs may be dropped", so I added a 19:30 UTC slot to cut the worst-case gap in half. The morning job hadn't been dropped: it fired almost nine hours late, and none of the first three days' runs started on time. Since a job can't run before its trigger, the timeline below infers which slot each run belongs to.

{% scheduleTimeline %}

Those delays don't break Sterope because nothing in the pipeline trusts the run time. Freshness checks compare the snapshot's own timestamp against the clock, and the map displays when the snapshot was taken rather than when the job ran. One GitHub limit sits outside the workflow: public repositories lose their cron schedules after 60 days without activity, and updating `sterope-fallback` on each fresh run resets that clock automatically.

None of this is specific to Lightning: any scheduled static rebuild has to decide what to refuse, what to fall back to, and how to show the data's age. On AWS, the same pieces map to EventBridge Scheduler, a versioned S3 bucket and a CloudWatch alarm on failure, though I haven't built that version. The GitHub Actions implementation lives in the site's public repository across [the refresh script](https://github.com/asaidaoui-netria/netria-company-page/blob/main/tools/refresh-sterope.mjs), [the refusal check](https://github.com/asaidaoui-netria/netria-company-page/blob/main/tools/rgs/refuse.mjs), [the fallback saver](https://github.com/asaidaoui-netria/netria-company-page/blob/main/tools/save-sterope-fallback.mjs) and [their tests](https://github.com/asaidaoui-netria/netria-company-page/blob/main/tests/refresh.test.mjs).
