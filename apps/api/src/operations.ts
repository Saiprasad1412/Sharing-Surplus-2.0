import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import { z } from "zod";
import { db, demo } from "./db";
import { parse, requireRole, verified } from "./auth";

const activeStates = [
  "RESERVED",
  "ASSIGNED",
  "COLLECTED",
  "IN_TRANSIT",
  "DELIVERED",
] as const;
type Tx = Prisma.TransactionClient;

async function notice(
  tx: Tx,
  targets: (string | null | undefined)[],
  text: string,
) {
  const userIds = [...new Set(targets.filter((x): x is string => !!x))];
  if (userIds.length)
    await tx.notification.createMany({
      data: userIds.map((userId) => ({ userId, text })),
    });
}
export function recurringNext(previous: Date, days: number, now: Date) {
  const interval = days * 86400000;
  return new Date(
    +previous +
      (Math.max(0, Math.floor((+now - +previous) / interval)) + 1) * interval,
  );
}
export async function scheduleDraft(u: User, sourceId: string, body: unknown) {
  requireRole(u, "INDIVIDUAL_DONOR", "BUSINESS_DONOR");
  if (!demo) verified(u);
  const { cadence, nextAt } = parse(
    z.object({
      cadence: z.enum(["DAILY", "WEEKLY"]),
      nextAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
    }),
    body,
  );
  const now = new Date();
  if (nextAt <= now || +nextAt > +now + 366 * 86400000)
    throw new BadRequestException(
      "Choose a future date and time within one year.",
    );
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${u.id} FOR UPDATE`;
    const source = await tx.donation.findFirst({
      where: { id: sourceId, donorId: u.id, status: { not: "CANCELLED" } },
    });
    if (!source) throw new NotFoundException("Donation template not found.");
    const existing = await tx.recurringSchedule.findUnique({
      where: { sourceDonationId: sourceId },
    });
    const count = await tx.recurringSchedule.count({
      where: { active: true, source: { donorId: u.id } },
    });
    if (!existing?.active && count >= 20)
      throw new ConflictException("At most 20 active recurring drafts.");
    return tx.recurringSchedule.upsert({
      where: { sourceDonationId: sourceId },
      create: { sourceDonationId: sourceId, cadence, nextAt, active: true },
      update: { cadence, nextAt, active: true },
    });
  });
}
export async function pauseDraft(u: User, id: string) {
  requireRole(u, "INDIVIDUAL_DONOR", "BUSINESS_DONOR");
  const x = await db.recurringSchedule.updateMany({
    where: { id, source: { donorId: u.id } },
    data: { active: false },
  });
  if (x.count !== 1) throw new NotFoundException("Schedule not found.");
  return { ok: true };
}
export async function materializeDrafts(now = new Date()) {
  const due = await db.recurringSchedule.findMany({
    where: {
      active: true,
      nextAt: { lte: now },
      source: { status: { not: "CANCELLED" }, donor: { suspended: false } },
    },
    select: { id: true },
    take: 100,
    orderBy: { nextAt: "asc" },
  });
  let created = 0;
  for (const { id } of due) {
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "RecurringSchedule" WHERE id=${id} FOR UPDATE`;
      const s = await tx.recurringSchedule.findUnique({
        where: { id },
        include: { source: { include: { donor: true } } },
      });
      if (
        !s ||
        !s.active ||
        s.nextAt > now ||
        s.source.status === "CANCELLED" ||
        s.source.donor.suspended ||
        (!demo && s.source.donor.verification !== "VERIFIED")
      )
        return false;
      const { id: _old, createdAt: _time, donor: _donor, ...copy } = s.source;
      const draft = await tx.donation.create({
        data: {
          ...copy,
          groupId: null,
          status: "DRAFT",
          declaration: false,
          available: copy.total,
          preparedAt: now,
          pickupFrom: now,
          pickupUntil: new Date(+now + 2 * 3600000),
          consumeBy: new Date(+now + 3 * 3600000),
          temperature: "Not yet declared",
          storage: "Not reported",
          packaging: "Not reported",
          allergens: "Not disclosed; check with donor",
          batch: null,
          photoKey: null,
        },
      });
      await tx.recurringSchedule.update({
        where: { id },
        data: {
          nextAt: recurringNext(s.nextAt, s.cadence === "DAILY" ? 1 : 7, now),
          lastDraftId: draft.id,
        },
      });
      await notice(
        tx,
        [s.source.donorId],
        "Recurring draft ready: " +
          s.source.name +
          ". Review fresh food details and publish manually.",
      );
      return true;
    });
    if (result) created++;
  }
  return created;
}

