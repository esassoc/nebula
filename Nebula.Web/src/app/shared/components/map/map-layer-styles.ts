import type {
    CircleLayerSpecification,
    ExpressionSpecification,
    FillLayerSpecification,
    FilterSpecification,
    LayerSpecification,
    LineLayerSpecification,
    SymbolLayerSpecification,
} from 'maplibre-gl';
import { MAP_FONT_BOLD_ITALIC } from 'src/app/shared/components/map/map-glyphs';
import { MapLayerKey } from 'src/app/shared/generated/model/map-layer-key';

/**
 * How each served map layer is drawn, and the legend that goes with it.
 *
 * A style is a list of MapLibre style layers with no `source` or `source-layer`: the layer component adds
 * those when it knows which source the manifest gave it. The legend rows come from the same rule tables the
 * paint expressions are built from, so the legend can't drift from what is drawn.
 *
 * A text label must name its `text-font`, and only a font from map-glyphs.ts: the map has glyphs for those
 * and no others, and MapLibre draws nothing, without an error, for a font it can't fetch.
 */

/**
 * A fill, line, circle or symbol layer without its source. `id` is a suffix; the caller prefixes it to make
 * it unique on the map. A symbol layer may place an image (an arrowhead along a line, say) or a text label.
 */
export type MapLayerStyleLayer =
    | Omit<FillLayerSpecification, 'source' | 'source-layer'>
    | Omit<LineLayerSpecification, 'source' | 'source-layer'>
    | Omit<CircleLayerSpecification, 'source' | 'source-layer'>
    | Omit<SymbolLayerSpecification, 'source' | 'source-layer'>;

/**
 * One legend row. `fill` and `stroke` are CSS colors, with the layer's opacity already applied. `hatch` is
 * the color of a diagonal hatch, for a layer filled with one.
 */
export interface MapLayerLegendRow {
    label: string;
    fill?: string;
    stroke?: string;
    hatch?: string;
}

export interface MapLayerStyleDefinition {
    /** Shown above the legend rows and beside the layer's on/off toggle. */
    title: string;
    layers: MapLayerStyleLayer[];
    legend: MapLayerLegendRow[];
    /**
     * The colour the shape under the pointer is filled in, for a style whose own colour is too pale to show
     * when it deepens. Without it `withHover` uses the style's own colour.
     */
    hoverColor?: string;
}

/** "#rrggbb" plus an opacity, as a CSS color for a legend swatch. */
export function withOpacity(hexColor: string, opacity: number): string {
    const red = parseInt(hexColor.slice(1, 3), 16);
    const green = parseInt(hexColor.slice(3, 5), 16);
    const blue = parseInt(hexColor.slice(5, 7), 16);
    return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
}

/**
 * A plain outline with a translucent fill, for GeoJSON a page draws itself (`map-geojson-layer`): one
 * record's boundary, a highlight. Points and lines in the data are not drawn.
 */
export function outlineStyleLayers(color: string, outlineWidth: number, fillOpacity: number): MapLayerStyleLayer[] {
    const isPolygon = ['==', ['geometry-type'], 'Polygon'] as unknown as FilterSpecification;
    return [
        { id: 'fill', type: 'fill', filter: isPolygon, paint: { 'fill-color': color, 'fill-opacity': fillOpacity } },
        { id: 'line', type: 'line', filter: isPolygon, paint: { 'line-color': color, 'line-width': outlineWidth } },
    ];
}

/** The yellow every map marks a chosen shape in: the record a page is about, or the row picked in a grid. */
export const HIGHLIGHT_COLOR = '#fcfc12';
export const HIGHLIGHT_FILL_OPACITY = 0.1;

/** A chosen shape: a yellow outline over a faint yellow fill, so what is underneath still shows. */
export function highlightStyleLayers(): MapLayerStyleLayer[] {
    return outlineStyleLayers(HIGHLIGHT_COLOR, 2, HIGHLIGHT_FILL_OPACITY);
}

/** The legend row that goes with `highlightStyleLayers`. */
export function highlightLegendRow(label: string): MapLayerLegendRow {
    return { label, fill: withOpacity(HIGHLIGHT_COLOR, HIGHLIGHT_FILL_OPACITY), stroke: HIGHLIGHT_COLOR };
}

// ---------------------------------------------------------------------------------------------------------
// Watersheds: every watershed as a lilac outline. One of them, picked out on a page of its own, is drawn
// filled and named by `selectedWatershedStyleLayers`.
// ---------------------------------------------------------------------------------------------------------

const WATERSHED_COLOR = '#DFCCFA';
const WATERSHED_OUTLINE_WIDTH = 3;

/** Watersheds are drawn from here in; further out the four of them are a speck. */
export const WATERSHED_MIN_ZOOM = 8;

