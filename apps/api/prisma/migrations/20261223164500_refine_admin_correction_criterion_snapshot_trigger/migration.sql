-- Refine enforce_criterion_score_bounds() so ADMIN_CORRECTION validates
-- historical criterion snapshots against the immediately preceding revision
-- instead of mutable live evaluation_criteria.
CREATE OR REPLACE FUNCTION enforce_criterion_score_bounds()
RETURNS TRIGGER AS $$
DECLARE
  v_revision_type TEXT;
  v_submission_score_id TEXT;
  v_previous_revision_id TEXT;
  v_name TEXT;
  v_max_score INTEGER;
  v_weight_bps INTEGER;
BEGIN
  SELECT "revision_type"::TEXT, "submission_score_id", "previous_revision_id"
  INTO v_revision_type, v_submission_score_id, v_previous_revision_id
  FROM "submission_score_revisions"
  WHERE "id" = NEW.revision_id
    AND "competition_id" = NEW.competition_id;

  IF v_revision_type IS NULL THEN
    RAISE EXCEPTION 'Submission score revision % not found for competition %.', NEW.revision_id, NEW.competition_id
      USING ERRCODE = 'P0001';
  END IF;

  IF v_revision_type = 'JUDGE_FINALIZATION' THEN
    SELECT "name", "max_score", "weight_bps"
    INTO v_name, v_max_score, v_weight_bps
    FROM "evaluation_criteria"
    WHERE "id" = NEW.criterion_id
      AND "competition_id" = NEW.competition_id;

    IF v_max_score IS NULL THEN
      RAISE EXCEPTION 'Evaluation criterion % not found for competition %.', NEW.criterion_id, NEW.competition_id
        USING ERRCODE = 'P0001';
    END IF;

    IF NEW.criterion_name IS DISTINCT FROM v_name
      OR NEW.criterion_max_score IS DISTINCT FROM v_max_score
      OR NEW.criterion_weight_bps IS DISTINCT FROM v_weight_bps THEN
      RAISE EXCEPTION 'Criterion snapshot fields must match evaluation_criteria at revision creation.'
        USING ERRCODE = 'P0001';
    END IF;

    IF NEW.raw_score < 0 OR NEW.raw_score > v_max_score THEN
      RAISE EXCEPTION 'Criterion raw_score (%) exceeds evaluation criterion max_score (%).', NEW.raw_score, v_max_score
        USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
  END IF;

  IF v_revision_type = 'ADMIN_CORRECTION' THEN
    IF v_previous_revision_id IS NULL THEN
      RAISE EXCEPTION 'ADMIN_CORRECTION revision % must reference a previous revision.', NEW.revision_id
        USING ERRCODE = 'P0001';
    END IF;

    PERFORM 1
    FROM "submission_score_revisions" prev_rev
    WHERE prev_rev."id" = v_previous_revision_id
      AND prev_rev."submission_score_id" = v_submission_score_id
      AND prev_rev."competition_id" = NEW.competition_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Previous revision % not found for submission_score % and competition %.', v_previous_revision_id, v_submission_score_id, NEW.competition_id
        USING ERRCODE = 'P0001';
    END IF;

    SELECT scs."criterion_name", scs."criterion_max_score", scs."criterion_weight_bps"
    INTO v_name, v_max_score, v_weight_bps
    FROM "submission_criterion_scores" scs
    WHERE scs."revision_id" = v_previous_revision_id
      AND scs."competition_id" = NEW.competition_id
      AND scs."criterion_id" = NEW.criterion_id;

    IF v_max_score IS NULL THEN
      RAISE EXCEPTION 'Criterion % not found in previous revision % for submission_score %.', NEW.criterion_id, v_previous_revision_id, v_submission_score_id
        USING ERRCODE = 'P0001';
    END IF;

    IF NEW.criterion_name IS DISTINCT FROM v_name
      OR NEW.criterion_max_score IS DISTINCT FROM v_max_score
      OR NEW.criterion_weight_bps IS DISTINCT FROM v_weight_bps THEN
      RAISE EXCEPTION 'Criterion snapshot fields must match previous revision % historical snapshot.', v_previous_revision_id
        USING ERRCODE = 'P0001';
    END IF;

    IF NEW.raw_score < 0 OR NEW.raw_score > v_max_score THEN
      RAISE EXCEPTION 'Criterion raw_score (%) exceeds historical criterion max_score (%).', NEW.raw_score, v_max_score
        USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Unsupported submission score revision type: %.', v_revision_type
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;
