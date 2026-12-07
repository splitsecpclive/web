"""Derive tile offsets and the route-change branch from a decoded race.

Input is the CSV `splitsecpclive replay <file>` prints for a match, plus the
track model the viewer ships. The math:

* a car reports its position relative to the tile it is in;
* world = local + t(tile), and a car is continuous across a tile boundary, so
  every boundary votes on the next tile's offset: t_b = t_a + end(a) - start(b);
* the model's own tiles anchor the chain, the new ones propagate from whichever
  neighbour is resolved, and medians over every visit reject the noise;
* a respawn is a jump the car did not drive. Boundaries that would move the car
  more than a few car lengths are dropped, and the chain is solved again, so a
  fall does not drag a tile's offset with it.

It writes `downtownExtras.ts` (tiles the model never surveyed) and `branch.ts`
(the route-change section, in the order the cars drove it, with elevation).

    python scripts/derive_tiles.py <race.csv> [model.ts]

Needs a race that used the route change and, if the branch is wanted, one that
drove it without respawning: a clean pass is what makes the branch points exact.
"""
from __future__ import annotations

import collections
import csv
import math
import re
import statistics
import sys
from pathlib import Path

MAX_JUMP = 45.0  # metres between two car updates about a quarter second apart
MODEL = Path("resources/js/lib/tracks/downtown.ts")
EXTRAS = Path("resources/js/lib/tracks/downtownExtras.ts")
BRANCH = Path("resources/js/lib/tracks/branch.ts")

BRANCH_ORDER = (
    [(39, 0)]
    + [(place, 0) for place in range(231, 240)]
    + [(place, 1) for place in range(22, 29)]
    + [(place, 0) for place in range(93, 99)]
    + [(place, 0) for place in range(89, 93)]
    + [(place, 0) for place in range(217, 227)]
    + [(place, 0) for place in range(205, 209)]
    + [(place, 0) for place in range(201, 205)]
    + [(place, 0) for place in range(154, 160)]
    + [(place, 0) for place in range(161, 164)]
    + [(211, 0)]
    + [(place, 0) for place in range(212, 217)]
    + [(19, 0), (106, 0)]
)


def read_model(path: Path) -> dict[tuple[int, int], tuple[float, float, float]]:
    text = path.read_text(encoding="utf-8")
    return {
        (int(a), int(b)): (float(tx), float(ty), float(tz))
        for a, b, tx, tz, ty in re.findall(
            r"\{\s*place:\s*(\d+),\s*extra:\s*(\d+),\s*tx:\s*(-?[\d.]+),\s*tz:\s*(-?[\d.]+),\s*ty:\s*(-?[\d.]+)\s*\}",
            text,
        )
    }


def read_race(path: Path):
    cars: dict[str, list[tuple[int, tuple[int, int], float, float, float]]] = collections.defaultdict(list)
    with path.open(newline="") as handle:
        for row in csv.DictReader(handle):
            key = (int(row["place"]), int(row["extra"]))
            # 255 is the game's "no tile yet" state, not a place.
            if key[0] == 255:
                continue
            cars[row["sender"]].append(
                (int(row["time_ms"]), key, float(row["x"]), float(row["y"]), float(row["z"]))
            )
    return cars


def segments_of(cars):
    """Consecutive runs of one tile, per car."""
    segments: dict[str, list[tuple[tuple[int, int], list[tuple[int, float, float, float]]]]] = {}
    for sender, frames in cars.items():
        frames.sort()
        runs = []
        current = None
        for time, key, x, y, z in frames:
            if current is None or current[0] != key:
                current = (key, [])
                runs.append(current)
            current[1].append((time, x, y, z))
        segments[sender] = runs
    return segments