const WATERSHED_OUTLINE_STYLE: MapLayerStyleDefinition = {
    title: 'Watersheds',
    layers: [{ id: 'line', type: 'line', minzoom: WATERSHED_MIN_ZOOM, paint: { 'line-color': WATERSHED_COLOR, 'line-width': WATERSHED_OUTLINE_WIDTH } }],
    legend: [{ label: 'Watershed', stroke: WATERSHED_COLOR }],
};

export const SELECTED_WATERSHED_FILL_OPACITY = 0.6;

/** A selected watershed carries its name from here in. */
export const WATERSHED_LABEL_MIN_ZOOM = 13;
const WATERSHED_LABEL_COLOR = '#ffffff';

/**
 * A watershed picked out from the rest: filled, outlined and, close in, named. For whole shapes a page
 * fetches by id (`map-layer-features`), which carry `WatershedName`.
 */
export function selectedWatershedStyleLayers(): MapLayerStyleLayer[] {
    return [
        ...outlineStyleLayers(WATERSHED_COLOR, WATERSHED_OUTLINE_WIDTH, SELECTED_WATERSHED_FILL_OPACITY),
        {
            id: 'label',
            type: 'symbol',
            minzoom: WATERSHED_LABEL_MIN_ZOOM,
            layout: {
                'text-field': ['to-string', ['get', 'WatershedName']],
                'text-font': [MAP_FONT_BOLD_ITALIC],
                'text-size': 10,
                'text-max-width': 6,
            },
            paint: { 'text-color': WATERSHED_LABEL_COLOR },
        },
    ];
}

/** The legend row that goes with `selectedWatershedStyleLayers`. */
export function selectedWatershedLegendRow(label: string): MapLayerLegendRow {
    return { label, fill: withOpacity(WATERSHED_COLOR, SELECTED_WATERSHED_FILL_OPACITY), stroke: WATERSHED_COLOR };
}

// ---------------------------------------------------------------------------------------------------------
// Streams: open channels as a blue line, named along the line. The layer holds open channels only; storm
// drains are not in it.
// ---------------------------------------------------------------------------------------------------------

const STREAM_COLOR = '#17559a';
const STREAM_WIDTH = 2;
const STREAM_LABEL_COLOR = '#000000';
const STREAM_LABEL_HALO_COLOR = '#ffffff';

const STREAM_STYLE: MapLayerStyleDefinition = {
    title: 'Streams',
    layers: [
        { id: 'line', type: 'line', paint: { 'line-color': STREAM_COLOR, 'line-width': STREAM_WIDTH } },
        {
            id: 'label',
            type: 'symbol',
            layout: {
                'text-field': ['to-string', ['get', 'StreamName']],
                'text-font': [MAP_FONT_BOLD_ITALIC],
                'text-size': 12,
                'symbol-placement': 'line',
                'symbol-spacing': 150,
                'text-max-angle': 15,
            },
            paint: { 'text-color': STREAM_LABEL_COLOR, 'text-halo-color': STREAM_LABEL_HALO_COLOR, 'text-halo-width': 3 },
        },
    ],
    legend: [{ label: 'Stream', stroke: STREAM_COLOR }],
};

/** Every served layer's styles, by variant name. A layer key with no entry here does not compile. */
export const MAP_LAYER_STYLES = {
    // Named outright: the generated MapLayerKey gives its values the type of the whole list, which a computed key loses.
    Watersheds: { outline: WATERSHED_OUTLINE_STYLE },
    Streams: { stream: STREAM_STYLE },
} satisfies Record<MapLayerKey, Record<string, MapLayerStyleDefinition>>;

export function getMapLayerStyle(layerKey: MapLayerKey, styleVariant: string): MapLayerStyleDefinition | null {
    const variants: Record<string, MapLayerStyleDefinition> = MAP_LAYER_STYLES[layerKey] ?? {};
    return variants[styleVariant] ?? null;
}

export function listMapLayerStyles(): { layerKey: MapLayerKey; styleVariant: string; definition: MapLayerStyleDefinition }[] {
    return Object.entries(MAP_LAYER_STYLES).flatMap(([layerKey, variants]) =>
        Object.entries(variants as Record<string, MapLayerStyleDefinition>).map(([styleVariant, definition]) => ({ layerKey: layerKey as MapLayerKey, styleVariant, definition }))
    );
}

/** The style's own filter and the caller's, both applied. */
export function combineFilters(styleFilter: FilterSpecification | undefined, callerFilter: FilterSpecification | null | undefined): FilterSpecification | null {
    if (styleFilter && callerFilter) {
        return ['all', styleFilter, callerFilter] as unknown as FilterSpecification;
    }
    return styleFilter ?? callerFilter ?? null;
}

/**
 * Keeps the shapes whose `property` is one of `ids`: the records a page is about, say.
 * `undefined` keeps everything (the caller sees it all); an empty list keeps nothing.
 */
