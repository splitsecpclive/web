"""Rebuild Downtown's road surface as a graph of the game's track nodes.

A car update carries a position relative to a tile, and the tile key is the
game's own track node (`place | extra << 8`). So every recorded position
already says which node's stretch of road it is on, and two roads side by
side (a split carriageway with a barrier between, the route change running
next to the main road) never mix: their cars carry different nodes. The
single centreline in downtown.ts merges such roads into one wide road whose
edges miss both.

Here each node gets its own road edges from the positions recorded on it:

* links: node pairs crossed cleanly at least MIN_CROSSINGS times: the car's
  jump in position matches its own motion between the two updates
  (velocity times the clock difference, as solve_tiles.py measures it) to
  within MAX_MISMATCH metres. A respawn jumps without that motion; links can
  be any length (the game's run up to 167 m);
* direction at a node: the mean of its links in and out, flattened;
* edges, smoothed along the road (smooth()): within the largest group of positions with no empty gap across
  the road (trim_strays: a barrier splits the groups), the 0.5th and 99.5th percentiles
  (the extremes on a node with fewer than BUSY positions) of the positions' sideways offset from
  the line through the node, widened by HALF_CAR (the positions are car
  centres); heights from the positions' median.

Tile origins come from downtown.ts and downtownExtras.ts (run derive_tiles.py
first). Writes resources/js/lib/tracks/downtownRoads.ts.

    python scripts/derive_roads.py <race.csv> [more.csv ...]
"""
from __future__ import annotations

import collections
import math
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import derive_tiles  # noqa: E402
import solve_tiles  # noqa: E402

MIN_CROSSINGS = 3
MAX_MISMATCH = 6.0  # metres a crossing's jump may differ from the car's own motion
MIN_SAMPLES = 40  # positions a node needs for measured edges
STRAY_GAP = 2.5  # metres of empty road that set a few positions apart
HALF_CAR = 1.0  # metres from a car's centre to its side
BUSY = 400  # positions from which a node's edges are percentiles, not extremes
SMOOTH_PASSES = 2  # 1-2-1 blends of the edge offsets along the road
DEFAULT_HALF = 7.0  # metres each side when a node has too few positions
OUT = Path("resources/js/lib/tracks/downtownRoads.ts")


def read_extras(path: Path):
    text = path.read_text(encoding="utf-8")
    out = {}
    for block in re.findall(r"\{[^{}]*\}", text):
        fields = dict(re.findall(r"(\w+):\s*(-?[\d.]+)", block))
        if {"place", "extra", "tx", "ty", "tz"} <= fields.keys():
            out[(int(fields["place"]), int(fields["extra"]))] = (
                float(fields["tx"]), float(fields["ty"]), float(fields["tz"]))
    return out


def trim_strays(lateral):
    """The largest group of positions with no gap of STRAY_GAP between them.

    A node's positions can include some from the road beside it, across a
    barrier: the game sometimes keys a car to the neighbouring carriageway's
    node. Nobody drives in the barrier, so a gap in the positions splits the
    roads, and the node's own road is the one most of its cars are on.
    """
    values = np.sort(lateral)
    splits = np.nonzero(np.diff(values) >= STRAY_GAP)[0] + 1
    groups = np.split(values, splits)
    return max(groups, key=len)


def through(links, counts):
    """Per node, the predecessor and successor most cars crossed from and to.

    Following these keeps to one road: at a split or a merge the other road's
    node is a neighbour too, but the less driven one.
    """
    before, after = {}, {}
    for a, b in links:
        if b not in before or counts[(a, b)] > counts[(before[b], b)]:
            before[b] = a
        if a not in after or counts[(a, b)] > counts[(a, after[a])]:
            after[a] = b
    return before, after


def smooth(measured, links, counts):
    """Evens out each node's edge offsets and height with its neighbours.

    Every node's edges are measured on their own, so the width can jump from
    one node to the next; a 1-2-1 blend along the through neighbours, done
    SMOOTH_PASSES times, keeps the road's shape and drops the jags.
    """
    before, after = through(links, counts)
    for _ in range(SMOOTH_PASSES):
        new = {}
        for key, (count, o, side, lo, hi, y) in measured.items():
            near = [measured[n] for n in (before.get(key), after.get(key)) if n in measured]
            if not near:
                continue
            w = 2 + len(near)
            new[key] = ((2 * lo + sum(n[3] for n in near)) / w, (2 * hi + sum(n[4] for n in near)) / w,
                        (2 * y + sum(n[5] for n in near)) / w)
        for key, (lo, hi, y) in new.items():
            measured[key][3:6] = [lo, hi, y]


