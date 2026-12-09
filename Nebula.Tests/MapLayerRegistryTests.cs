using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using Nebula.MapLayers.Kit;
using Nebula.MapLayers.Layers;
using NetTopologySuite.Features;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO.VectorTiles.Mapbox;

namespace Nebula.Tests;

/// <summary>
/// Nebula's map layers against the rest of the repository: each layer's view, the reader role's grants
/// and the scaffold exclude list have to change together, and nothing but these tests would notice if one
/// were missed. They read the repository's files, so they need no database. Also the one thing Nebula
/// asks of the tile encoder that the shared kit's own tests do not cover: lines.
/// </summary>
[TestClass]
public class MapLayerRegistryTests
{
    private static readonly string RepositoryRoot = FindRepositoryRoot();
    private static readonly MapLayerRegistry Registry = NebulaMapLayers.CreateRegistry();

    private static string FindRepositoryRoot()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory != null; directory = directory.Parent)
        {
            if (File.Exists(Path.Combine(directory.FullName, "Nebula.sln")))
            {
                return directory.FullName;
            }
        }

        throw new InvalidOperationException($"Nebula.sln was not found above {AppContext.BaseDirectory}.");
    }

    private static string ReadRepositoryFile(params string[] parts) => File.ReadAllText(Path.Combine([RepositoryRoot, .. parts]));

    /// <summary>"dbo.vMapLayerWatershed" as its parts.</summary>
    private static (string Schema, string Name) ViewOf(MapLayer layer)
    {
        var parts = layer.View.Split('.');
        return (parts[0], parts[1]);
    }

    private static List<string> Granted()
    {
        var sql = ReadRepositoryFile("Nebula.Database", "Security", "MapLayerReader.sql");
        return Regex.Matches(sql, @"^\s*GRANT\s+(?<what>.+?)\s+ON\s+\[(?<schema>\w+)\]\.\[(?<name>\w+)\]\s+TO\s+\[MapLayerReader\]", RegexOptions.IgnoreCase | RegexOptions.Multiline)
            .Select(x => $"{x.Groups["what"].Value.ToUpperInvariant()} {x.Groups["schema"].Value}.{x.Groups["name"].Value}")
            .ToList();
    }

    [TestMethod]
    public void EveryLayerReadsAViewNamedForMapLayers()
    {
        foreach (var layer in Registry.Layers)
        {
            var (schema, name) = ViewOf(layer);
            Assert.AreEqual("dbo", schema, $"{layer.Key}");
            StringAssert.StartsWith(name, "vMapLayer", $"{layer.Key}: a map layer reads a view of its own, named dbo.vMapLayer<Name>.");
        }
    }

    [TestMethod]
    public void EveryLayersViewIsInTheDatabaseProject()
    {
        var project = ReadRepositoryFile("Nebula.Database", "Nebula.Database.sqlproj");
        foreach (var layer in Registry.Layers)
        {
            var (schema, name) = ViewOf(layer);
            var file = $"{schema}.{name}.sql";
            Assert.IsTrue(File.Exists(Path.Combine(RepositoryRoot, "Nebula.Database", "dbo", "Views", file)), $"{layer.Key}: Nebula.Database/dbo/Views/{file} is missing.");
            StringAssert.Contains(project, $@"<Build Include=""dbo\Views\{file}"" />", $"{layer.Key}: {file} is not built by Nebula.Database.sqlproj.");

            var view = ReadRepositoryFile("Nebula.Database", "dbo", "Views", file);
            foreach (var column in layer.TileAttributes.Concat(layer.FeatureAttributes).Append(layer.IDColumn).Append(layer.GeometryColumn).Distinct())
            {
                Assert.IsTrue(Regex.IsMatch(view, $@"\b{Regex.Escape(column)}\b"), $"{layer.Key}: {file} does not mention the column {column}.");
            }
        }
    }

    [TestMethod]
    public void TheReaderRoleMaySelectTheLayersViewsAndTheVersionTable_AndNothingElse()
    {
        var expected = Registry.Layers.Select(x => $"SELECT {x.View}").Append("SELECT dbo.MapLayerVersion").OrderBy(x => x).ToList();

        CollectionAssert.AreEqual(expected, Granted().OrderBy(x => x).ToList(),
            "Nebula.Database/Security/MapLayerReader.sql must grant SELECT on each registered view and on dbo.MapLayerVersion, and nothing more.");
    }

    [TestMethod]
    public void NoLayersViewGetsAnEntityFrameworkEntity()
    {
        var excluded = Regex.Match(ReadRepositoryFile("Build", "build.ini"), @"^TableExcludeList=(?<list>.*)$", RegexOptions.Multiline)
            .Groups["list"].Value.Trim().Split(',');

        // The map endpoints read with their own SQL and their own read-only connection. An entity would be a
        // second way to read the same rows, through the application's connection.
        foreach (var name in Registry.Layers.Select(x => x.View).Append("dbo.MapLayerVersion"))
        {
            CollectionAssert.Contains(excluded, name, $"{name} must be in TableExcludeList in Build/build.ini.");
        }
    }

    [TestMethod]
    public void StreamsAreOpenChannelsOnly()
    {
        var streams = Registry.Get(MapLayerKey.Streams);

        Assert.AreEqual("BackboneSegmentType = 'Channel'", streams.Where);
        Assert.IsNull(streams.Overview, "The overview stands dots in for small polygons; it has no meaning for lines.");
    }

    // ---- lines through the tile encoder ----

    private static readonly GeometryFactory Wgs84 = new(new PrecisionModel(), 4326);

    private static NetTopologySuite.IO.VectorTiles.VectorTile Decode(byte[] bytes, int z, int x, int y)
    {
        using var stream = new MemoryStream(bytes);
        return new MapboxTileReader().Read(stream, new NetTopologySuite.IO.VectorTiles.Tiles.Tile(x, y, z), VectorTileEncoder.FeatureIDAttribute);
    }

    private static Feature Stream(int id, string name, params Coordinate[] coordinates) =>
        new(Wgs84.CreateLineString(coordinates), new AttributesTable
        {
            { "BackboneSegmentID", id },
            { "StreamName", name },
            { VectorTileEncoder.FeatureIDAttribute, id },
        });

    [TestMethod]
    public void Encode_WritesALineWithItsAttributes()
    {
        const int z = 12, x = 708, y = 1642;
        var tile = VectorTileEncoder.TileEnvelope(z, x, y);
        var stream = Stream(17, "Aliso Creek",
            new Coordinate(tile.MinX + tile.Width * 0.2, tile.MinY + tile.Height * 0.2),
            new Coordinate(tile.MinX + tile.Width * 0.5, tile.MinY + tile.Height * 0.6),
            new Coordinate(tile.MinX + tile.Width * 0.8, tile.MinY + tile.Height * 0.7));

        var decoded = Decode(VectorTileEncoder.Encode(z, x, y, "Streams", [stream]), z, x, y);

        var feature = decoded.Layers.Single().Features.Single();
        Assert.AreEqual("Streams", decoded.Layers[0].Name);
        Assert.IsInstanceOfType<ILineal>(feature.Geometry);
        Assert.AreEqual("Aliso Creek", feature.Attributes["StreamName"]);
        Assert.AreEqual(17, Convert.ToInt32(feature.Attributes[VectorTileEncoder.FeatureIDAttribute]));
    }

    [TestMethod]
    public void Encode_ClipsALineThatLeavesTheTile_AndKeepsItALine()
    {
        const int z = 12, x = 708, y = 1642;
        var tile = VectorTileEncoder.TileEnvelope(z, x, y);

        // From the middle of this tile to three tiles to the east.
        var stream = Stream(18, "San Juan Creek",
            new Coordinate(tile.MinX + tile.Width * 0.5, tile.MinY + tile.Height * 0.5),
            new Coordinate(tile.MaxX + tile.Width * 3, tile.MinY + tile.Height * 0.5));

        var decoded = Decode(VectorTileEncoder.Encode(z, x, y, "Streams", [stream]), z, x, y);

        var feature = decoded.Layers.Single().Features.Single();
        Assert.IsInstanceOfType<ILineal>(feature.Geometry);
        var clipped = feature.Geometry.EnvelopeInternal;
        var buffer = VectorTileEncoder.BufferedTilePolygon(z, x, y).EnvelopeInternal;
        Assert.IsTrue(clipped.MaxX <= buffer.MaxX + tile.Width / VectorTileEncoder.Extent, "The line must stop at the tile's buffer.");
        Assert.IsTrue(clipped.MaxX > tile.MaxX, "The line must reach into the buffer, so it joins the next tile's piece.");
        Assert.AreEqual("San Juan Creek", feature.Attributes["StreamName"]);
    }

    [TestMethod]
    public void Encode_ALineThatCrossesTheTileTwice_ComesBackAsTwoPieces()
    {
        const int z = 12, x = 708, y = 1642;
        var tile = VectorTileEncoder.TileEnvelope(z, x, y);

        // In at the west side, out far to the north, and back in further east: a meander.
        var stream = Stream(19, "Salt Creek",
            new Coordinate(tile.MinX + tile.Width * 0.1, tile.MinY + tile.Height * 0.5),
            new Coordinate(tile.MinX + tile.Width * 0.3, tile.MaxY + tile.Height * 2),
            new Coordinate(tile.MinX + tile.Width * 0.7, tile.MaxY + tile.Height * 2),
            new Coordinate(tile.MinX + tile.Width * 0.9, tile.MinY + tile.Height * 0.5));

        var decoded = Decode(VectorTileEncoder.Encode(z, x, y, "Streams", [stream]), z, x, y);

        var pieces = decoded.Layers.Single().Features.Sum(f => f.Geometry.NumGeometries);
        Assert.AreEqual(2, pieces, "Each part of the line inside the tile must be drawn, not only the first.");
        Assert.IsTrue(decoded.Layers[0].Features.All(f => f.Geometry is ILineal));
        Assert.IsTrue(decoded.Layers[0].Features.All(f => (string)f.Attributes["StreamName"] == "Salt Creek"));
    }

    [TestMethod]
    public void Encode_KeepsAShortLine()
    {
        const int z = 12, x = 708, y = 1642;
        var tile = VectorTileEncoder.TileEnvelope(z, x, y);

        // Four tile-grid units long: half a screen pixel. Short reaches must not vanish zoomed out.
        var unit = tile.Width / VectorTileEncoder.Extent;
        var stream = Stream(20, "Laguna Canyon Channel",
            new Coordinate(tile.MinX + tile.Width * 0.5, tile.MinY + tile.Height * 0.5),
            new Coordinate(tile.MinX + tile.Width * 0.5 + unit * 4, tile.MinY + tile.Height * 0.5));

        var bytes = VectorTileEncoder.Encode(z, x, y, "Streams", [stream]);

        Assert.IsTrue(bytes.Length > 0, "A line of a few tile units is still drawn.");
        Assert.AreEqual(1, Decode(bytes, z, x, y).Layers.Single().Features.Count);
    }
}
