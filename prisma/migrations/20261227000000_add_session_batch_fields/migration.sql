-- AlterTable
ALTER TABLE "focus_sessions" ADD COLUMN "batch_id" TEXT,
ADD COLUMN "batch_order" INTEGER,
ADD COLUMN "batch_size" INTEGER;

-- CreateIndex
CREATE INDEX "focus_sessions_batch_id_batch_order_idx" ON "focus_sessions"("batch_id", "batch_order");
