-- AlterTable: add nullable column first so existing certificate rows can be backfilled safely
ALTER TABLE "competition_certificates" ADD COLUMN "recipient_name_snapshot" VARCHAR(120);

-- Backfill existing certificate rows from the current recipient user's full_name.
-- Note: historical names cannot be reconstructed if a user changed their name prior to this migration.
UPDATE "competition_certificates" AS c
SET "recipient_name_snapshot" = u."full_name"
FROM "users" AS u
WHERE c."recipient_user_id" = u."id"
  AND c."recipient_name_snapshot" IS NULL;

-- Enforce NOT NULL now that all existing rows are populated
ALTER TABLE "competition_certificates" ALTER COLUMN "recipient_name_snapshot" SET NOT NULL;
