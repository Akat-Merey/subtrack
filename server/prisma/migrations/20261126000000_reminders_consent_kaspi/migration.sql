-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('ENDING_SOON', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ReminderResult" AS ENUM ('SENT', 'FAILED');

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'KASPI';

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "anonymizedAt" TIMESTAMP(3),
ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "consentNote" TEXT,
ADD COLUMN     "importedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Reminder" (
    "id" SERIAL NOT NULL,
    "passId" INTEGER NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "result" "ReminderResult" NOT NULL,
    "channel" "Channel",
    "conversationId" INTEGER,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "remindersEnabled" BOOLEAN NOT NULL DEFAULT false,
    "reminderHour" INTEGER NOT NULL DEFAULT 11,
    "lastAutoRunOn" DATE,
    "kaspiQr" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reminder_createdAt_idx" ON "Reminder"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Reminder_passId_kind_key" ON "Reminder"("passId", "kind");

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_passId_fkey" FOREIGN KEY ("passId") REFERENCES "Pass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
