"""Solve every tile origin of a track at once from recorded car updates.

A car update gives a position relative to a tile (the game's track node,
`place | extra << 8`): world = local + T[tile]. Two consecutive updates of
one car that cross from tile a to tile b are a measurement of T[b] - T[a]:

    T[b] - T[a] = p_a - p_b + k * (v_a + v_b) / 2 * dt

where p is the local position, v the velocity the update carries and dt the
difference of the sender's millisecond clocks. The motion term matters: the
updates are about a quarter second apart, so a car at speed moves 5-10 m
between them. Chaining tiles with p_a - p_b alone (the survey did) loses that
on every crossing and shrinks the whole track by about a quarter.

k calibrates the velocity, which travels as 10-bit floats with a 5-bit
mantissa: it is measured from consecutive updates inside one tile, where
p_b - p_a = k * (v_a + v_b) / 2 * dt holds directly (about 1.01).

Every crossing of every car in every race is pooled: each ordered tile pair
gets the median of its measurements, pairs seen fewer than MIN_PAIR times or
with a spread over MAX_SPREAD are dropped (a respawn is a one-off jump between
two tiles, not a crossing), and one weighted least-squares solve places every
tile, so a lap's errors do not pile up along a chain. A respawn to a fixed
point can still repeat consistently (the branch's jump drops cars back onto
the same tile), so pairs that miss the solution by more than MAX_RESIDUAL are
dropped and the solve repeated: the loops around them outvote them. Only differences are
measured, so the frame's origin is free: one tile is pinned.

Checked once, privately, against the game's own node positions (Downtown, 70
races): every origin within 4.9 m of the game's (3 m median) after a
translation, heights within 0.2 m, no scale or rotation; each pair's median
within about 0.1 m.
"""
from __future__ import annotations

import collections
import math
import statistics

import numpy as np

MIN_PAIR = 3
MAX_SPREAD = 1.0  # metres, median distance of one pair's measurements from their median
MAX_CLOCK_GAP = 1.0  # seconds between two updates of one car
MAX_RESIDUAL = 2.0  # metres a kept pair may miss the solved origins by


def motion_frames(cars):
    """Per car, the updates that carry a clock and a velocity, once each, in order."""
    out = []
    for frames in cars.values():
        seen = set()
        clean = []
        for frame in sorted(frames, key=lambda frame: frame[0]):
            time, key, x, y, z, clock, velocity = frame[:7]
            if clock is None or key == (255, 255) or abs(y) > 20:
                continue
            if clock in seen or not all(math.isfinite(v) for v in velocity):
                continue
            seen.add(clock)
            clean.append((time, key, (x, y, z), clock, velocity))
        out.append(clean)
    return out


def steps(frames):
    """Consecutive pairs of one car's updates with their clock difference in seconds."""
    for a, b in zip(frames, frames[1:]):
        dt = ((b[3] - a[3]) & 0x7FFF) / 1000
        if 0 < dt < MAX_CLOCK_GAP and abs((b[0] - a[0]) / 1000 - dt) < 1.0:
            yield a, b, dt


def calibrate(cars_by_race) -> float:
    """The velocity's scale, from updates that stay in one tile."""
    moved = []
    for cars in cars_by_race:
        for frames in motion_frames(cars):
            for a, b, dt in steps(frames):
                if a[1] != b[1]:
                    continue
                drive = [(a[4][i] + b[4][i]) / 2 * dt for i in range(3)]
                step = [b[2][i] - a[2][i] for i in range(3)]
                if math.hypot(*drive) < 2 or math.dist(step, drive) > 2:
                    continue
                moved.append((step, drive))
    if len(moved) < 100:
        raise SystemExit(f"only {len(moved)} usable updates to calibrate the velocity: need clock and velocity columns")
    top = sum(s[i] * d[i] for s, d in moved for i in range(3))
    bottom = sum(d[i] * d[i] for _, d in moved for i in range(3))
    return top / bottom


def crossings(cars_by_race, k: float):
    """Every tile-to-tile crossing as (a, b, measured T[b] - T[a])."""
    out = []
    for cars in cars_by_race:
        for frames in motion_frames(cars):
            for a, b, dt in steps(frames):
                if a[1] == b[1]:
                    continue
                gap = tuple(a[2][i] - b[2][i] + k * (a[4][i] + b[4][i]) / 2 * dt for i in range(3))
                out.append((a[1], b[1], gap))
    return out


