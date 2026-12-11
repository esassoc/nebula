# Nebula.MapLayers

Serves the map's vector layers from the API: a manifest, vector tiles, and whole shapes as GeoJSON, under `map-layers/`.

- **`Layers/`** is Nebula's own part: `MapLayerKey.cs` (one value per layer) and `NebulaMapLayers.cs` (what each layer reads and exposes).
- **`Kit/`** is shared code, the same files as `Neptune.MapLayers/Kit/` in [esassoc/neptune](https://github.com/esassoc/neptune) with the namespace changed and one line in `MapLayerServiceCollectionExtensions.cs` naming Nebula's registry. Keep it that way: fix a kit bug in neptune first and copy the file over, so the two do not drift. Some comments in the kit mention Neptune for that reason. Parts of the kit Nebula does not use (PMTiles files, registered filters, the overview for large polygon layers) are kept so the files stay identical.

## How it reads the database

The endpoints are open to anyone, so they do not use the application's connection. They read through `MapLayerConnectionString`, which signs in as an identity that holds the `MapLayerReader` database role and nothing else: `SELECT` on the map-layer views and on `dbo.MapLayerVersion`. Outside local development the setting is required and the connection is refused if it could change data. Locally, leave it unset and the map layers share `DatabaseConnectionString`.

## Adding or changing a layer

1. Write a view named `dbo.vMapLayer<Name>` in `Nebula.Database/dbo/Views/` holding only the columns the map needs, and add it to `Nebula.Database.sqlproj`.
2. Add a `GRANT SELECT` for it in `Nebula.Database/Security/MapLayerReader.sql`. The map endpoints read as a principal that holds only that role.
3. Add the key to `MapLayerKey.cs` and the entry to `NebulaMapLayers.cs`.
4. Add the view to `TableExcludeList` in `Build/build.ini`. The kit reads the views with its own SQL, so they get no Entity Framework entity.
5. If the change alters what an existing layer's tiles hold, raise that layer's version in a release script:

   ```sql
   update dbo.MapLayerVersion set [Version] = [Version] + 1, UpdatedAt = getutcdate() where MapLayerKey = 'Watersheds';
   if @@rowcount = 0 insert dbo.MapLayerVersion (MapLayerKey, [Version], UpdatedAt) values ('Watersheds', 1, getutcdate());
   ```

6. Build the API so `swagger.json` holds the new key, run `npm run gen-model` in `Nebula.Web`, and give the key a style in `Nebula.Web/src/app/shared/components/map/map-layer-styles.ts`. The web app does not compile while a key has no style.

`Nebula.Tests/MapLayerRegistryTests.cs` fails the build if steps 1 to 4 are out of step.

## Drawing a layer on a page

The map components are in `Nebula.Web/src/app/shared/components/map/`, shared with neptune's `Neptune.Web/src/app/shared/components/map/` in the same way as the kit. `shared/components/watershed-map/` shows how they go together, and `shared/components/station-select-card/` uses all of them:

- `nebula-maplibre-map` is the map itself, with the basemap picker. It emits the map once it has loaded.
- `map-layer` draws a served layer from tiles, in a style from `map-layer-styles.ts`.
- `map-layer-features` fetches whole shapes by id, draws them and can move the map to them. A tile cuts a shape at its edge, so the one shape a page is about is drawn this way.
- `map-layer-panel` is the list of layers with their switches and legend swatches.
- `map-geojson-layer` draws GeoJSON the page already has, such as shapes from another service. `map-outside-mask.ts` turns a shape into everything outside it, to dim the rest of the map.
- `map-point-cluster-layer` draws points as pins that can be picked, with the keyboard as well as the mouse. The pin pictures are in `Nebula.Web/src/assets/main/map-icons/`; `MapPinColor` lists the colours there are pictures for.
- `map-raster-layer` draws pictures another server makes (`map-raster-sources.ts` has the Orange County stormwater network).

Label text is drawn with the glyph files in `Nebula.Web/src/assets/glyphs/` (Lato Bold Italic, under the licence in `OFL.txt` there). A style that names any other font draws no text and reports no error; `map-layer-styles.spec.ts` checks for that.
