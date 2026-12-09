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
    return {
        type: 'Feature',
        properties: {},
        geometry: {
            type: 'MultiPolygon',
            coordinates: [
                [WORLD_RING, ...polygons.map((rings) => rings[0])],
                // A hole in a shape is outside the shape.
                ...polygons.flatMap((rings) => rings.slice(1).map((hole) => [hole])),
            ],
        },
    };
}
