import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { AllocationStatus, DeliveryStatus, Prisma, User } from "@prisma/client";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { db, demo } from "./db";
import { parse, requireRole, verified } from "./auth";
import { approximateLocation, haversine } from "./geo";
import { storePhoto } from "./photos";
import { generateCustody, verifyCustody } from "./custody";
const clean = (min: number, max: number) => z.string().trim().min(min).max(max);
const date = z.iso.datetime({ offset: true }).transform((v) => new Date(v));
const donationSchema = z.object({
  name: clean(3, 100),
  description: clean(5, 500),
  category: z.enum(["COOKED", "PRODUCE", "PACKAGED", "BAKERY"]),
  dietary: z.enum(["VEGETARIAN", "NON_VEGETARIAN", "VEGAN", "OTHER"]),
  total: z.number().int().min(1).max(10000),
  preparedAt: date,
  pickupFrom: date,
  pickupUntil: date,
  consumeBy: date,
  storage: clean(3, 150),
  temperature: clean(1, 50),
  packaging: clean(3, 150),
  allergens: clean(1, 200),
  batch: z.string().trim().max(100).optional(),
  location: clean(5, 200),
  city: z.enum(["Hyderabad", "Mahabubnagar"]),
  area: clean(2, 100),
  photo: z.string().max(900000).nullable().optional(),
  approxLat: z.number().nullable().optional(),
  approxLng: z.number().nullable().optional(),
  declaration: z.literal(true),
  draft: z.boolean().default(false),
});
export const publicDonationSelect = {
  id: true,
  groupId: true,
  name: true,
  description: true,
  category: true,
  dietary: true,
  total: true,
  available: true,
  preparedAt: true,
  pickupFrom: true,
  pickupUntil: true,
  consumeBy: true,
  storage: true,
  temperature: true,
  packaging: true,
  allergens: true,
  photoKey: true,
  city: true,
  area: true,
  status: true,
  createdAt: true,
  donor: { select: { name: true, verification: true } },
} satisfies Prisma.DonationSelect;
export function checkTimes(
  v: { preparedAt: Date; pickupFrom: Date; pickupUntil: Date; consumeBy: Date },
  now = new Date(),
) {
  if (
    v.preparedAt > now ||
    v.pickupFrom < v.preparedAt ||
    v.pickupUntil <= now ||
    v.pickupFrom >= v.pickupUntil ||
    v.pickupUntil >= v.consumeBy
  )
    throw new BadRequestException(
      "Preparation must be in the past; pickup must end in the future before consumption deadline.",
    );
}
export async function createDonation(u: User, body: unknown) {
  requireRole(u, "INDIVIDUAL_DONOR", "BUSINESS_DONOR");
  if (!demo) verified(u);
  const d = parse(donationSchema, body);
  const { draft, approxLat, approxLng, photo, ...rest } = d;
  const photoKey = await storePhoto(photo);
  const data = {
    ...rest,
    ...approximateLocation(approxLat, approxLng),
    ...(photoKey === undefined ? {} : { photoKey }),
  };
  if (!draft) checkTimes(data);
  return db.donation.create({
    data: {
      ...data,
      donorId: u.id,
      available: data.total,
      status: draft ? "DRAFT" : "PUBLISHED",
    },
  });
}
export async function createDonationGroup(u: User, body: unknown) {
  requireRole(u, "INDIVIDUAL_DONOR", "BUSINESS_DONOR");
  if (!demo) verified(u);
  const { items } = parse(
    z.object({ items: z.array(donationSchema).min(2).max(8) }),
    body,
  );
  const first = items[0];
  if (
    items.some(
      (item) =>
        item.city !== first.city ||
        item.area !== first.area ||
        item.location !== first.location ||
        item.draft !== first.draft ||
        item.approxLat !== first.approxLat ||
        item.approxLng !== first.approxLng,
    )
  )
    throw new BadRequestException(
      "Group items must share the same pickup address and publication status.",
    );
  const groupId = randomUUID();
  const rows = await Promise.all(
    items.map(async (item) => {
      const { draft, approxLat, approxLng, photo, ...rest } = item;
      if (!draft) checkTimes(rest);
      const photoKey = await storePhoto(photo);
      return {
        ...rest,
        ...approximateLocation(approxLat, approxLng),
        ...(photoKey === undefined ? {} : { photoKey }),
        groupId,
        donorId: u.id,
        available: rest.total,
        status: draft ? ("DRAFT" as const) : ("PUBLISHED" as const),
      };
    }),
  );
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${u.id} FOR UPDATE`;
    const owner = await tx.user.findUniqueOrThrow({ where: { id: u.id } });
    if (owner.suspended || (!demo && owner.verification !== "VERIFIED"))
      throw new ForbiddenException("Donor no longer eligible.");
    const created = await tx.donation.createManyAndReturn({
      data: rows,
      select: {
        id: true,
        name: true,
        total: true,
        groupId: true,
        consumeBy: true,
      },
    });
    return { groupId, items: created };
  });
}
export async function publish(u: User, id: string) {
  requireRole(u, "INDIVIDUAL_DONOR", "BUSINESS_DONOR");
  if (!demo) verified(u);
  const x = await db.donation.findFirst({
    where: { id, donorId: u.id, status: "DRAFT" },
  });
  if (!x) throw new NotFoundException("Draft not found.");
  if (!x.declaration)
    throw new ConflictException(
      "Review and declare the copied food details before publishing.",
    );
  checkTimes(x);
  const changed = await db.donation.updateMany({
    where: { id, donorId: u.id, status: "DRAFT", declaration: true },
    data: { status: "PUBLISHED" },
  });
  if (!changed.count) throw new ConflictException("Draft was updated.");
  return { ok: true };
}
export async function browse(
  city?: string,
  category?: string,
  dietary?: string,
) {
  return db.donation.findMany({
    where: {
      status: "PUBLISHED",
      donor: { suspended: false },
      available: { gt: 0 },
      pickupUntil: { gt: new Date() },
      consumeBy: { gt: new Date() },
      ...(city ? { city } : {}),
      ...(category ? { category } : {}),
      ...(dietary ? { dietary } : {}),
    },
    select: publicDonationSelect,
    orderBy: { pickupUntil: "asc" },
    take: 100,
  });
}
export async function reserve(u: User, id: string, body: unknown) {
  requireRole(u, "RECIPIENT");
  verified(u);
  const { quantity, requestKey, dropoffAddress } = parse(
    z.object({
      quantity: z.number().int().min(1).max(10000),
      requestKey: z.uuid(),
      dropoffAddress: clean(5, 200),
    }),
    body,
  );
  try {
    return await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${u.id} FOR UPDATE`;
      const fresh = await tx.user.findUniqueOrThrow({ where: { id: u.id } });
      if (fresh.suspended || fresh.verification !== "VERIFIED")
        throw new ForbiddenException("Account no longer eligible.");
      const old = await tx.allocation.findUnique({ where: { requestKey } });
      if (old) {
        if (
          old.recipientId !== u.id ||
          old.donationId !== id ||
          old.quantity !== quantity ||
          old.dropoffAddress !== dropoffAddress
        )
          throw new ConflictException("Request ID was already used.");
        return old;
      }
      const d = await tx.donation.findUnique({ where: { id } });
      if (!d || d.status !== "PUBLISHED")
        throw new NotFoundException("Donation no longer available.");
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${d.donorId} FOR UPDATE`;
      const owner = await tx.user.findUniqueOrThrow({
        where: { id: d.donorId },
      });
      if (owner.suspended) throw new ConflictException("Donor is unavailable.");
      const now = new Date();
      if (d.pickupUntil <= now || d.consumeBy <= now)
        throw new ConflictException("Donation has expired.");
      if ((haversine(u, d) ?? 0) > u.serviceRadiusKm)
        throw new ConflictException(
          "Donation is outside your selected service radius.",
        );
      if (d.city !== u.city || (u.dietary !== "ANY" && u.dietary !== d.dietary))
        throw new ConflictException(
          "Donation does not match your city or dietary requirements.",
        );
      const current = await tx.allocation.aggregate({
        where: {
          recipientId: u.id,
          status: {
            in: [
              "RESERVED",
              "ASSIGNED",
              "COLLECTED",
              "IN_TRANSIT",
              "DELIVERED",
            ],
          },
        },
        _sum: { quantity: true },
      });
      if ((current._sum.quantity ?? 0) + quantity > u.capacity)
        throw new ConflictException(
          "Reservation exceeds your available capacity.",
        );
      const take = await tx.donation.updateMany({
        where: {
          id,
          status: "PUBLISHED",
          available: { gte: quantity },
          pickupUntil: { gt: now },
          consumeBy: { gt: now },
        },
        data: { available: { decrement: quantity } },
      });
      if (take.count !== 1)
        throw new ConflictException("Not enough servings remain.");
      const a = await tx.allocation.create({
        data: {
          donationId: id,
          recipientId: u.id,
          quantity,
          requestKey,
          dropoffAddress,
          delivery: { create: {} },
          events: { create: { actorId: u.id, state: "RESERVED" } },
        },
      });
      await tx.notification.create({
        data: {
          userId: d.donorId,
          text: quantity + " servings reserved: " + d.name,
        },
      });
      return a;
    });
  } catch (e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      throw new ConflictException(
        "Duplicate reservation; refresh before retrying.",
      );
    throw e;
  }
}
export async function setDropoffAddress(u: User, id: string, body: unknown) {
  requireRole(u, "RECIPIENT");
  verified(u);
  const { dropoffAddress } = parse(
    z.object({ dropoffAddress: clean(5, 200) }),
    body,
  );
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Allocation" WHERE id=${id} FOR UPDATE`;
    const a = await tx.allocation.findUnique({
      where: { id },
      include: { delivery: true },
    });
    if (!a || a.recipientId !== u.id)
      throw new NotFoundException("Reservation not found.");
    if (!["RESERVED", "ASSIGNED", "COLLECTED"].includes(a.status))
      throw new ConflictException("Address can only change before transit.");
    await tx.allocation.update({ where: { id }, data: { dropoffAddress } });
    if (a.delivery?.volunteerId)
      await tx.notification.create({
        data: {
          userId: a.delivery.volunteerId,
          text: "Recipient updated the private delivery address. Check My deliveries.",
        },
      });
    return { ok: true };
  });
}
export async function cancelDonation(u: User, id: string) {
  requireRole(u, "INDIVIDUAL_DONOR", "BUSINESS_DONOR");
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Donation" WHERE id=${id} FOR UPDATE`;
    const d = await tx.donation.findFirst({ where: { id, donorId: u.id } });
    if (!d) throw new NotFoundException("Donation not found.");
    if (d.available !== d.total)
      throw new ConflictException(
        "Cancel outstanding reservations before withdrawing this donation.",
      );
    return tx.donation.update({ where: { id }, data: { status: "CANCELLED" } });
  });
}
const transitions: Record<
  string,
  {
    from: AllocationStatus[];
    to: AllocationStatus;
    delivery: DeliveryStatus;
    actor: "volunteer" | "donor" | "recipient" | "either";
  }
