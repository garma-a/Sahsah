-- Run with psql -v ON_ERROR_STOP=1 as the migration owner with the API stopped.
BEGIN;
SET LOCAL search_path TO public;
SET LOCAL lock_timeout TO '10s';
SELECT pg_advisory_xact_lock(7178974626514107);
LOCK TABLE games, game_players IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF (SELECT max(created_at) FROM drizzle.__drizzle_migrations) IS DISTINCT FROM 1797134043356::bigint THEN
    RAISE EXCEPTION '0025 must be the last applied migration';
  END IF;
  IF EXISTS (SELECT 1 FROM game_players WHERE roster_seat_key <> '00000000-0000-0000-0000-000000000000')
    OR EXISTS (SELECT 1 FROM game_players GROUP BY game_id, seat_number HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM game_players WHERE account_id IS NOT NULL
               GROUP BY game_id, account_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Cannot roll back 0025: late joins or duplicate seat/account assignments exist';
  END IF;
END $$;

ALTER TABLE accounts DROP CONSTRAINT accounts_active_roster;
ALTER TABLE account_pack_completions DROP CONSTRAINT completion_membership;
ALTER TABLE account_question_exposures DROP CONSTRAINT exposure_first_membership;
ALTER TABLE game_packs DROP CONSTRAINT game_packs_repeat_actor;
ALTER TABLE game_packs DROP COLUMN repeat_actor_seat_key;

DROP INDEX game_players_roster_seat, game_players_active_seat, game_players_active_account, game_players_account_game;
ALTER TABLE game_players DROP CONSTRAINT game_players_pkey, DROP COLUMN roster_seat_key;
ALTER TABLE game_players ADD CONSTRAINT game_players_pkey PRIMARY KEY (game_id, seat_number);
CREATE UNIQUE INDEX game_players_account ON game_players (game_id, account_id);
CREATE UNIQUE INDEX game_players_room_member ON game_players (game_id, room_member_id);

ALTER TABLE accounts ADD CONSTRAINT accounts_active_roster
  FOREIGN KEY (active_game_id, id) REFERENCES game_players (game_id, account_id) DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE account_pack_completions ADD CONSTRAINT completion_membership
  FOREIGN KEY (game_id, account_id) REFERENCES game_players (game_id, account_id) DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE account_question_exposures ADD CONSTRAINT exposure_first_membership
  FOREIGN KEY (first_game_id, account_id) REFERENCES game_players (game_id, account_id) DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE game_packs ADD CONSTRAINT game_packs_repeat_actor
  FOREIGN KEY (game_id, repeat_accepted_by_seat) REFERENCES game_players (game_id, seat_number) DEFERRABLE INITIALLY IMMEDIATE;

CREATE OR REPLACE FUNCTION sahsah_internal.guard_frozen_game_rows()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE g games%ROWTYPE; game_key uuid;
BEGIN
  game_key=CASE WHEN TG_OP='DELETE' THEN OLD.game_id ELSE NEW.game_id END;
  SELECT * INTO STRICT g FROM games WHERE id=game_key FOR NO KEY UPDATE;
  IF TG_OP='INSERT' THEN
    IF g.status<>'active' OR EXISTS(SELECT 1 FROM rooms WHERE current_game_id=g.id) THEN
      RAISE EXCEPTION 'cannot acquire new media pins or change a sealed starting roster' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME='game_players' AND TG_OP='UPDATE' THEN
    IF (to_jsonb(NEW)-ARRAY['left_at','display_name']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['left_at','display_name'])
       OR (OLD.left_at IS NOT NULL AND NEW.left_at IS DISTINCT FROM OLD.left_at)
       OR (NEW.display_name IS DISTINCT FROM OLD.display_name AND NOT (NEW.display_name='Deleted player' AND EXISTS(SELECT 1 FROM accounts WHERE id=OLD.account_id AND state='deleted'))) THEN
      RAISE EXCEPTION 'frozen player identity is immutable' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME='game_question_media' AND TG_OP='DELETE' AND g.status<>'active'
     AND g.content_purge_after<=clock_timestamp() AND g.content_purged_at IS NOT NULL THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'copied packs and retained media pins are immutable' USING ERRCODE='23514';
END $$;
CREATE OR REPLACE FUNCTION sahsah_internal.guard_room_membership()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE r rooms%ROWTYPE; current_count integer; guest_count integer;
BEGIN
  SELECT * INTO STRICT r FROM rooms WHERE id=NEW.room_id FOR NO KEY UPDATE;
  IF TG_OP='UPDATE' THEN
    IF OLD.removed_at IS NULL AND NEW.removed_at IS NOT NULL AND EXISTS (
      SELECT 1 FROM games WHERE id=r.current_game_id AND status='active') THEN
      RAISE EXCEPTION 'host removal is limited to the lobby' USING ERRCODE='23514';
    END IF;
    IF ROW(NEW.id,NEW.room_id,NEW.joined_at) IS DISTINCT FROM ROW(OLD.id,OLD.room_id,OLD.joined_at)
       OR (OLD.account_id IS NOT NULL AND NEW.account_id IS DISTINCT FROM OLD.account_id)
       OR (OLD.left_at IS NOT NULL AND NEW.left_at IS DISTINCT FROM OLD.left_at)
       OR (OLD.removed_at IS NOT NULL AND NEW.removed_at IS DISTINCT FROM OLD.removed_at)
       OR (OLD.removal_lifted_at IS NOT NULL AND NEW.removal_lifted_at IS DISTINCT FROM OLD.removal_lifted_at) THEN
      RAISE EXCEPTION 'historical membership cannot be reassigned or reactivated' USING ERRCODE='23514';
    END IF;
  END IF;
  IF (NEW.left_at IS NOT NULL OR NEW.removed_at IS NOT NULL)
     AND NEW.reconnect_credential_hash IS NOT NULL AND NEW.reconnect_revoked_at IS NULL THEN
    NEW.reconnect_revoked_at=clock_timestamp();
  END IF;
  IF NEW.account_id IS NOT NULL AND NEW.left_at IS NULL AND NEW.removed_at IS NULL AND
     (TG_OP='INSERT' OR OLD.account_id IS NULL) AND EXISTS (
       SELECT 1 FROM room_memberships m WHERE m.room_id=NEW.room_id
         AND m.account_id=NEW.account_id AND m.removed_at IS NOT NULL AND m.removal_lifted_at IS NULL) THEN
    RAISE EXCEPTION 'account remains removed until the host lifts removal' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' AND NEW.left_at IS NULL AND NEW.removed_at IS NULL THEN
    IF r.closed_at IS NOT NULL OR EXISTS (SELECT 1 FROM games WHERE id=r.current_game_id AND status='active') THEN
      RAISE EXCEPTION 'room does not admit a new member' USING ERRCODE='23514';
    END IF;
    SELECT count(*),count(*) FILTER (WHERE account_id IS DISTINCT FROM r.owner_account_id)
      INTO current_count,guest_count FROM room_memberships
     WHERE room_id=NEW.room_id AND left_at IS NULL AND removed_at IS NULL;
    IF current_count>=6 OR (NEW.account_id IS DISTINCT FROM r.owner_account_id AND guest_count>=5) THEN
      RAISE EXCEPTION 'room capacity includes the reserved host seat' USING ERRCODE='23514';
    END IF;
    IF NEW.account_id IS DISTINCT FROM r.owner_account_id AND NEW.lobby_team_number IS NULL THEN
      RAISE EXCEPTION 'guest must choose a lobby team' USING ERRCODE='23514';
    END IF;
  END IF;
  IF NEW.left_at IS NULL AND NEW.removed_at IS NULL AND
     NEW.account_id IS DISTINCT FROM r.owner_account_id AND NEW.lobby_team_number IS NULL THEN
    RAISE EXCEPTION 'guest must choose a lobby team' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TABLE sahsah_internal.game_account_participants;
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797134043356;
COMMIT;
