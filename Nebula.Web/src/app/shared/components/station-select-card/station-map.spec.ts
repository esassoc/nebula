import { StyleSpecification, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import { MapLayerStyleLayer } from 'src/app/shared/components/map/map-layer-styles';
import {
    StationFeature,
    stationIDsToShow,
    stationPins,
    SUBBASIN_STYLE_LAYERS,
    subbasinsFromTopoJSON,
    TRIBUTARY_AREA_STYLE_LAYERS,
    upstreamSubbasins,
    WATERSHED_EDGE_STYLE_LAYERS,
    WATERSHED_OUTSIDE_STYLE_LAYERS,
} from 'src/app/shared/components/station-select-card/station-map';

function station(id: string, longitude: number, properties: Record<string, unknown> = {}): StationFeature {
    return { type: 'Feature', geometry: { type: 'Point', coordinates: [longitude, 33.6] }, properties: { station: id, stname: `Station ${id}`, ...properties } };
}

/** Two squares side by side, sharing an edge, as a TopoJSON topology with one object named "data". */
const TOPOLOGY = {
    type: 'Topology',
    arcs: [
        [
            [1, 0],
            [1, 1],
        ],
        [
            [1, 1],
            [0, 1],
            [0, 0],
            [1, 0],
        ],
        [
            [1, 0],
            [2, 0],
            [2, 1],
            [1, 1],
        ],
    ],
    objects: {
        data: {
            type: 'GeometryCollection',
            geometries: [
                { type: 'Polygon', arcs: [[0, 1]], properties: { CatchIDN: 101 } },
                { type: 'Polygon', arcs: [[2, -1]], properties: { CatchIDN: 102 } },
            ],
        },
    },
};

describe('station pins', () => {
    const rain = station('RAIN', -117.7);
    const flow = station('FLOW', -117.6);
    const both = station('BOTH', -117.5);
    const stations = [rain, flow, both];

    it('shows the stations the filter keeps, in the order they were listed', () => {
        expect(stationIDsToShow(stations, [both, rain], new Set(), null)).toEqual(['RAIN', 'BOTH']);
    });

    it('keeps a station with data in the selection, and the selected station, whatever the filter', () => {
        expect(stationIDsToShow(stations, [rain], new Set(['FLOW']), null)).toEqual(['RAIN', 'FLOW']);
        expect(stationIDsToShow(stations, [rain], new Set(), 'BOTH')).toEqual(['RAIN', 'BOTH']);
        expect(stationIDsToShow(stations, [], new Set(), null)).toEqual([]);
    });

    it('gives the map the place, id and name of each station and nothing else', () => {
        const heavy = station('HEAVY', -117.4, { nearest_rainfall_station_info: rain.properties, variables: ['rainfall'] });

        const pins = stationPins([rain, heavy], ['HEAVY']);

        expect(pins.features).toHaveLength(1);
        expect(pins.features[0].geometry).toEqual(heavy.geometry);
        expect(pins.features[0].properties).toEqual({ station: 'HEAVY', stname: 'Station HEAVY' });
    });
});

describe('regional subbasins', () => {
    it('turns the TopoJSON into one GeoJSON shape for each subbasin, with its id', () => {
        const subbasins = subbasinsFromTopoJSON(TOPOLOGY);

        expect(subbasins.features.map((subbasin) => subbasin.properties.CatchIDN)).toEqual([101, 102]);
        expect(subbasins.features.every((subbasin) => subbasin.geometry.type === 'Polygon')).toBe(true);
        // Each square is closed and has four corners.
        expect((subbasins.features[0].geometry as GeoJSON.Polygon).coordinates[0]).toHaveLength(5);
    });

    it('has no shapes for an answer that is not a topology', () => {
        expect(subbasinsFromTopoJSON(null).features).toEqual([]);
        expect(subbasinsFromTopoJSON({}).features).toEqual([]);
    });

    it('picks out the subbasins upstream of a station', () => {
        const subbasins = subbasinsFromTopoJSON(TOPOLOGY);

        expect(upstreamSubbasins(subbasins, [102]).features.map((subbasin) => subbasin.properties.CatchIDN)).toEqual([102]);
        expect(upstreamSubbasins(subbasins, [102, 101, 999]).features).toHaveLength(2);
    });

    it('has no tributary area without subbasins, without an upstream list, or when none of the list is known', () => {
        const subbasins = subbasinsFromTopoJSON(TOPOLOGY);

        expect(upstreamSubbasins(null, [101])).toBeNull();
        expect(upstreamSubbasins(subbasins, null)).toBeNull();
        expect(upstreamSubbasins(subbasins, [])).toBeNull();
        expect(upstreamSubbasins(subbasins, [999])).toBeNull();
    });
});

describe('station map styles', () => {
    const styles: Record<string, MapLayerStyleLayer[]> = {
        'outside the watershed': WATERSHED_OUTSIDE_STYLE_LAYERS,
        'watershed edge': WATERSHED_EDGE_STYLE_LAYERS,
        subbasins: SUBBASIN_STYLE_LAYERS,
        'tributary area': TRIBUTARY_AREA_STYLE_LAYERS,
    };

    for (const [name, styleLayers] of Object.entries(styles)) {
        it(`${name}: MapLibre accepts the style`, () => {
            const style = {
                version: 8,
                sources: { shapes: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
                layers: styleLayers.map((styleLayer) => ({ ...styleLayer, source: 'shapes' })),
            } as StyleSpecification;

            expect(validateStyleMin(style).map((error) => error.message)).toEqual([]);
        });
    }

    it('lets a click inside a subbasin land on it, though only its outline is drawn', () => {
        const fill = SUBBASIN_STYLE_LAYERS.find((styleLayer) => styleLayer.type === 'fill');

        expect(fill?.paint?.['fill-opacity']).toBe(0);
        // Under the outline, so the outline is what is seen.
        expect(SUBBASIN_STYLE_LAYERS[0]).toBe(fill);
    });
});
