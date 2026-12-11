-- The Streams map layer (Nebula.MapLayers/Layers/NebulaMapLayers.cs). It holds only what the map
-- reads; the layer's entry picks which segment types are drawn. Changing what it returns needs a
-- release script that raises the layer's version in dbo.MapLayerVersion.
create view dbo.vMapLayerStream
as
select  b.BackboneSegmentID,
        b.StreamName,
        t.BackboneSegmentTypeName as BackboneSegmentType,
        b.BackboneSegmentGeometry4326
from    dbo.BackboneSegment b
join    dbo.BackboneSegmentType t on b.BackboneSegmentTypeID = t.BackboneSegmentTypeID
where   b.BackboneSegmentGeometry4326 is not null
GO
