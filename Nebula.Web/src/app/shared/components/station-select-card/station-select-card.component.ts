import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, computed, effect, signal, untracked, viewChild } from '@angular/core';
import { NgbTypeaheadSelectItemEvent } from '@ng-bootstrap/ng-bootstrap';
import { Popup } from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { merge, Observable, Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged, map } from 'rxjs/operators';
import { LyraService } from 'src/app/services/lyra.service';
import { boundsOfGeoJSON } from 'src/app/shared/components/map/map-bounds';
import { MapGeojsonFeatureClick } from 'src/app/shared/components/map/map-geojson-layer/map-geojson-layer.component';
import { isMapUsable } from 'src/app/shared/components/map/map-layer-order';
import { MapLayerPanelChange, MapLayerPanelItem, panelItemForMapLayer } from 'src/app/shared/components/map/map-layer-panel/map-layer-panel.component';
import { MapLayerComponent } from 'src/app/shared/components/map/map-layer/map-layer.component';
import { MapPinColor } from 'src/app/shared/components/map/map-marker/map-marker.component';
import { outsideOf } from 'src/app/shared/components/map/map-outside-mask';
import { MapPinClick } from 'src/app/shared/components/map/map-point-cluster-layer/map-point-cluster-layer.component';
import { OC_STORMWATER_NETWORK_LEGEND_IMAGE, OC_STORMWATER_NETWORK_TILE_SIZE, OC_STORMWATER_NETWORK_TILES } from 'src/app/shared/components/map/map-raster-sources';
import { MapLayerKey } from 'src/app/shared/generated/model/map-layer-key';
import DateRangeHelpers from 'src/app/shared/helpers/date-range-helpers';
import { WatershedService } from '../../generated';
import { SiteFilterEnum } from '../../models/enums/site-filter.enum';
import { SiteVariable } from '../../models/site-variable';
import {
  CHOSEN_STATION_PIN_COLOR,
  SELECTED_STATION_PIN_COLOR,
  STATION_FILTER_PIN_COLORS,
  STATION_ID_PROPERTY,
  STATION_MAP_MIN_ZOOM,
  STATION_MAP_ZOOM,
  StationFeature,
  stationIDsToShow,
  stationPins,
  SUBBASIN_ID_PROPERTY,
  SUBBASIN_LEGEND,
  SUBBASIN_STYLE_LAYERS,
  subbasinsFromTopoJSON,
  TRIBUTARY_AREA_STYLE_LAYERS,
  upstreamSubbasins,
  WATERSHED_EDGE_STYLE_LAYERS,
  WATERSHED_OUTSIDE_STYLE_LAYERS,
} from './station-map';

/** The watershed the station map opens on and sets apart from the rest of the map. */
const MASK_WATERSHED_NAME = 'Aliso Creek';

const STREAMS_LAYER = 'streams';
const WATERSHEDS_LAYER = 'watersheds';
const STORMWATER_LAYER = 'stormwater';
const SUBBASINS_LAYER = 'subbasins';
const STREAMS_STYLE = 'stream';
const WATERSHEDS_STYLE = 'outline';

function sameList(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((id, index) => id === second[index]);
}

@Component({
    selector: 'station-select-card',
    templateUrl: './station-select-card.component.html',
    styleUrls: ['./station-select-card.component.scss'],
    standalone: false
})
export class StationSelectCardComponent implements OnInit, OnDestroy {
  @Input()
  public defaultSelectedMapFilter: number = SiteFilterEnum.AllSites

  /** The page's selection, kept as a signal so the pins follow it. */
  private readonly chosenVariables = signal<SiteVariable[]>([]);
  @Input()
  set selectedVariables(variables: SiteVariable[]) {
    this.chosenVariables.set(variables ?? []);
  }
  get selectedVariables(): SiteVariable[] {
    return this.chosenVariables();
  }
  @Input()
  public lyraStationAvailableVariablesKey: string = 'variables';
  @Input()
  public variableNamesAllowedToBeAdded: string[] = ['All'];
  @Input()
  public disableAddingVariables: boolean = false;
  @Input()
  public mapHeight: string = '500px';
  @Input()
  public canAddDuplicateVariable: boolean = false;
  @Output()
  public addingVariableEvent = new EventEmitter<SiteVariable>();
  /** The stations have arrived from Lyra, so one can now be picked by its id. */
  @Output()
  public mapAndStationsLoadedEvent = new EventEmitter();

