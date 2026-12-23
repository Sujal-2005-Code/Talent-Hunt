-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "judging_audit_action" ADD VALUE 'SCORE_DRAFT_CREATED';
ALTER TYPE "judging_audit_action" ADD VALUE 'SCORE_DRAFT_UPDATED';

-- AlterTable
ALTER TABLE "submission_scores" ADD COLUMN     "draft_overall_comment" VARCHAR(2000);

-- CreateTable
CREATE TABLE "submission_score_draft_items" (
    "id" TEXT NOT NULL,
    "submission_score_id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "criterion_id" TEXT NOT NULL,
    "raw_score" DECIMAL(6,2) NOT NULL,
    "comment" VARCHAR(1000),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "submission_score_draft_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "submission_score_draft_items_criterion_id_idx" ON "submission_score_draft_items"("criterion_id");

-- CreateIndex
CREATE INDEX "submission_score_draft_items_competition_id_idx" ON "submission_score_draft_items"("competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_score_draft_items_submission_score_id_criterion__key" ON "submission_score_draft_items"("submission_score_id", "criterion_id");

-- AddForeignKey
ALTER TABLE "submission_score_draft_items" ADD CONSTRAINT "submission_score_draft_items_submission_score_id_competiti_fkey" FOREIGN KEY ("submission_score_id", "competition_id") REFERENCES "submission_scores"("id", "competition_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_score_draft_items" ADD CONSTRAINT "submission_score_draft_items_criterion_id_competition_id_fkey" FOREIGN KEY ("criterion_id", "competition_id") REFERENCES "evaluation_criteria"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- CheckConstraint
ALTER TABLE "submission_score_draft_items"
ADD CONSTRAINT "submission_score_draft_items_raw_score_nonneg_chk"
CHECK ("raw_score" >= 0);

-- Guard draft item mutations: reject once finalized revision exists, and verify active criterion + max_score bounds
CREATE OR REPLACE FUNCTION guard_submission_score_draft_item()
RETURNS TRIGGER AS $$
DECLARE
  v_score_id TEXT;
  v_max_score INTEGER;
  v_is_active BOOLEAN;
BEGIN
  v_score_id := COALESCE(NEW.submission_score_id, OLD.submission_score_id);

  IF EXISTS (
    SELECT 1 FROM "submission_score_revisions" WHERE "submission_score_id" = v_score_id
  ) THEN
    RAISE EXCEPTION 'Score drafts cannot be modified after finalization.'
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  SELECT "max_score", "is_active"
  INTO v_max_score, v_is_active
  FROM "evaluation_criteria"
  WHERE "id" = NEW.criterion_id
    AND "competition_id" = NEW.competition_id;

  IF v_max_score IS NULL OR v_is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Draft criterion % is missing or inactive for competition %.', NEW.criterion_id, NEW.competition_id
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.raw_score > v_max_score THEN
    RAISE EXCEPTION 'Draft raw_score (%) exceeds evaluation criterion max_score (%).', NEW.raw_score, v_max_score
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER submission_score_draft_items_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON "submission_score_draft_items"
FOR EACH ROW
EXECUTE FUNCTION guard_submission_score_draft_item();
