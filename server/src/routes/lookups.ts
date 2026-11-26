import { Router } from "express";
import { prisma } from "../db.ts";

/** Small lists used by forms: halls, class types and the front-desk staff (for assigning tasks and chats). */
export const lookupsRouter = Router();

lookupsRouter.get("/", async (_req, res) => {
  const [halls, classTypes, frontDesk] = await Promise.all([
    prisma.hall.findMany({ orderBy: { name: "asc" } }),
    prisma.classType.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({
      where: { active: true, role: { in: ["OWNER", "ADMIN"] } },
      select: { id: true, name: true, role: true },
      orderBy: [{ role: "asc" }, { name: "asc" }],
    }),
  ]);
  res.json({ halls, classTypes, frontDesk });
});
