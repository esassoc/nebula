# Nebula.MapLayers

Serves the map's vector layers from the API: a manifest, vector tiles, and whole shapes as GeoJSON, under `map-layers/`.

- **`Layers/`** is Nebula's own part: `MapLayerKey.cs` (one value per layer) and `NebulaMapLayers.cs` (what each layer reads and exposes).
- **`Kit/`** is shared code, the same files as `Neptune.MapLayers/Kit/` in [esassoc/neptune](https://github.com/esassoc/neptune) with the namespace changed and one line in `MapLayerServiceCollectionExtensions.cs` naming Nebula's registry. Keep it that way: fix a kit bug in neptune first and copy the file over, so the two do not drift. Some comments in the kit mention Neptune for that reason. Parts of the kit Nebula does not use (PMTiles files, registered filters, the overview for large polygon layers) are kept so the files stay identical.

## How it reads the database

The endpoints are open to anyone, so they do not use the application's connection. They read through `MAP_LAYER_CONNECTION_STRING`, which signs in as an identity that holds the `MapLayerReader` database role and nothing else: `SELECT` on the map-layer views and on `dbo.MapLayerVersion`. Outside local development the setting is required and the connection is refused if it could change data. Locally, leave it unset and the map layers share `DB_CONNECTION_STRING`.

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

`Nebula.Tests/MapLayerRegistryTests.cs` fails the build if steps 1 to 4 are out of step.
