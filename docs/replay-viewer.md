# Replay viewer: mapping, positions, and the video overlay

What the 3D replay draws, how the game's tile-local positions become a world
track, how race positions are estimated, and what is still unproven. Sources are
two recorded matches (24 and 25) plus the video of match 25.

## Data flow

```
match-<uuid>.race (private) -> replay.rs: frames + events + car numbers
                            -> GET /api/v1/matches/<uuid>/replay (JSON, no packets)
                            -> web: Replay.tsx (timeline, kill feed)
                                    Replay3D.tsx (tiles -> world, trails, camera)

a race under way            -> racetunnel live decode (live.rs): snapshot, then batches
                            -> GET /api/v1/matches/<uuid>/live (held polls, chained by the web)
                            -> web: LiveReplay.tsx over SSE -> ReplayViewer in live mode,
                               riding a short delay behind the newest frame, with the
                               road map built from the race so far (provisional on a
                               track nobody has raced before)
```

Match IDs are UUIDs, so a private race's page is a capability link: public
live races and open public lobbies are listed together on `/matches`, private
races are not listed while they run (their finished replay joins the public history as before). Old numeric
`/matches/123` links resolve to the legacy UUID derived from the number.

A frame is `t, sender, object, x, y, z, steering, place, extra`. `x, y, z` are
half floats relative to the tile the car is in; `place` and `extra` identify
that tile.

Car numbers (0-7) are not in the car updates. They are assigned per machine:
the host's cars are 0, 2, 4, 6 and the guest's 1, 3, 5, 7, in the order the
objects first report. Both machines relay each other's cars, so the same object
id arrives from both senders; it is numbered once, by the sender that reported
it first, or a two-car race would list four cars. The replay header lists the
players in the lobby when the host launched, so a guest who joined later is only
found in the frames; the server adds those senders before numbering.

Events (`0x0a` messages) give power plays, wrecks, resets and takedowns, with
car numbers. They drive the kill feed and break the trails.

## Display frame (handedness)

The tile table, the centreline and `mapFrames` all use the **raw game frame**
`(x, y, z)`. Every renderer must draw that frame as

```
3D:            (-x, y, -z)
2D, y down:    (x_screen, y_screen) = (-x, -z)
```

Both horizontal axes are negated. That is a 180° rotation about the vertical
axis, not a mirror; negating only one axis mirrors the track, and negating
neither puts it 180° out. This is a display transform only: never bake it into
the tile table, the centreline, the collision alignment or the replay decode.

The implementations to copy:

- `Replay3D.tsx`: `new THREE.Vector3(-frame.x, frame.y + 1.2, -frame.z)` for
  cars and trails (also `zs = centerline.map(p => -p.z)` for the camera).
- `TileMap.tsx`: `cx={-tile.tx}`, `cy={-tile.tz}`. SVG y grows downwards, so
  that is `(-x, -z)` on screen.

The header comment in `downtown.ts` used to say `(x, y, -z)`, which is only half
the transform and is why map previews kept coming out mirrored; it is corrected.

## Tiles