  /** The selected station's record, as Lyra lists it. */
  public selectedStationProperties = signal<any>(null);
  public selectedSiteAvailableVariables = signal<SiteVariable[]>([]);
  public selectedSiteStation = signal<string>(null);
  public selectedSiteDescription = signal<string>(null);
  public selectedSiteShortName = signal<string>(null);
  public canViewTributaryArea = signal(false);
  /** True while the selected station's tributary area is drawn. */
  public canZoomTributaryArea = signal(false);

  public stationFilterTypes = signal<StationFilterSelect[]>([]);
  public selectedStationFilter = signal<StationFilterSelect>(null);

  public searchText: string;
  // Pushed on input focus so the typeahead re-opens with the current term.
  public searchFocus$ = new Subject<string>();

  //#region map
  public readonly MapLayerKey = MapLayerKey;
  public readonly streamsStyle = STREAMS_STYLE;
  public readonly watershedsStyle = WATERSHEDS_STYLE;
  public readonly minZoom = STATION_MAP_MIN_ZOOM;
  public readonly stormwaterTiles = OC_STORMWATER_NETWORK_TILES;
  public readonly stormwaterTileSize = OC_STORMWATER_NETWORK_TILE_SIZE;
  public readonly watershedOutsideStyleLayers = WATERSHED_OUTSIDE_STYLE_LAYERS;
  public readonly watershedEdgeStyleLayers = WATERSHED_EDGE_STYLE_LAYERS;
  public readonly subbasinStyleLayers = SUBBASIN_STYLE_LAYERS;
  public readonly tributaryAreaStyleLayers = TRIBUTARY_AREA_STYLE_LAYERS;
  public readonly stationIDProperty = STATION_ID_PROPERTY;
  public readonly selectedPinColor = SELECTED_STATION_PIN_COLOR;

  /** Null until the map's style has loaded. */
  public readonly map = signal<MapLibreMap | null>(null);
  public readonly showStreams = signal(true);
  public readonly showWatersheds = signal(true);
  public readonly showStormwater = signal(false);
  public readonly showSubbasins = signal(false);

  /** The watershed's shape, from the API. */
  public readonly watershed = signal<GeoJSON.GeoJSON | null>(null);
  public readonly outsideWatershed = computed(() => outsideOf(this.watershed()));
  /** Lyra's regional subbasins. */
  public readonly subbasins = signal<GeoJSON.FeatureCollection | null>(null);
  /** Every station Lyra lists. */
  private readonly stations = signal<StationFeature[]>([]);

  private readonly chosenStationIDs = computed(() => new Set(this.chosenVariables().map(x => x.station)));
  /**
   * The same list for as long as the same stations are shown: picking a station that already has a pin
   * then leaves the pins as they are, where a new list would have the map draw them all again.
   */
  private readonly shownStationIDs = computed(
    () => stationIDsToShow(this.stations(), this.selectedStationFilter()?.Stations ?? [], this.chosenStationIDs(), this.selectedSiteStation()),
    { equal: sameList }
  );
  public readonly pins = computed(() => stationPins(this.stations(), this.shownStationIDs()));
  /** A pin is green while its station has data in the selection; otherwise it takes the filter's colour. */
  public readonly pinColorFor = computed(() => {
    const chosen = this.chosenStationIDs();
    const filterColor: MapPinColor = STATION_FILTER_PIN_COLORS[this.selectedStationFilter()?.SiteFilterEnum ?? SiteFilterEnum.AllSites];
    return (properties: Record<string, unknown>): MapPinColor => chosen.has(properties[STATION_ID_PROPERTY] as string) ? CHOSEN_STATION_PIN_COLOR : filterColor;
  });
  public readonly pinLabel = (properties: Record<string, unknown>): string => String(properties.stname ?? properties[STATION_ID_PROPERTY] ?? 'Station');

