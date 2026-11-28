BEGIN TRANSACTION;
SAVEPOINT start_migration_v5;

CREATE INDEX IF NOT EXISTS `HG_GACHA_RECORDS.business_uid_time_idx` ON `HG_GACHA_RECORDS` (`business`, `uid`, `time`);

PRAGMA USER_VERSION = 5;

RELEASE start_migration_v5;
COMMIT TRANSACTION;
