-- AlterTable: competition_submissions (preserve existing data while aligning schema)
ALTER TABLE "competition_submissions"
ADD COLUMN "description" VARCHAR(8000),
ADD COLUMN "external_links" JSONB NOT NULL DEFAULT '[]';

UPDATE "competition_submissions"
SET "external_links" = jsonb_build_array("external_url")
WHERE "external_url" IS NOT NULL AND BTRIM("external_url") <> '';

UPDATE "competition_submissions"
SET "summary" = COALESCE(NULLIF(LEFT(BTRIM("summary"), 500), ''), LEFT("title", 500))
WHERE "summary" IS NULL OR CHAR_LENGTH("summary") > 500;

ALTER TABLE "competition_submissions"
ALTER COLUMN "summary" TYPE VARCHAR(500),
ALTER COLUMN "summary" SET NOT NULL,
DROP COLUMN "external_url";

ALTER TABLE "competition_submissions"
ADD CONSTRAINT "competition_submissions_external_links_array_chk"
CHECK (jsonb_typeof("external_links") = 'array');

-- AlterTable: competition_submission_versions (preserve existing data while aligning schema)
ALTER TABLE "competition_submission_versions"
ADD COLUMN "description" VARCHAR(8000),
ADD COLUMN "external_links_json" JSONB NOT NULL DEFAULT '[]';

UPDATE "competition_submission_versions"
SET "external_links_json" = jsonb_build_array("external_url")
WHERE "external_url" IS NOT NULL AND BTRIM("external_url") <> '';

UPDATE "competition_submission_versions"
SET "summary" = COALESCE(NULLIF(LEFT(BTRIM("summary"), 500), ''), LEFT("title", 500))
WHERE "summary" IS NULL OR CHAR_LENGTH("summary") > 500;

ALTER TABLE "competition_submission_versions"
RENAME COLUMN "media_snapshot" TO "media_snapshot_json";

ALTER TABLE "competition_submission_versions"
ALTER COLUMN "summary" TYPE VARCHAR(500),
ALTER COLUMN "summary" SET NOT NULL,
DROP COLUMN "external_url";

ALTER TABLE "competition_submission_versions"
ADD CONSTRAINT "competition_submission_versions_external_links_array_chk"
CHECK (jsonb_typeof("external_links_json") = 'array');
