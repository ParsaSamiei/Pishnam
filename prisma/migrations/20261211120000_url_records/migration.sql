-- Url hygiene: permanent redirects (301) and "gone" tombstones (410) for
-- public content paths, plus a real update timestamp for article <lastmod>.

-- CreateEnum
CREATE TYPE "UrlRecordKind" AS ENUM ('REDIRECT', 'GONE');

-- CreateTable
CREATE TABLE "UrlRecord" (
    "id" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "kind" "UrlRecordKind" NOT NULL DEFAULT 'REDIRECT',
    "targetPath" TEXT,
    "ownerKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UrlRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UrlRecord_path_key" ON "UrlRecord"("path");

-- CreateIndex
CREATE INDEX "UrlRecord_kind_idx" ON "UrlRecord"("kind");

-- CreateIndex
CREATE INDEX "UrlRecord_targetPath_idx" ON "UrlRecord"("targetPath");

-- CreateIndex
CREATE INDEX "UrlRecord_ownerKey_idx" ON "UrlRecord"("ownerKey");

-- AlterTable: backfill existing articles with their publication date, then
-- let Prisma's @updatedAt take over on every subsequent write.
ALTER TABLE "Article" ADD COLUMN "updatedAt" TIMESTAMP(3);
UPDATE "Article" SET "updatedAt" = "publishedAt";
ALTER TABLE "Article" ALTER COLUMN "updatedAt" SET NOT NULL;
