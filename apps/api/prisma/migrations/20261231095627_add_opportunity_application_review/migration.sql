-- AlterTable
ALTER TABLE "opportunity_applications" ADD COLUMN     "reviewed_at" TIMESTAMP(3),
ADD COLUMN     "reviewed_by_id" TEXT,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "opportunity_application_audit_logs" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "actor_user_id" TEXT NOT NULL,
    "previous_status" "opportunity_application_status" NOT NULL,
    "new_status" "opportunity_application_status" NOT NULL,
    "note" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "opportunity_application_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "opportunity_application_audit_logs_application_id_created_a_idx" ON "opportunity_application_audit_logs"("application_id", "created_at");

-- CreateIndex
CREATE INDEX "opportunity_application_audit_logs_actor_user_id_idx" ON "opportunity_application_audit_logs"("actor_user_id");

-- CreateIndex
CREATE INDEX "opportunity_applications_reviewed_by_id_idx" ON "opportunity_applications"("reviewed_by_id");

-- AddForeignKey
ALTER TABLE "opportunity_applications" ADD CONSTRAINT "opportunity_applications_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_application_audit_logs" ADD CONSTRAINT "opportunity_application_audit_logs_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "opportunity_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_application_audit_logs" ADD CONSTRAINT "opportunity_application_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
