-- Row counts and content checksums for the application tables (BF-19).
-- Read-only. Run on the source right after pg_dump and on the restored copy:
-- identical output proves the backup restores the same data.
-- AuthThrottle is counted only: its rows change with every login attempt.
SELECT 'User' AS "table", count(*) AS "rows",
       md5(coalesce(string_agg(row_to_json(t)::text, '' ORDER BY t."id"), '')) AS "checksum"
FROM "User" t
UNION ALL
SELECT 'Session', count(*), md5(coalesce(string_agg(row_to_json(t)::text, '' ORDER BY t."id"), '')) FROM "Session" t
UNION ALL
SELECT 'Skill', count(*), md5(coalesce(string_agg(row_to_json(t)::text, '' ORDER BY t."id"), '')) FROM "Skill" t
UNION ALL
SELECT 'Goal', count(*), md5(coalesce(string_agg(row_to_json(t)::text, '' ORDER BY t."id"), '')) FROM "Goal" t
UNION ALL
SELECT '_prisma_migrations', count(*),
       md5(coalesce(string_agg(t."migration_name" || ':' || t."checksum" || ':' || coalesce(t."finished_at"::text, ''), ',' ORDER BY t."migration_name"), ''))
FROM "_prisma_migrations" t
UNION ALL
SELECT 'AuthThrottle', count(*), NULL FROM "AuthThrottle";
