-- CreateEnum
CREATE TYPE "competition_participation_mode" AS ENUM ('INDIVIDUAL', 'TEAM', 'BOTH');

-- CreateEnum
CREATE TYPE "competition_status" AS ENUM ('DRAFT', 'PUBLISHED', 'COMPLETED', 'CANCELLED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "competitions" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(4000) NOT NULL,
    "rules" VARCHAR(8000) NOT NULL,
    "category_id" TEXT,
    "banner_media_id" TEXT,
    "participation_mode" "competition_participation_mode" NOT NULL DEFAULT 'INDIVIDUAL',
    "min_team_size" INTEGER NOT NULL DEFAULT 1,
    "max_team_size" INTEGER NOT NULL DEFAULT 1,
    "max_participants" INTEGER,
    "registration_start" TIMESTAMP(3) NOT NULL,
    "registration_end" TIMESTAMP(3) NOT NULL,
    "competition_start" TIMESTAMP(3) NOT NULL,
    "submission_end" TIMESTAMP(3) NOT NULL,
    "competition_end" TIMESTAMP(3) NOT NULL,
    "judging_start" TIMESTAMP(3) NOT NULL,
    "judging_end" TIMESTAMP(3) NOT NULL,
    "status" "competition_status" NOT NULL DEFAULT 'DRAFT',
    "created_by_id" TEXT NOT NULL,
    "published_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_eligible_skills" (
    "competition_id" TEXT NOT NULL,
    "skill_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_eligible_skills_pkey" PRIMARY KEY ("competition_id","skill_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "competitions_slug_key" ON "competitions"("slug");

-- CreateIndex
CREATE INDEX "competitions_status_registration_start_idx" ON "competitions"("status", "registration_start");

-- CreateIndex
CREATE INDEX "competitions_category_id_status_idx" ON "competitions"("category_id", "status");

-- CreateIndex
CREATE INDEX "competitions_banner_media_id_idx" ON "competitions"("banner_media_id");

-- CreateIndex
CREATE INDEX "competitions_created_by_id_status_idx" ON "competitions"("created_by_id", "status");

-- CreateIndex
CREATE INDEX "competition_eligible_skills_skill_id_idx" ON "competition_eligible_skills"("skill_id");

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "talent_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_banner_media_id_fkey" FOREIGN KEY ("banner_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_eligible_skills" ADD CONSTRAINT "competition_eligible_skills_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_eligible_skills" ADD CONSTRAINT "competition_eligible_skills_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AddCheckConstraints
ALTER TABLE "competitions"
ADD CONSTRAINT "competitions_timeline_chk" CHECK (
    "registration_start" < "registration_end"
    AND "competition_start" >= "registration_start"
    AND "submission_end" > "competition_start"
    AND "submission_end" >= "registration_end"
    AND "judging_start" >= "submission_end"
    AND "judging_end" > "judging_start"
    AND "competition_end" >= "judging_end"
);

ALTER TABLE "competitions"
ADD CONSTRAINT "competitions_team_size_chk" CHECK (
    "min_team_size" >= 1
    AND "max_team_size" >= "min_team_size"
    AND (
        ("participation_mode" = 'INDIVIDUAL' AND "min_team_size" = 1 AND "max_team_size" = 1)
        OR ("participation_mode" IN ('TEAM', 'BOTH'))
    )
);

ALTER TABLE "competitions"
ADD CONSTRAINT "competitions_max_participants_chk" CHECK (
    "max_participants" IS NULL
    OR "max_participants" >= 1
);
