-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "judging_audit_action" ADD VALUE 'CRITERION_CREATED';
ALTER TYPE "judging_audit_action" ADD VALUE 'CRITERION_UPDATED';
ALTER TYPE "judging_audit_action" ADD VALUE 'CRITERION_DEACTIVATED';

-- AlterTable
ALTER TABLE "evaluation_criteria" ALTER COLUMN "description" SET DATA TYPE VARCHAR(2000);

