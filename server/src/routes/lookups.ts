import { Router } from "express";
import { prisma } from "../db.ts";

/** Small lists used by forms: halls and class types. */
export const lookupsRouter = Router();

lookupsRouter.get("/", async (_req, res) => {
  const [halls, classTypes] = await Promise.all([
    prisma.hall.findMany({ orderBy: { name: "asc" } }),
    prisma.classType.findMany({ orderBy: { name: "asc" } }),
  ]);
  res.json({ halls, classTypes });
});
