CREATE TABLE "CustodyChallenge" (
 "allocationId" TEXT NOT NULL,
 "kind" TEXT NOT NULL CHECK ("kind" IN ('PICKUP','DROPOFF')),
 "hash" TEXT NOT NULL,
 "salt" TEXT NOT NULL,
 "issuedAt" TIMESTAMP(3) NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
 "consumedAt" TIMESTAMP(3),
 CONSTRAINT "CustodyChallenge_pkey" PRIMARY KEY ("allocationId","kind"),
 CONSTRAINT "CustodyChallenge_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "Allocation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