  public readonly tributaryArea = computed(() =>
    this.canZoomTributaryArea() ? upstreamSubbasins(this.subbasins(), this.selectedStationProperties()?.upstream) : null
  );

  private readonly streamsLayer = viewChild<MapLayerComponent>('streamsLayer');
  private readonly watershedsLayer = viewChild<MapLayerComponent>('watershedsLayer');

  public readonly panelItems = computed<MapLayerPanelItem[]>(() => [
    panelItemForMapLayer(STREAMS_LAYER, MapLayerKey.Streams, STREAMS_STYLE, this.showStreams(), this.streamsLayer()),
    panelItemForMapLayer(WATERSHEDS_LAYER, MapLayerKey.Watersheds, WATERSHEDS_STYLE, this.showWatersheds(), this.watershedsLayer()),
    { key: STORMWATER_LAYER, title: 'Stormwater Network', visible: this.showStormwater(), legendImageUrl: OC_STORMWATER_NETWORK_LEGEND_IMAGE },
    { key: SUBBASINS_LAYER, title: 'Regional Subbasins', visible: this.showSubbasins(), legend: SUBBASIN_LEGEND },
  ]);

  private hasOpenedOnWatershed = false;
  /** The popup naming the subbasin last clicked. */
  private subbasinPopup: Popup | null = null;
  //#endregion

  constructor(
    private watershedService: WatershedService,
    private lyraService: LyraService
  ) {
    // The map opens on the middle of the watershed, once both it and the watershed's shape are here.
    effect(() => {
      const map = this.map();
      const bounds = boundsOfGeoJSON(this.watershed());
      if (!map || !bounds || this.hasOpenedOnWatershed) {
        return;
      }
      this.hasOpenedOnWatershed = true;
      const [west, south, east, north] = bounds;
      untracked(() => map.jumpTo({ center: [(west + east) / 2, (south + north) / 2], zoom: STATION_MAP_ZOOM }));
    });
  }

  public ngOnInit(): void {
    this.watershedService.watershedsWatershedNameGetWatershedMaskGet(MASK_WATERSHED_NAME).subscribe(maskString => {
      this.watershed.set(JSON.parse(maskString));
    });

    this.lyraService.getRSBTopoJson().subscribe(topoJSON => {
      this.subbasins.set(subbasinsFromTopoJSON(topoJSON));
    });

    this.lyraService.getSiteLocationGeoJson().subscribe(sites => {
      const stations: StationFeature[] = sites.features;
      stations.forEach(x => {
        if (x.properties.nearest_rainfall_station != null) {
          x.properties.nearest_rainfall_station_info = stations.filter(y => y.properties.station === x.properties.nearest_rainfall_station)[0].properties;
        }
      });
      this.stations.set(stations);
      this.setupStationFilters();

      this.selectedStationFilter.set(this.stationFilterTypes().filter(x => x.SiteFilterEnum == this.defaultSelectedMapFilter)[0]);
      this.mapAndStationsLoadedEvent.emit();
    });
  }

  public ngOnDestroy(): void {
    this.subbasinPopup?.remove();
  }

  public externalAddSiteVariableReturnMessageIfFailed(station:string, variableName:string) : string {
    const selectedStation = this.stations().filter(x => x.properties.station == station)[0];
    if (selectedStation == null || selectedStation == undefined) {
      return `Could not find station with ID:${station}`;
    }

    const stationAvailableVariables = this.getAvailableVariables(selectedStation.properties);
    if (stationAvailableVariables == null || stationAvailableVariables == undefined || stationAvailableVariables.length == 0) {
      return `Station with ID:${station} has no available variables`
    }

    const selectedVariable = stationAvailableVariables.filter(x => x.variable == variableName)[0];
    if (selectedVariable == null || selectedVariable == undefined) {
      return  `Station with ID:${station} does not have an available variable that is associated with the key:${variableName}`;
    }
    
    this.addVariableToSelection(stationAvailableVariables.filter(x => x.variable == variableName)[0]);
  }

