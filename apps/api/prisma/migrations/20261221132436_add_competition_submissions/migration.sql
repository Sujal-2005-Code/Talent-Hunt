-- CreateEnum
CREATE TYPE "competition_submission_status" AS ENUM ('DRAFT', 'SUBMITTED', 'LOCKED', 'DISQUALIFIED');

-- CreateEnum
CREATE TYPE "competition_submission_audit_action" AS ENUM ('DRAFT_CREATED', 'DRAFT_UPDATED', 'SUBMITTED', 'LOCKED', 'REOPENED', 'DISQUALIFIED');

-- CreateTable
CREATE TABLE "competition_submissions" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "submitted_by_id" TEXT,
    "disqualified_by_id" TEXT,
    "status" "competition_submission_status" NOT NULL DEFAULT 'DRAFT',
    "title" VARCHAR(160) NOT NULL,
    "summary" VARCHAR(2000),
    "external_url" VARCHAR(500),
    "current_version" INTEGER NOT NULL DEFAULT 0,
    "submitted_at" TIMESTAMP(3),
    "locked_at" TIMESTAMP(3),
    "reopen_until" TIMESTAMP(3),
    "disqualified_at" TIMESTAMP(3),
    "disqualification_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competition_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_submission_media" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "media_asset_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "caption" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_submission_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_submission_versions" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "submitted_by_id" TEXT,
    "title" VARCHAR(160) NOT NULL,
    "summary" VARCHAR(2000),
    "external_url" VARCHAR(500),
    "media_snapshot" JSONB NOT NULL,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_submission_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_submission_audit_logs" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "action" "competition_submission_audit_action" NOT NULL,
    "previous_status" "competition_submission_status",
    "new_status" "competition_submission_status",
    "reason" VARCHAR(500),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_submission_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "competition_submissions_registration_id_key" ON "competition_submissions"("registration_id");

-- CreateIndex
CREATE INDEX "competition_submissions_competition_id_status_submitted_at_idx" ON "competition_submissions"("competition_id", "status", "submitted_at");

-- CreateIndex
CREATE INDEX "competition_submissions_created_by_id_idx" ON "competition_submissions"("created_by_id");

-- CreateIndex
CREATE INDEX "competition_submissions_submitted_by_id_idx" ON "competition_submissions"("submitted_by_id");

-- CreateIndex
CREATE INDEX "competition_submissions_disqualified_by_id_idx" ON "competition_submissions"("disqualified_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_submissions_registration_id_competition_id_key" ON "competition_submissions"("registration_id", "competition_id");

-- CreateIndex
CREATE INDEX "competition_submission_media_submission_id_sort_order_creat_idx" ON "competition_submission_media"("submission_id", "sort_order", "created_at");

-- CreateIndex
CREATE INDEX "competition_submission_media_media_asset_id_idx" ON "competition_submission_media"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_submission_media_submission_id_media_asset_id_key" ON "competition_submission_media"("submission_id", "media_asset_id");

-- CreateIndex
CREATE INDEX "competition_submission_versions_submission_id_submitted_at_idx" ON "competition_submission_versions"("submission_id", "submitted_at");

-- CreateIndex
CREATE INDEX "competition_submission_versions_submitted_by_id_idx" ON "competition_submission_versions"("submitted_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_submission_versions_submission_id_version_numbe_key" ON "competition_submission_versions"("submission_id", "version_number");

-- CreateIndex
CREATE INDEX "competition_submission_audit_logs_submission_id_created_at__idx" ON "competition_submission_audit_logs"("submission_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "competition_submission_audit_logs_actor_user_id_created_at_idx" ON "competition_submission_audit_logs"("actor_user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "competition_registrations_id_competition_id_key" ON "competition_registrations"("id", "competition_id");

-- AddForeignKey
ALTER TABLE "competition_submissions" ADD CONSTRAINT "competition_submissions_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submissions" ADD CONSTRAINT "competition_submissions_registration_id_competition_id_fkey" FOREIGN KEY ("registration_id", "competition_id") REFERENCES "competition_registrations"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submissions" ADD CONSTRAINT "competition_submissions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submissions" ADD CONSTRAINT "competition_submissions_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submissions" ADD CONSTRAINT "competition_submissions_disqualified_by_id_fkey" FOREIGN KEY ("disqualified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submission_media" ADD CONSTRAINT "competition_submission_media_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submission_media" ADD CONSTRAINT "competition_submission_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submission_versions" ADD CONSTRAINT "competition_submission_versions_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submission_versions" ADD CONSTRAINT "competition_submission_versions_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submission_audit_logs" ADD CONSTRAINT "competition_submission_audit_logs_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submission_audit_logs" ADD CONSTRAINT "competition_submission_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "competition_submissions"
ADD CONSTRAINT "competition_submissions_disqualified_at_chk"
CHECK (("status" = 'DISQUALIFIED' AND "disqualified_at" IS NOT NULL) OR ("status" <> 'DISQUALIFIED'));

ALTER TABLE "competition_submission_versions"
ADD CONSTRAINT "competition_submission_versions_positive_chk"
CHECK ("version_number" >= 1);

ALTER TABLE "competition_submission_media"
ADD CONSTRAINT "competition_submission_media_sort_order_chk"
CHECK ("sort_order" >= 0);

