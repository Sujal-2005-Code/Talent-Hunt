-- CreateEnum
CREATE TYPE "competition_judge_status" AS ENUM ('ACTIVE', 'REMOVED');

-- CreateEnum
CREATE TYPE "submission_judge_assignment_status" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'REMOVED', 'RECUSED');

-- CreateEnum
CREATE TYPE "judge_conflict_declaration_status" AS ENUM ('PENDING_REVIEW', 'CONFIRMED_CONFLICT', 'CLEARED');

-- CreateEnum
CREATE TYPE "submission_score_revision_type" AS ENUM ('JUDGE_FINALIZATION', 'ADMIN_CORRECTION');

-- CreateEnum
CREATE TYPE "submission_score_revision_status" AS ENUM ('FINALIZED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "judging_audit_action" AS ENUM ('JUDGE_ADDED', 'JUDGE_REMOVED', 'ASSIGNMENT_CREATED', 'ASSIGNMENT_REMOVED', 'CONFLICT_DECLARED', 'CONFLICT_CONFIRMED', 'CONFLICT_CLEARED', 'RUBRIC_CREATED', 'RUBRIC_UPDATED', 'RUBRIC_EMERGENCY_OVERRIDE', 'SCORE_FINALIZED', 'SCORE_CORRECTED', 'JUDGE_RECUSED');

-- CreateTable
CREATE TABLE "competition_judges" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "status" "competition_judge_status" NOT NULL DEFAULT 'ACTIVE',
    "assigned_by_id" TEXT,
    "removed_at" TIMESTAMP(3),
    "removed_by_id" TEXT,
    "removed_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competition_judges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_judge_assignments" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "competition_judge_id" TEXT NOT NULL,
    "status" "submission_judge_assignment_status" NOT NULL DEFAULT 'ASSIGNED',
    "assigned_by_id" TEXT,
    "removed_at" TIMESTAMP(3),
    "removed_by_id" TEXT,
    "removed_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "submission_judge_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "judge_conflict_declarations" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "assignment_id" TEXT NOT NULL,
    "judge_id" TEXT NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "status" "judge_conflict_declaration_status" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_by_id" TEXT,
    "resolution_note" VARCHAR(1000),
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "judge_conflict_declarations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_criteria" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(1000),
    "max_score" INTEGER NOT NULL,
    "weight_bps" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evaluation_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_scores" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "locked_version_id" TEXT NOT NULL,
    "assignment_id" TEXT NOT NULL,
    "judge_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "submission_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_score_revisions" (
    "id" TEXT NOT NULL,
    "submission_score_id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "revision_type" "submission_score_revision_type" NOT NULL,
    "status" "submission_score_revision_status" NOT NULL DEFAULT 'FINALIZED',
    "previous_revision_id" TEXT,
    "weighted_score" DECIMAL(7,4) NOT NULL,
    "overall_comment" VARCHAR(2000),
    "correction_reason" VARCHAR(500),
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_score_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_criterion_scores" (
    "id" TEXT NOT NULL,
    "revision_id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "criterion_id" TEXT NOT NULL,
    "raw_score" DECIMAL(6,2) NOT NULL,
    "comment" VARCHAR(1000),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_criterion_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "judging_audit_logs" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "submission_id" TEXT,
    "assignment_id" TEXT,
    "submission_score_id" TEXT,
    "actor_user_id" TEXT,
    "action" "judging_audit_action" NOT NULL,
    "reason" VARCHAR(500),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "judging_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "competition_judges_competition_id_status_idx" ON "competition_judges"("competition_id", "status");

-- CreateIndex
CREATE INDEX "competition_judges_user_id_status_idx" ON "competition_judges"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "competition_judges_competition_id_user_id_key" ON "competition_judges"("competition_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_judges_id_competition_id_key" ON "competition_judges"("id", "competition_id");

-- CreateIndex
CREATE INDEX "submission_judge_assignments_competition_id_status_idx" ON "submission_judge_assignments"("competition_id", "status");

-- CreateIndex
CREATE INDEX "submission_judge_assignments_submission_id_status_idx" ON "submission_judge_assignments"("submission_id", "status");

-- CreateIndex
CREATE INDEX "submission_judge_assignments_competition_judge_id_status_idx" ON "submission_judge_assignments"("competition_judge_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "submission_judge_assignments_id_competition_id_key" ON "submission_judge_assignments"("id", "competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_judge_assignments_id_competition_id_submission_i_key" ON "submission_judge_assignments"("id", "competition_id", "submission_id");

-- CreateIndex
CREATE INDEX "judge_conflict_declarations_competition_id_status_created_a_idx" ON "judge_conflict_declarations"("competition_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "judge_conflict_declarations_assignment_id_status_idx" ON "judge_conflict_declarations"("assignment_id", "status");

-- CreateIndex
CREATE INDEX "judge_conflict_declarations_judge_id_status_idx" ON "judge_conflict_declarations"("judge_id", "status");

-- CreateIndex
CREATE INDEX "evaluation_criteria_competition_id_is_active_sort_order_idx" ON "evaluation_criteria"("competition_id", "is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_criteria_id_competition_id_key" ON "evaluation_criteria"("id", "competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_scores_assignment_id_key" ON "submission_scores"("assignment_id");

-- CreateIndex
CREATE INDEX "submission_scores_competition_id_submission_id_idx" ON "submission_scores"("competition_id", "submission_id");

-- CreateIndex
CREATE INDEX "submission_scores_judge_id_idx" ON "submission_scores"("judge_id");

-- CreateIndex
CREATE INDEX "submission_scores_locked_version_id_idx" ON "submission_scores"("locked_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_scores_id_competition_id_key" ON "submission_scores"("id", "competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_scores_assignment_id_competition_id_submission_i_key" ON "submission_scores"("assignment_id", "competition_id", "submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_score_revisions_previous_revision_id_key" ON "submission_score_revisions"("previous_revision_id");

-- CreateIndex
CREATE INDEX "submission_score_revisions_submission_score_id_status_idx" ON "submission_score_revisions"("submission_score_id", "status");

-- CreateIndex
CREATE INDEX "submission_score_revisions_created_by_id_idx" ON "submission_score_revisions"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_score_revisions_submission_score_id_revision_num_key" ON "submission_score_revisions"("submission_score_id", "revision_number");

-- CreateIndex
CREATE UNIQUE INDEX "submission_score_revisions_id_submission_score_id_key" ON "submission_score_revisions"("id", "submission_score_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_score_revisions_id_competition_id_key" ON "submission_score_revisions"("id", "competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_score_revisions_previous_revision_id_submission__key" ON "submission_score_revisions"("previous_revision_id", "submission_score_id");

-- CreateIndex
CREATE INDEX "submission_criterion_scores_criterion_id_idx" ON "submission_criterion_scores"("criterion_id");

-- CreateIndex
CREATE INDEX "submission_criterion_scores_competition_id_idx" ON "submission_criterion_scores"("competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_criterion_scores_revision_id_criterion_id_key" ON "submission_criterion_scores"("revision_id", "criterion_id");

-- CreateIndex
CREATE INDEX "judging_audit_logs_competition_id_created_at_id_idx" ON "judging_audit_logs"("competition_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "judging_audit_logs_submission_id_created_at_idx" ON "judging_audit_logs"("submission_id", "created_at");

-- CreateIndex
CREATE INDEX "judging_audit_logs_actor_user_id_created_at_idx" ON "judging_audit_logs"("actor_user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "competition_submissions_id_competition_id_key" ON "competition_submissions"("id", "competition_id");

-- AddForeignKey
ALTER TABLE "competition_judges" ADD CONSTRAINT "competition_judges_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_judges" ADD CONSTRAINT "competition_judges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_judges" ADD CONSTRAINT "competition_judges_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_judges" ADD CONSTRAINT "competition_judges_removed_by_id_fkey" FOREIGN KEY ("removed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_judge_assignments" ADD CONSTRAINT "submission_judge_assignments_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_judge_assignments" ADD CONSTRAINT "submission_judge_assignments_submission_id_competition_id_fkey" FOREIGN KEY ("submission_id", "competition_id") REFERENCES "competition_submissions"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_judge_assignments" ADD CONSTRAINT "submission_judge_assignments_competition_judge_id_competit_fkey" FOREIGN KEY ("competition_judge_id", "competition_id") REFERENCES "competition_judges"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_judge_assignments" ADD CONSTRAINT "submission_judge_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_judge_assignments" ADD CONSTRAINT "submission_judge_assignments_removed_by_id_fkey" FOREIGN KEY ("removed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_conflict_declarations" ADD CONSTRAINT "judge_conflict_declarations_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_conflict_declarations" ADD CONSTRAINT "judge_conflict_declarations_submission_id_competition_id_fkey" FOREIGN KEY ("submission_id", "competition_id") REFERENCES "competition_submissions"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_conflict_declarations" ADD CONSTRAINT "judge_conflict_declarations_assignment_id_competition_id_s_fkey" FOREIGN KEY ("assignment_id", "competition_id", "submission_id") REFERENCES "submission_judge_assignments"("id", "competition_id", "submission_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_conflict_declarations" ADD CONSTRAINT "judge_conflict_declarations_judge_id_competition_id_fkey" FOREIGN KEY ("judge_id", "competition_id") REFERENCES "competition_judges"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_conflict_declarations" ADD CONSTRAINT "judge_conflict_declarations_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_criteria" ADD CONSTRAINT "evaluation_criteria_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_scores" ADD CONSTRAINT "submission_scores_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_scores" ADD CONSTRAINT "submission_scores_submission_id_competition_id_fkey" FOREIGN KEY ("submission_id", "competition_id") REFERENCES "competition_submissions"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_scores" ADD CONSTRAINT "submission_scores_locked_version_id_submission_id_fkey" FOREIGN KEY ("locked_version_id", "submission_id") REFERENCES "competition_submission_versions"("id", "submission_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_scores" ADD CONSTRAINT "submission_scores_assignment_id_competition_id_submission__fkey" FOREIGN KEY ("assignment_id", "competition_id", "submission_id") REFERENCES "submission_judge_assignments"("id", "competition_id", "submission_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_scores" ADD CONSTRAINT "submission_scores_judge_id_competition_id_fkey" FOREIGN KEY ("judge_id", "competition_id") REFERENCES "competition_judges"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_score_revisions" ADD CONSTRAINT "submission_score_revisions_submission_score_id_competition_fkey" FOREIGN KEY ("submission_score_id", "competition_id") REFERENCES "submission_scores"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_score_revisions" ADD CONSTRAINT "submission_score_revisions_previous_revision_id_submission_fkey" FOREIGN KEY ("previous_revision_id", "submission_score_id") REFERENCES "submission_score_revisions"("id", "submission_score_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_score_revisions" ADD CONSTRAINT "submission_score_revisions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_criterion_scores" ADD CONSTRAINT "submission_criterion_scores_revision_id_competition_id_fkey" FOREIGN KEY ("revision_id", "competition_id") REFERENCES "submission_score_revisions"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_criterion_scores" ADD CONSTRAINT "submission_criterion_scores_criterion_id_competition_id_fkey" FOREIGN KEY ("criterion_id", "competition_id") REFERENCES "evaluation_criteria"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judging_audit_logs" ADD CONSTRAINT "judging_audit_logs_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judging_audit_logs" ADD CONSTRAINT "judging_audit_logs_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judging_audit_logs" ADD CONSTRAINT "judging_audit_logs_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "submission_judge_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judging_audit_logs" ADD CONSTRAINT "judging_audit_logs_submission_score_id_fkey" FOREIGN KEY ("submission_score_id") REFERENCES "submission_scores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judging_audit_logs" ADD CONSTRAINT "judging_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Partial Unique Indexes
CREATE UNIQUE INDEX "submission_judge_assignments_active_unique_idx"
ON "submission_judge_assignments"("submission_id", "competition_judge_id")
WHERE "status" IN ('ASSIGNED', 'IN_PROGRESS', 'COMPLETED');

CREATE UNIQUE INDEX "submission_score_revisions_one_finalized_idx"
ON "submission_score_revisions"("submission_score_id")
WHERE "status" = 'FINALIZED';

-- CheckConstraints
ALTER TABLE "evaluation_criteria"
ADD CONSTRAINT "evaluation_criteria_max_score_chk"
CHECK ("max_score" > 0 AND "max_score" <= 1000);

ALTER TABLE "evaluation_criteria"
ADD CONSTRAINT "evaluation_criteria_weight_bps_chk"
CHECK ("weight_bps" > 0 AND "weight_bps" <= 10000);

ALTER TABLE "evaluation_criteria"
ADD CONSTRAINT "evaluation_criteria_sort_order_chk"
CHECK ("sort_order" >= 0);

ALTER TABLE "submission_score_revisions"
ADD CONSTRAINT "submission_score_revisions_weighted_score_chk"
CHECK ("weighted_score" >= 0 AND "weighted_score" <= 100);

ALTER TABLE "submission_score_revisions"
ADD CONSTRAINT "submission_score_revisions_chain_chk"
CHECK (
  (
    "revision_type" = 'JUDGE_FINALIZATION'
    AND "previous_revision_id" IS NULL
    AND "revision_number" = 1
  )
  OR
  (
    "revision_type" = 'ADMIN_CORRECTION'
    AND "previous_revision_id" IS NOT NULL
    AND "revision_number" > 1
    AND "correction_reason" IS NOT NULL
    AND length(btrim("correction_reason")) > 0
  )
);

ALTER TABLE "submission_criterion_scores"
ADD CONSTRAINT "submission_criterion_scores_raw_score_nonneg_chk"
CHECK ("raw_score" >= 0);

-- Deferred constraint trigger: active rubric criteria must sum to exactly 10,000 bps
CREATE OR REPLACE FUNCTION enforce_evaluation_criteria_active_weight_total()
RETURNS TRIGGER AS $$
DECLARE
  v_comp_id TEXT;
  v_active_count INTEGER;
  v_active_sum INTEGER;
BEGIN
  v_comp_id := COALESCE(NEW.competition_id, OLD.competition_id);

  SELECT COUNT(*), COALESCE(SUM(weight_bps), 0)
  INTO v_active_count, v_active_sum
  FROM "evaluation_criteria"
  WHERE "competition_id" = v_comp_id
    AND "is_active" = true;

  IF v_active_count > 0 AND v_active_sum <> 10000 THEN
    RAISE EXCEPTION 'Active evaluation criteria weights for competition % must total 10000 basis points (got %).', v_comp_id, v_active_sum
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.competition_id IS DISTINCT FROM NEW.competition_id THEN
    SELECT COUNT(*), COALESCE(SUM(weight_bps), 0)
    INTO v_active_count, v_active_sum
    FROM "evaluation_criteria"
    WHERE "competition_id" = OLD.competition_id
      AND "is_active" = true;

    IF v_active_count > 0 AND v_active_sum <> 10000 THEN
      RAISE EXCEPTION 'Active evaluation criteria weights for competition % must total 10000 basis points (got %).', OLD.competition_id, v_active_sum
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER evaluation_criteria_active_weight_total_trg
AFTER INSERT OR UPDATE OR DELETE ON "evaluation_criteria"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_evaluation_criteria_active_weight_total();

-- Require valid 10,000 bps active rubric before first judge assignment
CREATE OR REPLACE FUNCTION enforce_rubric_ready_before_judge_assignment()
RETURNS TRIGGER AS $$
DECLARE
  v_active_count INTEGER;
  v_active_sum INTEGER;
BEGIN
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

CREATE TRIGGER submission_judge_assignments_rubric_ready_trg
BEFORE INSERT ON "submission_judge_assignments"
FOR EACH ROW
EXECUTE FUNCTION enforce_rubric_ready_before_judge_assignment();

-- Enforce that SubmissionScore references the exact locked version of a LOCKED submission
CREATE OR REPLACE FUNCTION enforce_submission_score_locked_version()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT;
  v_locked_version_id TEXT;
BEGIN
  SELECT "status"::TEXT, "locked_version_id"
  INTO v_status, v_locked_version_id
  FROM "competition_submissions"
  WHERE "id" = NEW.submission_id
    AND "competition_id" = NEW.competition_id;

  IF v_status IS DISTINCT FROM 'LOCKED' OR v_locked_version_id IS DISTINCT FROM NEW.locked_version_id THEN
    RAISE EXCEPTION 'SubmissionScore must reference the exact locked_version_id of a LOCKED submission.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER submission_scores_locked_version_trg
BEFORE INSERT OR UPDATE ON "submission_scores"
FOR EACH ROW
EXECUTE FUNCTION enforce_submission_score_locked_version();

-- Enforce criterion score upper bound (raw_score <= criterion.max_score)
CREATE OR REPLACE FUNCTION enforce_criterion_score_bounds()
RETURNS TRIGGER AS $$
DECLARE
  v_max_score INTEGER;
BEGIN
  SELECT "max_score"
  INTO v_max_score
  FROM "evaluation_criteria"
  WHERE "id" = NEW.criterion_id
    AND "competition_id" = NEW.competition_id;

  IF v_max_score IS NULL OR NEW.raw_score > v_max_score THEN
    RAISE EXCEPTION 'Criterion raw_score (%) exceeds evaluation criterion max_score (%).', NEW.raw_score, v_max_score
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER submission_criterion_scores_bounds_trg
BEFORE INSERT ON "submission_criterion_scores"
FOR EACH ROW
EXECUTE FUNCTION enforce_criterion_score_bounds();

-- Immutability triggers for submission_score_revisions
CREATE OR REPLACE FUNCTION prevent_submission_score_revision_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Submission score revisions are immutable and cannot be deleted.'
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'FINALIZED'
      AND NEW.status = 'SUPERSEDED'
      AND NEW.id IS NOT DISTINCT FROM OLD.id
      AND NEW.submission_score_id IS NOT DISTINCT FROM OLD.submission_score_id
      AND NEW.competition_id IS NOT DISTINCT FROM OLD.competition_id
      AND NEW.revision_number IS NOT DISTINCT FROM OLD.revision_number
      AND NEW.revision_type IS NOT DISTINCT FROM OLD.revision_type
      AND NEW.previous_revision_id IS NOT DISTINCT FROM OLD.previous_revision_id
      AND NEW.weighted_score IS NOT DISTINCT FROM OLD.weighted_score
      AND NEW.overall_comment IS NOT DISTINCT FROM OLD.overall_comment
      AND NEW.correction_reason IS NOT DISTINCT FROM OLD.correction_reason
      AND NEW.created_by_id IS NOT DISTINCT FROM OLD.created_by_id
      AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
    THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Submission score revision content is immutable; only FINALIZED -> SUPERSEDED status transition is permitted.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER submission_score_revisions_immutable_trg
BEFORE UPDATE OR DELETE ON "submission_score_revisions"
FOR EACH ROW
EXECUTE FUNCTION prevent_submission_score_revision_mutation();

-- Immutability triggers for submission_criterion_scores
CREATE OR REPLACE FUNCTION prevent_submission_criterion_score_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Finalized criterion score rows are immutable and cannot be updated or deleted.'
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER submission_criterion_scores_immutable_trg
BEFORE UPDATE OR DELETE ON "submission_criterion_scores"
FOR EACH ROW
EXECUTE FUNCTION prevent_submission_criterion_score_mutation();

-- Immutability triggers for judging_audit_logs
CREATE OR REPLACE FUNCTION prevent_judging_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Judging audit logs are append-only and cannot be updated or deleted.'
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER judging_audit_logs_immutable_trg
BEFORE UPDATE OR DELETE ON "judging_audit_logs"
FOR EACH ROW
EXECUTE FUNCTION prevent_judging_audit_log_mutation();
