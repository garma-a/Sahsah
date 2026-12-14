# Roll back 0025

Stop the API before rolling back the schema. From the backend directory, use the migration-owner connection for the intended database.

```sh
psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/rollback/0025_mid_game_join.sql
```

The script checks that 0025 is the latest applied migration. It refuses if the database contains a late join, a reused seat, or a repeat account assignment because 0024 cannot represent those records. On success it restores the 0024 constraints, trigger and migration journal. Restart with the matching application revision. To reapply on the 0025 revision, run `pnpm db:migrate` with the migration-owner connection.
