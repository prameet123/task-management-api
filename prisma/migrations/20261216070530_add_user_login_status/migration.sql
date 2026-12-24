-- CreateTable
CREATE TABLE "UserLoginStatus" (
    "userId" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "loginId" TEXT,
    "loginAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserLoginStatus_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserLoginStatus_loginId_key" ON "UserLoginStatus"("loginId");

-- AddForeignKey
ALTER TABLE "UserLoginStatus" ADD CONSTRAINT "UserLoginStatus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
