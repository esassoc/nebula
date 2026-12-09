import { AfterViewInit, ChangeDetectionStrategy, Component, computed, effect, ElementRef, input, OnDestroy, output, signal, untracked, viewChild } from '@angular/core';
import {
    FullscreenControl,
    LngLatBoundsLike,
    Map as MapLibreMap,
    MapSourceDataEvent,
    NavigationControl,
    PaddingOptions,
    ScaleControl,
    setWorkerUrl,
    StyleSpecification,
} from 'maplibre-gl';
import { isSameMapBounds, MapBounds } from 'src/app/shared/components/map/map-bounds';
import { mapGlyphsUrl } from 'src/app/shared/components/map/map-glyphs';
import { drawStyleImage, STYLE_IMAGE_PIXEL_RATIO } from 'src/app/shared/components/map/map-style-images';

/** South Orange County, CA: the box around the watersheds the app covers. */
export const DEFAULT_BOUNDS: MapBounds = [-117.96363830566408, 33.444047234512354, -117.23030090332033, 33.73005042840439];

export type BasemapKey = 'aerial' | 'street' | 'terrain' | 'hillshade';

interface Basemap {
    key: BasemapKey;
    label: string;
    tiles: string;
    /** The last zoom the server has real tiles for, when that is short of BASEMAP_MAX_NATIVE_ZOOM. */
    maxNativeZoom?: number;
}

/** Esri serves these basemaps to zoom 18; past that the map stretches the last level, up to MAX_ZOOM. */
const BASEMAP_MAX_NATIVE_ZOOM = 18;
const MAX_ZOOM = 22;

/**
 * The Esri raster basemaps.
 * Hillshade is the shaded relief under Esri's topographic map, with no labels. Over Orange County its
 * server has tiles to zoom 15 and answers closer in with a "no data" picture, so the map stretches level 15.
 */
