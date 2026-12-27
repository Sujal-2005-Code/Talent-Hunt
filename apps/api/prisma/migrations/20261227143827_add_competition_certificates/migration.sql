-- CreateEnum
CREATE TYPE "certificate_status" AS ENUM ('ISSUED', 'REVOKED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "competition_audit_action" ADD VALUE 'CERTIFICATES_ISSUED';
ALTER TYPE "competition_audit_action" ADD VALUE 'CERTIFICATE_REVOKED';

-- CreateTable
CREATE TABLE "competition_certificates" (
    "id" TEXT NOT NULL,
    "verification_code" VARCHAR(64) NOT NULL,
    "competition_id" TEXT NOT NULL,
    "result_id" TEXT NOT NULL,
    "recipient_user_id" TEXT NOT NULL,
    "participant_type" "competition_registration_type" NOT NULL,
    "team_id" TEXT,
    "team_name_snapshot" VARCHAR(80),
    "competition_title_snapshot" VARCHAR(160) NOT NULL,
    "competition_slug_snapshot" VARCHAR(160) NOT NULL,
    "rank_snapshot" INTEGER NOT NULL,
    "award_title_snapshot" VARCHAR(120),
    "status" "certificate_status" NOT NULL DEFAULT 'ISSUED',
    "issued_by_id" TEXT,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),
    "revoked_by_id" TEXT,
    "revoked_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competition_certificates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "competition_certificates_verification_code_key" ON "competition_certificates"("verification_code");

-- CreateIndex
CREATE INDEX "competition_certificates_competition_id_status_rank_snapsho_idx" ON "competition_certificates"("competition_id", "status", "rank_snapshot");

-- CreateIndex
CREATE INDEX "competition_certificates_recipient_user_id_issued_at_idx" ON "competition_certificates"("recipient_user_id", "issued_at");

-- CreateIndex
CREATE INDEX "competition_certificates_team_id_idx" ON "competition_certificates"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_certificates_result_id_recipient_user_id_key" ON "competition_certificates"("result_id", "recipient_user_id");

-- AddForeignKey
ALTER TABLE "competition_certificates" ADD CONSTRAINT "competition_certificates_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_certificates" ADD CONSTRAINT "competition_certificates_result_id_competition_id_fkey" FOREIGN KEY ("result_id", "competition_id") REFERENCES "competition_results"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_certificates" ADD CONSTRAINT "competition_certificates_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_certificates" ADD CONSTRAINT "competition_certificates_team_id_competition_id_fkey" FOREIGN KEY ("team_id", "competition_id") REFERENCES "competition_teams"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_certificates" ADD CONSTRAINT "competition_certificates_issued_by_id_fkey" FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_certificates" ADD CONSTRAINT "competition_certificates_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
