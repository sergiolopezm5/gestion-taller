-- CreateEnum
CREATE TYPE "FluidImageStatus" AS ENUM ('OK', 'MISSING');

-- CreateTable
CREATE TABLE "FluidProductImage" (
    "id" TEXT NOT NULL,
    "source" "FluidSource" NOT NULL,
    "productId" TEXT NOT NULL,
    "status" "FluidImageStatus" NOT NULL,
    "contentType" TEXT,
    "data" BYTEA,
    "width" INTEGER,
    "height" INTEGER,
    "byteSize" INTEGER,
    "etag" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FluidProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FluidProductImage_source_productId_key" ON "FluidProductImage"("source", "productId");
