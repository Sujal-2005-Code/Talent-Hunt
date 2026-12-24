-- AlterEnum
ALTER TYPE "competition_audit_action" ADD VALUE 'RESULTS_PUBLISHED';

-- AlterEnum
ALTER TYPE "judging_audit_action" ADD VALUE 'RESULTS_PUBLISHED';

-- CreateTable
CREATE TABLE "competition_results" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "locked_version_id" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "aggregated_score" DECIMAL(7,4) NOT NULL,
    "judge_count" INTEGER NOT NULL,
    "award_title" VARCHAR(120),
    "published_by_id" TEXT,
    "published_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_result_source_revisions" (
    "id" TEXT NOT NULL,
    "result_id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "submission_score_id" TEXT NOT NULL,
    "revision_id" TEXT NOT NULL,
    "weighted_score" DECIMAL(7,4) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_result_source_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "competition_results_submission_id_key" ON "competition_results"("submission_id");

-- CreateIndex
CREATE INDEX "competition_results_competition_id_rank_submission_id_idx" ON "competition_results"("competition_id", "rank", "submission_id");

-- CreateIndex
CREATE INDEX "competition_results_published_by_id_idx" ON "competition_results"("published_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_results_competition_id_submission_id_key" ON "competition_results"("competition_id", "submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_results_submission_id_competition_id_registrati_key" ON "competition_results"("submission_id", "competition_id", "registration_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_results_id_competition_id_key" ON "competition_results"("id", "competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_results_id_competition_id_submission_id_key" ON "competition_results"("id", "competition_id", "submission_id");

-- CreateIndex
CREATE INDEX "competition_result_source_revisions_competition_id_submissi_idx" ON "competition_result_source_revisions"("competition_id", "submission_id");

-- CreateIndex
CREATE INDEX "competition_result_source_revisions_revision_id_idx" ON "competition_result_source_revisions"("revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_result_source_revisions_result_id_submission_sc_key" ON "competition_result_source_revisions"("result_id", "submission_score_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_result_source_revisions_result_id_revision_id_key" ON "competition_result_source_revisions"("result_id", "revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_submissions_id_competition_id_registration_id_key" ON "competition_submissions"("id", "competition_id", "registration_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_score_revisions_id_submission_score_id_competiti_key" ON "submission_score_revisions"("id", "submission_score_id", "competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_scores_id_competition_id_submission_id_key" ON "submission_scores"("id", "competition_id", "submission_id");

-- AddForeignKey
ALTER TABLE "competition_results" ADD CONSTRAINT "competition_results_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_results" ADD CONSTRAINT "competition_results_submission_id_competition_id_registrat_fkey" FOREIGN KEY ("submission_id", "competition_id", "registration_id") REFERENCES "competition_submissions"("id", "competition_id", "registration_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_results" ADD CONSTRAINT "competition_results_registration_id_competition_id_fkey" FOREIGN KEY ("registration_id", "competition_id") REFERENCES "competition_registrations"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_results" ADD CONSTRAINT "competition_results_locked_version_id_submission_id_fkey" FOREIGN KEY ("locked_version_id", "submission_id") REFERENCES "competition_submission_versions"("id", "submission_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_results" ADD CONSTRAINT "competition_results_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_result_source_revisions" ADD CONSTRAINT "competition_result_source_revisions_result_id_competition__fkey" FOREIGN KEY ("result_id", "competition_id", "submission_id") REFERENCES "competition_results"("id", "competition_id", "submission_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_result_source_revisions" ADD CONSTRAINT "competition_result_source_revisions_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_result_source_revisions" ADD CONSTRAINT "competition_result_source_revisions_submission_score_id_co_fkey" FOREIGN KEY ("submission_score_id", "competition_id", "submission_id") REFERENCES "submission_scores"("id", "competition_id", "submission_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_result_source_revisions" ADD CONSTRAINT "competition_result_source_revisions_revision_id_submission_fkey" FOREIGN KEY ("revision_id", "submission_score_id", "competition_id") REFERENCES "submission_score_revisions"("id", "submission_score_id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Check constraints
ALTER TABLE "competition_results"
ADD CONSTRAINT "competition_results_rank_chk"
CHECK ("rank" >= 1);

ALTER TABLE "competition_results"
ADD CONSTRAINT "competition_results_judge_count_chk"
CHECK ("judge_count" >= 2);

ALTER TABLE "competition_results"
ADD CONSTRAINT "competition_results_aggregated_score_chk"
CHECK ("aggregated_score" >= 0 AND "aggregated_score" <= 100);

ALTER TABLE "competition_result_source_revisions"
ADD CONSTRAINT "competition_result_source_revisions_weighted_score_chk"
CHECK ("weighted_score" >= 0 AND "weighted_score" <= 100);

-- Lock parent competition row and permit result inserts only while PUBLISHED for LOCKED + REGISTERED entries
CREATE OR REPLACE FUNCTION enforce_competition_result_insert_guard()
RETURNS TRIGGER AS $$
DECLARE
  v_comp_status TEXT;
  v_sub_status TEXT;
  v_locked_version_id TEXT;
  v_reg_status TEXT;
BEGIN
  SELECT "status"::TEXT
  INTO v_comp_status
  FROM "competitions"
  WHERE "id" = NEW.competition_id
  FOR UPDATE;

  IF v_comp_status IS DISTINCT FROM 'PUBLISHED' THEN
    RAISE EXCEPTION 'Competition results can only be inserted while competition % is PUBLISHED (got %).', NEW.competition_id, v_comp_status
      USING ERRCODE = 'P0001';
  END IF;

  SELECT "status"::TEXT, "locked_version_id"
  INTO v_sub_status, v_locked_version_id
  FROM "competition_submissions"
  WHERE "id" = NEW.submission_id
    AND "competition_id" = NEW.competition_id;

  IF v_sub_status IS DISTINCT FROM 'LOCKED' OR v_locked_version_id IS DISTINCT FROM NEW.locked_version_id THEN
    RAISE EXCEPTION 'CompetitionResult must reference the exact locked_version_id of a LOCKED submission.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT "status"::TEXT
  INTO v_reg_status
  FROM "competition_registrations"
  WHERE "id" = NEW.registration_id
    AND "competition_id" = NEW.competition_id;

  IF v_reg_status IS DISTINCT FROM 'REGISTERED' THEN
    RAISE EXCEPTION 'CompetitionResult requires a REGISTERED competition registration.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER competition_results_insert_guard_trg
BEFORE INSERT ON "competition_results"
FOR EACH ROW
EXECUTE FUNCTION enforce_competition_result_insert_guard();

-- Lock parent competition row and validate FINALIZED source revision + exact weighted_score snapshot
CREATE OR REPLACE FUNCTION enforce_competition_result_source_insert_guard()
RETURNS TRIGGER AS $$
DECLARE
  v_comp_status TEXT;
  v_rev_status TEXT;
  v_rev_weighted_score NUMERIC(7,4);
BEGIN
  SELECT "status"::TEXT
  INTO v_comp_status
  FROM "competitions"
  WHERE "id" = NEW.competition_id
  FOR UPDATE;

  IF v_comp_status IS DISTINCT FROM 'PUBLISHED' THEN
    RAISE EXCEPTION 'Competition result source revisions can only be inserted while competition % is PUBLISHED (got %).', NEW.competition_id, v_comp_status
      USING ERRCODE = 'P0001';
  END IF;

  SELECT "status"::TEXT, "weighted_score"
  INTO v_rev_status, v_rev_weighted_score
  FROM "submission_score_revisions"
  WHERE "id" = NEW.revision_id
    AND "submission_score_id" = NEW.submission_score_id
    AND "competition_id" = NEW.competition_id;

  IF v_rev_status IS DISTINCT FROM 'FINALIZED' THEN
    RAISE EXCEPTION 'CompetitionResultSourceRevision must reference a FINALIZED score revision.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.weighted_score IS DISTINCT FROM v_rev_weighted_score THEN
    RAISE EXCEPTION 'CompetitionResultSourceRevision weighted_score (%) must match revision weighted_score (%).', NEW.weighted_score, v_rev_weighted_score
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER competition_result_source_revisions_insert_guard_trg
BEFORE INSERT ON "competition_result_source_revisions"
FOR EACH ROW
EXECUTE FUNCTION enforce_competition_result_source_insert_guard();

-- Immutability triggers for competition_results (allow only User ON DELETE SET NULL on published_by_id)
CREATE OR REPLACE FUNCTION prevent_competition_result_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Official competition results are immutable and cannot be deleted.'
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.published_by_id IS NOT NULL
      AND NEW.published_by_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM "users" WHERE "id" = OLD.published_by_id)
      AND NEW.id IS NOT DISTINCT FROM OLD.id
      AND NEW.competition_id IS NOT DISTINCT FROM OLD.competition_id
      AND NEW.submission_id IS NOT DISTINCT FROM OLD.submission_id
      AND NEW.registration_id IS NOT DISTINCT FROM OLD.registration_id
      AND NEW.locked_version_id IS NOT DISTINCT FROM OLD.locked_version_id
      AND NEW.rank IS NOT DISTINCT FROM OLD.rank
      AND NEW.aggregated_score IS NOT DISTINCT FROM OLD.aggregated_score
      AND NEW.judge_count IS NOT DISTINCT FROM OLD.judge_count
      AND NEW.award_title IS NOT DISTINCT FROM OLD.award_title
      AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at
    THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Official competition results are immutable and cannot be updated.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER competition_results_immutable_trg
BEFORE UPDATE OR DELETE ON "competition_results"
FOR EACH ROW
EXECUTE FUNCTION prevent_competition_result_mutation();

-- Immutability triggers for competition_result_source_revisions
CREATE OR REPLACE FUNCTION prevent_competition_result_source_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Competition result source revisions are immutable and cannot be updated or deleted.'
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER competition_result_source_revisions_immutable_trg
BEFORE UPDATE OR DELETE ON "competition_result_source_revisions"
FOR EACH ROW
EXECUTE FUNCTION prevent_competition_result_source_mutation();