> = {
  collect: {
    from: ["ASSIGNED"],
    to: "COLLECTED",
    delivery: "COLLECTED",
    actor: "donor",
  },
  transit: {
    from: ["COLLECTED"],
    to: "IN_TRANSIT",
    delivery: "IN_TRANSIT",
    actor: "volunteer",
  },
  arrive: {
    from: ["IN_TRANSIT"],
    to: "DELIVERED",
    delivery: "DELIVERED",
    actor: "volunteer",
  },
  confirm: {
    from: ["DELIVERED"],
    to: "COMPLETED",
    delivery: "CONFIRMED",
    actor: "recipient",
  },
  cancel: {
    from: ["RESERVED", "ASSIGNED"],
    to: "CANCELLED",
    delivery: "CANCELLED",
    actor: "either",
  },
  reject: {
    from: ["COLLECTED", "IN_TRANSIT", "DELIVERED"],
    to: "REJECTED",
    delivery: "DISPUTED",
    actor: "recipient",
  },
};
export async function assign(u: User, id: string) {
  requireRole(u, "VOLUNTEER");
  verified(u);
  if (!u.available)
    throw new ConflictException("Set yourself available first.");
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${u.id} FOR UPDATE`;
    const fresh = await tx.user.findUniqueOrThrow({ where: { id: u.id } });
    if (
      fresh.suspended ||
      fresh.verification !== "VERIFIED" ||
      !fresh.available
    )
      throw new ForbiddenException("Volunteer no longer eligible.");
    const active = await tx.delivery.count({
      where: {
        volunteerId: u.id,
        status: { in: ["ASSIGNED", "COLLECTED", "IN_TRANSIT", "DELIVERED"] },
      },
    });
    if (active)
      throw new ConflictException("Complete your active delivery first.");
    const a = await tx.allocation.findUnique({
      where: { id },
      include: { donation: true },
    });
    if (!a || a.status !== "RESERVED")
      throw new ConflictException("This collection is no longer available.");
    if ((haversine(u, a.donation) ?? 0) > u.serviceRadiusKm)
      throw new ConflictException("Collection is outside your service radius.");
    if (
      a.donation.status !== "PUBLISHED" ||
      a.donation.city !== u.city ||
      a.quantity > u.capacity ||
      a.donation.pickupUntil <= new Date() ||
      a.donation.consumeBy <= new Date()
    )
      throw new ConflictException(
        "Collection exceeds your capacity, location or time window.",
      );
    const updated = await tx.allocation.updateMany({
      where: { id, status: "RESERVED" },
      data: { status: "ASSIGNED" },
    });
    if (updated.count !== 1)
      throw new ConflictException("Collection already assigned.");
    await tx.delivery.update({
      where: { allocationId: id },
      data: { volunteerId: u.id, status: "ASSIGNED" },
    });
    await tx.trackingEvent.create({
      data: { allocationId: id, actorId: u.id, state: "ASSIGNED" },
    });
    await tx.notification.createMany({
      data: [
        {
          userId: a.recipientId,
          text: "Volunteer assigned for " + a.donation.name,
        },
        {
          userId: a.donation.donorId,
          text: "Volunteer assigned for " + a.donation.name,
        },
      ],
    });
    return { ok: true };
  });
}
export async function transition(
  u: User,
  id: string,
  action: string,
  body: unknown,
) {
  const t = transitions[action];
  if (!t) throw new BadRequestException("Unknown action.");
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Allocation" WHERE id=${id} FOR UPDATE`;
    const a = await tx.allocation.findUnique({
      where: { id },
      include: { donation: true, delivery: true },
    });
    if (!a) throw new NotFoundException("Allocation not found.");
    const donor = a.donation.donorId === u.id,
      recipient = a.recipientId === u.id,
      volunteer = a.delivery?.volunteerId === u.id;
    if (
      !(t.actor === "donor"
        ? donor
        : t.actor === "recipient"
          ? recipient
          : t.actor === "volunteer"
            ? volunteer
            : donor || recipient)
    )
      throw new ForbiddenException(
        "You are not a participant authorized for this action.",
      );
    if (!t.from.includes(a.status))
      throw new ConflictException(
        "This delivery has already moved to another state.",
      );
    const now = new Date();
    if (
      action === "collect" &&
      (a.donation.status !== "PUBLISHED" ||
        now < a.donation.pickupFrom ||
        now >= a.donation.pickupUntil ||
        now >= a.donation.consumeBy)
    )
      throw new ConflictException("Pickup is outside the allowed window.");
    if (action === "transit" && !a.dropoffAddress)
      throw new ConflictException(
        "Ask the recipient to add a delivery address before starting transit.",
      );
    if (
      ["transit", "arrive", "confirm"].includes(action) &&
      (now >= a.donation.consumeBy || a.donation.status === "CANCELLED")
    )
      throw new ConflictException(
        "Food consumption deadline passed. Report an incident or reject instead.",
      );
    let confirmedQuantity: number | undefined;
    if (action === "confirm") {
      const received = parse(
        z.object({
          received: z.number().int().min(1).max(a.quantity).optional(),
        }),
        body,
      );
      confirmedQuantity = received.received ?? a.quantity;
    }
    if (action === "collect" || action === "confirm") {
      const valid = await verifyCustody(
        tx,
        id,
        action === "collect" ? "PICKUP" : "DROPOFF",
        body,
        now,
      );
      if (!valid) return { invalid: true as const };
    }
    const x = await tx.allocation.updateMany({
      where: { id, status: { in: t.from } },
      data: {
        status: t.to,
        ...(confirmedQuantity === undefined ? {} : { confirmedQuantity }),
      },
    });
    if (x.count !== 1)
      throw new ConflictException("This delivery was updated by someone else.");
    await tx.delivery.update({
      where: { allocationId: id },
      data: { status: t.delivery },
    });
    if (action === "cancel")
      await tx.donation.update({
        where: { id: a.donationId },
        data: { available: { increment: a.quantity } },
      });
    await tx.trackingEvent.create({
      data: {
        allocationId: id,
        actorId: u.id,
        state: t.to,
        ...(confirmedQuantity !== undefined && confirmedQuantity < a.quantity
          ? {
              note: `Received ${confirmedQuantity} of ${a.quantity} reserved servings. Shortfall sent for coordinator review.`,
            }
          : {}),
      },
    });
    for (const target of new Set(
      [a.recipientId, a.donation.donorId, a.delivery?.volunteerId].filter(
        (v): v is string => !!v && v !== u.id,
      ),
    ))
      await tx.notification.create({
        data: {
          userId: target,
          text:
            a.donation.name + ": " + t.to.toLowerCase().replaceAll("_", " "),
        },
      });
    if (confirmedQuantity !== undefined && confirmedQuantity < a.quantity)
      await tx.incident.create({
        data: {
          userId: u.id,
          allocationId: id,
          description: `Partial receipt: ${confirmedQuantity} of ${a.quantity}. Missing servings require review; no automatic redistribution.`,
        },
      });
    if (action === "reject")
      await tx.incident.create({
        data: {
          userId: u.id,
          allocationId: id,
          description:
            "Recipient rejected collection. Manual safety review required.",
        },
      });
    return { ok: true, status: t.to };
  });
  if ("invalid" in result)
    throw new ConflictException(
      "Code invalid, expired or exhausted. Ask the volunteer for a new code.",
    );
  return result;
}
export { generateCustody };
export function matchScore(input: {
  city: string;
  dietary: string;
  quantity: number;
  remaining: number;
  minutesLeft: number;
  capacity: number;
  verified: boolean;
}) {
  if (
    !input.verified ||
    input.quantity <= 0 ||
    input.remaining <= 0 ||
    input.minutesLeft <= 0 ||
    input.capacity <= 0
  )
    return 0;
  const fill = Math.min(
    1,
    Math.min(input.remaining, input.capacity) / input.quantity,
  );
  return Math.round(50 * fill + 30 * Math.min(1, input.minutesLeft / 120) + 20);
}

