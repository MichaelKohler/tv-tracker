-- CreateTable
CREATE TABLE "RatedShow" (
    "mazeId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "premiered" TIMESTAMP(3),
    "ended" TIMESTAMP(3),
    "imageUrl" TEXT,
    "summary" TEXT NOT NULL,
    "imdbId" TEXT NOT NULL,
    "imdbRating" DOUBLE PRECISION NOT NULL,
    "imdbVotes" INTEGER NOT NULL,

    CONSTRAINT "RatedShow_pkey" PRIMARY KEY ("mazeId")
);

-- CreateIndex
CREATE INDEX "RatedShow_imdbRating_imdbVotes_idx" ON "RatedShow"("imdbRating", "imdbVotes");
