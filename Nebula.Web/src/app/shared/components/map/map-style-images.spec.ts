import { describe, expect, it } from 'vitest';

import { arrowImageID } from 'src/app/shared/components/map/map-arrow-image';
import { hatchPatternID } from 'src/app/shared/components/map/map-hatch-pattern';
import { getMapLayerStyle } from 'src/app/shared/components/map/map-layer-styles';
import { addStyleImages, drawStyleImage, STYLE_IMAGE_PIXEL_RATIO, styleImageIDs } from 'src/app/shared/components/map/map-style-images';
import { MapLayerKey } from 'src/app/shared/generated/model/map-layer-key';

/** A stand-in for the map: it remembers the pictures it was given. */
function fakeMap(existing: string[] = []) {
    const added: { id: string; width: number; pixelRatio: number }[] = [];
    const have = new Set(existing);
    return {
        added,
        hasImage: (id: string) => have.has(id),
        addImage: (id: string, image: { width: number }, options: { pixelRatio: number }) => {
            have.add(id);
            added.push({ id, width: image.width, pixelRatio: options.pixelRatio });
        },
    };
}

// None of the app's own layers is hatched or carries arrowheads, so the styles here are made up.
const GREY_HATCH = hatchPatternID('#818181', 8, 1);
const HATCHES_BY_SCORE = ['#ff0000', '#00ff00', '#0000ff', '#ffff00'].map((color) => hatchPatternID(color, 8, 1));
const ARROW = arrowImageID('#0099ab', '#ffffff', 10);

const HATCHED_LAYERS = [{ paint: { 'fill-pattern': GREY_HATCH } }];
const ARROW_LAYERS = [{ layout: { 'icon-image': ARROW, 'symbol-placement': 'line' } }];
/** A hatch chosen by a shape's score, with one for a shape that has none. */
const HATCHED_BY_SCORE_LAYERS = [
    {
        paint: {
            'fill-pattern': ['match', ['get', 'Score'], 1, HATCHES_BY_SCORE[0], 2, HATCHES_BY_SCORE[1], 3, HATCHES_BY_SCORE[2], 4, HATCHES_BY_SCORE[3], GREY_HATCH],
        },
    },
    // The same hatch named a second time is still one picture.
    { paint: { 'fill-pattern': GREY_HATCH } },
];

describe('map style images', () => {
    it('draws a hatch or an arrowhead from its name, and nothing from any other name', () => {
        expect(drawStyleImage(GREY_HATCH)!.width).toBe(8 * STYLE_IMAGE_PIXEL_RATIO);
        expect(drawStyleImage(ARROW)!.height).toBe(10 * STYLE_IMAGE_PIXEL_RATIO + 2 * STYLE_IMAGE_PIXEL_RATIO);
        expect(drawStyleImage('map-pin-orange')).toBe(null);
    });

    it('finds a picture named plainly in a layer\'s paint or layout', () => {
        expect(styleImageIDs(HATCHED_LAYERS)).toEqual([GREY_HATCH]);
        expect(styleImageIDs(ARROW_LAYERS)).toEqual([ARROW]);
    });

    it('finds every picture inside an expression that chooses between them, each once', () => {
        const ids = styleImageIDs(HATCHED_BY_SCORE_LAYERS);

        // One hatch per score, and one for a shape with no score.
        expect(ids.length).toBe(5);
        expect(new Set(ids).size).toBe(5);
        expect(ids.every((id) => id.startsWith('hatch:'))).toBe(true);
    });

    it('finds none in a style drawn with plain colours', () => {
        expect(styleImageIDs(getMapLayerStyle(MapLayerKey.Watersheds, 'outline').layers)).toEqual([]);
        expect(styleImageIDs(getMapLayerStyle(MapLayerKey.Streams, 'stream').layers)).toEqual([]);
        expect(styleImageIDs([{}, { paint: null, layout: undefined }])).toEqual([]);
    });

    it('gives the map the pictures a style needs before its layers are added, and only the ones it lacks', () => {
        const [alreadyThere] = styleImageIDs(HATCHED_BY_SCORE_LAYERS);
        const map = fakeMap([alreadyThere]);

        addStyleImages(map, HATCHED_BY_SCORE_LAYERS);

        expect(map.added.length).toBe(4);
        expect(map.added.some((image) => image.id === alreadyThere)).toBe(false);
        expect(map.added.every((image) => image.pixelRatio === STYLE_IMAGE_PIXEL_RATIO)).toBe(true);

        addStyleImages(map, HATCHED_BY_SCORE_LAYERS);
        expect(map.added.length, 'nothing is added twice').toBe(4);
    });
});
