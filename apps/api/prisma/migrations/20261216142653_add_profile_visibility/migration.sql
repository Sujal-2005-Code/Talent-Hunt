-- CreateEnum
CREATE TYPE "profile_visibility" AS ENUM ('PRIVATE', 'PUBLIC');

-- AlterTable
ALTER TABLE "user_profiles" ADD COLUMN     "visibility" "profile_visibility" NOT NULL DEFAULT 'PRIVATE';

-- CreateIndex
CREATE INDEX "user_profiles_visibility_idx" ON "user_profiles"("visibility");
