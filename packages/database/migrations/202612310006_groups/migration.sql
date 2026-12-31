ALTER TABLE "Donation" ADD COLUMN "groupId" TEXT;
CREATE INDEX "Donation_groupId_idx" ON "Donation"("groupId");