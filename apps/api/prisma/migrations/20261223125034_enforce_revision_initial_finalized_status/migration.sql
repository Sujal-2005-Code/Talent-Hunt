-- Enforce that every newly inserted SubmissionScoreRevision starts in FINALIZED status
CREATE OR REPLACE FUNCTION enforce_submission_score_revision_chain()
RETURNS TRIGGER AS $$
DECLARE
  v_prev_number INTEGER;
  v_prev_status TEXT;
BEGIN
  IF NEW.status IS DISTINCT FROM 'FINALIZED' THEN
    RAISE EXCEPTION 'New submission score revisions must be inserted with FINALIZED status (got %).', NEW.status
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.revision_type = 'JUDGE_FINALIZATION' THEN
    IF EXISTS (
      SELECT 1 FROM "submission_score_revisions" WHERE "submission_score_id" = NEW.submission_score_id
    ) THEN
      RAISE EXCEPTION 'Initial JUDGE_FINALIZATION revision already exists for submission_score %.', NEW.submission_score_id
        USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.revision_type = 'ADMIN_CORRECTION' THEN
    SELECT "revision_number", "status"::TEXT
    INTO v_prev_number, v_prev_status
    FROM "submission_score_revisions"
    WHERE "id" = NEW.previous_revision_id
      AND "submission_score_id" = NEW.submission_score_id;

    IF v_prev_number IS NULL THEN
      RAISE EXCEPTION 'Previous revision % not found for submission_score %.', NEW.previous_revision_id, NEW.submission_score_id
        USING ERRCODE = 'P0001';
    END IF;

    IF v_prev_number <> NEW.revision_number - 1 THEN
      RAISE EXCEPTION 'Correction revision_number (%) must equal previous revision_number (%) + 1.', NEW.revision_number, v_prev_number
        USING ERRCODE = 'P0001';
    END IF;

    IF v_prev_status IS DISTINCT FROM 'SUPERSEDED' THEN
      RAISE EXCEPTION 'Previous revision % must be SUPERSEDED before creating correction revision %.', NEW.previous_revision_id, NEW.revision_number
        USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