const BASEMAPS: readonly Basemap[] = [
    { key: 'aerial', label: 'Aerial', tiles: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}' },
    { key: 'street', label: 'Street', tiles: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}' },
    { key: 'terrain', label: 'Terrain', tiles: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}' },
    { key: 'hillshade', label: 'Hillshade', tiles: 'https://wtb.maptiles.arcgis.com/arcgis/rest/services/World_Topo_Base/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 15 },
];

/** A layer has to have been loading this long before the map says so: most finish sooner, and a flicker says nothing. */
const LOADING_NOTE_DELAY_MS = 400;

const basemapLayerID = (key: BasemapKey) => `basemap-${key}`;

/**
 * Esri's roads and road names on a clear background, laid over the basemap. It is for the aerial basemap,
 * which names nothing, and is off until asked for.
 */
const STREET_LABELS_ID = 'overlay-street-labels';
const STREET_LABELS_TILES = 'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}';

function buildBasemapStyle(visibleBasemap: BasemapKey, streetLabelsOn: boolean): StyleSpecification {
    return {
        version: 8,
        // The fonts a layer's text label can use are the app's own files; see map-glyphs.ts.
        glyphs: mapGlyphsUrl(document.baseURI),
        sources: {
            ...Object.fromEntries(
                BASEMAPS.map((basemap) => [
                    basemapLayerID(basemap.key),
                    { type: 'raster', tiles: [basemap.tiles], tileSize: 256, maxzoom: basemap.maxNativeZoom ?? BASEMAP_MAX_NATIVE_ZOOM, attribution: 'Tiles &copy; Esri' },
                ])
            ),
            [STREET_LABELS_ID]: { type: 'raster', tiles: [STREET_LABELS_TILES], tileSize: 256, maxzoom: BASEMAP_MAX_NATIVE_ZOOM, attribution: 'Tiles &copy; Esri' },
        },
        // Every basemap, and the street labels over them, is in the style from the start and switched by
        // visibility, so changing basemap never disturbs the layers added on top. A source nothing shows
        // fetches no tiles.
        layers: [
            ...BASEMAPS.map((basemap) => ({
                id: basemapLayerID(basemap.key),
                type: 'raster' as const,
                source: basemapLayerID(basemap.key),
                layout: { visibility: basemap.key === visibleBasemap ? ('visible' as const) : ('none' as const) },
            })),
            { id: STREET_LABELS_ID, type: 'raster', source: STREET_LABELS_ID, layout: { visibility: streetLabelsOn ? 'visible' : 'none' } },
        ],
    };
}

/** MapLibre GL JS 6 draws with WebGL2 only. */
function isWebGLAvailable(): boolean {
    try {
        return !!document.createElement('canvas').getContext('webgl2');
    } catch {
        return false;
    }
}

let workerUrlIsSet = false;

/**
 * MapLibre loads its worker as a module from a URL beside its own module, which a bundled build no longer has.
 * angular.json copies the worker and the chunk it imports to assets/maplibre/, and this points MapLibre there.
 */
function setWorkerUrlOnce(): void {
    if (!workerUrlIsSet) {
        setWorkerUrl(new URL('assets/maplibre/maplibre-gl-worker.mjs', document.baseURI).href);
        workerUrlIsSet = true;
    }
}

/**
 * A MapLibre GL map on the Esri basemaps, with a basemap picker and the standard controls. It emits the map
 * once the style has loaded; the page then adds layers with `map-layer` components or directly.
 *
 * The app runs without zone.js change detection, so state lives in signals that MapLibre callbacks set directly.
 */
@Component({
    selector: 'nebula-maplibre-map',
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './nebula-maplibre-map.component.html',
    styleUrl: './nebula-maplibre-map.component.scss',
})
export class NebulaMaplibreMapComponent implements AfterViewInit, OnDestroy {
    private readonly frame = viewChild<ElementRef<HTMLDivElement>>('frame');
    private readonly container = viewChild<ElementRef<HTMLDivElement>>('container');

    /** Any CSS height. */
    public readonly height = input('600px');
    /**
     * Where the map opens: [west, south, east, north]. Given a different box later (the record the page shows
     * has changed shape, say), the map moves to it. Giving the same numbers again leaves the map where the
     * user has put it.
     */
    public readonly bounds = input<MapBounds>(DEFAULT_BOUNDS);
    /**
     * Room left between `bounds` and the map's edge, in pixels. Give more at the top when a pin sits on the
     * top edge of the bounds: a pin is drawn above the point it marks.
     */
    public readonly boundsPadding = input<number | PaddingOptions>(20);
    public readonly initialBasemap = input<BasemapKey>('street');
    /** The basemaps the picker offers, in the order given. */
    public readonly basemapKeys = input<readonly BasemapKey[]>(['aerial', 'street', 'terrain', 'hillshade']);
    /** The basemap picker in the map's top right corner. A small map has no room for it. */
    public readonly showBasemapPicker = input(true);
    /** The furthest out the map zooms. Left unset, it zooms out to the whole world. */
    public readonly minZoom = input<number | null>(null);
    /**
     * Leave the mouse wheel to the page, and zoom the map only while Ctrl (or Cmd) is held; the map says so
     * when the wheel is turned over it. For a map in the middle of a page that scrolls past it. Read once,
     * when the map is made. A touch screen always works this way: one finger scrolls the page, two move the map.
     */
    public readonly wheelZoomNeedsKey = input(false);

    /** The map, once its style has loaded and layers can be added. */
    public readonly mapReady = output<MapLibreMap>();

    public readonly basemaps = computed(() => this.basemapKeys().flatMap((key) => BASEMAPS.filter((basemap) => basemap.key === key)));
    public readonly activeBasemap = signal<BasemapKey>('street');
    /** Whether road names are laid over the basemap. The switch for it sits beside the basemap picker. */
    public readonly streetLabelsOn = signal(false);
    /**
     * True while a layer drawn from tiles (a served layer, the stormwater network) has been fetching them
     * for longer than a moment. The basemap is left out: it loads on every move of the map, in plain sight.
     */
    public readonly isLoadingLayers = signal(false);
    public readonly webglAvailable = signal(isWebGLAvailable());
    /** Null until the style has loaded. */
    public readonly map = signal<MapLibreMap | null>(null);

    private mapInstance: MapLibreMap | null = null;
    private resizeObserver: ResizeObserver | null = null;
    /** The box the map was last put on, so the same box given again doesn't undo the user's panning. */
    private shownBounds: MapBounds | null = null;
    /**
     * True until the user, or a layer, moves the map off the box it opened on. While it is, a change in the
     * map's size (the layout settling, a panel beside it opening) fits the box again; once it isn't, the
     * map stays where it was put.
     */
    private isOnOpeningView = true;
    /** Set while this component moves the map itself, which is not someone moving it off the opening view. */
    private isMovingItself = false;
    /** The tile sources, other than the basemap's, with tiles on their way. */
    private readonly loadingSourceIDs = new Set<string>();
    private loadingNoteTimer: ReturnType<typeof setTimeout> | null = null;

    constructor() {
        effect(() => {
            const bounds = this.bounds();
            const map = this.map();
            if (!map || isSameMapBounds(bounds, this.shownBounds)) {
                return;
            }
            this.shownBounds = bounds;
            untracked(() => this.moveItself(map, () => map.fitBounds(bounds as LngLatBoundsLike, { ...this.boundsFit(), animate: false })));
            this.isOnOpeningView = true;
        });
    }

    /**
     * How `bounds` is fitted. A box around one point, or around nothing wider than a few feet, would
     * otherwise put the map at its closest zoom, where the basemap is a blur; the fit stops at the
     * basemap's last real level.
     */
    private boundsFit(): { padding: number | PaddingOptions; maxZoom: number } {
        return { padding: this.boundsPadding(), maxZoom: BASEMAP_MAX_NATIVE_ZOOM };
    }

    private moveItself(map: MapLibreMap, move: () => void): void {
        this.isMovingItself = true;
        try {
            move();
        } finally {
            this.isMovingItself = false;
        }
    }

    /** The map measures its container once, when created; when its size changes it has to measure again. */
    private onResize(map: MapLibreMap, container: HTMLElement): void {
        this.moveItself(map, () => {
            map.resize();
            // A hidden map has no size to fit a box to; it is fitted when it is shown again.
            if (this.isOnOpeningView && this.shownBounds && container.clientWidth > 0 && container.clientHeight > 0) {
                map.fitBounds(this.shownBounds as LngLatBoundsLike, { ...this.boundsFit(), animate: false });
            }
        });
    }

    public ngAfterViewInit(): void {
        const container = this.container()?.nativeElement;
        if (!this.webglAvailable() || !container) {
            return;
        }

        setWorkerUrlOnce();
        this.activeBasemap.set(this.initialBasemap());

        let map: MapLibreMap;
        this.shownBounds = this.bounds();
        try {
            map = new MapLibreMap({
                container,
                style: buildBasemapStyle(this.activeBasemap(), this.streetLabelsOn()),
                bounds: this.shownBounds as LngLatBoundsLike,
                fitBoundsOptions: this.boundsFit(),
                maxZoom: MAX_ZOOM,
                ...(this.minZoom() != null ? { minZoom: this.minZoom()! } : {}),
                attributionControl: { compact: true },
                // North stays up.
                dragRotate: false,
                pitchWithRotate: false,
                touchPitch: false,
                // On a touch device one finger scrolls the page and two move the map; a mouse keeps plain
                // wheel zoom unless the page asked otherwise.
                cooperativeGestures: this.wheelZoomNeedsKey() || window.matchMedia('(pointer: coarse)').matches,
            });
        } catch (error) {
            // A browser can offer WebGL2 and still refuse a context (blocked GPU, too many contexts).
            console.error('The map could not be created.', error);
            this.webglAvailable.set(false);
            return;
        }
        this.mapInstance = map;
        map.touchZoomRotate.disableRotation();

        map.addControl(new NavigationControl({ showCompass: false }), 'top-left');
        // Fullscreen takes the whole frame, so the basemap picker and anything projected over the map come along.
        map.addControl(new FullscreenControl({ container: this.frame()?.nativeElement }), 'top-left');
        map.addControl(new ScaleControl({ unit: 'imperial' }), 'bottom-left');

        // A style can fill a shape with a hatch or put arrowheads along a line. The layer components give the
        // map those pictures before adding a layer that uses one (map-style-images.ts); this is the safety
        // net for a layer added some other way. It comes too late for tiles already built without the picture.
        map.on('styleimagemissing', (event) => {
            const image = map.hasImage(event.id) ? null : drawStyleImage(event.id);
            if (image) {
                map.addImage(event.id, image, { pixelRatio: STYLE_IMAGE_PIXEL_RATIO });
            }
        });

        map.on('load', () => {
            this.map.set(map);
            this.applyBasemap();
            this.applyStreetLabels();
            this.mapReady.emit(map);
        });

        map.on('movestart', () => {
            if (!this.isMovingItself) {
                this.isOnOpeningView = false;
            }
        });

        map.on('sourcedataloading', (event) => this.onSourceLoading(map, event));
        map.on('sourcedata', (event) => {
            if (event.isSourceLoaded) {
                this.setSourceLoading(event.sourceId, false);
            }
        });
        // Nothing left to fetch or draw. A tile that failed, or a source taken off the map while it was
        // loading, never reports itself loaded; this is what ends the note for those.
        map.on('idle', () => {
            this.loadingSourceIDs.clear();
            this.refreshLoadingNote();
        });

        this.resizeObserver = new ResizeObserver(() => {
            if (this.mapInstance) {
                this.onResize(this.mapInstance, container);
            }
        });
        this.resizeObserver.observe(container);
    }

    public setBasemap(key: BasemapKey): void {
        this.activeBasemap.set(key);
        // Before the style has loaded there are no layers to switch; the load handler applies the choice.
        if (this.map()) {
            this.applyBasemap();
        }
    }

    private applyBasemap(): void {
        const active = this.activeBasemap();
        for (const basemap of BASEMAPS) {
            this.mapInstance?.setLayoutProperty(basemapLayerID(basemap.key), 'visibility', basemap.key === active ? 'visible' : 'none');
        }
    }

    private onSourceLoading(map: MapLibreMap, event: MapSourceDataEvent): void {
        const sourceID = event.sourceId;
        if (!sourceID || sourceID === STREET_LABELS_ID || BASEMAPS.some((basemap) => basemapLayerID(basemap.key) === sourceID)) {
            return;
        }
        // Shapes a page hands the map as GeoJSON are already in the browser; only tiles are waited for.
        const type = map.getSource(sourceID)?.type;
        if (type === 'vector' || type === 'raster') {
            this.setSourceLoading(sourceID, true);
        }
    }

    private setSourceLoading(sourceID: string, isLoading: boolean): void {
        if (isLoading) {
            this.loadingSourceIDs.add(sourceID);
        } else {
            this.loadingSourceIDs.delete(sourceID);
        }
        this.refreshLoadingNote();
    }

    /** The note comes up once something has been loading for a moment, and goes as soon as nothing is. */
    private refreshLoadingNote(): void {
        if (this.loadingSourceIDs.size === 0) {
            if (this.loadingNoteTimer != null) {
                clearTimeout(this.loadingNoteTimer);
                this.loadingNoteTimer = null;
            }
            this.isLoadingLayers.set(false);
        } else if (this.loadingNoteTimer == null && !this.isLoadingLayers()) {
            this.loadingNoteTimer = setTimeout(() => {
                this.loadingNoteTimer = null;
                this.isLoadingLayers.set(this.loadingSourceIDs.size > 0);
            }, LOADING_NOTE_DELAY_MS);
        }
    }

    public toggleStreetLabels(): void {
        this.streetLabelsOn.update((on) => !on);
        // As with the basemap: before the style has loaded, the load handler applies the choice.
        if (this.map()) {
            this.applyStreetLabels();
        }
    }

    private applyStreetLabels(): void {
        this.mapInstance?.setLayoutProperty(STREET_LABELS_ID, 'visibility', this.streetLabelsOn() ? 'visible' : 'none');
    }

    public ngOnDestroy(): void {
        if (this.loadingNoteTimer != null) {
            clearTimeout(this.loadingNoteTimer);
            this.loadingNoteTimer = null;
        }
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.mapInstance?.remove();
        this.mapInstance = null;
    }
}
