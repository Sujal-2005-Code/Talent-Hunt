-- CreateEnum
CREATE TYPE "media_resource_type" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "media_category" AS ENUM ('PROFILE_AVATAR', 'PROFILE_COVER', 'PORTFOLIO_PHOTO', 'PORTFOLIO_ARTWORK', 'PORTFOLIO_VIDEO', 'GENERAL_TALENT');

-- CreateEnum
CREATE TYPE "media_processing_status" AS ENUM ('PENDING_UPLOAD', 'READY', 'FAILED', 'DELETED');

-- AlterTable
ALTER TABLE "user_profiles" ADD COLUMN     "avatar_asset_id" TEXT,
ADD COLUMN     "cover_asset_id" TEXT,
ADD COLUMN     "cover_url" VARCHAR(500);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "resource_type" "media_resource_type" NOT NULL,
    "category" "media_category" NOT NULL,
    "provider" VARCHAR(32) NOT NULL DEFAULT 'cloudinary',
    "provider_asset_id" VARCHAR(255) NOT NULL,
    "secure_url" VARCHAR(500),
    "thumbnail_url" VARCHAR(500),
    "mime_type" VARCHAR(64) NOT NULL,
    "format" VARCHAR(16),
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "duration_sec" DOUBLE PRECISION,
    "status" "media_processing_status" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "failure_reason" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_provider_asset_id_key" ON "media_assets"("provider_asset_id");

-- CreateIndex
CREATE INDEX "media_assets_owner_id_status_idx" ON "media_assets"("owner_id", "status");

-- CreateIndex
CREATE INDEX "media_assets_owner_id_category_created_at_idx" ON "media_assets"("owner_id", "category", "created_at");

-- CreateIndex
CREATE INDEX "user_profiles_avatar_asset_id_idx" ON "user_profiles"("avatar_asset_id");

-- CreateIndex
CREATE INDEX "user_profiles_cover_asset_id_idx" ON "user_profiles"("cover_asset_id");

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
