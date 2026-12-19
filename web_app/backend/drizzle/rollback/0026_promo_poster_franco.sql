-- Run with psql -v ON_ERROR_STOP=1 as the migration owner with the API and dashboard stopped.
BEGIN;
SET LOCAL search_path TO public;
SET LOCAL lock_timeout TO '10s';
SELECT pg_advisory_xact_lock(7178974626514107);

DO $$
BEGIN
  IF (SELECT max(created_at) FROM drizzle.__drizzle_migrations) IS DISTINCT FROM 1797659027784::bigint THEN
    RAISE EXCEPTION '0026 must be the last applied migration';
  END IF;
END $$;

ALTER TABLE promo_posters
  DROP CONSTRAINT promo_posters_franco_bounds,
  DROP COLUMN title_franco,
  DROP COLUMN body_franco,
  DROP COLUMN tag_franco,
  DROP COLUMN link_label_franco;

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797659027784;
COMMIT;
