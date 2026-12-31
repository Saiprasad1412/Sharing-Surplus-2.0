CREATE TABLE "Message" (
"id" TEXT NOT NULL,
"allocationId" TEXT NOT NULL,
"senderId" TEXT NOT NULL,
"text" TEXT NOT NULL,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Message_allocationId_createdAt_idx" ON "Message"("allocationId","createdAt");
ALTER TABLE "Message" ADD CONSTRAINT "Message_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "Allocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
