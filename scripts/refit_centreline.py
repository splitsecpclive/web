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
REACH = 60.0


def main() -> None:
    apply = "--apply" in sys.argv
    heights_only = "--heights" in sys.argv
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
    extras = {
        (int(a), int(b))
        for a, b, *_ in re.findall(
            r"\{\s*place:\s*(\d+),\s*extra:\s*(\d+),\s*tx:",
            Path("resources/js/lib/tracks/downtownExtras.ts").read_text(encoding="utf-8"),
        )
    }

    samples: list[tuple[float, float]] = []
    for path in paths:
        race = d.read_race(path)
        resolved = d.derive(model, d.segments_of(race))
        for frames in race.values():
            for t, key, x, y, z in frames:
                if key not in resolved or key in extras:
                    continue
                tx, ty, tz = resolved[key]
                samples.append((x + tx, z + tz))
    print(f"{len(samples)} normal-road car positions from {len(paths)} races")

    count = len(points)
    shifts: list[tuple[float, float] | None] = []
    widths: list[float | None] = []
    for index, (px, py, pz, width) in enumerate(points):
        nxt = points[(index + 1) % count]
        prev = points[index - 1]
        dx, dz = nxt[0] - prev[0], nxt[2] - prev[2]
        length = math.hypot(dx, dz) or 1
        nx, nz = -dz / length, dx / length
        offsets = []
        for sx, sz in samples:
            if (sx - px) ** 2 + (sz - pz) ** 2 > REACH * REACH:
                continue
            offsets.append((sx - px) * nx + (sz - pz) * nz)
        # Each lap passes a point a handful of times, so the threshold has to be
        # low or whole sections (the jump area) never get measured at all.
        if len(offsets) < 4:
            shifts.append(None)
            widths.append(None)
            continue
        offsets.sort()
        # The road has to cover every line that was actually driven: in the
        # jumping section a lap can hug the edge much further out than the rest,
        # so take the extremes. The centreline moves to the midpoint of the two
        # extremes, not to the mean of all samples: the mean follows where the
        # car mostly drove and would sit off-centre when one edge was missed.
        low = offsets[0]
        high = offsets[-1]
        shifts.append(((low + high) / 2 * nx, (low + high) / 2 * nz))
        widths.append(high - low)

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

    # A smooth centre and a smooth edge, not a per-point zigzag: the boundary
    # should swell to the outlier and come back, like a real road.
    shift_x = smooth([s[0] if s else None for s in shifts], window=4)
    shift_z = smooth([s[1] if s else None for s in shifts], window=4)
    # Widths are the noisiest part of a survey. First take the widest value in a
    # small window so a single outlier lap still swells the road, then average
    # over a wide window so the edge is a curve rather than a staircase.
    peaks = [None] * len(widths)
    for index in range(len(widths)):
        window = [
            widths[(index + step) % len(widths)]
            for step in range(-2, 3)
            if widths[(index + step) % len(widths)] is not None
        ]
        if window:
            peaks[index] = max(window)

    smoothed_width = [None] * len(widths)
    for index in range(len(widths)):
        window = [
            peaks[(index + step) % len(widths)]
            for step in range(-6, 7)
            if peaks[(index + step) % len(widths)] is not None
        ]
        if window:
            smoothed_width[index] = sum(window) / len(window)

    moved = 0
    for index, (px, py, pz, width) in enumerate(points):
        sx, sz = shift_x[index] or 0.0, shift_z[index] or 0.0
        if math.hypot(sx, sz) > 0.5:
            moved += 1
        points[index][0] = px + (sx if apply else 0.0)
        points[index][2] = pz + (sz if apply else 0.0)
        if apply and smoothed_width[index] is not None:
            # No upper limit: the road has to reach whatever width was driven.
            points[index][3] = max(8.0, smoothed_width[index])

    # Height is deliberately left alone: the cars are placed with each tile's
    # ty, so the centreline must keep the same chain or they float above it.
    print(f"{moved} of {count} points would move; "
          f"median shift {statistics.median([math.hypot(s[0], s[1]) for s in shifts if s]):.1f} m")
    if not apply and not heights_only:
        for index in range(0, count, 24):
            shift = shifts[index]
            if shift:
                print(f"  {index:3d}: shift ({shift[0]:5.1f}, {shift[1]:5.1f}) width {widths[index]:.1f}")
        return
    if heights_only:
        # Only the height. Note: the centreline's height must stay the tile
        # chain's, or the cars (placed with the tile's ty) float above the road.
        heights = [p[1] for p in points]
        for index in range(count):
            window = [heights[(index + step) % count] for step in range(-4, 5)]
            points[index][1] = sum(window) / len(window)
        print("smoothed the centreline height")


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
