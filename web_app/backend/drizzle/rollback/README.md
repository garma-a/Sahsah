# Migration rollbacks

Stop the API and dashboard before rolling back the schema. From the backend directory, use the migration-owner connection for the intended database. Restart with the matching application revision. To reapply, run `pnpm db:migrate` on the revision that includes the migration.

## Roll back 0026

```sh
psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/rollback/0026_promo_poster_franco.sql
```

The script requires 0026 to be the latest applied migration. It drops the four Franco fields and their check, so export any Franco poster text you want to keep before rolling back.

## Roll back 0025

```sh
psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/rollback/0025_mid_game_join.sql
```

The script checks that 0025 is the latest applied migration. It refuses if the database contains a late join, a reused seat, or a repeat account assignment because 0024 cannot represent those records. On success it restores the 0024 constraints, trigger and migration journal.