  public updateSelectedStation(selectedStationProperties: any) {
    this.selectedSiteAvailableVariables.set(this.getAvailableVariables(selectedStationProperties));
    this.canViewTributaryArea.set(!!selectedStationProperties.upstream);
    this.selectedSiteDescription.set(selectedStationProperties.stname);
    this.selectedSiteShortName.set(selectedStationProperties.shortname);
    this.selectedSiteStation.set(selectedStationProperties.station);
  }

  public getAvailableVariables(featureProperties: any) : SiteVariable[] {
    const availableVariables = [];
    const baseSiteVariable = new SiteVariable(
      {
        stationShortName: featureProperties.shortname,
        station: featureProperties.station,
        nearestRainfallStationInfo: {
          stationLongName: featureProperties.nearest_rainfall_station_info.stname,
          station: featureProperties.nearest_rainfall_station_info.station
        }
      });

    if (featureProperties[this.lyraStationAvailableVariablesKey] == null || featureProperties[this.lyraStationAvailableVariablesKey].length == 0) {
      return availableVariables;
    }

    for (const variableName of featureProperties[this.lyraStationAvailableVariablesKey]) {
      const variableInfo = featureProperties[variableName];
      const siteVariable = Object.assign(new SiteVariable({
        name: variableInfo.name,
        description: variableInfo.description,
        variable: variableInfo.variable,
        startDate: new Date(`${variableInfo.period_start.slice(0, 4)}-${variableInfo.period_start.slice(4, 6)}-${variableInfo.period_start.slice(6, 8)}`).toLocaleDateString(),
        endDate: new Date(`${variableInfo.period_end.slice(0, 4)}-${variableInfo.period_end.slice(4, 6)}-${variableInfo.period_end.slice(6, 8)}`).toLocaleDateString(),
        periodStart: DateRangeHelpers.periodToIso(variableInfo.period_start),
        periodEnd: DateRangeHelpers.periodToIso(variableInfo.period_end),
        allowedAggregations: variableInfo.allowed_aggregations
      }), baseSiteVariable);
      availableVariables.push(siteVariable);
    }

    if (!featureProperties.has_rainfall && featureProperties.nearest_rainfall_station != null) {
      const rainfallStationProperties = featureProperties.nearest_rainfall_station_info;
      const rainfallInfo = rainfallStationProperties.rainfall_info;
      const rainfallSiteVariable = new SiteVariable({
        name: rainfallInfo.name,
        description: rainfallInfo.description,
        variable: rainfallInfo.variable,
        gage: rainfallStationProperties.stname,
        startDate: new Date(`${rainfallInfo.period_start.slice(0, 4)}-${rainfallInfo.period_start.slice(4, 6)}-${rainfallInfo.period_start.slice(6, 8)}`).toLocaleDateString(),
        endDate: new Date(`${rainfallInfo.period_end.slice(0, 4)}-${rainfallInfo.period_end.slice(4, 6)}-${rainfallInfo.period_end.slice(6, 8)}`).toLocaleDateString(),
        periodStart: DateRangeHelpers.periodToIso(rainfallInfo.period_start),
        periodEnd: DateRangeHelpers.periodToIso(rainfallInfo.period_end),
        allowedAggregations: rainfallInfo.allowed_aggregations,
        stationShortName: rainfallStationProperties.shortname,
        station: rainfallStationProperties.station
      });
      availableVariables.push(rainfallSiteVariable);
    }

    return availableVariables;
  }

  public siteSelectedAndVariablesFound(): boolean {
    return this.selectedSiteDescription() && this.selectedSiteAvailableVariables() != null && this.selectedSiteAvailableVariables().length > 0
  }