`world = local + T[(place, extra)]`. The tile frames share one orientation;
only their origins differ. The tiles are the game's track nodes (`place |
extra << 8`). The table shipped in `web/resources/js/lib/tracks/downtown.ts`
(217 tiles, 66 more in `downtownExtras.ts`, a 203-point centreline, 4.8 km a
lap) is solved from every recorded race at once by `scripts/derive_tiles.py`
and `scripts/solve_tiles.py`: each crossing from tile a to tile b measures
`T[b] - T[a] = p_a - p_b + v * dt`, the car's motion between the two updates
included. Rebuild it with:

```
python scripts/derive_tiles.py <race.csv>...
python scripts/refit_centreline.py <race.csv>... --apply
python scripts/derive_tiles.py --keep-centreline <race.csv>...
python scripts/derive_roads.py <race.csv>...
```

The last step writes `downtownRoads.ts`: the road surface as a graph of the
game's track nodes, each node with two edges from where cars drove on it
(`scripts/derive_roads.py` explains). Unlike the single centreline it keeps
roads side by side apart: a split carriageway, or the route change beside
the main road, comes out as two roads, since the game keys their cars to
different nodes. The in-game overlay draws this graph; the replay page does
not use it yet.

from the CSV of `splitsecpclive replay` (it needs the clock and velocity
columns). The earlier match-87 survey chained tiles without the motion and
came out about a quarter too small; `server/docs/track-reconstruction.md` has
both.

which model the page uses comes from the match's own `track` byte (0-14, the
host's lobby message), through the registry in
`web/resources/js/lib/tracks/index.ts`. Only Downtown Central (4) has a model
so far. A match on any other track shows the timeline, the race events and the
**start grid** instead of the 3D view, rather than drawing it on the wrong
track.

Two things make this table fragile:

- **The same key occurs more than once per lap.** `place` is a reusable tile id,
  so `(53, 0)` and `(53, 1)` are different places and some keys repeat. The
  viewer therefore matches keys *forward along the lap sequence* (a pointer),
  not by position alone.
- **The key -> physical tile mapping is not stable across matches.** Match 25
  visits keys such as `(42, 1)`, `(43, 1)` and `(44, 1)` that are not in
  match 24's table at all, on the same part of the track. So match 24's table is
  an approximation for other matches, not ground truth.

## Mapping a car (Replay3D.mapFrames)

1. Drop sentinels (`place 255` with `x=z=0`) and ghost frames (`|y| > 20`).
2. Choose the tile instance for each frame: match `(place, extra)` forward from
   the previous tile, up to 40 entries ahead; for the first frame take the
   instance nearest the start.
3. Split at update gaps > 500 ms. That is a wreck: the car stops reporting,
   freezes at the wreck point, then jumps to the reset point.
4. Pass 1 makes a continuous line: inside one key, add the local deltas; across
   an unknown key, keep the last speed.
5. Pass 2 anchors every frame whose key is in the table and blends the offset
   over the frames between two known keys. That removes the snap a missing key
   would otherwise cause.

Result: one path per unbroken run. Trails are drawn per lap piece, so a wreck
leaves a gap instead of a line sliding across the map. Measured against the
centreline, the mapped cars sit about 9 m off it on average.

**Tile map**: the checkbox under the camera control adds a 2D map under the 3D
view: the centreline as the road and every tile as its index dot, with its
`place:extra` key on hover. It is drawn from the same table, so the numbers run
in the order `mapFrames` walks — a jump, a duplicate key or a gap is visible
directly. The 3D view itself does not label tiles: flat text on the ground was
illegible at any useful zoom.

Known limits: missing keys are only interpolated, and the table itself carries
the reconstruction's errors (below).

A car's data is cut at **its own finish**: once it crosses the line for the last
lap the game hands it to the AI and keeps sending positions while the AI drives
it away, which drew a square into the middle of the map. `Replay3D` stops each
car at the frame where its progress reaches the race distance.

## Start grid

The page lists every car's first race frame before any mapping: its tile
(`place:extra`), the tile-local `x/y/z`, and how long the car then stood still.
It needs no track model, so it works on a track that has not been surveyed.

Two known problems with the mapped start are still open:

- **Order.** `progressOf` ranks by arc length along the centreline. A car behind
  the line is forced to a small negative value, but the grid stagger is ~8 m and
  the mapped positions carry ±10-40 m of tile-change noise, so the first seconds
  of order are noise rather than classification. The `0x6f` progress message can
  cross-check the leader at a given moment, not the grid.
- **Tile instance.** `mapFrames` gives the first frame the tile instance nearest
  index 0, so a grid tile that repeats later in the lap can be mapped to the
  wrong instance. The start grid table shows the raw key, so a repeat is
  visible.

A race where nobody moves for the first ~5 s (once with AIs, once without) puts
every slot's real tile and offset in the replay, which is the cheapest way to
settle both.

There is also a **reconstruction seam at the start**: the grid straddles the
tiles before and after the line, and the reconstruction's lap begins at the
grid, not at the line. The loop closure error (~50 m on Downtown) is therefore
largest exactly where the grid is drawn, and the last ribbon quad stretches
across it. A start-region survey with one clean run per edge removes it. A green
ring used to mark "the start" there has been removed: it marked the seam, not
the game's line, which is why it sat beside the road.

## Race positions (estimate)

`progressOf` projects each mapped frame onto the centreline (segment
projection, not just nearest point) for the arc, but counts **laps from the
matched tile index**: a lap boundary is the tile index wrapping from the end of
the lap back to the start tile. Counting laps from the arc itself did not work:
a jump of more than half a lap counted as a crossing, and the mapped positions
jump 10-40 m at every tile change, so a car standing still on the grid gained
laps (match 82's parked car ended up 225 m and three laps ahead). A car on the
grid behind the line starts at a small negative value. `Replay3D` ranks by the
interpolated progress: distance behind the leader = metres / the leader's
current speed. The panel is labelled **EST. POSITIONS** because it is not yet
the game's own order.

### What checks out

The race-progress event (`0x0a` kind `0x6f`, one byte 0-100 every ~5 s, from the
host) is the player's own race progress. In match 25 it is almost perfectly
linear in our arc:

- 1 % at 283.3 s (arc 142 m), 91 % at 488.8 s (arc 6203 m)
- about **67 m of our arc per 1 %**, i.e. a race of roughly **6.7 km**
- our centreline is 3.75 km per lap, so two laps are 7.5 km: the reconstructed
  lap is about **10 % too long**

That scale error is a prime suspect for the video overlay not lining up.

The raw mapped positions also jump by 10-40 m whenever the car changes tile,
because the table's offsets are not perfect. Summed over a race that inflates
the player's path length badly: match 25's raw path is 10.2 km, but a moving
average over +-8 frames gives 7.34 km, and +-16 gives 6.97 km, which agrees
with the ~6.8-6.9 km the progress message implies. So the position is right
between tile changes and stepped at them.

### What does not

The in-race HUD (from the video) disagrees with the estimate in the second half
of match 25:

| Video | Replay | HUD | Our estimate |
|---:|---:|---|---|
| 72 s | 318 s | 6th of 8 | 5th |
| 96 s | 342 s | 3rd of 8 | ~5th |
| 150 s | 396 s | 2nd of 8 | 5th |
| 200 s | 446 s | 1st of 8 | 7th |
| finish | 527 s | 1st | 7th (results say 1st) |

So the estimate tracks the player's *progress* well (the `0x6f` check) but not
the *order*: two AI cars the estimate puts hundreds of metres ahead of the
player are not there in the video. Sampled at 200 s the tile-order estimate puts
six AI cars 16-425 m ahead of the player, while the HUD says 1st and the road
ahead is clear.

The AI cars can be identified in the video by their livery numbers, which match
the wiki roster: 74 Hayton, 79 Bell, 80 Myles, 82 Selby, 83 Friedl, 85 Carron.
At 96 s the white #74 (Hayton) is about 12 m ahead of the player, while the
estimate puts him 51 m away and 40 m to the side, so the positions are also off
by tens of metres there.

Two possible causes, not yet separated:

- AI positions in the updates are rubber-banded or drawn for effect and are not
  the positions the game scores. The game never transmits a rank.
- The match-24 tile order is wrong in places for match 25, so "further along the
  tile sequence" is not "further round the lap".

A race the player finishes **last** settles it: if the transmitted positions
still put the player ahead of the AI, they cannot be used for the race order at
all. Until then the panel is labelled "order as drawn", because it is the order
of the cars in the 3D view, not the game's classification.

Match 41 gives one data point: the AI lapped the player at the end, and the
transmitted positions show them ahead too, so at least there the AI positions
are the real ones. That points at the tile order, not fake AI data, for the
match-25 mismatch.

Watch out for the car-to-player mapping in those races: the host sent all eight
car objects, so "most frames on the host sender" need not be the camera car.

## Video overlay

- Video: `Split_Second 2026-12-06 01-45-00.mp4`, 2560x1440, 29.92 fps,
  303.44 s, 4:3 letterboxed.
- Race in the video: about 45 s (green light) to 280 s (finish); results at
  281-287 s.
- Time offset: `video_s = replay_ms / 1000 - 246.4`. Checked with two recorded
  power plays: replay 316.368 -> video ~71 (banner at 72), replay 394.916 ->
  video ~148.5 (banner at 150).
- Attempts so far (`%TEMP%\ssr-inspect\overlay3-*.png`) projected the centreline
  with a simple chase camera at several distances/heights/FOVs. The road never
  sat on the video road, and the error grows over a lap, consistent with the
  ~10 % scale error above.
- Next for the overlay: fix the track scale first (match the `0x6f` progress),
  then solve the camera (position/height/FOV) against a straight with visible
  edges, and only then draw cars.

## Route changes

Split/Second can open a new route mid-race. The telemetry shows it as a run of
tiles the base reconstruction never saw, leaving after tile `39` and rejoining
at tile `19`/`106`:

```
39 -> 231 232 ... 239 -> 22:1 ... 28:1 -> 93 ... 98 -> 89 ... 92 ->
217 ... 226 -> 205 ... 208 -> 201 ... 204 -> 154 ... 163 -> 211 ... 216 -> 19
```

Facts from matches 30, 40 and 41:

- It can only be triggered from the lap 1 to 2 transition on; lap 1 is always
  the old route. Use only the laps that actually take the branch.
- Race 30 takes it at normal speed; 40 and 41 are the right-edge and left-edge
  runs of the new route. They agree on most of it and split briefly after
  `239` (`22:1..28:1` versus `32:1..38:1`), which is the width survey.
- Just after the finish line the route has elevated straights with spliced
  jumps that a slow car cannot take; falling there makes the game put the car
  back on the middle of the road with speed. Those frames are teleports, not
  motion: skip steps over ~80 m before using a run for the map.
- Chaining the branch by keeping the car where it was across each tile change
  leaves a closure error of 100-230 m at tile 19 (one lost frame per tile).
  Spread it along the chain, as the old reconstruction did.
- The clean left/right runs give a **minimum** width, not a fence: a power play
  can move a blocker and let a car take a line outside the surveyed edges. Draw
  the ribbon a little wider (the viewer adds up to 3.5 m per side, never more
  than 20% of the surveyed width), and treat a car outside the clean edge as
  plausible rather than wrong.

`route_build.py` (in the session's temp folder) extracts a branch run from a
frames CSV and chains it anchored at tile 39; `route-map.png` plots the three
runs next to the base centreline.

## Match rows and replay files

`ReplayFile` is one file per match, and a lobby can play several races. The game
does not launch a new session for a rematch, so the server now splits on the
tunnel traffic: a gap of more than 12 s before car updates starts a new race
row and file. A match with no car updates at all is dropped instead of being
kept as an empty entry.

The existing history was cleaned once, by hand, to match this: every row now
holds one race, rows with no race were deleted, and the original multi-race
files are in `replays/archive/`.

## Match 25 reference

Results (video): 1st WentTheFox 3:55.53, 2nd FRIEDL 4:02.36, 3rd CARRON
4:05.89, 4th BELL 4:07.80, 5th SELBY 4:08.76, 6th MYLES 4:09.92, 7th HAYTON
4:10.26; WentTheTest DNF (parked). Two laps.

| Car | Object | Sender | Name (from results order) |
|---:|---|---|---|
| 0 | 121635073 | 1000 | WentTheFox |
| 1 | 121634817 | 1005 | WentTheTest (parked) |
| 2 | 121635075 | 1000 | FRIEDL |
| 3 | 121635074 | 1005 | CARRON |
| 4 | 121635077 | 1000 | BELL |
| 5 | 121635076 | 1005 | SELBY |
| 6 | 121635079 | 1000 | MYLES |
| 7 | 121635078 | 1005 | HAYTON |

The name column is the assumption "results order = car order", which the first
power play was read as confirming (Fox, 6th, wrecked cars 5, 4, 3). The
standings mismatch above means this mapping should be re-checked against a
capture where the names can be read next to known cars.

## More data would help

- **A survey race per track**: two laps, AIs off, lap 1 on the left edge and
  lap 2 on the right, the second player parked on its grid slot, no route
  change, no wrecks. The recipe and what it produces are in
  `server/docs/track-reconstruction.md`. Do Expressway (5) first: tracks 4, 5
  and 6 share the internal level `downtown`, so it tells us how much of the
  table can be shared.
- **A grid race per track**: nobody moves for the first ~5 s, once with a full
  AI field and once without, then finish. This is the data the start display
  needs.
- 2-3 AI races on Downtown Central, with the player finishing first, mid
  and **last**. A last-place finish is the decisive one: it tells us whether the
  transmitted AI positions can be used for the race order at all.
- Keep recording the video alongside the replay; the HUD and the livery numbers
  on the cars are the ground truth.
- Note the results screen for every race.
- A race where an AI visibly overtakes the player on camera is the best test of
  whether AI updates match what is drawn.

## Files

- `resources/js/components/Replay3D.tsx`: tile mapping, trails, cameras,
  positions, 3D view.
- `resources/js/pages/Replay.tsx`: timeline, grouping, kill feed, follow select,
  start grid table, track pick.
- `resources/js/lib/tracks/index.ts`: the track list and which one has a model.
- `resources/js/lib/tracks/downtown.ts`: baked tiles and centreline.
- `server/src/replay.rs`: frames, events, car numbering.
- `server/docs/track-reconstruction.md`: how the table and centreline were made.
