#!/usr/bin/env python3
"""Decode an LDK Rapid Gossip Sync snapshot (format v1 or v2) into readable JSON.

    python3 -I rgs_dump.py SNAPSHOT_FILE > snapshot.json

Mirrors lightning-rapid-gossip-sync/src/processing.rs (rust-lightning main, 2026-11).
The input is untrusted: every read is bounds-checked. Like LDK, bytes after the last update
are not an error; they are counted in the header and warned about on stderr.
"""
import base64
import ipaddress
import json
import struct
import sys
from datetime import datetime, timezone

CHAINS = {  # genesis hash as stored on the wire (internal byte order)
    "6fe28c0ab6f1b372c1a6a246ae63f74f931e8365e15a089c68d6190000000000": "bitcoin mainnet",
    "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000": "bitcoin testnet3",
}


class Reader:
    def __init__(self, data):
        self.b, self.i = data, 0

    def take(self, n):
        if self.i + n > len(self.b):
            raise ValueError(f"short read at byte {self.i}: wanted {n}, {len(self.b) - self.i} left")
        out = self.b[self.i:self.i + n]
        self.i += n
        return out

    def u8(self): return self.take(1)[0]
    def u16(self): return struct.unpack(">H", self.take(2))[0]
    def u32(self): return struct.unpack(">I", self.take(4))[0]
    def u64(self): return struct.unpack(">Q", self.take(8))[0]

    def bigsize(self):  # BOLT 1 BigSize, minimal encoding enforced like LDK
        n = self.u8()
        if n < 0xFD:
            return n
        x, floor = {0xFD: (self.u16, 0xFD), 0xFE: (self.u32, 1 << 16), 0xFF: (self.u64, 1 << 32)}[n]
        x = x()
        if x < floor:
            raise ValueError(f"non-minimal BigSize before byte {self.i}")
        return x

    def blob(self):  # LDK Vec<u8>: u16 length, 0xffff escapes to u64 + 0xffff
        n = self.u16()
        if n == 0xFFFF:
            n = self.u64() + 0xFFFF
        return self.take(n)

    def features(self):  # big-endian bit field; BOLT 9 bit k lives in byte len-1-k//8
        raw = self.blob()
        return [k for k in range(len(raw) * 8) if raw[len(raw) - 1 - k // 8] >> (k % 8) & 1]


def onion(raw):
    return base64.b32encode(raw).decode().lower() + ".onion"


def address(raw):
    """One socket address. Unknown or malformed types are kept as hex, as LDK skips them."""
    r = Reader(raw)
    try:
        t = r.u8()
        if t == 1:
            s = f"{ipaddress.IPv4Address(r.take(4))}:{r.u16()}"
        elif t == 2:
            s = f"[{ipaddress.IPv6Address(r.take(16))}]:{r.u16()}"
        elif t == 3:
            s = f"{onion(r.take(10))}:{r.u16()}"
        elif t == 4:  # pubkey(32) + checksum(2) + version(1) = the v3 onion name
            s = f"{onion(r.take(35))}:{r.u16()}"
        elif t == 5:
            s = f"{r.take(r.u8()).decode('ascii', 'replace')}:{r.u16()}"
        else:
            return {"unknown_type": t, "hex": raw[1:].hex()}
    except ValueError:
        return {"unparsed_hex": raw.hex()}
    if r.i != len(raw):  # LDK rejects the whole snapshot here
        raise ValueError(f"address has {len(raw) - r.i} trailing bytes")
    return s


def scid_str(scid):
    return f"{scid >> 40}x{(scid >> 16) & 0xFFFFFF}x{scid & 0xFFFF}"


def decode(data):
    r = Reader(data)
    if r.take(3) != b"LDK":
        raise ValueError("not an RGS snapshot (missing LDK prefix)")
    version = r.u8()
    if version not in (1, 2):
        raise ValueError(f"unknown RGS version {version}")
    chain = r.take(32).hex()
    ts = r.u32()
    ignored = {"node": 0, "channel_announcement": 0, "channel_update": 0}

    defaults = [r.features() for _ in range(r.u8())] if version == 2 else []

    node_count = r.u32()
    nodes = []
    for _ in range(node_count):
        pk = bytearray(r.take(33))
        node = {}
        if version == 2:
            # Parity byte flags: 7 extra data, 6 reminder, 5-3 features index (7 = explicit),
            # 2 addresses changed, 1-0 key prefix.
            flag = pk[0]
            pk[0] = flag & 0b11
            marker = (flag >> 3) & 0b111
            if flag & 0b100:
                node["addresses"] = [address(r.take(r.u8())) for _ in range(r.u8())]
            if marker == 7:
                node["features"] = r.features()
            elif marker:
                if marker > len(defaults):
                    raise ValueError(f"node features index {marker} beyond {len(defaults)} defaults")
                node["features"] = defaults[marker - 1]
            if flag & 0x40:
                node["reminder"] = True
            if flag & 0x80:
                ignored["node"] += len(r.blob())
        nodes.append({"node_id": pk.hex(), **node})

    channels = {}
    prev = 0
    for _ in range(r.u32()):
        feats = r.features()
        prev += r.bigsize()
        n1, n2 = r.bigsize(), r.bigsize()
        extra = n2 >> 63
        n2 &= ~(1 << 63)
        if max(n1, n2) >= node_count:
            raise ValueError(f"channel {scid_str(prev)} points past the {node_count} nodes")
        ch = {"scid": scid_str(prev), "scid_int": prev, "capacity_sat": None, "features": feats,
              "node1": nodes[n1]["node_id"], "node2": nodes[n2]["node_id"],
              "node1_to_node2": None, "node2_to_node1": None}
        if version == 2 and extra:
            x = Reader(r.blob())
            ch["capacity_sat"] = x.bigsize()
            ignored["channel_announcement"] += len(x.b) - x.i
        channels[prev] = ch

    update_count, incremental, unannounced = r.u32(), 0, 0
    if update_count:
        default = {"cltv_expiry_delta": r.u16(), "htlc_minimum_msat": r.u64(),
                   "fee_base_msat": r.u32(), "fee_proportional_millionths": r.u32(),
                   "htlc_maximum_msat": r.u64()}
        prev, prev_dir = 0, None
        for _ in range(update_count):
            delta = r.bigsize()
            prev += delta
            flags = r.u8()
            if version == 2:
                same_dir = (flags & 1) == prev_dir
                prev_dir = flags & 1
                if delta == 0 and same_dir:  # forwards-compat blob, not an update
                    ignored["channel_update"] += len(r.blob())
                    continue
            upd = {} if flags & 0x80 else dict(default)
            for bit, name, read in ((0x40, "cltv_expiry_delta", r.u16), (0x20, "htlc_minimum_msat", r.u64),
                                    (0x10, "fee_base_msat", r.u32), (0x08, "fee_proportional_millionths", r.u32),
                                    (0x04, "htlc_maximum_msat", r.u64)):
                if flags & bit:
                    upd[name] = read()
            upd["enabled"] = not flags & 0b10
            if flags & 0x80:  # only changed fields; the rest lives in the client's prior graph
                upd["incremental"] = True
                incremental += 1
            ch = channels.get(prev)
            if ch is None:  # delta snapshots update channels announced in an earlier sync
                unannounced += 1
                ch = channels[prev] = {"scid": scid_str(prev), "scid_int": prev, "announced_here": False,
                                       "node1_to_node2": None, "node2_to_node1": None}
            ch["node2_to_node1" if flags & 1 else "node1_to_node2"] = upd

    header = {
        "format_version": version,
        "chain": CHAINS.get(chain, chain),
        "snapshot_timestamp": ts,
        "snapshot_time_utc": datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
        "node_count": node_count,
        "nodes_with_details": sum(len(n) > 1 for n in nodes),
        "channel_announcements": sum(c.get("announced_here", True) for c in channels.values()),
        "channel_updates": update_count,
        "incremental_updates": incremental,
        "updates_for_channels_not_announced_here": unannounced,
        "ignored_extra_bytes": ignored,
        # LDK stops after update_count and never checks EOF; nonzero here on a real
        # snapshot means this decoder's layout is off, so main() warns.
        "trailing_bytes_ignored": len(data) - r.i,
        "not_in_rgs": "signatures, node aliases and colours, per-update timestamps",
    }
    return {"header": header, "nodes": nodes, "channels": sorted(channels.values(), key=lambda c: c["scid_int"])}


def write_json(snap, out):
    """Valid JSON with one node or channel per line, so it greps and reads well."""
    out.write('{\n"header": ' + json.dumps(snap["header"], indent=1) + ',\n"nodes": [\n')
    out.write(",\n".join(json.dumps(n) for n in snap["nodes"]))
    out.write('\n],\n"channels": [\n')
    out.write(",\n".join(json.dumps(c) for c in snap["channels"]))
    out.write("\n]\n}\n")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    try:  # a crafted snapshot of a few hundred kB can inflate to gigabytes; Linux enforces this cap, macOS refuses it
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (2 << 30, 2 << 30))
    except (ImportError, ValueError, OSError):
        pass
    with open(sys.argv[1], "rb") as f:
        snap = decode(f.read())
    write_json(snap, sys.stdout)
    print(json.dumps(snap["header"], indent=1), file=sys.stderr)
    if snap["header"]["trailing_bytes_ignored"]:
        print("WARNING: bytes left after the last update; check the decoder", file=sys.stderr)
