-- CreateEnum
CREATE TYPE "competition_audit_action" AS ENUM ('CREATED', 'UPDATED', 'PUBLISHED', 'CANCELLED');

-- AlterTable
ALTER TABLE "competitions" ADD COLUMN     "cancellation_reason" VARCHAR(500),
ADD COLUMN     "cancelled_by_id" TEXT,
ADD COLUMN     "published_by_id" TEXT;

-- CreateTable
CREATE TABLE "competition_audit_logs" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "action" "competition_audit_action" NOT NULL,
    "previous_status" "competition_status",
    "new_status" "competition_status",
    "reason" VARCHAR(500),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "competition_audit_logs_competition_id_created_at_id_idx" ON "competition_audit_logs"("competition_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "competition_audit_logs_actor_user_id_created_at_idx" ON "competition_audit_logs"("actor_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_audit_logs" ADD CONSTRAINT "competition_audit_logs_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_audit_logs" ADD CONSTRAINT "competition_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
