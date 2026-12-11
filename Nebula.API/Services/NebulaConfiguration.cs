namespace Nebula.API.Services
{
    public class NebulaConfiguration
    {
        public string DatabaseConnectionString { get; set; }

        /// <summary>
        /// The connection the map-layer endpoints read with: a principal that holds the MapLayerReader
        /// database role and nothing else. Required outside local development, where it may be left empty
        /// and the map layers share <see cref="DatabaseConnectionString"/>.
        /// </summary>
        public string MapLayerConnectionString { get; set; }
        public string SITKA_EMAIL_REDIRECT { get; set; }
        public string WEB_URL { get; set; }
        public string LeadOrganizationEmail { get; set; }
        public string SendGridApiKey { get; set; }
        public string HostName { get; set; }
        public string AUTH0_AUTHORITY { get; set; }
        public string AUTH0_AUDIENCE { get; set; }
    }
}