  public variableNameCanBeAddedToSelection(variableName: string): boolean {
    if (this.variableNamesAllowedToBeAdded.length == 1 && this.variableNamesAllowedToBeAdded[0] == 'All') {
      return true;
    }

    return this.variableNamesAllowedToBeAdded.length > 0 && this.variableNamesAllowedToBeAdded.includes(variableName);
  }

  public addVariableToSelection(variable: SiteVariable): void {
    // Does NOT push into this.selectedVariables. That is an @Input, and pushing
    // mutated the parent's array in place -- which a signal cannot observe, so
    // the parent never re-rendered and its disabled-state predicates went
    // stale. The parent owns the list and updates it from addingVariableEvent;
    // the new value arrives back through the input setter.
    //
    // No updateSelectedDataStationsLayer() call here either: the setter runs it
    // when the new array arrives. Calling it now would redraw from the OLD
    // list, because input propagation happens during change detection rather
    // than synchronously inside this handler.
    this.addingVariableEvent.emit(variable);
  }

  public variablePresentInSelectedVariables(variable: SiteVariable): boolean {
    return this.selectedVariables.length > 0 && this.selectedVariables.some(x => x.name == variable.name && x.station == variable.station);
  }

  public disableAddingVariable(variable: SiteVariable): boolean {
    if (this.disableAddingVariables) {
      return true;
    }

    if (this.canAddDuplicateVariable) {
      return false;
    }

    return this.variablePresentInSelectedVariables(variable);
  }

  //#region mapFunctions
  public selectFeature(feature: StationFeature) {
    if (!feature) {
      return;
    }

    this.clearTributaryAreaLayer();
    this.selectedStationProperties.set(feature.properties);
    this.updateSelectedStation(feature.properties);
  }

  public onPinClick(click: MapPinClick): void {
    this.selectFeature(this.stations().find(x => x.properties.station === click.id));
  }

  public setupStationFilters() {
    const allStations = this.stations();
    const allSitesOption = new StationFilterSelect({ Display: 'All Sites', SiteFilterEnum: SiteFilterEnum.AllSites, Stations: allStations });
    const rainfallOption = new StationFilterSelect({ Display: 'Has Rainfall Data', SiteFilterEnum: SiteFilterEnum.HasRainfall, Stations: allStations.filter(x => x.properties.has_rainfall) });
    const dischargeOption = new StationFilterSelect({ Display: 'Has Discharge Data', SiteFilterEnum: SiteFilterEnum.HasDischarge, Stations: allStations.filter(x => x.properties.has_discharge) });
    const conductivityOption = new StationFilterSelect({ Display: 'Has Conductivity Data', SiteFilterEnum: SiteFilterEnum.HasConductivity, Stations: allStations.filter(x => x.properties.has_conductivity) });

    this.stationFilterTypes.set([allSitesOption, rainfallOption, dischargeOption, conductivityOption]);
  }

  /** The pins follow the filter by themselves; a tributary area on the map is taken off it. */
  public onStationFilterChange() {
    this.clearTributaryAreaLayer();
  }

  public onLayerVisibleChange(change: MapLayerPanelChange): void {
    switch (change.key) {
      case STREAMS_LAYER:
        this.showStreams.set(change.visible);
        break;
      case WATERSHEDS_LAYER:
        this.showWatersheds.set(change.visible);
        break;
      case STORMWATER_LAYER:
        this.showStormwater.set(change.visible);
        break;
      case SUBBASINS_LAYER:
        this.showSubbasins.set(change.visible);
        if (!change.visible) {
          this.subbasinPopup?.remove();
        }
        break;
    }
  }

  /** A click on a subbasin, or on the tributary area, which is made of subbasins, names it in a popup. */
  public onSubbasinClick(click: MapGeojsonFeatureClick): void {
    const map = this.map();
    if (!map || !isMapUsable(map)) {
      return;
    }
    // A new popup each time: where a subbasin lies under the tributary area the click is reported for
    // both, and only the last should stay open.
    this.subbasinPopup?.remove();
    this.subbasinPopup = new Popup().setLngLat(click.lngLat).setText(`CatchIDN: ${click.properties[SUBBASIN_ID_PROPERTY]}`).addTo(map);
  }