export async function editDonation(u: User, id: string, body: unknown) {
  requireRole(u, "INDIVIDUAL_DONOR", "BUSINESS_DONOR");
  if (!demo) verified(u);
  const d = parse(donationSchema, body);
  const { draft, approxLat, approxLng, photo, ...rest } = d;
  const photoKey = await storePhoto(photo);
  const data = {
    ...rest,
    ...approximateLocation(approxLat, approxLng),
    ...(photoKey === undefined ? {} : { photoKey }),
  };
  if (!draft) checkTimes(data);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Donation" WHERE id=${id} FOR UPDATE`;
    const x = await tx.donation.findFirst({
      where: { id, donorId: u.id, status: { in: ["DRAFT", "PUBLISHED"] } },
    });
    if (!x) throw new NotFoundException("Editable donation not found.");
    if (await tx.allocation.count({ where: { donationId: id } }))
      throw new ConflictException(
        "This donation has reservation history. Withdraw or create a new draft instead.",
      );
    return tx.donation.update({
      where: { id },
      data: {
        ...data,
        available: data.total,
        status: draft ? "DRAFT" : "PUBLISHED",
      },
    });
  });
}
export async function duplicateDraft(u: User, id: string) {
  requireRole(u, "INDIVIDUAL_DONOR", "BUSINESS_DONOR");
  const x = await db.donation.findFirst({ where: { id, donorId: u.id } });
  if (!x) throw new NotFoundException("Donation not found.");
  const { id: _, createdAt: _createdAt, ...rest } = x;
  const now = Date.now();
  return db.donation.create({
    data: {
      ...rest,
      groupId: null,
      available: x.total,
      status: "DRAFT",
      preparedAt: new Date(now),
      pickupFrom: new Date(now),
      pickupUntil: new Date(now + 2 * 3600000),
      consumeBy: new Date(now + 3 * 3600000),
      declaration: false,
    },
  });
}
