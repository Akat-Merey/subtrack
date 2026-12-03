import { prisma } from "../db.ts";

/** The one settings row; created with defaults the first time it is needed. */
export function getSettings() {
  return prisma.studioSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}
