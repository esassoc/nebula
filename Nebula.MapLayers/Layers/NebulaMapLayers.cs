using Nebula.MapLayers.Kit;

namespace Nebula.MapLayers.Layers;

/// <summary>
/// Nebula's map layers. Every layer here is readable without signing in, so its
/// <see cref="MapLayer.TileAttributes"/> are public: keep them to ids and the values a style needs, and
/// have the list reviewed in the pull request that adds or changes a layer.
///
/// Neither layer is edited in the application, so nothing raises a version on its own. A change to what a
/// tile holds (a layer's view, its attribute lists or its <see cref="MapLayer.Where"/>, or a reload of
/// the table behind it) needs a release script that raises the layer's row in <c>dbo.MapLayerVersion</c>,
/// or browsers keep the tiles they already have for up to a day.
/// </summary>
public static class NebulaMapLayers
{
    public static MapLayerRegistry CreateRegistry() => new(
    [
        new MapLayer(
            Key: MapLayerKey.Watersheds,
            View: "dbo.vMapLayerWatershed",
            IDColumn: "WatershedID",
            GeometryColumn: "WatershedGeometry4326",
            Refresh: RefreshPattern.Static,
            Serving: ServingMode.Tiles,
            TileAttributes: ["WatershedID", "WatershedName"],
            FeatureAttributes: ["WatershedID", "WatershedName"],
            PublicAttributes: null,
            // Zoom 5 is the furthest out any map of these layers goes.
            MinZoom: 5,
            MaxZoom: 16,
            Filters: [],
            Access: LayerAccess.Anonymous),

        new MapLayer(
            Key: MapLayerKey.Streams,
            View: "dbo.vMapLayerStream",
            IDColumn: "BackboneSegmentID",
            GeometryColumn: "BackboneSegmentGeometry4326",
            Refresh: RefreshPattern.Static,
            Serving: ServingMode.Tiles,
            TileAttributes: ["BackboneSegmentID", "StreamName"],
            FeatureAttributes: ["BackboneSegmentID", "StreamName", "BackboneSegmentType"],
            PublicAttributes: null,
            MinZoom: 5,
            MaxZoom: 16,
            Filters: [],
            Access: LayerAccess.Anonymous,
            // Open channels only. Storm drains and the connecting segments between them are in the same
            // table and are not drawn as streams.
            Where: "BackboneSegmentType = 'Channel'"),
    ]);
}
