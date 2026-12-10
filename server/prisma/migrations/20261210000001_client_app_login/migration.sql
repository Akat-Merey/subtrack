-- Client app: log in with phone number and a 6-digit code
ALTER TABLE "Client" ADD COLUMN "portalPinHash" TEXT;
