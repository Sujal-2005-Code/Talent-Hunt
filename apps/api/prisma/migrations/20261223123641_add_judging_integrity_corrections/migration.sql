-- DropForeignKey
ALTER TABLE "evaluation_criteria" DROP CONSTRAINT "evaluation_criteria_competition_id_fkey";

-- DropForeignKey
ALTER TABLE "judging_audit_logs" DROP CONSTRAINT "judging_audit_logs_competition_id_fkey";

-- DropForeignKey
ALTER TABLE "submission_scores" DROP CONSTRAINT "submission_scores_assignment_id_competition_id_submission__fkey";

-- DropIndex
DROP INDEX "submission_scores_assignment_id_competition_id_submission_i_key";

-- AlterTable
ALTER TABLE "submission_criterion_scores" ADD COLUMN     "criterion_max_score" INTEGER NOT NULL,
ADD COLUMN     "criterion_name" VARCHAR(120) NOT NULL,
ADD COLUMN     "criterion_weight_bps" INTEGER NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "submission_judge_assignments_id_comp_sub_judge_key" ON "submission_judge_assignments"("id", "competition_id", "submission_id", "competition_judge_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_judge_assignments_submission_id_competition_judg_key" ON "submission_judge_assignments"("submission_id", "competition_judge_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_scores_assign_comp_sub_judge_key" ON "submission_scores"("assignment_id", "competition_id", "submission_id", "judge_id");

-- AddForeignKey
ALTER TABLE "evaluation_criteria" ADD CONSTRAINT "evaluation_criteria_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_scores" ADD CONSTRAINT "submission_scores_assignment_id_competition_id_submission__fkey" FOREIGN KEY ("assignment_id", "competition_id", "submission_id", "judge_id") REFERENCES "submission_judge_assignments"("id", "competition_id", "submission_id", "competition_judge_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judging_audit_logs" ADD CONSTRAINT "judging_audit_logs_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- 1. Drop redundant partial unique index now superseded by permanent unique constraint
DROP INDEX IF EXISTS "submission_judge_assignments_active_unique_idx";

-- 2. Replace pre-assignment weight-total trigger with iterative pre-assignment + post-assignment freeze
DROP TRIGGER IF EXISTS "evaluation_criteria_active_weight_total_trg" ON "evaluation_criteria";
DROP FUNCTION IF EXISTS "enforce_evaluation_criteria_active_weight_total"();

CREATE OR REPLACE FUNCTION enforce_evaluation_criteria_freeze_after_assignment()
RETURNS TRIGGER AS $$
DECLARE
  v_comp_id TEXT;
BEGIN
  v_comp_id := COALESCE(NEW.competition_id, OLD.competition_id);

  -- Serialize rubric edits with first judge assignment
  PERFORM 1 FROM "competitions" WHERE "id" = v_comp_id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM "submission_judge_assignments" WHERE "competition_id" = v_comp_id
  ) AND COALESCE(current_setting('talent_hunt.allow_rubric_override', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Evaluation rubric for competition % is frozen after the first judge assignment.', v_comp_id
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER evaluation_criteria_freeze_after_assignment_trg
BEFORE INSERT OR UPDATE OR DELETE ON "evaluation_criteria"
FOR EACH ROW
EXECUTE FUNCTION enforce_evaluation_criteria_freeze_after_assignment();

-- Serialize first judge assignment with concurrent rubric edits via Competition row lock
CREATE OR REPLACE FUNCTION enforce_rubric_ready_before_judge_assignment()
RETURNS TRIGGER AS $$
DECLARE
  v_active_count INTEGER;
  v_active_sum INTEGER;
BEGIN
  PERFORM 1 FROM "competitions" WHERE "id" = NEW.competition_id FOR UPDATE;

  SELECT COUNT(*), COALESCE(SUM(weight_bps), 0)
  INTO v_active_count, v_active_sum
  FROM "evaluation_criteria"
  WHERE "competition_id" = NEW.competition_id
    AND "is_active" = true;

  IF v_active_count = 0 OR v_active_sum <> 10000 THEN
    RAISE EXCEPTION 'Competition % must have active evaluation criteria totaling 10000 basis points before assigning judges (count=%, sum=%).', NEW.competition_id, v_active_count, v_active_sum
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Snapshot CHECK constraints & exact snapshot verification on SubmissionCriterionScore
ALTER TABLE "submission_criterion_scores"
ADD CONSTRAINT "submission_criterion_scores_snapshot_max_chk"
CHECK ("criterion_max_score" > 0 AND "criterion_max_score" <= 1000);

ALTER TABLE "submission_criterion_scores"
ADD CONSTRAINT "submission_criterion_scores_snapshot_weight_chk"
CHECK ("criterion_weight_bps" > 0 AND "criterion_weight_bps" <= 10000);

ALTER TABLE "submission_criterion_scores"
ADD CONSTRAINT "submission_criterion_scores_raw_le_snapshot_max_chk"
CHECK ("raw_score" <= "criterion_max_score");

CREATE OR REPLACE FUNCTION enforce_criterion_score_bounds()
RETURNS TRIGGER AS $$
DECLARE
  v_name TEXT;
  v_max_score INTEGER;
  v_weight_bps INTEGER;
BEGIN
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

  IF NEW.raw_score > v_max_score THEN
    RAISE EXCEPTION 'Criterion raw_score (%) exceeds evaluation criterion max_score (%).', NEW.raw_score, v_max_score
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Strengthen revision-chain integrity on SubmissionScoreRevision
CREATE OR REPLACE FUNCTION enforce_submission_score_revision_chain()
RETURNS TRIGGER AS $$
DECLARE
  v_prev_number INTEGER;
  v_prev_status TEXT;
BEGIN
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

CREATE TRIGGER submission_score_revisions_chain_trg
BEFORE INSERT ON "submission_score_revisions"
FOR EACH ROW
EXECUTE FUNCTION enforce_submission_score_revision_chain();
