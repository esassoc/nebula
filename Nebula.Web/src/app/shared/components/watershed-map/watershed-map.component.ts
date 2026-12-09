import { ChangeDetectionStrategy, Component, computed, input, signal, viewChild } from '@angular/core';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { MapLayerPanelChange, MapLayerPanelItem, panelItemForMapLayer } from 'src/app/shared/components/map/map-layer-panel/map-layer-panel.component';
import { selectedWatershedLegendRow, selectedWatershedStyleLayers, WATERSHED_MIN_ZOOM } from 'src/app/shared/components/map/map-layer-styles';
import { MapLayerComponent } from 'src/app/shared/components/map/map-layer/map-layer.component';
import { BasemapKey } from 'src/app/shared/components/map/nebula-maplibre-map/nebula-maplibre-map.component';
import { MapLayerKey } from 'src/app/shared/generated/model/map-layer-key';

const WATERSHEDS_LAYER = 'watersheds';
const SELECTED_WATERSHEDS_LAYER = 'selectedWatersheds';
const WATERSHEDS_STYLE = 'outline';

function sameIDs(first: readonly number[], second: readonly number[]): boolean {
  return first.length === second.length && first.every((id, index) => id === second[index]);
}

/**
 * A map of the watersheds: every one outlined, and the ones a page is about filled, named and brought
 * into view. With none selected it shows them all.
 */
@Component({
    selector: 'watershed-map',
    templateUrl: './watershed-map.component.html',
    styleUrls: ['./watershed-map.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false
})
export class WatershedMapComponent {
  public readonly selectedWatershedIDs = input<number[]>([]);
  /** Any CSS height. */
  public readonly mapHeight = input('300px');

  public readonly MapLayerKey = MapLayerKey;
  public readonly watershedsStyle = WATERSHEDS_STYLE;
  public readonly basemapKeys: readonly BasemapKey[] = ['aerial', 'street', 'terrain'];
  /** The map zooms out no further than the watershed outlines are drawn. */
  public readonly minZoom = WATERSHED_MIN_ZOOM;
  public readonly selectedWatershedStyleLayers = selectedWatershedStyleLayers();
  /** Room around the selected watersheds when the map moves to them; more at the top, where the basemap picker sits. */
  public readonly fitPadding = { top: 60, right: 30, bottom: 30, left: 30 };

  /** Null until the map's style has loaded. */
  public readonly map = signal<MapLibreMap | null>(null);
  public readonly showWatersheds = signal(true);
  public readonly showSelectedWatersheds = signal(true);

  /**
   * The same ids as the page gave, but the same list for as long as the ids are the same. A page that
   * builds its list afresh each time it is asked would otherwise have the shapes fetched again each time.
   */
  public readonly selectedIDs = computed(() => this.selectedWatershedIDs() ?? [], { equal: sameIDs });

  private readonly watershedsLayer = viewChild<MapLayerComponent>('watershedsLayer');

  public readonly panelItems = computed<MapLayerPanelItem[]>(() => {
    const items = [panelItemForMapLayer(WATERSHEDS_LAYER, MapLayerKey.Watersheds, WATERSHEDS_STYLE, this.showWatersheds(), this.watershedsLayer())];
    if (this.selectedIDs().length > 0) {
      const title = this.selectedIDs().length === 1 ? 'Selected Watershed' : 'Selected Watersheds';
      items.push({ key: SELECTED_WATERSHEDS_LAYER, title, visible: this.showSelectedWatersheds(), legend: [selectedWatershedLegendRow(title)] });
    }
    return items;
  });

  public onLayerVisibleChange(change: MapLayerPanelChange): void {
    if (change.key === WATERSHEDS_LAYER) {
      this.showWatersheds.set(change.visible);
    } else if (change.key === SELECTED_WATERSHEDS_LAYER) {
      this.showSelectedWatersheds.set(change.visible);
    }
  }
}
