-- CreateTable: competition_submission_version_media
CREATE TABLE "competition_submission_version_media" (
    "id" TEXT NOT NULL,
    "version_id" TEXT NOT NULL,
    "media_asset_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_submission_version_media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "competition_submission_version_media_version_id_sort_order__idx" ON "competition_submission_version_media"("version_id", "sort_order", "created_at");

-- CreateIndex
CREATE INDEX "competition_submission_version_media_media_asset_id_idx" ON "competition_submission_version_media"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "competition_submission_version_media_version_id_media_asset_key" ON "competition_submission_version_media"("version_id", "media_asset_id");

-- AddForeignKey
ALTER TABLE "competition_submission_version_media" ADD CONSTRAINT "competition_submission_version_media_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "competition_submission_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_submission_version_media" ADD CONSTRAINT "competition_submission_version_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "competition_submission_version_media"
ADD CONSTRAINT "competition_submission_version_media_sort_order_chk"
CHECK ("sort_order" >= 0);

-- Immutability triggers for competition_submission_versions and competition_submission_version_media
CREATE OR REPLACE FUNCTION prevent_competition_submission_version_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Competition submission versions and their historical media links are immutable and cannot be updated or deleted.'
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER competition_submission_versions_immutable_trg
BEFORE UPDATE OR DELETE ON "competition_submission_versions"
FOR EACH ROW
EXECUTE FUNCTION prevent_competition_submission_version_mutation();

CREATE TRIGGER competition_submission_version_media_immutable_trg
BEFORE UPDATE OR DELETE ON "competition_submission_version_media"
FOR EACH ROW
EXECUTE FUNCTION prevent_competition_submission_version_mutation();