export function keepIDsFilter(property: string, ids: readonly number[] | undefined): FilterSpecification | null {
    return ids === undefined ? null : (['in', ['get', property], ['literal', [...ids]]] as unknown as FilterSpecification);
}

/** The id suffix of the unseen fill `withClickTarget` adds. */
export const CLICK_TARGET_LAYER_ID = 'click-target';

/**
 * The style with an unseen fill under it, where it has no fill of its own, so that a click anywhere inside
 * a shape lands on the shape. A style that only outlines (the watersheds) otherwise
 * takes clicks on its lines alone. The fill keeps to the zooms the style draws at: what can't be seen
 * can't be clicked.
 */
export function withClickTarget(definition: MapLayerStyleDefinition): MapLayerStyleDefinition {
    if (definition.layers.some((layer) => layer.type === 'fill')) {
        return definition;
    }
    const lowestZoom = Math.min(...definition.layers.map((layer) => layer.minzoom ?? 0));
    const clickTarget: MapLayerStyleLayer = {
        id: CLICK_TARGET_LAYER_ID,
        type: 'fill',
        filter: ['==', ['geometry-type'], 'Polygon'] as unknown as FilterSpecification,
        paint: { 'fill-color': '#000000', 'fill-opacity': 0 },
        ...(lowestZoom > 0 ? { minzoom: lowestZoom } : {}),
    };
    // Underneath the style's own layers.
    return { ...definition, layers: [clickTarget, ...definition.layers] };
}

/** The id suffix of the fill `withHover` adds, and how strongly it fills the shape under the pointer. */
export const HOVER_LAYER_ID = 'hover';
export const HOVER_FILL_OPACITY = 0.3;

/**
 * The style with one more fill that shows only on the shape the pointer is over, so a shape that takes
 * clicks answers the pointer before it is clicked. It is filled in the style's own colour (its fill's, or
 * for a style that only outlines, its line's), which reads as the shape's colour deepening. A style too
 * pale for that to show names a colour of its own (`hoverColor`).
 *
 * Which shape is under the pointer is feature state under `stateKey`, which the layer component sets. A
 * change of state repaints the shape and nothing else; a filter would rebuild every tile on screen at each
 * move of the pointer. Feature state needs the source to give its features ids (`promoteId`).
 */
export function withHover(definition: MapLayerStyleDefinition, stateKey: string): MapLayerStyleDefinition {
    const paintOf = (layer: MapLayerStyleLayer): Record<string, unknown> => (layer.paint ?? {}) as Record<string, unknown>;
    const fill = definition.layers.find(
        (layer) => layer.type === 'fill' && layer.id !== CLICK_TARGET_LAYER_ID && paintOf(layer)['fill-color'] != null && paintOf(layer)['fill-pattern'] == null
    );
    const line = definition.layers.find((layer) => layer.type === 'line' && paintOf(layer)['line-color'] != null);
    const ownColor = (fill ? paintOf(fill)['fill-color'] : line ? paintOf(line)['line-color'] : '#000000') as NonNullable<FillLayerSpecification['paint']>['fill-color'];
    const color = definition.hoverColor ?? ownColor;
    const lowestZoom = Math.min(...definition.layers.map((layer) => layer.minzoom ?? 0));
    const hover: MapLayerStyleLayer = {
        id: HOVER_LAYER_ID,
        type: 'fill',
        filter: ['==', ['geometry-type'], 'Polygon'] as unknown as FilterSpecification,
        paint: {
            'fill-color': color,
            'fill-opacity': ['case', ['boolean', ['feature-state', stateKey], false], HOVER_FILL_OPACITY, 0] as unknown as ExpressionSpecification,
        },
        ...(lowestZoom > 0 ? { minzoom: lowestZoom } : {}),
    };
    // Over the shapes and their outlines, under any labels and arrowheads.
    const firstSymbol = definition.layers.findIndex((layer) => layer.type === 'symbol');
    const at = firstSymbol < 0 ? definition.layers.length : firstSymbol;
    return { ...definition, layers: [...definition.layers.slice(0, at), hover, ...definition.layers.slice(at)] };
}

/** Complete MapLibre layers for a style: ids prefixed, and the source and source layer filled in. */
export function toLayerSpecifications(
    definition: MapLayerStyleDefinition,
    idPrefix: string,
    sourceID: string,
    sourceLayer: string,
    callerFilter: FilterSpecification | null = null
): LayerSpecification[] {
    return definition.layers.map((layer) => {
        const specification = { ...layer, 'id': `${idPrefix}-${layer.id}`, 'source': sourceID, 'source-layer': sourceLayer } as
            | FillLayerSpecification
            | LineLayerSpecification
            | CircleLayerSpecification
            | SymbolLayerSpecification;
        const filter = combineFilters(layer.filter, callerFilter);
        if (filter) {
            specification.filter = filter;
        } else {
            delete specification.filter;
        }
        return specification;
    });
}
