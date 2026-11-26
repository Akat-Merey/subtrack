import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { fromDbDate, toDbDate, today } from "../lib/dates.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { day, id } from "../lib/validate.ts";
import { currentUser, requireRole } from "../middleware/auth.ts";
import { attentionList } from "../services/attention.ts";
import type { Prisma } from "../generated/prisma/client.ts";

export const tasksRouter = Router();
tasksRouter.use(requireRole("OWNER", "ADMIN"));

const taskInclude = {
  assignee: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
} as const;

type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

function toTaskView(t: TaskRow, day = today()) {
  const dueOn = fromDbDate(t.dueOn)!;
  return {
    id: t.id,
    title: t.title,
    notes: t.notes,
    assignee: t.assignee,
    createdBy: t.createdBy,
    dueOn,
    target: t.target,
    progress: t.progress,
    status: t.status,
    overdue: t.status === "OPEN" && dueOn < day,
    completedAt: t.completedAt,
    createdAt: t.createdAt,
  };
}

const listQuery = z.object({
  status: z.enum(["open", "done", "all"]).default("open"),
  assigneeId: id.optional(),
});

/** The owner sees every task; an admin sees only their own. */
tasksRouter.get("/", async (req, res) => {
  const user = currentUser(req);
  const q = listQuery.parse(req.query);
  const where: Prisma.TaskWhereInput = {
    assigneeId: user.role === "OWNER" ? q.assigneeId : user.id,
    status: q.status === "all" ? undefined : q.status === "open" ? "OPEN" : "DONE",
  };
  const tasks = await prisma.task.findMany({
    where,
    include: taskInclude,
    orderBy: [{ status: "asc" }, { dueOn: "asc" }, { id: "asc" }],
    take: 300,
  });
  res.json({ tasks: tasks.map((t) => toTaskView(t)) });
});

/** Clients to call today, with ready-to-use links. Shared by the Tasks page and the inbox. */
tasksRouter.get("/call-list", async (_req, res) => {
  const items = await attentionList();
  res.json({
    items: items.map((i) => ({
      ...i,
      whatsappUrl: `https://wa.me/${i.phone.replace(/\D/g, "")}`,
      telUrl: `tel:${i.phone}`,
    })),
  });
});

const createBody = z.object({
  title: z.string().trim().min(3, "Describe the task in a few words.").max(160),
  notes: z.string().trim().max(1000).optional(),
  assigneeId: id,
  dueOn: day,
  target: z.coerce.number().int().min(1).max(10_000).optional().nullable(),
});

tasksRouter.post("/", requireRole("OWNER"), async (req, res) => {
  const body = createBody.parse(req.body);
  const assignee = await prisma.user.findUnique({ where: { id: body.assigneeId } });
  if (!assignee || !assignee.active || assignee.role === "TEACHER") {
    throw new AppError(400, "BAD_ASSIGNEE", "Tasks can be given only to active admins or the owner.");
  }
  const task = await prisma.task.create({
    data: {
      title: body.title,
      notes: body.notes || null,
      assigneeId: body.assigneeId,
      createdById: currentUser(req).id,
      dueOn: toDbDate(body.dueOn),
      target: body.target ?? null,
    },
    include: taskInclude,
  });
  res.status(201).json({ task: toTaskView(task) });
});

const ownerPatch = createBody.partial().extend({
  progress: z.coerce.number().int().min(0).max(10_000).optional(),
  status: z.enum(["OPEN", "DONE"]).optional(),
});
const assigneePatch = z
  .object({
    progress: z.coerce.number().int().min(0).max(10_000).optional(),
    status: z.enum(["OPEN", "DONE"]).optional(),
  })
  .strict();

/** The owner can change anything; the person doing the task can update progress and mark it done. */
tasksRouter.patch("/:id", async (req, res) => {
  const user = currentUser(req);
  const taskId = id.parse(req.params.id);
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) throw notFound("Task");
  if (user.role !== "OWNER" && task.assigneeId !== user.id) {
    throw new AppError(403, "FORBIDDEN", "This task belongs to someone else.");
  }
  const body = user.role === "OWNER" ? ownerPatch.parse(req.body) : assigneePatch.parse(req.body);
  const full = body as z.infer<typeof ownerPatch>;

  const target = full.target !== undefined ? full.target : task.target;
  let progress = body.progress ?? task.progress;
  if (target !== null && progress > target) progress = target;
  // reaching the target closes the task; marking it open again keeps the progress
  let status = body.status ?? task.status;
  if (body.progress !== undefined && body.status === undefined && target !== null && progress >= target) status = "DONE";

  const updated = await prisma.task.update({
    where: { id: taskId },
    data: {
      title: full.title,
      notes: full.notes === undefined ? undefined : full.notes || null,
      assigneeId: full.assigneeId,
      dueOn: full.dueOn ? toDbDate(full.dueOn) : undefined,
      target: full.target === undefined ? undefined : full.target,
      progress,
      status,
      completedAt: status === "DONE" ? (task.completedAt ?? new Date()) : null,
    },
    include: taskInclude,
  });
  res.json({ task: toTaskView(updated) });
});

tasksRouter.delete("/:id", requireRole("OWNER"), async (req, res) => {
  const taskId = id.parse(req.params.id);
  const deleted = await prisma.task.deleteMany({ where: { id: taskId } });
  if (deleted.count === 0) throw notFound("Task");
  res.status(204).end();
});
