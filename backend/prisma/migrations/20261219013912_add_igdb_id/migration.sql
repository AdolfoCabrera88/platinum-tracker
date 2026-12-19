/*
  Warnings:

  - A unique constraint covering the columns `[igdb_id]` on the table `Game` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "igdb_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "Game_igdb_id_key" ON "Game"("igdb_id");
