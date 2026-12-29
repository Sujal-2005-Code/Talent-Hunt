-- CreateEnum
CREATE TYPE "organization_verification_audit_action" AS ENUM ('SUBMITTED', 'RESUBMITTED', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "rejection_reason" VARCHAR(500),
ADD COLUMN     "verification_contact_email" VARCHAR(255),
ADD COLUMN     "verification_evidence_url" VARCHAR(500),
ADD COLUMN     "verification_submitted_at" TIMESTAMP(3),
ADD COLUMN     "verification_submitted_by_id" TEXT,
ADD COLUMN     "verification_summary" VARCHAR(1000);

-- CreateTable
CREATE TABLE "organization_verification_audit_logs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "actor_user_id" TEXT NOT NULL,
    "action" "organization_verification_audit_action" NOT NULL,
    "previous_status" "organization_verification_status" NOT NULL,
    "new_status" "organization_verification_status" NOT NULL,
    "reason" VARCHAR(500),
    "evidence_reference" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_verification_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "organization_verification_audit_logs_organization_id_create_idx" ON "organization_verification_audit_logs"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "organization_verification_audit_logs_actor_user_id_idx" ON "organization_verification_audit_logs"("actor_user_id");

-- CreateIndex
CREATE INDEX "organizations_verification_status_verification_submitted_at_idx" ON "organizations"("verification_status", "verification_submitted_at");

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_verification_submitted_by_id_fkey" FOREIGN KEY ("verification_submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_verification_audit_logs" ADD CONSTRAINT "organization_verification_audit_logs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_verification_audit_logs" ADD CONSTRAINT "organization_verification_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
