-- CreateEnum
CREATE TYPE "organization_type" AS ENUM ('STUDIO_OR_AGENCY', 'BRAND_OR_COMPANY', 'EDUCATIONAL_INSTITUTION', 'EVENT_OR_COMPETITION_HOST', 'INDEPENDENT_RECRUITER', 'OTHER');

-- CreateEnum
CREATE TYPE "onboarding_progress_state" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "talent_experience_level" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PROFESSIONAL');

-- CreateTable
CREATE TABLE "talent_categories" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(255),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "talent_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skills" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "category_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "display_name" VARCHAR(120),
    "username" VARCHAR(40),
    "avatar_url" VARCHAR(500),
    "bio" VARCHAR(500),
    "country" VARCHAR(80),
    "state_region" VARCHAR(80),
    "city" VARCHAR(80),
    "website_url" VARCHAR(300),
    "common_status" "onboarding_progress_state" NOT NULL DEFAULT 'NOT_STARTED',
    "common_completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "talent_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "primary_category_id" TEXT,
    "experience_level" "talent_experience_level",
    "years_experience" INTEGER,
    "introduction" VARCHAR(1000),
    "showcase_interests" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "onboarding_status" "onboarding_progress_state" NOT NULL DEFAULT 'NOT_STARTED',
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "talent_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "talent_profile_categories" (
    "id" TEXT NOT NULL,
    "talent_profile_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "talent_profile_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "talent_profile_skills" (
    "id" TEXT NOT NULL,
    "talent_profile_id" TEXT NOT NULL,
    "skill_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "talent_profile_skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recruiter_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "organization_name" VARCHAR(120),
    "organization_type" "organization_type",
    "industry" VARCHAR(100),
    "organization_website" VARCHAR(300),
    "recruitment_purpose" VARCHAR(500),
    "organization_description" VARCHAR(1000),
    "location" VARCHAR(140),
    "onboarding_status" "onboarding_progress_state" NOT NULL DEFAULT 'NOT_STARTED',
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recruiter_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "talent_categories_slug_key" ON "talent_categories"("slug");

-- CreateIndex
CREATE INDEX "talent_categories_is_active_sort_order_idx" ON "talent_categories"("is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "skills_slug_key" ON "skills"("slug");

-- CreateIndex
CREATE INDEX "skills_category_id_is_active_idx" ON "skills"("category_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_user_id_key" ON "user_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_username_key" ON "user_profiles"("username");

-- CreateIndex
CREATE INDEX "user_profiles_common_status_idx" ON "user_profiles"("common_status");

-- CreateIndex
CREATE UNIQUE INDEX "talent_profiles_user_id_key" ON "talent_profiles"("user_id");

-- CreateIndex
CREATE INDEX "talent_profiles_primary_category_id_idx" ON "talent_profiles"("primary_category_id");

-- CreateIndex
CREATE INDEX "talent_profiles_onboarding_status_idx" ON "talent_profiles"("onboarding_status");

-- CreateIndex
CREATE INDEX "talent_profile_categories_category_id_idx" ON "talent_profile_categories"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "talent_profile_categories_talent_profile_id_category_id_key" ON "talent_profile_categories"("talent_profile_id", "category_id");

-- CreateIndex
CREATE INDEX "talent_profile_skills_skill_id_idx" ON "talent_profile_skills"("skill_id");

-- CreateIndex
CREATE UNIQUE INDEX "talent_profile_skills_talent_profile_id_skill_id_key" ON "talent_profile_skills"("talent_profile_id", "skill_id");

-- CreateIndex
CREATE UNIQUE INDEX "recruiter_profiles_user_id_key" ON "recruiter_profiles"("user_id");

-- CreateIndex
CREATE INDEX "recruiter_profiles_onboarding_status_idx" ON "recruiter_profiles"("onboarding_status");

-- AddForeignKey
ALTER TABLE "skills" ADD CONSTRAINT "skills_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "talent_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent_profiles" ADD CONSTRAINT "talent_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent_profiles" ADD CONSTRAINT "talent_profiles_primary_category_id_fkey" FOREIGN KEY ("primary_category_id") REFERENCES "talent_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent_profile_categories" ADD CONSTRAINT "talent_profile_categories_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent_profile_categories" ADD CONSTRAINT "talent_profile_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "talent_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent_profile_skills" ADD CONSTRAINT "talent_profile_skills_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent_profile_skills" ADD CONSTRAINT "talent_profile_skills_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruiter_profiles" ADD CONSTRAINT "recruiter_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
