import { prisma } from "../db.ts";
import { addDays, startOfDay, timeOf, today, toDbDate } from "../lib/dates.ts";
import { runReminders } from "./reminders.ts";
import { getSettings } from "./settings.ts";

/** How long chats and finished tasks are kept (TRS 6.1). */
export const KEEP_MESSAGES_DAYS = 365;
export const KEEP_DONE_TASKS_DAYS = 365;

/** Deletes chats with no messages for a year and tasks finished more than a year ago. */
export async function cleanUpOldData(day = today()) {
  const chatsBefore = startOfDay(addDays(day, -KEEP_MESSAGES_DAYS));
  const tasksBefore = startOfDay(addDays(day, -KEEP_DONE_TASKS_DAYS));
  const [chats, tasks] = await prisma.$transaction([
    // messages go with their chat (ON DELETE CASCADE)
    prisma.conversation.deleteMany({ where: { lastMessageAt: { lt: chatsBefore } } }),
    prisma.task.deleteMany({ where: { status: "DONE", completedAt: { lt: tasksBefore } } }),
  ]);
  return { chats: chats.count, tasks: tasks.count };
}

/**
 * Once a day, after the reminder hour (studio time), sends automatic reminders if the owner
 * turned them on. The day is claimed in the database first, so two server copies never send twice.
 */
export async function dailyTick(now = new Date()) {
  const day = today(now);
  const settings = await getSettings();
  const hour = Number(timeOf(now).slice(0, 2));
  if (settings.remindersEnabled && hour >= settings.reminderHour) {
    const claimed = await prisma.studioSettings.updateMany({
      where: { id: 1, OR: [{ lastAutoRunOn: null }, { lastAutoRunOn: { lt: toDbDate(day) } }] },
      data: { lastAutoRunOn: toDbDate(day) },
    });
    if (claimed.count === 1) {
      const run = await runReminders(day);
      console.log(`Reminders: ${run.sent} sent, ${run.failed} failed, ${run.noChannel.length} clients need a call.`);
    }
  }
}

let timer: NodeJS.Timeout | null = null;
let lastCleanup = "";

export function startJobs() {
  const tick = async () => {
    try {
      await dailyTick();
      const day = today();
      if (lastCleanup !== day) {
        lastCleanup = day;
        const removed = await cleanUpOldData(day);
        if (removed.chats || removed.tasks) console.log(`Clean-up: ${removed.chats} old chats, ${removed.tasks} old tasks deleted.`);
      }
    } catch (e) {
      console.error("Background job failed:", e);
    }
  };
  void tick();
  timer = setInterval(tick, 5 * 60 * 1000);
}

export function stopJobs() {
  if (timer) clearInterval(timer);
}
