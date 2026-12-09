using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using Nebula.MapLayers.Kit;
using Nebula.MapLayers.Layers;

namespace Nebula.API.Services
{
    /// <summary>
    /// The map-layer kit can serve a layer from a tile file built ahead of time. Nebula's layers are small
    /// and are all served as tiles built from the database, so there are no such files: reading finds
    /// nothing, and nothing is ever written.
    /// </summary>
    public sealed class NoMapLayerFileStore : IMapLayerFileStore
    {
        public Task<MapLayerFile> OpenReadAsync(MapLayerKey key, long version, CancellationToken cancellationToken) =>
            Task.FromResult<MapLayerFile>(null);

        public Task WriteAsync(MapLayerKey key, long version, Stream content, CancellationToken cancellationToken) =>
            throw new NotSupportedException("Nebula does not build map tile files.");

        public Task DeleteOlderThanAsync(MapLayerKey key, long keepFromVersion, CancellationToken cancellationToken) =>
            Task.CompletedTask;

        public Task WriteStagingAsync(string name, Stream content, CancellationToken cancellationToken) =>
            throw new NotSupportedException("Nebula does not build map tile files.");

        public Task DeleteStagingAsync(string name, CancellationToken cancellationToken) =>
            Task.CompletedTask;
    }
}
