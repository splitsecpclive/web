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
REACH = 30.0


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
        if len(offsets) < 40:
            shifts.append(None)
            widths.append(None)
            continue
        offsets.sort()
        low = offsets[int(len(offsets) * 0.1)]
        high = offsets[int(len(offsets) * 0.9)]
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

    shift_x = smooth([s[0] if s else None for s in shifts])
    shift_z = smooth([s[1] if s else None for s in shifts])
    # Widths are the noisiest part of a survey; one point's spread is not the
    # road's width, and a 13 m step between neighbours draws a plate.
    smoothed_width = smooth(widths, window=5)

    moved = 0
    for index, (px, py, pz, width) in enumerate(points):
        sx, sz = shift_x[index] or 0.0, shift_z[index] or 0.0
        if math.hypot(sx, sz) > 0.5:
            moved += 1
        points[index][0] = px + (sx if apply else 0.0)
        points[index][2] = pz + (sz if apply else 0.0)
        if apply and smoothed_width[index] is not None:
            points[index][3] = max(8.0, min(40.0, smoothed_width[index]))

    # Height: the chain steps at every tile; average the steps away.
    heights = [p[1] for p in points]
    if apply:
        for index in range(count):
            window = [heights[(index + step) % count] for step in range(-4, 5)]
            points[index][1] = sum(window) / len(window)

    print(f"{moved} of {count} points would move; "
          f"median shift {statistics.median([math.hypot(s[0], s[1]) for s in shifts if s]):.1f} m")
    if not apply and not heights_only:
        for index in range(0, count, 24):
            shift = shifts[index]
            if shift:
                print(f"  {index:3d}: shift ({shift[0]:5.1f}, {shift[1]:5.1f}) width {widths[index]:.1f}")
        return
    if heights_only:
        # Only the height: the surveyed tiles step by up to 2.9 m, which draws
        # the road as tilted plates. The line and widths are left alone.
        heights = [p[1] for p in points]
        for index in range(count):
            window = [heights[(index + step) % count] for step in range(-4, 5)]
            points[index][1] = sum(window) / len(window)
        print("smoothed the centreline height")
    elif apply:
        heights = [p[1] for p in points]
        for index in range(count):
            window = [heights[(index + step) % count] for step in range(-4, 5)]
            points[index][1] = sum(window) / len(window)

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
