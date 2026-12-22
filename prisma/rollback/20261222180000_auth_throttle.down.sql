-- Rollback for migration 20261222180000_auth_throttle (BF-15).
--
-- Not applied by Prisma. Run manually, in one transaction, with approval.
-- Drops the throttle counters, which hold no user data beyond digests and
-- expire within an hour anyway. Roll the application back first: BF-15 code
-- writes to this table on every login and registration.

BEGIN;

DROP TABLE "AuthThrottle";

DELETE FROM "_prisma_migrations"
WHERE "migration_name" = '20261222180000_auth_throttle';

COMMIT;
