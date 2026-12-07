"""Re-fit the surveyed centreline and widths from the clean replay laps.

The model's line was one survey from match 87. Every clean match since drives
the same road slightly differently, and pooling them shows whether the surveyed
line sits to one side. For each centreline point the driven lines within reach
give a corridor: recentre on its middle, take its spread as the width, and
smooth the per-tile height steps.

    python scripts/refit_centreline.py <race.csv>... [--apply]

Without --apply it only reports what it would change.
"""
import math
import re
import statistics
import sys
from pathlib import Path

sys.path.insert(0, "scripts")
import derive_tiles as d

MODEL = Path("resources/js/lib/tracks/downtown.ts")
# A sample belongs to the road section it is actually driving on. The main line
# passes close to itself at the hairpin, and the route-change branch crosses it,
# so a generous radius counts another road's cars as this road's width.
REACH = 30.0
# A car that has just respawned is placed at a checkpoint, not driving a line;
# its positions for a moment afterwards must not reach the survey.
CRASH_GRACE_MS = 3_000


def main() -> None:
    apply = "--apply" in sys.argv
    paths = [Path(a) for a in sys.argv[1:] if not a.startswith("--")]
    model = d.read_model(MODEL)
    text = MODEL.read_text(encoding="utf-8")
    body = re.search(r"centerline:\s*\[(.*?)\n\s*\]", text, re.S).group(1)
    points = [
        [float(a), float(b), float(c), float(w)]
        for a, b, c, w in re.findall(
            r"\{\s*x: (-?[\d.]+),\s*y: (-?[\d.]+),\s*z: (-?[\d.]+),\s*width: (-?[\d.]+)", body
        )
    ]
    extra_tiles = {
        (int(a), int(b)): (float(tx), float(ty), float(tz))
        for a, b, tx, ty, tz in re.findall(
            r"\{\s*place:\s*(\d+),\s*extra:\s*(\d+),\s*tx:\s*(-?[\d.]+),\s*ty:\s*(-?[\d.]+),\s*tz:\s*(-?[\d.]+)",
            Path("resources/js/lib/tracks/downtownExtras.ts").read_text(encoding="utf-8"),
        )
    }
    extras = set(extra_tiles)
    # The tiles as derive_tiles.py solved them: the table and its extras.
    resolved = {**model, **extra_tiles}

    samples: list[tuple[float, float, float]] = []
    skipped = 0
    for race in d.drop_repeats([d.read_race(path) for path in paths]):
        for frames in race.values():
            frames.sort(key=lambda frame: frame[0])
            previous = None
            quiet_until = -1
            for t, key, x, y, z, *_ in frames:
                if key not in resolved:
                    previous = None
                    continue
                tx, ty, tz = resolved[key]
                world = (x + tx, y + ty, z + tz)
                if previous is not None:
                    # A jump between two updates is a respawn. Whatever happens
                    # in the seconds after it is not a driven line, so it must
                    # not widen the road. The threshold scales with the gap:
                    # a car covers more ground when updates are sparse.
                    gap = t - previous[0]
                    if 0 < gap <= 5_000 and math.hypot(
                        world[0] - previous[1][0], world[2] - previous[1][2]
                    ) > d.MAX_JUMP * gap / 250.0:
                        quiet_until = t + CRASH_GRACE_MS
                previous = (t, world)
                if t < quiet_until:
                    skipped += 1
                    continue
                if key in extras:
                    continue
                samples.append((world[0], world[2], world[1]))
    print(f"{len(samples)} normal-road car positions from {len(paths)} races ({skipped} after respawns)")

    count = len(points)

    def nearest_segment(sx, sz):
        best = 0
        best_distance = math.inf
        for index in range(count):
            a = points[index]
            b = points[(index + 1) % count]
            dx = b[0] - a[0]
            dz = b[2] - a[2]
            length2 = dx * dx + dz * dz
            part = 0.0
            if length2 > 0:
                part = ((sx - a[0]) * dx + (sz - a[2]) * dz) / length2
                part = max(0.0, min(1.0, part))
            distance = math.hypot(sx - (a[0] + dx * part), sz - (a[2] + dz * part))
            if distance < best_distance:
                best_distance = distance
                best = index
        return best, best_distance

    # Assign every sample to the segment it is actually driving on. The main
    # road passes close to itself at the hairpin and the route-change branch
    # crosses it, so a radius around a point counts another road's cars and the
    # width balloons into a plate that covers both.
    buckets: list[list[tuple[float, float, float]]] = [[] for _ in range(count)]
    for sx, sz, sy in samples:
        index, distance = nearest_segment(sx, sz)
        if distance <= REACH:
            buckets[index].append((sx, sz, sy))

    shifts: list[tuple[float, float] | None] = []
    widths: list[float | None] = []
    heights: list[float | None] = []
    for index, (px, py, pz, width) in enumerate(points):
        nxt = points[(index + 1) % count]
        prev = points[index - 1]
        dx, dz = nxt[0] - prev[0], nxt[2] - prev[2]
        length = math.hypot(dx, dz) or 1
        nx, nz = -dz / length, dx / length
        offsets = []
        heights_in = []
        for step in (-1, 0, 1):
            for sx, sz, sy in buckets[(index + step) % count]:
                # Only the cross-section at this point: a sample further along
                # the road is on a different part of the bend, and adding its
                # offset makes a curve look metres wider than it is.
                if abs((sx - px) * (dx / length) + (sz - pz) * (dz / length)) > 10.0:
                    continue
                across = (sx - px) * nx + (sz - pz) * nz
                if abs(across) <= REACH:
                    offsets.append(across)
                    heights_in.append(sy)
        # Each lap passes a point a handful of times, so the threshold has to be
        # low or whole sections (the jump area) never get measured at all.
        if len(offsets) < 4:
            shifts.append(None)
            widths.append(None)
            heights.append(None)
            continue
        offsets.sort()
        # The road has to cover every line that was actually driven on this
        # road: take the extremes and put the centre at their midpoint, not at
        # the mean, which follows where most cars drove.
        low = offsets[0]
        high = offsets[-1]
        shifts.append(((low + high) / 2 * nx, (low + high) / 2 * nz))
        widths.append(high - low)
        # The road is the surface the cars drove on, so its height comes from
        # them, not from the tile origin: inside one tile a ramp can fall several
        # metres, and a flat ribbon at the tile's height hangs above the car.
        # Cars on a road underneath (a bridge) form a separate cluster and are
        # not mistaken for this road's surface.
        values = sorted(heights_in)
        if len(values) < 4:
            heights.append(None)
            continue
        clusters = [[values[0]]]
        for value in values[1:]:
            if value - clusters[-1][-1] > 5.0:
                clusters.append([value])
            else:
                clusters[-1].append(value)
        best = min(clusters, key=lambda cluster: abs(statistics.median(cluster) - py))
        heights.append(statistics.median(best))

    # Smooth the corrections so one odd point cannot kink the road.
    def smooth(values, window=3):
        out = list(values)
        for index in range(len(values)):
            if values[index] is None:
                continue
            known = [
                values[(index + step) % len(values)]
                for step in range(-window, window + 1)
                if values[(index + step) % len(values)] is not None
            ]
            out[index] = sum(known) / len(known)
        return out

    shift_x = smooth([s[0] if s else None for s in shifts])
    shift_z = smooth([s[1] if s else None for s in shifts])
    # Widths are the noisiest part of a survey; one point's spread is not the
    # road's width, and a 13 m step between neighbours draws a plate.
    smoothed_width = smooth(widths, window=3)
    # The height is a real ramp, not noise: smooth it barely, or the road lifts
    # off the slope the cars drove.
    smoothed_height = smooth(heights, window=1)

    moved = 0
    for index, (px, py, pz, width) in enumerate(points):
        sx, sz = shift_x[index] or 0.0, shift_z[index] or 0.0
        if math.hypot(sx, sz) > 0.5:
            moved += 1
        points[index][0] = px + (sx if apply else 0.0)
        points[index][2] = pz + (sz if apply else 0.0)
        if apply and smoothed_width[index] is not None:
            points[index][3] = max(8.0, smoothed_width[index])
        if apply and smoothed_height[index] is not None:
            points[index][1] = smoothed_height[index]

    # Coverage is a hard rule: every driven sample that belongs to a point must
    # sit inside the ribbon the viewer draws (width / 2 + 2 m). Smoothing the
    # centre and width can pull the edge back in by a metre or two, so after the
    # centre has moved, each point is widened to reach its furthest sample.
    if apply:
        for index in range(count):
            px, _, pz, _ = points[index]
            nxt = points[(index + 1) % count]
            prev = points[index - 1]
            dx, dz = nxt[0] - prev[0], nxt[2] - prev[2]
            length = math.hypot(dx, dz) or 1
            nx, nz = -dz / length, dx / length
            tx, tz = dx / length, dz / length
            reach = 0.0
            for step in (-1, 0, 1):
                for sx, sz, _ in buckets[(index + step) % count]:
                    if abs((sx - px) * tx + (sz - pz) * tz) > 10.0:
                        continue
                    reach = max(reach, abs((sx - px) * nx + (sz - pz) * nz))
            points[index][3] = max(points[index][3], 2 * (reach + 0.5 - 2.0))

    print(f"{moved} of {count} points would move; "
          f"median shift {statistics.median([math.hypot(s[0], s[1]) for s in shifts if s]):.1f} m")
    if not apply:
        for index in range(0, count, 24):
            shift = shifts[index]
            if shift:
                print(f"  {index:3d}: shift ({shift[0]:5.1f}, {shift[1]:5.1f}) width {widths[index]:.1f}")
        return

    lines = []
    for x, y, z, width in points:
        lines.append(f"        {{ x: {x:.2f}, y: {y:.2f}, z: {z:.2f}, width: {width:.1f} }},")
    new_body = "\n".join(lines)
    text = re.sub(
        r"(centerline:\s*\[)[^\]]*(\])",
        lambda match: match.group(1) + "\n" + new_body + "\n    " + match.group(2),
        text,
        count=1,
        flags=re.S,
    )
    MODEL.write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {MODEL}")


if __name__ == "__main__":
    main()
