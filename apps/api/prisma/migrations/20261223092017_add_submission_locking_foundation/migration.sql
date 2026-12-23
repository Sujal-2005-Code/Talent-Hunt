-- AlterTable
ALTER TABLE "competition_submissions" ADD COLUMN     "locked_by_id" TEXT,
ADD COLUMN     "locked_version_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "competition_submission_versions_id_submission_id_key" ON "competition_submission_versions"("id", "submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_submissions_locked_version_id_key" ON "competition_submissions"("locked_version_id");

-- CreateIndex
CREATE INDEX "competition_submissions_locked_by_id_idx" ON "competition_submissions"("locked_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_submissions_locked_version_id_id_key" ON "competition_submissions"("locked_version_id", "id");

-- AddForeignKey
ALTER TABLE "competition_submissions" ADD CONSTRAINT "competition_submissions_locked_by_id_fkey" FOREIGN KEY ("locked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submissions" ADD CONSTRAINT "competition_submissions_locked_version_id_id_fkey" FOREIGN KEY ("locked_version_id", "id") REFERENCES "competition_submission_versions"("id", "submission_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- AddCheckConstraint
ALTER TABLE "competition_submissions"
ADD CONSTRAINT "competition_submissions_locked_fields_chk"
CHECK (("status" = 'LOCKED' AND "locked_at" IS NOT NULL AND "locked_version_id" IS NOT NULL) OR ("status" <> 'LOCKED'));