  public viewTributaryArea() {
    if (!this.selectedStationProperties()?.upstream) {
      this.canZoomTributaryArea.set(false);
      this.canViewTributaryArea.set(false);
      return;
    }

    this.canZoomTributaryArea.set(true);
  }

  public zoomInOnTributaryArea() {
    const map = this.map();
    const bounds = boundsOfGeoJSON(this.tributaryArea());
    if (!map || !isMapUsable(map) || !bounds) {
      return;
    }

    // More room at the top, where the basemap picker sits.
    map.fitBounds(bounds, { padding: { top: 60, right: 30, bottom: 30, left: 30 } });
  }

  clearTributaryAreaLayer() {
    this.canZoomTributaryArea.set(false);
    // A popup naming one of its subbasins goes with it.
    this.subbasinPopup?.remove();
  }
  //#endregion

  public onSearchSelect(event: NgbTypeaheadSelectItemEvent<StationSearchResult>) {
    // Without preventDefault, ngModel would be assigned the result object;
    // searchText stays a plain string so the input keeps showing the label.
    event.preventDefault();
    this.searchText = event.item.StationPropertyValue;
    this.selectStationByStation(event.item.StationID);
  }

  // Renders each dropdown row's label; the two-line layout lives in the
  // resultTemplate in the template file.
  public searchResultFormatter = (result: StationSearchResult) => result.StationPropertyValue;

  public selectStationByStation(station: string) {
    // Among every station, not only the ones the filter keeps: a station with data in the selection
    // has a pin whatever the filter.
    const selectedFeature = this.stations().find(x => x.properties.station === station);
    if (!selectedFeature) {
      return;
    }

    this.selectFeature(selectedFeature);
    const map = this.map();
    if (map && isMapUsable(map)) {
      const [longitude, latitude] = selectedFeature.geometry.coordinates;
      map.panTo([longitude, latitude]);
    }
  }

  // NgbTypeahead drives the dropdown from this operator rather than a
  // (completeMethod) callback writing into a suggestions array. Merging
  // searchFocus$ reopens the list when the input regains focus, which is what
  // the old reFocus()/show() pair did imperatively.
  public search = (text$: Observable<string>): Observable<StationSearchResult[]> =>
    merge(
      text$.pipe(debounceTime(200), distinctUntilChanged()),
      this.searchFocus$
    ).pipe(map(term => this.matchStations(term)));

  private matchStations(term: string): StationSearchResult[] {
    const searchText = term?.trim().toLowerCase();
    if (!searchText) {
      return [];
    }

    // One station can match on several properties, and each match is its own
    // row so the user can see which field matched.
    const matchableProperties: { property: string; label: string }[] = [
      { property: 'station', label: 'StationID' },
      { property: 'shortname', label: 'Short Name' },
      { property: 'stname', label: 'Description' }
    ];

    const results: StationSearchResult[] = [];
    (this.selectedStationFilter()?.Stations ?? []).forEach(site => {
      matchableProperties.forEach(({ property, label }) => {
        const value = site.properties[property];
        if (value != null && value.toLowerCase().includes(searchText)) {
          results.push({
            StationProperty: label,
            StationPropertyValue: value,
            StationID: site.properties.station
          });
        }
      });
    });

    return results.sort((a, b) => a.StationPropertyValue.localeCompare(b.StationPropertyValue));
  }
}

export interface StationSearchResult {
  StationProperty: string;
  StationPropertyValue: string;
  StationID: string;
}

export class StationFilterSelect {
  Display: string;
  SiteFilterEnum: SiteFilterEnum
  Stations: StationFeature[];

  public constructor(obj?: any) {
    Object.assign(this, obj);
  }
}
