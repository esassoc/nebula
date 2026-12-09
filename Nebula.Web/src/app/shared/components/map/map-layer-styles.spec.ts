import { expression, StyleSpecification, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import { MAP_GLYPH_FONT_STACKS, mapGlyphsUrl } from 'src/app/shared/components/map/map-glyphs';
import {
    CLICK_TARGET_LAYER_ID,
    getMapLayerStyle,
    HOVER_FILL_OPACITY,
    HOVER_LAYER_ID,
    keepIDsFilter,
    listMapLayerStyles,
    MapLayerStyleDefinition,
    MapLayerStyleLayer,
    SELECTED_WATERSHED_FILL_OPACITY,
    selectedWatershedLegendRow,
    selectedWatershedStyleLayers,
    toLayerSpecifications,
    WATERSHED_LABEL_MIN_ZOOM,
    WATERSHED_MIN_ZOOM,
    withClickTarget,
    withHover,
} from 'src/app/shared/components/map/map-layer-styles';
import { MapLayerKey } from 'src/app/shared/generated/model/map-layer-key';

/** The style's layers on a stand-in vector source, as the layer component would add them to a map. */
function asStyle(definition: MapLayerStyleDefinition): StyleSpecification {
    return {
        version: 8,
        // As the map's own style has.
        glyphs: mapGlyphsUrl('https://example.invalid/'),
        sources: { layer: { type: 'vector', tiles: ['https://example.invalid/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 } },
        layers: toLayerSpecifications(definition, 'test', 'layer', 'layer'),
    };
}

/** What a style expression gives for a shape with these attributes. */
function evaluate(value: unknown, properties: Record<string, unknown>): unknown {
    // The second argument only names where the expression sits in a style, for error messages.
    const parsed = expression.createExpression(value, 'layers[0].layout.text-field');
    if (parsed.result !== 'success') {
        throw new Error(parsed.value.map((error) => error.message).join('; '));
    }
    return parsed.value.evaluate({ zoom: 12 }, { type: 3, properties } as any);
}

/** Every text label must name a font the app ships glyphs for: MapLibre draws nothing for any other. */
function expectLabelsUseShippedFonts(layers: MapLayerStyleLayer[]): void {
    for (const layer of layers) {
        if (layer.type !== 'symbol' || layer.layout?.['text-field'] === undefined) {
            continue;
        }
        // Named outright: MapLibre's default fonts are not among the app's glyph files.
        const fonts = layer.layout['text-font'];
        expect(Array.isArray(fonts) && fonts.length > 0, layer.id).toBe(true);
        for (const font of fonts as string[]) {
            expect(MAP_GLYPH_FONT_STACKS, layer.id).toContain(font);
        }
    }
}

describe('map layer styles', () => {
    const styles = listMapLayerStyles();

    it('defines at least one style for every layer key', () => {
        for (const layerKey of Object.values(MapLayerKey)) {
            expect(
                styles.some((style) => style.layerKey === layerKey),
                layerKey
            ).toBe(true);
        }
    });

    for (const { layerKey, styleVariant, definition } of styles) {
        describe(`${layerKey} / ${styleVariant}`, () => {
            it('is a valid MapLibre style', () => {
                const errors = validateStyleMin(asStyle(definition));
                expect(errors.map((error) => error.message)).toEqual([]);
            });

            it('is still valid with a caller filter combined in', () => {
                const style = asStyle(definition);
                style.layers = toLayerSpecifications(definition, 'test', 'layer', 'layer', ['==', ['get', 'WatershedID'], 1]);
                expect(validateStyleMin(style).map((error) => error.message)).toEqual([]);
            });

            it('is still valid as a layer that takes clicks, with its click target and hover fill', () => {
                const clickable = withHover(withClickTarget(definition), 'hover1');
                expect(clickable.layers.filter((layer) => layer.id === HOVER_LAYER_ID).length).toBe(1);
                expect(validateStyleMin(asStyle(clickable)).map((error) => error.message)).toEqual([]);
            });

            it('has a legend row for something it draws, with unique labels', () => {
                expect(definition.legend.length).toBeGreaterThan(0);
                const labels = definition.legend.map((row) => row.label);
                expect(new Set(labels).size).toBe(labels.length);
                for (const row of definition.legend) {
                    expect(row.fill ?? row.stroke, row.label).toBeTruthy();
                }
            });

            it('can be looked up by layer key and variant', () => {
                expect(getMapLayerStyle(layerKey, styleVariant)).toBe(definition);
            });

            it('labels only in a font the map has glyphs for', () => {
                expectLabelsUseShippedFonts(definition.layers);
            });
        });
    }

    it('asks for glyphs from the app\'s own assets, leaving MapLibre\'s placeholders as they are', () => {
        expect(mapGlyphsUrl('https://example.invalid/app/')).toBe('https://example.invalid/app/assets/glyphs/{fontstack}/{range}.pbf');
    });

    it('rejects a broken style, so a passing check above means something', () => {
        const style = asStyle(getMapLayerStyle(MapLayerKey.Watersheds, 'outline'));
        (style.layers[0] as any).paint = { 'line-color': ['get'], 'not-a-property': 1 };
        expect(validateStyleMin(style).length).toBeGreaterThan(0);
    });

    it('outlines the watersheds, and not from so far out that they are a speck', () => {
        const outline = getMapLayerStyle(MapLayerKey.Watersheds, 'outline');

        expect(outline.layers.map((layer) => layer.type)).toEqual(['line']);
        expect(outline.layers[0].minzoom).toBe(WATERSHED_MIN_ZOOM);
    });

    it('fills, outlines and names a selected watershed, the name close in only', () => {
        const layers = selectedWatershedStyleLayers();
        const definition: MapLayerStyleDefinition = { title: 'Selected Watershed', layers, legend: [selectedWatershedLegendRow('Selected Watershed')] };

        expect(validateStyleMin(asStyle(definition)).map((error) => error.message)).toEqual([]);
        expect(layers.map((layer) => layer.type)).toEqual(['fill', 'line', 'symbol']);
        expect((layers[0].paint as Record<string, unknown>)['fill-opacity']).toBe(SELECTED_WATERSHED_FILL_OPACITY);
        expectLabelsUseShippedFonts(layers);

        const label = layers[2];
        expect(label.minzoom).toBe(WATERSHED_LABEL_MIN_ZOOM);
        const textFor = (properties: Record<string, unknown>) => evaluate((label.layout as Record<string, unknown>)['text-field'], properties);
        expect(textFor({ WatershedName: 'Aliso Creek' })).toBe('Aliso Creek');
        // No name, no label: an empty text is not drawn.
        expect(textFor({})).toBe('');
    });

    it('names a stream along its line, and draws one with no name as a line alone', () => {
        const stream = getMapLayerStyle(MapLayerKey.Streams, 'stream');
        const label = stream.layers.find((layer) => layer.type === 'symbol')!;
        const layout = label.layout as Record<string, unknown>;

        expect(stream.layers[0].type).toBe('line');
        expect(layout['symbol-placement']).toBe('line');
        expect(evaluate(layout['text-field'], { StreamName: 'Aliso Creek' })).toBe('Aliso Creek');
        expect(evaluate(layout['text-field'], { StreamName: null })).toBe('');
    });

    it('gives an outline-only style an unseen fill to click on, under its own layers and at the same zooms', () => {
        const outlined = getMapLayerStyle(MapLayerKey.Watersheds, 'outline');
        const clickable = withClickTarget(outlined);

        expect(clickable.layers.map((layer) => layer.id)).toEqual([CLICK_TARGET_LAYER_ID, ...outlined.layers.map((layer) => layer.id)]);
        expect(clickable.layers[0].type).toBe('fill');
        expect(clickable.layers[0].paint).toEqual({ 'fill-color': '#000000', 'fill-opacity': 0 });
        expect(clickable.layers[0].minzoom).toBe(WATERSHED_MIN_ZOOM);
        expect(validateStyleMin(asStyle(clickable)).map((error) => error.message)).toEqual([]);
        // The style itself is not changed: the same definition also draws layers that take no clicks.
        expect(outlined.layers.some((layer) => layer.id === CLICK_TARGET_LAYER_ID)).toBe(false);
    });

    it('leaves a style that already fills its shapes as it is', () => {
        const filled: MapLayerStyleDefinition = { title: 'Selected Watershed', layers: selectedWatershedStyleLayers(), legend: [] };

        expect(withClickTarget(filled)).toBe(filled);
    });

    it('fills the shape under the pointer, and no other, in the style\'s own colour', () => {
        const outlined = getMapLayerStyle(MapLayerKey.Watersheds, 'outline');
        const hoverable = withHover(withClickTarget(outlined), 'hover7');
        const hover = hoverable.layers.find((layer) => layer.id === HOVER_LAYER_ID)!;
        const paint = hover.paint as Record<string, unknown>;

        // An outline-only style has no fill colour to deepen; its line's colour is used.
        const line = outlined.layers.find((layer) => layer.type === 'line')!;
        expect(paint['fill-color']).toEqual((line.paint as Record<string, unknown>)['line-color']);
        expect(hover.minzoom).toBe(WATERSHED_MIN_ZOOM);

        const opacity = expression.createExpression(paint['fill-opacity'], 'layers[0].paint.fill-opacity');
        if (opacity.result !== 'success') {
            throw new Error(opacity.value.map((error) => error.message).join('; '));
        }
        const shape = { type: 3, properties: {} } as any;
        expect(opacity.value.evaluate({ zoom: 12 }, shape, {})).toBe(0);
        expect(opacity.value.evaluate({ zoom: 12 }, shape, { hover7: true })).toBe(HOVER_FILL_OPACITY);
        // Another component's highlight on the same source is not this one's.
        expect(opacity.value.evaluate({ zoom: 12 }, shape, { hover8: true })).toBe(0);
        // The style itself is not changed.
        expect(outlined.layers.some((layer) => layer.id === HOVER_LAYER_ID)).toBe(false);
    });

    it('puts the hover fill over a style\'s shapes and under its labels', () => {
        const layers = withHover(getMapLayerStyle(MapLayerKey.Streams, 'stream'), 'hover1').layers;
        const firstLabel = layers.findIndex((layer) => layer.type === 'symbol');

        expect(firstLabel).toBeGreaterThan(0);
        expect(layers[firstLabel - 1].id).toBe(HOVER_LAYER_ID);
    });

    it('filters a layer to some ids: no list keeps everything, an empty list keeps nothing', () => {
        expect(keepIDsFilter('WatershedID', undefined)).toBeNull();
        expect(keepIDsFilter('WatershedID', [3, 9])).toEqual(['in', ['get', 'WatershedID'], ['literal', [3, 9]]]);
        // Not null: a page with nothing to show must not be shown everything.
        expect(keepIDsFilter('WatershedID', [])).toEqual(['in', ['get', 'WatershedID'], ['literal', []]]);

        const watersheds = getMapLayerStyle(MapLayerKey.Watersheds, 'outline');
        const layers = toLayerSpecifications(watersheds, 'test', 'test-source', 'test-layer', keepIDsFilter('WatershedID', [3, 9]));
        expect(validateStyleMin({ version: 8, sources: { 'test-source': { type: 'vector', tiles: ['https://example.test/{z}/{x}/{y}.pbf'] } }, layers }).map((error) => error.message)).toEqual([]);
    });
});
