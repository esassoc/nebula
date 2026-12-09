/** A ring round the whole map. It stops a little short of the poles, where the map's projection ends. */
const WORLD_RING: GeoJSON.Position[] = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
];

/** Every polygon in some GeoJSON, as its list of rings: the outline first, then any holes. */
function polygonsOf(geojson: GeoJSON.GeoJSON | null | undefined): GeoJSON.Position[][][] {
    switch (geojson?.type) {
        case 'FeatureCollection':
            return geojson.features.flatMap((feature) => polygonsOf(feature));
        case 'Feature':
            return polygonsOf(geojson.geometry);
        case 'GeometryCollection':
            return geojson.geometries.flatMap((geometry) => polygonsOf(geometry));
        case 'Polygon':
            return [geojson.coordinates];
        case 'MultiPolygon':
            return geojson.coordinates;
        default:
            // Points and lines enclose nothing.
            return [];
    }
}

/** Whether a point is inside a ring, by counting the edges that a line drawn east from the point crosses. */
function ringContains(ring: GeoJSON.Position[], [x, y]: GeoJSON.Position): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

/** Whether a ring lies inside another. Most of its corners decide it: one that touches the other's edge can fall either way. */
function ringIsInside(ring: GeoJSON.Position[], other: GeoJSON.Position[]): boolean {
    return ring.filter((corner) => ringContains(other, corner)).length * 2 > ring.length;
}

/** The area a ring encloses, in square degrees: only used to tell which of two rings is the smaller. */
function ringArea(ring: GeoJSON.Position[]): number {
    let twice = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        twice += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    }
    return Math.abs(twice) / 2;
}

/**
 * Everything outside the given shapes, as one shape: the whole map with a hole where each shape is. Draw
 * it with a faint fill (`map-geojson-layer`) to set the area a page is about apart from the rest.
 *
 * Null when the GeoJSON holds no polygon, so that nothing is dimmed when there is nothing to set apart.
 * Shapes that overlap each other are not merged first; give it shapes that do not.
 */
export function outsideOf(geojson: GeoJSON.GeoJSON | null | undefined): GeoJSON.Feature<GeoJSON.MultiPolygon> | null {
    const polygons = polygonsOf(geojson).filter((rings) => rings.length > 0);
    if (polygons.length === 0) {
        return null;
    }

    // A hole in a shape is outside the shape, so each hole is a part of the result. A shape can sit inside
    // another shape's hole, an island in a lake: it is cut out of that hole, the smallest that holds it,
    // and not out of the world.
    const holes = polygons.flatMap((rings) => rings.slice(1)).map((ring) => ({ ring, area: ringArea(ring), islands: [] as GeoJSON.Position[][] }));
    const outlines: GeoJSON.Position[][] = [];
    for (const [outline] of polygons) {
        const around = holes.filter((hole) => ringIsInside(outline, hole.ring)).sort((a, b) => a.area - b.area)[0];
        (around ? around.islands : outlines).push(outline);
    }

    return {
        type: 'Feature',
        properties: {},
        geometry: {
            type: 'MultiPolygon',
            coordinates: [[WORLD_RING, ...outlines], ...holes.map((hole) => [hole.ring, ...hole.islands])],
        },
    };
}
