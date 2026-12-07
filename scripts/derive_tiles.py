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
BRANCH = Path('resources/js/lib/tracks/branch.ts')
BRANCH_WIDTHS = Path('resources/js/lib/tracks/branchWidth.ts')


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
                    "used": True,
                }
            )
    all_keys = {t["a"] for t in transitions} | {t["b"] for t in transitions}
    new_keys = sorted(all_keys - set(model))

    def solve(iterations=300):
        resolved = dict(model)
        # Seed the new tiles from whichever neighbour is already known.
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
        # Then refine every new tile against all of its boundaries at once, so one
        # noisy crossing cannot drag a tile away from its neighbours. The model's
        # tiles stay pinned.
        for _ in range(iterations):
            change = 0.0
            for key in new_keys:
                if key not in resolved:
                    continue
                values = []
                for t in transitions:
                    if not t["used"]:
                        continue
                    dx, dy, dz = t["delta"]
                    if t["a"] == key and t["b"] in resolved:
                        bx, by, bz = resolved[t["b"]]
                        values.append((bx - dx, by - dy, bz - dz))
                    elif t["b"] == key and t["a"] in resolved:
                        ax, ay, az = resolved[t["a"]]
                        values.append((ax + dx, ay + dy, az + dz))
                if not values:
                    continue
                mean = tuple(sum(v[i] for v in values) / len(values) for i in range(3))
                old = resolved[key]
                resolved[key] = mean
                change = max(change, math.hypot(mean[0] - old[0], mean[2] - old[2]))
            if change < 0.01:
                break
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


def clean_branch_passes(cars, resolved, surveyed):
    """Clean driven windows from tile 39 through 231 to 106, split by side.

    The switch drops a tower to the right of the old road and the route crosses
    it on jumps; the two reference runs take the left and the right of it, which
    is the same left/right pair the main track's width was surveyed from.
    """
    left = right = None
    for frames in cars.values():
        frames.sort()
        for start, frame in enumerate(frames):
            if frame[1] != (39, 0):
                continue
            middle = start
            while middle < len(frames) and frames[middle][1] != (231, 0):
                middle += 1
            if middle == len(frames) or frames[middle][0] - frames[start][0] > 30_000:
                continue
            end = middle
            while end < len(frames) and frames[end][1] != (106, 0):
                end += 1
            if end == len(frames) or frames[end][0] - frames[middle][0] > 120_000:
                continue
            # Past the rejoin the switch keeps the route on `extra 1` tiles that
            # sit elsewhere on the map; the branch runs over them until the
            # route returns to a surveyed extra-0 tile (place 82 in match 93).
            for index in range(end + 1, len(frames)):
                if frames[index - 1][1][1] == 1 and frames[index][1][1] == 0 and frames[index][1] in surveyed:
                    end = index - 1
                    break
            world = []
            previous = None
            clean = True
            for time, key, x, y, z in frames[start : end + 1]:
                if key not in resolved:
                    clean = False
                    break
                tx, ty, tz = resolved[key]
                point = (x + tx, y + ty, z + tz, key)
                if previous is not None and math.hypot(point[0] - previous[0], point[2] - previous[2]) > MAX_JUMP:
                    clean = False
                    break
                world.append(point)
                previous = point
            if not clean:
                continue
            places = {point[3][0] for point in world}
            if 32 in places:
                if left is None or len(world) > len(left):
                    left = world
            elif 22 in places:
                if right is None or len(world) > len(right):
                    right = world
    return left, right


def read_centreline(path: Path) -> list[tuple[float, float, float]]:
    body = re.search(
        r"centerline:\s*\[(.*?)\n\s*\]", path.read_text(encoding="utf-8"), re.S
    ).group(1)
    return [
        (float(a), float(b), float(c))
        for a, b, c in re.findall(
            r"\{\s*x: (-?[\d.]+),\s*y: (-?[\d.]+),\s*z: (-?[\d.]+),", body
        )
    ]


