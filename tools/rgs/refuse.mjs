// The refresh's sanity check on a new Sterope layout against the committed one: a reason to keep the committed data, or "".
// The page reads data.json's fields by name and position, so a layout from a different prep.mjs, or one with holes (an
// incremental update's missing fees come out as null), must not replace it. A snapshot can be big yet carry updates for
// few channels, or no capacities (RGS v1), so the floors count what the map draws and shows. And a server that stops
// making snapshots must not look current: the snapshot is at most two days old (RGS dates the snapshot, not its gossip).
// ponytail: half the committed map is the floor; the committed data is fixed, so lower it if the network ever halves.
const DAY = 86_400;

// Each field's path; for an array, its length in nodes (N, 2N) or channels (M) and the kinds of value it holds.
function shape(d) {
    const N = d.ids?.length, M = d.ch?.a?.length;
    const len = (n) => (n === N ? "N" : n === 2 * N ? "2N" : n === M ? "M" : "*");
    const kind = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
    const walk = (o, at) => Object.keys(o).sort().map((k) => {
        const v = o[k];
        if (Array.isArray(v)) return `${at}${k}[${len(v.length)}]:${[...new Set(v.map(kind))].sort()}`;
        return v && typeof v === "object" ? walk(v, `${at}${k}.`) : `${at}${k}:${kind(v)}`;
    }).join(" ");
    return walk(d, "");
}
const drawn = (d) => d.deg.filter((v) => v > 0).length;

export function refuse(next, now, clock = Date.now() / 1000, { maxAge = 2 * DAY } = {}) {
    if (!next || typeof next !== "object" || Array.isArray(next)) return "it is not a JSON object";
    const theirs = shape(next).split(" "), ours = shape(now).split(" ");
    const i = theirs.findIndex((f, j) => f !== ours[j]), at = i < 0 ? theirs.length : i;
    if (i >= 0 || theirs.length !== ours.length) {
        return `its fields, array lengths or kinds of value differ from the committed data's: ${theirs[at] ?? "nothing"} where it has ${ours[at] ?? "nothing"}`;
    }
    const { ts, time, channels, capacityBtc } = next.meta, was = now.meta;
    if (Number.isFinite(maxAge) && !(ts >= clock - maxAge)) return `its snapshot is from ${time} UTC, over two days old`;
    if (!(ts <= clock + 3600)) return `its snapshot is dated ${time} UTC, ahead of the clock`;
    if (drawn(next) < drawn(now) / 2) return `it draws ${drawn(next)} nodes, under half the committed ${drawn(now)}`;
    if (channels < was.channels / 2) return `it draws ${channels} channels, under half the committed ${was.channels}`;
    if (!(capacityBtc >= was.capacityBtc / 2 && capacityBtc <= was.capacityBtc * 2)) {
        return `it shows ${capacityBtc} BTC, outside half to double the committed ${was.capacityBtc}`;
    }
    return "";
}
