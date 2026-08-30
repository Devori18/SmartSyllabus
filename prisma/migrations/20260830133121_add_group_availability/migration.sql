-- CreateTable
CREATE TABLE "GroupAvailability" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GroupAvailability_groupId_dayOfWeek_idx" ON "GroupAvailability"("groupId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "GroupAvailability_userId_idx" ON "GroupAvailability"("userId");

-- AddForeignKey
ALTER TABLE "GroupAvailability" ADD CONSTRAINT "GroupAvailability_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupAvailability" ADD CONSTRAINT "GroupAvailability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
