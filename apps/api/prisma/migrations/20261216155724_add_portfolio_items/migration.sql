-- CreateTable
CREATE TABLE "portfolio_items" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" VARCHAR(1000),
    "media_asset_id" TEXT NOT NULL,
    "category_id" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visibility" "profile_visibility" NOT NULL DEFAULT 'PRIVATE',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portfolio_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "portfolio_items_user_id_sort_order_created_at_idx" ON "portfolio_items"("user_id", "sort_order", "created_at");

-- CreateIndex
CREATE INDEX "portfolio_items_user_id_visibility_sort_order_idx" ON "portfolio_items"("user_id", "visibility", "sort_order");

-- CreateIndex
CREATE INDEX "portfolio_items_media_asset_id_idx" ON "portfolio_items"("media_asset_id");

-- CreateIndex
CREATE INDEX "portfolio_items_category_id_idx" ON "portfolio_items"("category_id");

-- AddForeignKey
ALTER TABLE "portfolio_items" ADD CONSTRAINT "portfolio_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_items" ADD CONSTRAINT "portfolio_items_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_items" ADD CONSTRAINT "portfolio_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "talent_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