def blend_into_road(points, road, head=8, tail=18):
    """Pull the ribbon's ends onto the road centreline.

    The branch's reference lines are lane positions, so at the leave and the
    rejoin the centreline sits about a lane away from the road it joins. The
    ribbon should meet the road, not run beside it; only the drawing is moved.
    """
    if not road or len(points) < head + tail:
        return points

    def nearest(x, z):
        return min(road, key=lambda other: (other[0] - x) ** 2 + (other[2] - z) ** 2)

    out = [list(point) for point in points]
    for index in range(head):
        weight = (head - index) / head
        x, y, z, key, *rest = out[index]
        rx, ry, rz = nearest(x, z)
        out[index] = [x * (1 - weight) + rx * weight, y, z * (1 - weight) + rz * weight, key, *rest]
    for step in range(tail):
        index = -1 - step
        weight = (step + 1) / tail
        x, y, z, key, *rest = out[index]
        rx, ry, rz = nearest(x, z)
        out[index] = [x * (1 - weight) + rx * weight, y, z * (1 - weight) + rz * weight, key, *rest]
    return [tuple(point) for point in out]


def write_branch(races, resolved, path: Path, widths_path: Path, centreline, model) -> bool:
    surveyed = set(model)
    pairs = []
    for cars in races:
        left, right = clean_branch_passes(cars, resolved, surveyed)
        if right is not None:
            pairs.append((left, right))
    if not pairs:
        print("no clean branch pass in any race")
        return False
    # The longest pair draws the ribbon; every pair widens it.
    left, right = max(pairs, key=lambda pair: len(pair[1]))

    # The centreline sits between the two lines. Pair each point with the closest
    # point on the *segments* of the other lap, not with the closest of its
    # samples: the samples are metres apart, so on a steep ramp the nearest
    # sample can be metres up the slope and averaging its height floats the road
    # above the car driving under it.
    def foot_on(point, path):
        best = None
        best_distance = math.inf
        for a, b in zip(path, path[1:]):
            dx = b[0] - a[0]
            dz = b[2] - a[2]
            length2 = dx * dx + dz * dz
            part = 0.0
            if length2 > 0:
                part = ((point[0] - a[0]) * dx + (point[2] - a[2]) * dz) / length2
                part = max(0.0, min(1.0, part))
            x = a[0] + dx * part
            z = a[2] + dz * part
            distance = math.hypot(x - point[0], z - point[2])
            if distance < best_distance:
                best_distance = distance
                best = (x, a[1] + (b[1] - a[1]) * part, z)
        return best, best_distance

    # Each point carries the height of both edges, not just the middle: the
    # branch is banked, and a flat ribbon cannot touch both driven lines.
    centre = []
    if left is not None and right is not None:
        for index, point in enumerate(right):
            other, distance = foot_on(point, left)
            before = right[max(0, index - 1)]
            after = right[min(len(right) - 1, index + 1)]
            tx = after[0] - before[0]
            tz = after[2] - before[2]
            # Positive means the other run lies on the +normal side.
            side = (other[0] - point[0]) * -tz + (other[2] - point[2]) * tx
            if side >= 0:
                plus, minus = other, point
            else:
                plus, minus = point, other
            centre.append(
                (
                    (point[0] + other[0]) / 2,
                    (plus[1] + minus[1]) / 2,
                    (point[2] + other[2]) / 2,
                    point[3],
                    max(4.5, distance / 2 + 1.5),
                    plus[1] - minus[1],
                )
            )
    else:
        for point in right:
            centre.append((point[0], point[1], point[2], point[3], 10.0, 0.0))

    # Smooth the centre so nearest-point matching cannot zigzag it, but only
    # lightly in height: on a ramp a wide average lifts the road off the surface
    # the wheels actually drove on. The bank follows the same rule.
    smoothed = []
    for index in range(len(centre)):
        wide = centre[max(0, index - 3) : index + 4]
        narrow = centre[max(0, index - 1) : index + 2]
        banks = [point[5] for point in narrow]
        smoothed.append(
            (
                sum(p[0] for p in wide) / len(wide),
                sum(p[1] for p in narrow) / len(narrow),
                sum(p[2] for p in wide) / len(wide),
                centre[index][3],
                max(point[4] for point in narrow),
                sum(banks) / len(banks),
            )
        )

    points = []
    previous = None
    for index, point in enumerate(smoothed):
        if previous is None or math.hypot(point[0] - previous[0], point[2] - previous[2]) >= 2.5:
            points.append(point)
            previous = point
    if points[-1] != smoothed[-1]:
        points.append(smoothed[-1])
    points = blend_into_road(points, centreline)

    # Then put the surface on the lines that were actually driven: for every
    # point take the driven heights on each side of the centreline, so the
    # ribbon is banked through the real lines rather than through an average
    # that can hover a metre above one of them. Every clean branch lap of every
    # race contributes, which is what makes the two edges trustworthy.
    drive = [
        (point[0], point[1], point[2])
        for pair in pairs
        for line in pair
        if line
        for point in line
    ]
    for index, point in enumerate(points):
        x, y, z, key, half, bank = point
        before = points[max(0, index - 1)]
        after = points[min(len(points) - 1, index + 1)]
        tx = after[0] - before[0]
        tz = after[2] - before[2]
        length = math.hypot(tx, tz) or 1
        nx, nz = -tz / length, tx / length
        left = []
        right = []
        reach = half + 6.0
        for sx, sy, sz in drive:
            if (sx - x) ** 2 + (sz - z) ** 2 > reach * reach:
                continue
            along = ((sx - x) * tx + (sz - z) * tz) / length
            if abs(along) > 5.0:
                # Far enough along the ribbon that the ramp has moved; its
                # height there is not this cross-section's height.
                continue
            offset = (sx - x) * nx + (sz - z) * nz
            if abs(offset) > reach:
                continue
            (left if offset > 0 else right).append(sy)
        if len(left) < 3 or len(right) < 3:
            continue
        left_y = statistics.median(left)
        right_y = statistics.median(right)
        points[index] = (x, (left_y + right_y) / 2, z, key, half, left_y - right_y)

    # Stop where the branch comes back onto the main road. Everything after
    # that is the main ribbon's surface; drawing the branch over it duplicates
    # the mesh and z-fights.
    # Every driven branch point has to be inside the ribbon. The coverage uses
    # every clean branch-tile position from every race, not only the pair that
    # set the centreline: a clean lap that took a wider line through the U-bend
    # has to widen the road too. Positions on the main road are left out, since
    # the branch shares its first and last tiles with it.
    branch_keys = {(point[3][0], point[3][1]) for point in points}
    main_xz = [(c[0], c[2]) for c in centreline]
    wide = []
    for cars_of_race in races:
        for frames in cars_of_race.values():
            frames = sorted(frames)
            previous = None
            quiet_until = -1
            for t, key, x, y, z in frames:
                if key not in resolved:
                    previous = None
                    continue
                tx, ty, tz = resolved[key]
                world = (x + tx, y + ty, z + tz)
                if previous is not None:
                    gap = t - previous[0]
                    if 0 < gap <= 5_000 and math.hypot(world[0] - previous[1][0], world[2] - previous[1][2]) > MAX_JUMP * gap / 250.0:
                        quiet_until = t + 3_000
                previous = (t, world)
                if t < quiet_until or (key[0], key[1]) not in branch_keys:
                    continue
                if min(math.hypot(world[0] - mx, world[2] - mz) for mx, mz in main_xz) <= 12.0:
                    continue
                wide.append(world)
    cover = [0.0] * len(points)
    for sx, sy, sz in wide:
        nearest, distance = min(
            (
                (index, math.hypot(sx - point[0], sz - point[2]))
                for index, point in enumerate(points)
            ),
            key=lambda item: item[1],
        )
        if distance <= 60.0:
            cover[nearest] = max(cover[nearest], distance)
    for index, point in enumerate(points):
        x, y, z, key, half, bank = point
        points[index] = (x, y, z, key, max(half, min(60.0, cover[index] + 3.5)), bank)

    # The per-tile width is the width of the ribbon that is drawn, so the
    # coverage test and the mesh agree.
    by_place: dict[tuple[int, int], list[float]] = collections.defaultdict(list)
    for point in points:
        by_place[point[3]].append(point[4] * 2)

    length = sum(math.hypot(b[0] - a[0], b[2] - a[2]) for a, b in zip(points, points[1:]))
    ys = [p[1] for p in points]
    lines = [
        "// The route-change branch, rebuilt from every clean left and right run in",
        "// the recorded matches. The switch drops a tower to the right of the old",
        "// road: the route runs its top as a straight, crosses it on jumps over the",
        "// buildings beside the old road and over its bend, then rejoins after a",
        "// U-bend and a left turn. Each point carries the height of both edges, so",
        "// the ribbon can follow the bank instead of floating over one driven line.",
        "// The jumps are why the elevation swings and why a bad landing respawns a",
        "// car (tiles 32-38 are respots).",
        "//",
        "// Generated by scripts/derive_tiles.py; do not edit by hand.",
        "export interface BranchPoint {",
        "    x: number;",
        "    y: number;",
        "    z: number;",
        "    place: number;",
        "    extra: number;",
        "    /** Half width of the ribbon at this point, in metres. */",
        "    half: number;",
        "    /** Height difference between the two edges: +normal edge minus -normal. */",
        "    bank: number;",
        "}",
        "",
        "export const branchPath: BranchPoint[] = [",
    ]
    for x, y, z, key, half, bank in points:
        lines.append(
            f"    {{ x: {x:.1f}, y: {y:.1f}, z: {z:.1f}, place: {key[0]}, extra: {key[1]}, "
            f"half: {half:.1f}, bank: {bank:.1f} }},"
        )
    lines += ["];", ""]
    path.write_text("\n".join(lines), encoding="utf-8", newline="\n")
    print(f"{len(points)} branch points, {length:.0f} m, y {min(ys):.1f}..{max(ys):.1f} -> {path}")

    width_lines = [
        "// Measured spread of the left and right runs on the route-change branch,",
        "// per tile key, in metres: the distance between the two surveyed lines, so",
        "// the viewer can draw the whole road. Generated by scripts/derive_tiles.py.",
        "export const branchWidths: Record<string, number> = {",
    ]
    for key in sorted(by_place):
        # Widest separation seen in that tile: every cleanly driven line is road,
        # and the branch's two reference runs differ by up to 20 m.
        width = max(by_place[key])
        width_lines.append(f"    '{key[0]}:{key[1]}': {max(6.0, min(45.0, width)):.1f},")
    width_lines += ["};", ""]
    widths_path.write_text("\n".join(width_lines), encoding="utf-8", newline="\n")
    print(f"{len(by_place)} branch widths -> {widths_path}")
    return True


def main() -> None:
    # Every race given shares one solve, so their tile offsets agree; chaining
    # each race on its own would leave them a few metres apart.
    races = [read_race(Path(path)) for path in sys.argv[1:]]
    if not races:
        raise SystemExit("usage: derive_tiles.py <race.csv> [more.csv ...]")
    segments = {}
    for index, cars in enumerate(races):
        for sender, runs in segments_of(cars).items():
            segments[(index, sender)] = runs
    model = read_model(MODEL)
    resolved = derive(model, segments)
    write_extras(model, resolved, EXTRAS)
    write_branch(races, resolved, BRANCH, BRANCH_WIDTHS, read_centreline(MODEL), model)


if __name__ == "__main__":
    main()
