import { prisma } from "../db.ts";
import { addDays, daysBetween, fromDbDate, toDbDate, today, type Day } from "../lib/dates.ts";
import { AppError, notFound } from "../lib/errors.ts";
import type { PaymentMethod } from "../generated/prisma/enums.ts";
import { passInclude, toPassView } from "./passView.ts";

/** Sells a pass to a client. A trial client who buys their first pass is marked as converted. */
export async function sellPass(input: { clientId: number; passTypeId: number; paymentMethod: PaymentMethod; soldById: number }) {
  const [client, passType] = await Promise.all([
    prisma.client.findUnique({ where: { id: input.clientId } }),
    prisma.passType.findUnique({ where: { id: input.passTypeId } }),
  ]);
  if (!client) throw notFound("Client");
  if (!passType) throw notFound("Pass type");
  if (!passType.onSale) throw new AppError(409, "NOT_ON_SALE", "This pass type is not on sale.");

  // ON_PURCHASE passes start today; ON_FIRST_VISIT passes start at the first check-in.
  const day = today();
  const startsOn = passType.startRule === "ON_PURCHASE" ? day : null;
  const endsOn = startsOn ? addDays(startsOn, passType.validDays - 1) : null;

  const pass = await prisma.$transaction(async (tx) => {
    const created = await tx.pass.create({
      data: {
        clientId: client.id,
        passTypeId: passType.id,
        soldById: input.soldById,
        pricePaid: passType.price,
        paymentMethod: input.paymentMethod,
        kind: passType.kind,
        sessionsTotal: passType.kind === "SESSIONS" ? passType.sessions : null,
        validDays: passType.validDays,
        startsOn: startsOn ? toDbDate(startsOn) : null,
        endsOn: endsOn ? toDbDate(endsOn) : null,
      },
      include: passInclude,
    });
    // a pending "I paid with Kaspi" request from the client app for this pass is now settled
    await tx.paymentRequest.updateMany({
      where: { clientId: client.id, passTypeId: passType.id, status: "PENDING" },
      data: { status: "DONE", passId: created.id, handledAt: new Date() },
    });
    if (client.cameForTrial && !client.convertedAt) {
      await tx.client.update({ where: { id: client.id }, data: { convertedAt: new Date() } });
    }
    return created;
  });
  return toPassView(pass);
}

/**
 * Freezes a pass for a range of days and moves its end date forward by the same number of days.
 * Checks the limits set on the pass type.
 */
export async function freezePass(input: { passId: number; from: Day; to: Day; reason?: string; userId: number }) {
  const pass = await prisma.pass.findUnique({ where: { id: input.passId }, include: passInclude });
  if (!pass) throw notFound("Pass");
  const view = toPassView(pass);
  const day = today();

  if (view.status === "EXPIRED") throw new AppError(409, "PASS_EXPIRED", "An expired pass cannot be frozen.");
  if (!view.startsOn || !view.endsOn) {
    throw new AppError(409, "NOT_STARTED", "This pass starts on the first visit. It can be frozen after it has started.");
  }
  if (view.freezesLeft <= 0) throw new AppError(409, "NO_FREEZES_LEFT", "This pass has no freezes left.");
  if (input.from < day) throw new AppError(400, "PAST_DATE", "A freeze cannot start in the past.");
  if (input.to < input.from) throw new AppError(400, "BAD_RANGE", "The end date must be on or after the start date.");
  if (input.from > view.endsOn) throw new AppError(400, "AFTER_END", `The pass ends on ${view.endsOn}. A freeze must start before that.`);

  const days = daysBetween(input.from, input.to) + 1;
  if (days > view.maxFreezeDays) {
    throw new AppError(400, "TOO_LONG", `A freeze can last at most ${view.maxFreezeDays} days. You chose ${days}.`);
  }
  const overlaps = view.freezes.some((f) => input.from <= f.endsOn && f.startsOn <= input.to);
  if (overlaps) throw new AppError(409, "OVERLAP", "These dates overlap an existing freeze.");

  const newEnd = addDays(view.endsOn, days);
  const updated = await prisma.$transaction(async (tx) => {
    await tx.freeze.create({
      data: { passId: pass.id, startsOn: toDbDate(input.from), endsOn: toDbDate(input.to), reason: input.reason, createdById: input.userId },
    });
    return tx.pass.update({ where: { id: pass.id }, data: { endsOn: toDbDate(newEnd) }, include: passInclude });
  });
  return { pass: toPassView(updated), days, previousEnd: fromDbDate(pass.endsOn) };
}
