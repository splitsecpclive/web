import type { TrackModel, TrackPoint, TrackTile } from './downtown';

/**
 * The road map the game server builds from every recorded match on a track
 * (`server/src/roads.rs`, served as `GET /api/v1/tracks/{track}/roads`). It
 * needs no survey race: one match gives a first, provisional layout, and each
 * later match moves nodes to better places and widens the edges, so the model
 * built here improves by itself. Positions are in the raw game frame, the same
 * as `downtown.ts`.
 */
export interface RoadMapNode {
    node: number;
    samples: number;
    origin: [number, number, number];
    a: [number, number, number];
    b: [number, number, number];
    /** 0..1: how far this node's drawing can be trusted. */
    confidence: number;
    /** Placed from weak pairs only, so it may still move. */
    provisional: boolean;
    /** The edges are measured from cars; otherwise a default width. */
    measured: boolean;
}

export interface RoadMap {
    track: number;
    matches: number;
    nodes: RoadMapNode[];
    /** [from node, to node, clean crossings] */
    links: [number, number, number][];
    /** Mean node confidence, 0..1. */
    confidence: number;
}

export interface LearnedTrack {
    model: TrackModel;
    confidence: number;
}

interface Placed {
    place: number;
    extra: number;
}

const middle = (a: number[], b: number[]) => [0, 1, 2].map((i) => (a[i] + b[i]) / 2);

/**
 * A track model from the road map, or null when the map has no usable road
 * yet. The tile table is every node; the centreline walks the most crossed
 * link out of each node from the node the race starts on (the first update in
 * `frames`), so the viewer's tile pointer finds the driving order. Laps are
 * not known to the server, so the 3D view treats the race as one run.
 */
export function modelFromRoads(roads: RoadMap, name: string | undefined, frames: Placed[]): LearnedTrack | null {
    if (!roads.nodes?.length) return null;
    const byNode = new Map(roads.nodes.map((node) => [node.node, node]));
    const out = new Map<number, [number, number][]>();
    for (const [from, to, count] of roads.links) {
        if (!byNode.has(from) || !byNode.has(to)) continue;
        const list = out.get(from);
        if (list) list.push([to, count]);
        else out.set(from, [[to, count]]);
    }

    const first = frames[0];
    const firstNode = first ? first.place | (first.extra << 8) : -1;
    const start = byNode.has(firstNode) ? firstNode : roads.nodes[0].node;

    const order: number[] = [];
    const seen = new Set<number>();
    for (let node: number | undefined = start; node !== undefined && !seen.has(node); ) {
        seen.add(node);
        order.push(node);
        const next: [number, number][] = out.get(node) ?? [];
        node = next.filter(([to]) => !seen.has(to)).sort((x, y) => y[1] - x[1] || x[0] - y[0])[0]?.[0];
    }
    const road = order.length;
    for (const { node } of roads.nodes) if (!seen.has(node)) order.push(node);

    const tiles: TrackTile[] = order.map((id) => {
        const node = byNode.get(id)!;
        return { place: id & 0xff, extra: id >> 8, tx: node.origin[0], tz: node.origin[2], ty: node.origin[1] };
    });
    const centerline: TrackPoint[] = order.slice(0, road).map((id) => {
        const { a, b } = byNode.get(id)!;
        const [x, y, z] = middle(a, b);
        return { x, y, z, width: Math.hypot(b[0] - a[0], b[2] - a[2]) };
    });

    return {
        model: { id: roads.track, name: name ?? `Track ${roads.track}`, laps: 1, tiles, centerline },
        confidence: roads.confidence,
    };
}