const allocationInclude = {
  donation: true,
  delivery: true,
} satisfies Prisma.AllocationInclude;
type WithAllocation = Prisma.AllocationGetPayload<{
  include: typeof allocationInclude;
}>;
async function resolveFailed(
  tx: Tx,
  a: WithAllocation,
  actorId: string,
  reason: string,
  mode: "REQUEUE" | "CANCEL" | "DISPUTE",
  automated = false,
) {
  const volunteer = a.delivery?.volunteerId;
  const next =
    mode === "REQUEUE"
      ? "RESERVED"
      : mode === "CANCEL"
        ? "CANCELLED"
        : "DISPUTED";
  const delivery =
    mode === "REQUEUE"
      ? "AWAITING_VOLUNTEER"
      : mode === "CANCEL"
        ? "CANCELLED"
        : "DISPUTED";
  const changed = await tx.allocation.updateMany({
    where: { id: a.id, status: a.status },
    data: { status: next },
  });
  if (changed.count !== 1) return false;
  await tx.delivery.update({
    where: { allocationId: a.id },
    data: {
      status: delivery,
      ...(mode === "REQUEUE" ? { volunteerId: null } : {}),
    },
  });
  if (mode === "CANCEL" && ["RESERVED", "ASSIGNED"].includes(a.status))
    await tx.donation.update({
      where: { id: a.donationId },
      data: { available: { increment: a.quantity } },
    });
  await tx.custodyChallenge.deleteMany({ where: { allocationId: a.id } });
  await tx.trackingEvent.create({
    data: {
      allocationId: a.id,
      actorId: automated ? "SYSTEM" : actorId,
      state: next,
      note: reason,
    },
  });
  await tx.incident.create({
    data: {
      userId: actorId,
      allocationId: a.id,
      description: automated ? "System: " + reason : reason,
      status: "OPEN",
    },
  });
  await notice(
    tx,
    [a.recipientId, a.donation.donorId, volunteer],
    a.donation.name + ": " + reason + " (" + next.toLowerCase() + ")",
  );
  return true;
}
export async function failHandoff(u: User, id: string, body: unknown) {
  requireRole(u, "VOLUNTEER");
  verified(u);
  const { reason } = parse(
    z.object({
      reason: z.enum([
        "UNABLE_TO_COLLECT",
        "DONOR_UNAVAILABLE",
        "FOOD_CONCERN",
        "UNABLE_TO_DELIVER",
      ]),
    }),
    body,
  );
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Allocation" WHERE id=${id} FOR UPDATE`;
    const a = await tx.allocation.findUnique({
      where: { id },
      include: allocationInclude,
    });
    if (!a) throw new NotFoundException("Allocation not found.");
    if (a.delivery?.volunteerId !== u.id)
      throw new ForbiddenException(
        "Only the assigned volunteer can report a failed handoff.",
      );
    const now = new Date();
    if (a.status === "ASSIGNED" && reason !== "UNABLE_TO_DELIVER") {
      const requeue =
        reason === "UNABLE_TO_COLLECT" &&
        a.donation.status === "PUBLISHED" &&
        a.donation.pickupUntil > now &&
        a.donation.consumeBy > now;
      if (reason === "FOOD_CONCERN" || reason === "DONOR_UNAVAILABLE")
        await tx.donation.update({
          where: { id: a.donationId },
          data: { status: "CANCELLED" },
        });
      const mode = requeue ? "REQUEUE" : "CANCEL";
      await resolveFailed(
        tx,
        a,
        u.id,
        reason === "UNABLE_TO_COLLECT"
          ? "Volunteer could not complete pickup."
          : reason === "DONOR_UNAVAILABLE"
            ? "Donor reported food unavailable."
            : "Volunteer reported food concern; listing withdrawn.",
        mode,
      );
      return {
        ok: true,
        status: mode === "REQUEUE" ? "RESERVED" : "CANCELLED",
      };
    }
    if (
      ["COLLECTED", "IN_TRANSIT", "DELIVERED"].includes(a.status) &&
      ["UNABLE_TO_DELIVER", "FOOD_CONCERN"].includes(reason)
    ) {
      await resolveFailed(
        tx,
        a,
        u.id,
        "Delivery failed after collection; coordinator review required.",
        "DISPUTE",
      );
      return { ok: true, status: "DISPUTED" };
    }
    throw new ConflictException(
      "This handoff cannot be reported in its current state.",
    );
  });
}
export async function sweepExpired(now = new Date()) {
  const candidates = await db.allocation.findMany({
    where: {
      status: { in: [...activeStates] },
      OR: [
        {
          status: { in: ["RESERVED", "ASSIGNED"] },
          donation: {
            OR: [
              { pickupUntil: { lte: now } },
              { consumeBy: { lte: now } },
              { status: "CANCELLED" },
            ],
          },
        },
        {
          status: { in: ["COLLECTED", "IN_TRANSIT", "DELIVERED"] },
          donation: {
            OR: [{ consumeBy: { lte: now } }, { status: "CANCELLED" }],
          },
        },
      ],
    },
    select: { id: true },
    take: 100,
  });
  let processed = 0;
  for (const { id } of candidates) {
    const ok = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Allocation" WHERE id=${id} FOR UPDATE`;
      const a = await tx.allocation.findUnique({
        where: { id },
        include: allocationInclude,
      });
      if (!a) return false;
      const before = ["RESERVED", "ASSIGNED"].includes(a.status),
        after = ["COLLECTED", "IN_TRANSIT", "DELIVERED"].includes(a.status);
      if (
        before &&
        (a.donation.pickupUntil <= now ||
          a.donation.consumeBy <= now ||
          a.donation.status === "CANCELLED")
      )
        return resolveFailed(
          tx,
          a,
          a.donation.donorId,
          "Pickup window expired or listing withdrawn; reservation closed.",
          "CANCEL",
          true,
        );
      if (
        after &&
        (a.donation.consumeBy <= now || a.donation.status === "CANCELLED")
      )
        return resolveFailed(
          tx,
          a,
          a.donation.donorId,
          "Declared use-by passed or food withdrawn during custody; coordinator review required.",
          "DISPUTE",
          true,
        );
      return false;
    });
    if (ok) processed++;
  }
  return processed;
}
let running = false;
export async function runOperations() {
  if (running) return { drafts: 0, closed: 0, busy: true };
  running = true;
  try {
    return { drafts: await materializeDrafts(), closed: await sweepExpired() };
  } finally {
    running = false;
  }
}