def derive(model, segments):
    transitions = []
    for sender, runs in segments.items():
        for a, b in zip(runs, runs[1:]):
            (key_a, points_a), (key_b, points_b) = a, b
            if not points_a or not points_b or points_b[0][0] - points_a[-1][0] > 5000:
                continue
            end, start = points_a[-1], points_b[0]
            transitions.append(
                {
                    "a": key_a,
                    "b": key_b,
                    "delta": (end[1] - start[1], end[2] - start[2], end[3] - start[3]),
                    "landing": (start[1], start[2], start[3]),
                    "used": True,
                }
            )

    def solve():
        resolved = dict(model)
        for _ in range(50):
            votes = collections.defaultdict(list)
            for t in transitions:
                if not t["used"]:
                    continue
                a, b, (dx, dy, dz) = t["a"], t["b"], t["delta"]
                if a in resolved and b not in resolved:
                    tx, ty, tz = resolved[a]
                    votes[b].append((tx + dx, ty + dy, tz + dz))
                elif b in resolved and a not in resolved:
                    tx, ty, tz = resolved[b]
                    votes[a].append((tx - dx, ty - dy, tz - dz))
            if not votes:
                break
            for key, values in votes.items():
                if key not in resolved:
                    resolved[key] = tuple(
                        statistics.median(v[i] for v in values) for i in range(3)
                    )
        return resolved

    resolved = solve()
    for _ in range(6):
        dropped = 0
        for t in transitions:
            if not t["used"] or t["a"] not in resolved or t["b"] not in resolved:
                continue
            ax, _, az = resolved[t["a"]]
            bx, _, bz = resolved[t["b"]]
            dx, _, dz = t["delta"]
            if math.hypot(ax + dx - bx, az + dz - bz) > MAX_JUMP:
                t["used"] = False
                dropped += 1
        if not dropped:
            break
        resolved = solve()
        print(f"dropped {dropped} respawn boundaries")
    return resolved


def write_extras(model, resolved, path: Path):
    rows = sorted(
        (key, value) for key, value in resolved.items() if key not in model
    )
    lines = [
        "// Downtown Central tiles the shipped model never surveyed: the route change",
        "// opened these sections, and the jump after it respawned cars in the middle",
        "// of them. Derived by chaining tile-local positions across every boundary,",
        "// anchored on the known tiles and dropping the respawn jumps.",
        "//",
        "// Generated by scripts/derive_tiles.py; do not edit by hand.",
        "export interface ExtraTile {",
        "    place: number;",
        "    extra: number;",
        "    tx: number;",
        "    ty: number;",
        "    tz: number;",
        "}",
        "",
        "export const downtownExtras: ExtraTile[] = [",
    ]
    for (place, extra), (tx, ty, tz) in rows:
        lines.append(
            f"    {{ place: {place}, extra: {extra}, tx: {tx:.2f}, ty: {ty:.2f}, tz: {tz:.2f} }},"
        )
    lines += ["];", ""]
    path.write_text("\n".join(lines), encoding="utf-8", newline="\n")
    print(f"{len(rows)} extra tiles -> {path}")


def write_branch(segments, resolved, path: Path):
    samples: dict[tuple[int, int], list[tuple[float, float, float]]] = collections.defaultdict(list)
    for runs in segments.values():
        for key, points in runs:
            if key not in resolved or not points:
                continue
            tx, ty, tz = resolved[key]
            middle = points[len(points) // 2]
            samples[key].append((middle[1] + tx, middle[2] + ty, middle[3] + tz))

    points = []
    for key in BRANCH_ORDER:
        if key not in resolved:
            continue
        values = samples.get(key) or [resolved[key]]
        points.append(
            (
                statistics.median(v[0] for v in values),
                statistics.median(v[1] for v in values),
                statistics.median(v[2] for v in values),
                key[0],
                key[1],
            )
        )

    length = sum(math.hypot(b[0] - a[0], b[2] - a[2]) for a, b in zip(points, points[1:]))
    ys = [p[1] for p in points]
    lines = [
        "// The route-change branch, rebuilt from a race. The tile order is the one the",
        "// cars drove through it; each point is the median position a car held inside",
        "// that tile, so the path carries its elevation. The jump right after the branch",
        "// opens respawns cars (tiles 32-38 are respawn spots), and respawn jumps are",
        "// left out of the medians.",
        "//",
        "// Generated by scripts/derive_tiles.py; do not edit by hand.",
        "export interface BranchPoint {",
        "    x: number;",
        "    y: number;",
        "    z: number;",
        "    place: number;",
        "    extra: number;",
        "}",
        "",
        "export const branchPath: BranchPoint[] = [",
    ]
    for x, y, z, place, extra in points:
        lines.append(f"    {{ x: {x:.1f}, y: {y:.1f}, z: {z:.1f}, place: {place}, extra: {extra} }},")
    lines += ["];", ""]
    path.write_text("\n".join(lines), encoding="utf-8", newline="\n")
    print(f"{len(points)} branch points, {length:.0f} m, y {min(ys):.1f}..{max(ys):.1f} -> {path}")


def main() -> None:
    race = Path(sys.argv[1])
    model_path = Path(sys.argv[2]) if len(sys.argv) > 2 else MODEL
    model = read_model(model_path)
    cars = read_race(race)
    segments = segments_of(cars)
    resolved = derive(model, segments)
    write_extras(model, resolved, EXTRAS)
    write_branch(segments, resolved, BRANCH)


if __name__ == "__main__":
    main()
