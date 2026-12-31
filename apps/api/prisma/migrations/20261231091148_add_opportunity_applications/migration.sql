-- CreateEnum
CREATE TYPE "opportunity_application_status" AS ENUM ('SUBMITTED', 'REVIEWING', 'SHORTLISTED', 'ACCEPTED', 'REJECTED');

-- CreateTable
CREATE TABLE "opportunity_applications" (
    "id" TEXT NOT NULL,
    "opportunity_id" TEXT NOT NULL,
    "applicant_id" TEXT NOT NULL,
    "cover_note" VARCHAR(3000) NOT NULL,
    "portfolio_item_ids_json" JSONB NOT NULL,
    "status" "opportunity_application_status" NOT NULL DEFAULT 'SUBMITTED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "opportunity_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "opportunity_applications_applicant_id_created_at_idx" ON "opportunity_applications"("applicant_id", "created_at");

-- CreateIndex
CREATE INDEX "opportunity_applications_opportunity_id_status_created_at_idx" ON "opportunity_applications"("opportunity_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "opportunity_applications_opportunity_id_applicant_id_key" ON "opportunity_applications"("opportunity_id", "applicant_id");

-- AddForeignKey
ALTER TABLE "opportunity_applications" ADD CONSTRAINT "opportunity_applications_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_applications" ADD CONSTRAINT "opportunity_applications_applicant_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
