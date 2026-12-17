-- CreateTable
CREATE TABLE "comments" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "content" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "moderated_by_user_id" TEXT,
    "moderated_at" TIMESTAMP(3),
    "moderation_reason" VARCHAR(300),

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "comments_post_id_deleted_at_created_at_id_idx" ON "comments"("post_id", "deleted_at", "created_at", "id");

-- CreateIndex
CREATE INDEX "comments_author_id_deleted_at_created_at_idx" ON "comments"("author_id", "deleted_at", "created_at");

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_moderated_by_user_id_fkey" FOREIGN KEY ("moderated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Replace single-purpose like reconciliation trigger with combined likes + comments reconciliation trigger
DROP TRIGGER IF EXISTS trg_reconcile_post_like_counts_before_user_delete ON "users";
DROP FUNCTION IF EXISTS reconcile_post_like_counts_before_user_delete();

CREATE OR REPLACE FUNCTION reconcile_post_engagement_counts_before_user_delete()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE "posts" p
  SET "like_count" = GREATEST(p."like_count" - sub."cnt", 0)
  FROM (
    SELECT "post_id", COUNT(*)::int AS "cnt"
    FROM "post_likes"
    WHERE "user_id" = OLD."id"
    GROUP BY "post_id"
  ) sub
  WHERE p."id" = sub."post_id";

  UPDATE "posts" p
  SET "comment_count" = GREATEST(p."comment_count" - sub."cnt", 0)
  FROM (
    SELECT "post_id", COUNT(*)::int AS "cnt"
    FROM "comments"
    WHERE "author_id" = OLD."id" AND "deleted_at" IS NULL
    GROUP BY "post_id"
  ) sub
  WHERE p."id" = sub."post_id";

  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_reconcile_post_engagement_counts_before_user_delete ON "users";

CREATE TRIGGER trg_reconcile_post_engagement_counts_before_user_delete
BEFORE DELETE ON "users"
FOR EACH ROW
EXECUTE FUNCTION reconcile_post_engagement_counts_before_user_delete();
