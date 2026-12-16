-- Memory questions promised that the numbers disappear after 8 or 10 seconds, but the host hides the picture.
-- content:seed keeps existing questions, so a database that is already seeded needs this once.
--
-- Run as the migration owner (docs/deployment/README.md):
--   preview:  psql "$MIGRATION_DATABASE_URL" -f scripts/content/updates/2026-12-memory-instruction.sql
--   apply:    the same command with -v apply=1
--
-- Matches only the two exact authored sentences, so questions staff have reworded are left alone, and a
-- second run changes nothing. As in the Admin editor, each question gets an audit row and its pack a
-- new revision. Games already started keep their own copy of the question.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TEMP TABLE wording ON COMMIT DROP AS
  SELECT old_text, 'ركّزوا في الأرقام! هتظهر شوية وبعدين تختفي'::text AS new_text
  FROM (VALUES ('ركّزوا في الأرقام! هتظهر 8 ثواني بس وبعدين تختفي'),
               ('ركّزوا في الأرقام! هتظهر 10 ثواني بس وبعدين تختفي')) AS authored(old_text);

-- Packs before questions, like the Admin editor.
SELECT count(*) AS packs_locked FROM (
  SELECT p.id FROM question_packs p
  WHERE EXISTS (SELECT 1 FROM questions q, wording w
    WHERE q.pack_id = p.id AND q.retired_at IS NULL AND q.format = 'IMAGE_MEMORY'
      AND q.format_config->>'instructionAr' = w.old_text)
  ORDER BY p.id FOR UPDATE
) locked;

CREATE TEMP TABLE changed ON COMMIT DROP AS
  WITH updated AS (
    UPDATE questions q
    SET format_config = jsonb_set(q.format_config, '{instructionAr}', to_jsonb(w.new_text))
    FROM wording w
    WHERE q.retired_at IS NULL AND q.format = 'IMAGE_MEMORY'
      AND q.format_config->>'instructionAr' = w.old_text
    RETURNING q.id, q.pack_id, q.slot_number
  )
  SELECT * FROM updated;

UPDATE question_packs SET content_revision = content_revision + 1, updated_at = now()
WHERE id IN (SELECT pack_id FROM changed);

-- The inactive content-import account, which also owns the seeded media.
INSERT INTO staff_audit_events(id, staff_account_id, action_code, target_kind, target_key, request_key, reason, details)
SELECT gen_random_uuid(), '00000000-0000-4000-8000-000000000018', 'content.question.edit', 'pack', pack_id::text, gen_random_uuid(),
  'Memory instruction no longer promises a fixed time', jsonb_build_object('slot', slot_number, 'format', 'IMAGE_MEMORY', 'mode', 'edit')
FROM changed;

SELECT c.name_ar AS category, p.pack_number AS pack, array_agg(ch.slot_number ORDER BY ch.slot_number) AS slots
FROM changed ch JOIN question_packs p ON p.id = ch.pack_id JOIN categories c ON c.id = p.category_id
GROUP BY 1, 2 ORDER BY 1, 2;
SELECT count(*) AS questions_changed, count(DISTINCT pack_id) AS packs_changed FROM changed;

\if :{?apply}
  COMMIT;
  \echo 'Applied.'
\else
  ROLLBACK;
  \echo 'Preview only: nothing was saved. Add -v apply=1 to apply.'
\endif
