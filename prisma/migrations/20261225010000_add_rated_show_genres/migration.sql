-- AlterTable
ALTER TABLE "RatedShow" ADD COLUMN     "genres" TEXT[] DEFAULT ARRAY[]::TEXT[];