def main() -> None:
    paths = [Path(p) for p in sys.argv[1:] if not p.startswith("--")]
    if not paths:
        raise SystemExit("usage: derive_roads.py <race.csv> [more.csv ...]")
    races = derive_tiles.drop_repeats([derive_tiles.read_race(p) for p in paths])
    tiles = {**read_extras(derive_tiles.EXTRAS), **derive_tiles.read_model(derive_tiles.MODEL)}
    origin = {key: np.array(value) for key, value in tiles.items()}

    k = solve_tiles.calibrate(races)
    counts = collections.Counter()
    for cars in races:
        for frames in solve_tiles.motion_frames(cars):
            for a, b, dt in solve_tiles.steps(frames):
                if a[1] == b[1] or a[1] not in origin or b[1] not in origin:
                    continue
                jump = (origin[b[1]] + b[2]) - (origin[a[1]] + a[2])
                motion = [k * (a[4][i] + b[4][i]) / 2 * dt for i in range(3)]
                if math.dist(jump, motion) <= MAX_MISMATCH:
                    counts[(a[1], b[1])] += 1
    links = sorted((a, b) for (a, b), n in counts.items() if n >= MIN_CROSSINGS)

    samples = collections.defaultdict(list)
    for cars in races:
        for frames in cars.values():
            # Every position counts, slow ones too: a car crawling along a wall
            # (an edge check) or stopped against it marks where the road ends.
            for _, key, x, y, z, *_ in frames:
                if key in origin and abs(y) < 20:
                    samples[key].append(origin[key] + (x, y, z))

    heading = collections.defaultdict(lambda: np.zeros(2))
    for a, b in links:
        d = origin[b][[0, 2]] - origin[a][[0, 2]]
        n = np.linalg.norm(d)
        if n > 0.5:
            heading[a] += d / n
            heading[b] += d / n

    measured = {}
    for key in sorted(origin):
        h = heading.get(key)
        if h is None or np.linalg.norm(h) < 1e-3:
            continue
        h = h / np.linalg.norm(h)
        side = np.array([-h[1], h[0]])  # 90 degrees from the heading, in x/z
        o = origin[key]
        pts = np.array(samples.get(key, []))
        if len(pts) >= MIN_SAMPLES:
            lateral = trim_strays((pts[:, [0, 2]] - o[[0, 2]]) @ side)
            # Cars only now and then run along a wall, so a busy node's edge is
            # near its outermost positions; on a quiet one take them outright.
            lo, hi = np.percentile(lateral, [0.5, 99.5]) if len(lateral) >= BUSY else (lateral[0], lateral[-1])
            lo, hi = lo - HALF_CAR, hi + HALF_CAR
            y = float(np.median(pts[:, 1]))
        else:
            lo, hi, y = -DEFAULT_HALF, DEFAULT_HALF, float(o[1])
        measured[key] = [len(pts), o, side, lo, hi, y]

    links = [(a, b) for a, b in links if a in measured and b in measured]
    smooth(measured, links, counts)
    nodes = []
    for key, (count, o, side, lo, hi, y) in sorted(measured.items()):
        a = o[[0, 2]] + side * lo
        b = o[[0, 2]] + side * hi
        nodes.append((key, count, (float(a[0]), y, float(a[1])), (float(b[0]), y, float(b[1]))))
    widths = [math.dist(a, b) for _, _, a, b in nodes]
    lines = [
        "// Generated by scripts/derive_roads.py: Downtown's road surface per game",
        "// track node (place | extra << 8), edges from where cars drove on it.",
        f"// {len(nodes)} nodes, {len(links)} links, from {len(paths)} race files.",
        "",
        "export type RoadNode = { place: number; extra: number; samples: number;",
        "    ax: number; ay: number; az: number; bx: number; by: number; bz: number };",
        "",
        "export const downtownRoadNodes: RoadNode[] = [",
    ]
    for (place, extra), count, a, b in nodes:
        lines.append(
            f"    {{ place: {place}, extra: {extra}, samples: {count}, ax: {a[0]:.2f}, ay: {a[1]:.2f}, az: {a[2]:.2f},"
            f" bx: {b[0]:.2f}, by: {b[1]:.2f}, bz: {b[2]:.2f} }},")
    lines += ["];", "", "/** Driven links between nodes: [from, to] `place:extra` keys, clean crossings. */",
              "export const downtownRoadLinks: [string, string, number][] = ["]
    for a, b in links:
        lines.append(f"    ['{a[0]}:{a[1]}', '{b[0]}:{b[1]}', {counts[(a, b)]}],")
    lines += ["];", ""]
    OUT.write_text("\n".join(lines), encoding="utf-8", newline="\n")
    print(f"{len(nodes)} nodes ({sum(c < MIN_SAMPLES for _, c, _, _ in nodes)} with default width), "
          f"{len(links)} links; width median {np.median(widths):.1f} m, max {max(widths):.1f} m; wrote {OUT}")


if __name__ == "__main__":
    main()
