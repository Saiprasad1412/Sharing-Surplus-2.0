CREATE TABLE "RecurringSchedule" (
 "id" TEXT NOT NULL,
 "sourceDonationId" TEXT NOT NULL,
 "cadence" TEXT NOT NULL CHECK ("cadence" IN ('DAILY','WEEKLY')),
 "nextAt" TIMESTAMP(3) NOT NULL,
 "active" BOOLEAN NOT NULL DEFAULT true,
 "lastDraftId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "RecurringSchedule_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "RecurringSchedule_sourceDonationId_fkey" FOREIGN KEY ("sourceDonationId") REFERENCES "Donation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecurringSchedule_sourceDonationId_key" ON "RecurringSchedule"("sourceDonationId");
CREATE INDEX "RecurringSchedule_active_nextAt_idx" ON "RecurringSchedule"("active","nextAt");
