import { feature } from 'topojson-client';

import { MapLayerLegendRow, MapLayerStyleLayer, outlineStyleLayers } from 'src/app/shared/components/map/map-layer-styles';
import { MapPinColor } from 'src/app/shared/components/map/map-marker/map-marker.component';
import { SiteFilterEnum } from 'src/app/shared/models/enums/site-filter.enum';

/**
 * What the station map draws that is not a layer the API serves: the stations and the regional subbasins,
 * which come from Lyra, and the area outside the watershed, from the API's watershed mask.
 */

/** A station as Lyra lists it: a point, with what the station measures in its properties. */
export type StationFeature = GeoJSON.Feature<GeoJSON.Point, Record<string, any>>;

/** The furthest out the station map zooms. */
export const STATION_MAP_MIN_ZOOM = 5;
/** The zoom the station map opens at, centred on the watershed. */
export const STATION_MAP_ZOOM = 11;

// --- Pins -------------------------------------------------------------------

/** The property of a pin that holds its station's id. */
export const STATION_ID_PROPERTY = 'station';

/** A station's pin while the map is filtered to stations with one kind of data. */
export const STATION_FILTER_PIN_COLORS: Record<SiteFilterEnum, MapPinColor> = {
    [SiteFilterEnum.AllSites]: 'blue',
    [SiteFilterEnum.HasRainfall]: 'orange',
    [SiteFilterEnum.HasDischarge]: 'red',
    [SiteFilterEnum.HasConductivity]: 'violet',
};
/** A station some of whose data is in the page's selection. */
export const CHOSEN_STATION_PIN_COLOR: MapPinColor = 'green';
/** The station the panel beside the map describes. */
export const SELECTED_STATION_PIN_COLOR: MapPinColor = 'selected';

/**
 * The ids of the stations that get a pin, in the order Lyra lists them: the ones the filter keeps, and
 * also, whatever the filter, the ones with data in the page's selection and the one the panel describes.
 */
export function stationIDsToShow(
    stations: readonly StationFeature[],
    filtered: readonly StationFeature[],
    chosenStationIDs: ReadonlySet<string>,
    selectedStationID: string | null
): string[] {
    const kept = new Set(filtered);
    return stations
        .filter((station) => kept.has(station) || chosenStationIDs.has(station.properties.station) || station.properties.station === selectedStationID)
        .map((station) => station.properties.station as string);
}

/**
 * The pins for those stations. Each carries only the station's id and name: the map keeps its own copy of
 * what it is given, and a station's full record is large and refers to other stations' records.
 */
export function stationPins(stations: readonly StationFeature[], stationIDs: readonly string[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
    const shown = new Set(stationIDs);
    return {
        type: 'FeatureCollection',
        features: stations
            .filter((station) => shown.has(station.properties.station))
            .map((station) => ({
                type: 'Feature',
                geometry: station.geometry,
                properties: { [STATION_ID_PROPERTY]: station.properties.station, stname: station.properties.stname },
            })),
    };
}

// --- Regional subbasins -----------------------------------------------------

/** The property of a regional subbasin that holds its id. A station's `upstream` list is made of these. */
export const SUBBASIN_ID_PROPERTY = 'CatchIDN';

/** The regional subbasins as GeoJSON. Lyra sends them as TopoJSON, which the map cannot draw as it stands. */
export function subbasinsFromTopoJSON(topology: any): GeoJSON.FeatureCollection {
    const features: GeoJSON.Feature[] = [];
    for (const object of Object.values(topology?.objects ?? {})) {
        const converted = feature(topology, object) as GeoJSON.Feature | GeoJSON.FeatureCollection;
        features.push(...(converted.type === 'FeatureCollection' ? converted.features : [converted]));
    }
    return { type: 'FeatureCollection', features };
}

/** A station's tributary area: the subbasins upstream of it. Null when there are none to draw. */
export function upstreamSubbasins(subbasins: GeoJSON.FeatureCollection | null | undefined, upstream: readonly unknown[] | null | undefined): GeoJSON.FeatureCollection | null {
    if (!subbasins || !Array.isArray(upstream) || upstream.length === 0) {
        return null;
    }
    const wanted = new Set(upstream);
    const features = subbasins.features.filter((subbasin) => wanted.has(subbasin.properties?.[SUBBASIN_ID_PROPERTY]));
    return features.length > 0 ? { type: 'FeatureCollection', features } : null;
}

// --- How each is drawn ------------------------------------------------------

/** Everything outside the watershed, dimmed. */
export const WATERSHED_OUTSIDE_STYLE_LAYERS: MapLayerStyleLayer[] = [{ id: 'fill', type: 'fill', paint: { 'fill-color': '#323232', 'fill-opacity': 0.2 } }];
/** The watershed's edge. */
export const WATERSHED_EDGE_STYLE_LAYERS: MapLayerStyleLayer[] = [
    { id: 'line', type: 'line', layout: { 'line-join': 'round' }, paint: { 'line-color': '#3388ff', 'line-width': 5 } },
];

const SUBBASIN_COLOR = '#ff4500';
/** Outlines only, with an unseen fill under them so that a click anywhere inside a subbasin lands on it. */
export const SUBBASIN_STYLE_LAYERS: MapLayerStyleLayer[] = [
    { id: 'click-target', type: 'fill', paint: { 'fill-color': '#000000', 'fill-opacity': 0 } },
    { id: 'line', type: 'line', paint: { 'line-color': SUBBASIN_COLOR, 'line-width': 1 } },
];
export const SUBBASIN_LEGEND: MapLayerLegendRow[] = [{ label: 'Regional Subbasin', stroke: SUBBASIN_COLOR }];

export const TRIBUTARY_AREA_STYLE_LAYERS: MapLayerStyleLayer[] = outlineStyleLayers('#D55E00', 1, 0.5);
