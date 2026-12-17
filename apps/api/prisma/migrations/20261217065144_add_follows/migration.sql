-- CreateTable
CREATE TABLE "follows" (
    "follower_id" TEXT NOT NULL,
    "following_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "follows_pkey" PRIMARY KEY ("follower_id","following_id")
);

-- CreateIndex
CREATE INDEX "follows_follower_id_created_at_following_id_idx" ON "follows"("follower_id", "created_at", "following_id");

-- CreateIndex
CREATE INDEX "follows_following_id_created_at_follower_id_idx" ON "follows"("following_id", "created_at", "follower_id");

-- AddForeignKey
ALTER TABLE "follows" ADD CONSTRAINT "follows_follower_id_fkey" FOREIGN KEY ("follower_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follows" ADD CONSTRAINT "follows_following_id_fkey" FOREIGN KEY ("following_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Prevent self-follow at the database level
ALTER TABLE "follows"
ADD CONSTRAINT "follows_no_self_follow_chk"
CHECK ("follower_id" <> "following_id");
