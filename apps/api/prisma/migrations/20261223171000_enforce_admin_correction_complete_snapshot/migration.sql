-- Enforce complete historical criterion snapshot set on ADMIN_CORRECTION revisions
-- using a DEFERRABLE INITIALLY DEFERRED constraint trigger at transaction commit.
CREATE OR REPLACE FUNCTION enforce_admin_correction_complete_snapshot()
RETURNS TRIGGER AS $$
DECLARE
  v_prev_exists BOOLEAN;
  v_has_missing BOOLEAN;
  v_has_extra BOOLEAN;
BEGIN
  IF NEW.revision_type IS DISTINCT FROM 'ADMIN_CORRECTION' THEN
    RETURN NULL;
  END IF;

  IF NEW.previous_revision_id IS NULL THEN
    RAISE EXCEPTION 'ADMIN_CORRECTION revision % must reference a previous revision.', NEW.id
      USING ERRCODE = 'P0001';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM "submission_score_revisions" prev_rev
    WHERE prev_rev."id" = NEW.previous_revision_id
      AND prev_rev."submission_score_id" = NEW.submission_score_id
      AND prev_rev."competition_id" = NEW.competition_id
  ) INTO v_prev_exists;

  IF NOT v_prev_exists THEN
    RAISE EXCEPTION 'Previous revision % not found for submission_score % and competition %.',
      NEW.previous_revision_id, NEW.submission_score_id, NEW.competition_id
      USING ERRCODE = 'P0001';
  END IF;

  SELECT EXISTS (
    SELECT prev_scs."criterion_id"
    FROM "submission_criterion_scores" prev_scs
    WHERE prev_scs."revision_id" = NEW.previous_revision_id
      AND prev_scs."competition_id" = NEW.competition_id
    EXCEPT
    SELECT new_scs."criterion_id"
    FROM "submission_criterion_scores" new_scs
    WHERE new_scs."revision_id" = NEW.id
      AND new_scs."competition_id" = NEW.competition_id
  ) INTO v_has_missing;

  SELECT EXISTS (
    SELECT new_scs."criterion_id"
    FROM "submission_criterion_scores" new_scs
    WHERE new_scs."revision_id" = NEW.id
      AND new_scs."competition_id" = NEW.competition_id
    EXCEPT
    SELECT prev_scs."criterion_id"
    FROM "submission_criterion_scores" prev_scs
    WHERE prev_scs."revision_id" = NEW.previous_revision_id
      AND prev_scs."competition_id" = NEW.competition_id
  ) INTO v_has_extra;

  IF v_has_missing OR v_has_extra THEN
    RAISE EXCEPTION 'ADMIN_CORRECTION revision % must contain the exact criterion set of previous revision %.',
      NEW.id, NEW.previous_revision_id
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER submission_score_revisions_complete_snapshot_trg
AFTER INSERT ON "submission_score_revisions"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_admin_correction_complete_snapshot();
