-- CreateEnum
CREATE TYPE "achievement_type" AS ENUM ('COMPETITION_WINNER', 'COMPETITION_PARTICIPATION', 'HACKATHON', 'CERTIFICATE', 'AWARD', 'ACADEMIC_ACHIEVEMENT', 'PROFESSIONAL_MILESTONE', 'OTHER_RECOGNITION');

-- CreateEnum
CREATE TYPE "achievement_verification_status" AS ENUM ('UNVERIFIED', 'PENDING_REVIEW', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "achievement_verification_action" AS ENUM ('SUBMITTED_FOR_REVIEW', 'MARKED_VERIFIED', 'MARKED_REJECTED', 'RESET_TO_UNVERIFIED');

-- CreateEnum
CREATE TYPE "badge_category" AS ENUM ('PORTFOLIO', 'COMPETITION', 'VERIFICATION', 'SKILL_MASTERY', 'PARTICIPATION');

-- CreateEnum
CREATE TYPE "badge_status" AS ENUM ('ACTIVE', 'REVOKED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "achievements" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "description" VARCHAR(1200),
    "achievement_type" "achievement_type" NOT NULL,
    "issuing_organization" VARCHAR(140) NOT NULL,
    "issue_date" TIMESTAMP(3) NOT NULL,
    "achievement_url" VARCHAR(500),
    "supporting_media_asset_id" TEXT,
    "visibility" "profile_visibility" NOT NULL DEFAULT 'PRIVATE',
    "verification_status" "achievement_verification_status" NOT NULL DEFAULT 'UNVERIFIED',
    "verification_submitted_at" TIMESTAMP(3),
    "verified_by_user_id" TEXT,
    "verified_at" TIMESTAMP(3),
    "rejection_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "achievements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "achievement_verification_audits" (
    "id" TEXT NOT NULL,
    "achievement_id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "action" "achievement_verification_action" NOT NULL,
    "previous_status" "achievement_verification_status" NOT NULL,
    "new_status" "achievement_verification_status" NOT NULL,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "achievement_verification_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "badges" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(400) NOT NULL,
    "icon_key" VARCHAR(64) NOT NULL,
    "image_url" VARCHAR(500),
    "category" "badge_category" NOT NULL,
    "criteria_key" VARCHAR(80) NOT NULL,
    "criteria_summary" VARCHAR(300) NOT NULL,
    "allow_multiple" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "badges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_badges" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "badge_id" TEXT NOT NULL,
    "related_achievement_id" TEXT,
    "awarded_by_user_id" TEXT,
    "status" "badge_status" NOT NULL DEFAULT 'ACTIVE',
    "dedup_key" VARCHAR(128) NOT NULL DEFAULT 'SINGLETON',
    "award_reason" VARCHAR(300),
    "awarded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_badges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "achievements_user_id_visibility_created_at_idx" ON "achievements"("user_id", "visibility", "created_at");

-- CreateIndex
CREATE INDEX "achievements_user_id_verification_status_idx" ON "achievements"("user_id", "verification_status");

-- CreateIndex
CREATE INDEX "achievements_supporting_media_asset_id_idx" ON "achievements"("supporting_media_asset_id");

-- CreateIndex
CREATE INDEX "achievement_verification_audits_achievement_id_created_at_idx" ON "achievement_verification_audits"("achievement_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "badges_slug_key" ON "badges"("slug");

-- CreateIndex
CREATE INDEX "badges_is_active_sort_order_idx" ON "badges"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "user_badges_user_id_status_awarded_at_idx" ON "user_badges"("user_id", "status", "awarded_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_badges_user_id_badge_id_dedup_key_key" ON "user_badges"("user_id", "badge_id", "dedup_key");

-- AddForeignKey
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_supporting_media_asset_id_fkey" FOREIGN KEY ("supporting_media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievement_verification_audits" ADD CONSTRAINT "achievement_verification_audits_achievement_id_fkey" FOREIGN KEY ("achievement_id") REFERENCES "achievements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievement_verification_audits" ADD CONSTRAINT "achievement_verification_audits_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_badge_id_fkey" FOREIGN KEY ("badge_id") REFERENCES "badges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_related_achievement_id_fkey" FOREIGN KEY ("related_achievement_id") REFERENCES "achievements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_awarded_by_user_id_fkey" FOREIGN KEY ("awarded_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
