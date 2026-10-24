-- CreateEnum
CREATE TYPE "Platformtier" AS ENUM ('GENERIC', 'AGENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DeploymentStatus" ADD VALUE 'BUILD_FAILED';
ALTER TYPE "DeploymentStatus" ADD VALUE 'DEPLOYING';
ALTER TYPE "DeploymentStatus" ADD VALUE 'STARTING';

-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "capabilityManifest" JSONB,
ADD COLUMN     "chatEndpoint" TEXT,
ADD COLUMN     "healthEndpoint" TEXT,
ADD COLUMN     "platformTier" "Platformtier" NOT NULL DEFAULT 'GENERIC',
ADD COLUMN     "streamingProtocol" TEXT;
