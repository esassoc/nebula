import { NgModule, ModuleWithProviders } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { NotFoundComponent } from './pages';
import { HeaderNavComponent } from './components';
import { SubscriptionInsufficientComponent } from './pages/subscription-insufficient/subscription-insufficient.component';
import { RouterModule } from '@angular/router';
import { LinkRendererComponent } from './components/ag-grid/link-renderer/link-renderer.component';
import { FontAwesomeIconLinkRendererComponent } from './components/ag-grid/fontawesome-icon-link-renderer/fontawesome-icon-link-renderer.component';
import { WatershedMapComponent } from './components/watershed-map/watershed-map.component';
import { MultiLinkRendererComponent } from './components/ag-grid/multi-link-renderer/multi-link-renderer.component';
import { SelectDropDownModule } from 'ngx-select-dropdown';
import { CustomRichTextComponent } from './components/custom-rich-text/custom-rich-text.component'
import { FieldDefinitionComponent } from './components/field-definition/field-definition.component';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { AlertDisplayComponent } from './components/alert-display/alert-display.component';
import { FieldDefinitionGridHeaderComponent } from './components/field-definition-grid-header/field-definition-grid-header.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { NgSelectCustomComponent } from './components/ng-select-custom/ng-select-custom.component';
import { SelectedDataCardComponent } from './components/selected-data-card/selected-data-card.component';
import { StationSelectCardComponent } from './components/station-select-card/station-select-card.component';
import { LinkToAnalysisComponent } from './components/link-to-analysis/link-to-analysis.component';
import { CustomDropdownFilterComponent } from './components/custom-dropdown-filter/custom-dropdown-filter.component';
import { CsvDownloadButtonComponent } from './components/csv-download-button/csv-download-button.component';
import { ClearGridFiltersButtonComponent } from './components/clear-grid-filters-button/clear-grid-filters-button.component';
import { EditorModule, TINYMCE_SCRIPT_SRC } from '@tinymce/tinymce-angular';
import { TinyMceConfigPipe } from './pipes/tiny-mce-config.pipe';
import { NebulaMaplibreMapComponent } from './components/map/nebula-maplibre-map/nebula-maplibre-map.component';
import { MapLayerComponent } from './components/map/map-layer/map-layer.component';
import { MapLayerFeaturesComponent } from './components/map/map-layer-features/map-layer-features.component';
import { MapLayerPanelComponent } from './components/map/map-layer-panel/map-layer-panel.component';
import { MapGeojsonLayerComponent } from './components/map/map-geojson-layer/map-geojson-layer.component';
import { MapPointClusterLayerComponent } from './components/map/map-point-cluster-layer/map-point-cluster-layer.component';
import { MapRasterLayerComponent } from './components/map/map-raster-layer/map-raster-layer.component';

@NgModule({
  declarations: [
    AlertDisplayComponent,
    HeaderNavComponent,
    NotFoundComponent,
    SubscriptionInsufficientComponent,
    WatershedMapComponent,
    LinkRendererComponent,
    FontAwesomeIconLinkRendererComponent,
    MultiLinkRendererComponent,
    CustomRichTextComponent,
    FieldDefinitionComponent,
    FieldDefinitionGridHeaderComponent,
    NgSelectCustomComponent,
    SelectedDataCardComponent,
    StationSelectCardComponent,
    LinkToAnalysisComponent,
    CustomDropdownFilterComponent,
    CsvDownloadButtonComponent,
    ClearGridFiltersButtonComponent,
    TinyMceConfigPipe
  ],
  exports: [
    AlertDisplayComponent,
    CommonModule,
    FormsModule,
    NotFoundComponent,
    WatershedMapComponent,
    HeaderNavComponent,
    CustomRichTextComponent,
    FieldDefinitionComponent,
    FieldDefinitionGridHeaderComponent,
    NgSelectCustomComponent,
    SelectedDataCardComponent,
    StationSelectCardComponent,
    LinkToAnalysisComponent,
    CsvDownloadButtonComponent,
    ClearGridFiltersButtonComponent,
    EditorModule,
    TinyMceConfigPipe
  ], imports: [CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SelectDropDownModule,
    EditorModule,
    NgbModule,
    NgSelectModule,
    NebulaMaplibreMapComponent,
    MapLayerComponent,
    MapLayerFeaturesComponent,
    MapLayerPanelComponent,
    MapGeojsonLayerComponent,
    MapPointClusterLayerComponent,
    MapRasterLayerComponent], providers: [
      { provide: TINYMCE_SCRIPT_SRC, useValue: 'assets/tinymce/tinymce.min.js' },
    ]
})
export class SharedModule {
  static forRoot(): ModuleWithProviders<SharedModule> {
    return {
      ngModule: SharedModule,
      providers: []
    };
  }

  static forChild(): ModuleWithProviders<SharedModule> {
    return {
      ngModule: SharedModule,
      providers: []
    };
  }
}