def solve(cars_by_race, anchor, anchor_value=(0.0, 0.0, 0.0)):
    """{tile: (tx, ty, tz)}, the scale k and a report, from all races at once."""
    k = calibrate(cars_by_race)
    measured = collections.defaultdict(list)
    for a, b, gap in crossings(cars_by_race, k):
        if a > b:
            a, b, gap = b, a, tuple(-g for g in gap)
        measured[(a, b)].append(gap)
    pairs = []
    for (a, b), gaps in measured.items():
        centre = tuple(statistics.median(g[i] for g in gaps) for i in range(3))
        spread = statistics.median(math.dist(g, centre) for g in gaps)
        if len(gaps) >= MIN_PAIR and spread <= MAX_SPREAD:
            pairs.append((a, b, centre, len(gaps)))
    seen_tiles = {t for pair in measured for t in pair}
    dropped = []
    while True:
        origins, residual, tiles, pairs = _least_squares(pairs, anchor, anchor_value)
        worst = int(np.argmax(residual))
        if residual[worst] <= MAX_RESIDUAL:
            break
        # One at a time: a bad pair pulls its neighbours off too.
        dropped.append(pairs[worst][:2])
        del pairs[worst]
    report = {
        "k": k,
        "crossings": sum(len(g) for g in measured.values()),
        "pairs_seen": len(measured),
        "pairs_kept": len(pairs),
        "tiles": len(tiles),
        "residual_median": float(np.median(residual)),
        "residual_max": float(residual.max()),
        "dropped": dropped,
        "unplaced": sorted(seen_tiles - set(tiles)),
    }
    return {t: tuple(float(v) for v in origins[i]) for i, t in enumerate(tiles)}, pairs, report


def _least_squares(pairs, anchor, anchor_value):
    """Origins, per-pair residuals, the tiles placed and the pairs used."""
    # Only tiles joined to the anchor through kept pairs can be placed.
    links = collections.defaultdict(set)
    for a, b, _, _ in pairs:
        links[a].add(b)
        links[b].add(a)
    if anchor not in links:
        raise SystemExit(f"tile {anchor} is in no kept crossing")
    joined, todo = {anchor}, [anchor]
    while todo:
        for other in links[todo.pop()] - joined:
            joined.add(other)
            todo.append(other)
    tiles = sorted(joined)
    pairs = [p for p in pairs if p[0] in joined]
    index = {t: i for i, t in enumerate(tiles)}
    rows = len(pairs) + 1
    matrix = np.zeros((rows, len(tiles)))
    target = np.zeros((rows, 3))
    weight = np.zeros(rows)
    for row, (a, b, gap, count) in enumerate(pairs):
        matrix[row, index[b]] = 1
        matrix[row, index[a]] = -1
        target[row] = gap
        weight[row] = math.sqrt(min(count, 50))
    matrix[-1, index[anchor]] = 1
    target[-1] = anchor_value
    weight[-1] = 1e3
    origins = np.linalg.lstsq(matrix * weight[:, None], target * weight[:, None], rcond=None)[0]
    residual = np.linalg.norm(matrix[:-1] @ origins - target[:-1], axis=1)
    return origins, residual, tiles, pairs


def main_loop(pairs_counts, start):
    """The most driven lap: from `start`, always the most crossed next tile."""
    following = collections.defaultdict(collections.Counter)
    for (a, b), count in pairs_counts.items():
        following[a][b] += count
    loop, seen, tile = [start], {start}, start
    while True:
        if not following[tile]:
            return loop
        tile = following[tile].most_common(1)[0][0]
        if tile == start:
            return loop
        if tile in seen:
            raise SystemExit(f"the most driven path from {start} loops back at {tile}, not at the start")
        loop.append(tile)
        seen.add(tile)


def directed_counts(cars_by_race):
    counts = collections.Counter()
    for cars in cars_by_race:
        for frames in motion_frames(cars):
            for a, b, _ in steps(frames):
                if a[1] != b[1]:
                    counts[(a[1], b[1])] += 1
    return counts
