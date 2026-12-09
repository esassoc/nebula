DECLARE @MigrationNumber INT;
SET @MigrationNumber = 10

IF NOT EXISTS(SELECT * FROM dbo.DatabaseMigration DM WHERE DM.DatabaseMigrationNumber = @MigrationNumber)
BEGIN
    PRINT @MigrationNumber

    -- NebulaGeo was the SQL user the map server read the database as. The API serves the map
    -- layers now, as its own read-only identity, so nothing signs in as this user. A database
    -- deploy never drops users, so it is dropped here. The server-level login of the same
    -- name is not touched: it lives in master and is removed by hand.
    IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'NebulaGeo' AND type = 'S')
        DROP USER [NebulaGeo];

    INSERT INTO dbo.DatabaseMigration(DatabaseMigrationNumber)
    SELECT @MigrationNumber
END
