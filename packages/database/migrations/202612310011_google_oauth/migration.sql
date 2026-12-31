ALTER TABLE "User" ADD COLUMN "googleSubjectHash" TEXT;
CREATE UNIQUE INDEX "User_googleSubjectHash_key" ON "User"("googleSubjectHash");
CREATE TABLE "GoogleOAuthFlow" (
 "stateHash" TEXT NOT NULL,
 "mode" TEXT NOT NULL,
 "nonce" TEXT NOT NULL,
 "verifier" TEXT NOT NULL,
 "mobileChallenge" TEXT,
 "stage" TEXT NOT NULL DEFAULT 'PENDING',
 "subjectHash" TEXT,
 "grantHash" TEXT,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "GoogleOAuthFlow_pkey" PRIMARY KEY ("stateHash")
);
CREATE UNIQUE INDEX "GoogleOAuthFlow_grantHash_key" ON "GoogleOAuthFlow"("grantHash");
CREATE INDEX "GoogleOAuthFlow_expiresAt_idx" ON "GoogleOAuthFlow"("expiresAt");
