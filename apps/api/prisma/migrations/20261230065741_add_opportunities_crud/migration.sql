-- CreateEnum
CREATE TYPE "opportunity_type" AS ENUM ('JOB', 'INTERNSHIP', 'AUDITION', 'FREELANCE');

-- CreateEnum
CREATE TYPE "opportunity_status" AS ENUM ('DRAFT', 'OPEN', 'PAUSED', 'CLOSED');

-- CreateTable
CREATE TABLE "opportunities" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "type" "opportunity_type" NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "description" VARCHAR(5000) NOT NULL,
    "requirements" VARCHAR(3000),
    "category_id" TEXT,
    "location" VARCHAR(160),
    "is_remote" BOOLEAN NOT NULL DEFAULT false,
    "compensation_text" VARCHAR(160),
    "deadline_at" TIMESTAMP(3),
    "status" "opportunity_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "opportunities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "opportunities_organization_id_status_created_at_idx" ON "opportunities"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "opportunities_status_type_category_id_created_at_idx" ON "opportunities"("status", "type", "category_id", "created_at");

-- CreateIndex
CREATE INDEX "opportunities_created_by_id_idx" ON "opportunities"("created_by_id");

-- CreateIndex
CREATE INDEX "opportunities_deadline_at_idx" ON "opportunities"("deadline_at");

-- AddForeignKey
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "talent_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
