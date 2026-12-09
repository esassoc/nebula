import { describe, expect, it } from 'vitest';

import { outsideOf } from 'src/app/shared/components/map/map-outside-mask';

const SQUARE: GeoJSON.Position[] = [
    [-118, 33],
    [-117, 33],
    [-117, 34],
    [-118, 34],
    [-118, 33],
];
const POND: GeoJSON.Position[] = [
    [-117.6, 33.4],
    [-117.4, 33.4],
    [-117.4, 33.6],
    [-117.6, 33.6],
    [-117.6, 33.4],
];
const ISLAND: GeoJSON.Position[] = [
    [-119, 33],
    [-118.5, 33],
    [-118.5, 33.5],
    [-119, 33],
];
// Inside POND, with a hole of its own.
const ISLET: GeoJSON.Position[] = [
    [-117.55, 33.45],
    [-117.45, 33.45],
    [-117.45, 33.55],
    [-117.55, 33.55],
    [-117.55, 33.45],
];
const PUDDLE: GeoJSON.Position[] = [
    [-117.52, 33.48],
    [-117.48, 33.48],
    [-117.48, 33.52],
    [-117.52, 33.52],
    [-117.52, 33.48],
];

describe('outsideOf', () => {
    it('is the whole map with the shape cut out of it', () => {
        const outside = outsideOf({ type: 'Polygon', coordinates: [SQUARE] });

        expect(outside.geometry.coordinates).toHaveLength(1);
        const [world, hole] = outside.geometry.coordinates[0];
        // The outer ring reaches both edges of the map.
        expect(Math.min(...world.map(([longitude]) => longitude))).toBe(-180);
        expect(Math.max(...world.map(([longitude]) => longitude))).toBe(180);
        expect(world[0]).toEqual(world[world.length - 1]);
        expect(hole).toEqual(SQUARE);
    });

    it('reads the shape out of a feature collection, as the API returns the watershed mask', () => {
        const collection: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [SQUARE] } }],
        };

        expect(outsideOf(collection).geometry.coordinates[0][1]).toEqual(SQUARE);
    });

    it('cuts out every part of a shape in several parts', () => {
        const outside = outsideOf({ type: 'MultiPolygon', coordinates: [[SQUARE], [ISLAND]] });

        expect(outside.geometry.coordinates[0].slice(1)).toEqual([SQUARE, ISLAND]);
    });

    it('counts a hole in the shape as outside it', () => {
        const outside = outsideOf({ type: 'Polygon', coordinates: [SQUARE, POND] });

        expect(outside.geometry.coordinates).toHaveLength(2);
        expect(outside.geometry.coordinates[0].slice(1)).toEqual([SQUARE]);
        expect(outside.geometry.coordinates[1]).toEqual([POND]);
    });

    it('leaves a part that sits inside a hole of another part undimmed', () => {
        const outside = outsideOf({ type: 'MultiPolygon', coordinates: [[SQUARE, POND], [ISLET]] });

        // The islet is cut out of the pond, not out of the world: as a second hole in the world it would sit
        // inside the square's, and the pond's part would cover it.
        expect(outside.geometry.coordinates).toHaveLength(2);
        expect(outside.geometry.coordinates[0].slice(1)).toEqual([SQUARE]);
        expect(outside.geometry.coordinates[1]).toEqual([POND, ISLET]);
    });

    it('goes on inward: a hole in such a part is outside again', () => {
        const outside = outsideOf({ type: 'MultiPolygon', coordinates: [[ISLET, PUDDLE], [SQUARE, POND]] });

        expect(outside.geometry.coordinates).toHaveLength(3);
        expect(outside.geometry.coordinates[0].slice(1)).toEqual([SQUARE]);
        expect(outside.geometry.coordinates[1]).toEqual([PUDDLE]);
        expect(outside.geometry.coordinates[2]).toEqual([POND, ISLET]);
    });

    it('dims nothing when there is no shape to set apart', () => {
        expect(outsideOf(null)).toBeNull();
        expect(outsideOf({ type: 'FeatureCollection', features: [] })).toBeNull();
        // A watershed the API did not find comes back as a feature with no geometry.
        expect(outsideOf({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: null }] })).toBeNull();
        expect(outsideOf({ type: 'Point', coordinates: [-117.5, 33.5] })).toBeNull();
    });
});
