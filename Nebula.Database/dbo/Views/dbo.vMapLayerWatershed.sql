-- The Watersheds map layer (Nebula.MapLayers/Layers/NebulaMapLayers.cs). It holds only what the map
-- reads. Changing what it returns needs a release script that raises the layer's version in
-- dbo.MapLayerVersion.
create view dbo.vMapLayerWatershed
as
select  w.WatershedID,
        w.WatershedName,
        w.WatershedGeometry4326
from    dbo.Watershed w
where   w.WatershedGeometry4326 is not null
GO
