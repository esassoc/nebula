-- Read-only role for the map-layer endpoints. It may SELECT the views the map layers are served from
-- and the layer version table, and nothing else, so a mistake in a layer definition can't reach other
-- tables. Add a GRANT here whenever a view is registered as a map layer
-- (Nebula.MapLayers/Layers/NebulaMapLayers.cs); MapLayerRegistryTests checks the two stay in step.
-- Membership is granted by the deploy pipeline, like db_executor: the map layers' own workload identity
-- (nebula-<env>-maplayer-identity) holds this role and no other.
CREATE ROLE [MapLayerReader];
GO

GRANT SELECT ON [dbo].[MapLayerVersion] TO [MapLayerReader];
GO

GRANT SELECT ON [dbo].[vMapLayerWatershed] TO [MapLayerReader];
GO

GRANT SELECT ON [dbo].[vMapLayerStream] TO [MapLayerReader];
