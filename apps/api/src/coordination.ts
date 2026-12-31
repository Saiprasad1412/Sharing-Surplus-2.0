import {
  ForbiddenException,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { User } from "@prisma/client";
import { db } from "./db";
import { parse, requireRole } from "./auth";
import { z } from "zod";
async function participant(u: User, id: string) {
  const a = await db.allocation.findUnique({
    where: { id },
    include: {
      donation: true,
      recipient: true,
      delivery: { include: { volunteer: true } },
    },
  });
  if (!a) throw new NotFoundException("Allocation not found.");
  if (
    ![a.recipientId, a.donation.donorId, a.delivery?.volunteerId].includes(u.id)
  )
    throw new ForbiddenException("This is a private conversation.");
  return a;
}
export async function listMessages(u: User, id: string) {
  await participant(u, id);
  return db.message.findMany({
    where: { allocationId: id },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true,
      text: true,
      createdAt: true,
      sender: { select: { id: true, name: true } },
    },
  });
}
export async function sendMessage(u: User, id: string, body: unknown) {
  const a = await participant(u, id);
  if (["CANCELLED", "COMPLETED", "REJECTED", "DISPUTED"].includes(a.status))
    throw new ConflictException("This allocation conversation is closed.");
  const { text } = parse(
    z.object({ text: z.string().trim().min(1).max(500) }),
    body,
  );
  return db.$transaction(async (tx) => {
    const m = await tx.message.create({
      data: { allocationId: id, senderId: u.id, text },
    });
    for (const target of new Set(
      [a.recipientId, a.donation.donorId, a.delivery?.volunteerId].filter(
        (v): v is string => !!v && v !== u.id,
      ),
    ))
      await tx.notification.create({
        data: {
          userId: target,
          text: "New allocation message: " + a.donation.name,
        },
      });
    return { id: m.id };
  });
}
function csvCell(v: unknown) {
  let s = String(v ?? "");
  if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export async function receipt(u: User, id: string) {
  const a = await participant(u, id);
  if (a.status !== "COMPLETED")
    throw new ConflictException(
      "Acknowledgements are available only after recipient confirmation.",
    );
  const event = await db.trackingEvent.findFirst({
    where: { allocationId: id, state: "COMPLETED" },
    orderBy: { createdAt: "desc" },
  });
  return [
    "Record,Allocation ID,Food,Servings,Recipient,Confirmed at UTC",
    [
      "DEMONSTRATION ACKNOWLEDGEMENT",
      a.id,
      a.donation.name,
      a.quantity,
      a.recipient.name,
      event?.createdAt.toISOString(),
    ]
      .map(csvCell)
      .join(","),
  ].join("\r\n");
}
export async function report(u: User) {
  requireRole(u, "ADMIN");
  const a = await db.allocation.findMany({
    select: {
      id: true,
      quantity: true,
      status: true,
      createdAt: true,
      donation: { select: { city: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
  return [
    "Allocation ID,Servings,Status,City,Created UTC",
    ...a.map((x) =>
      [x.id, x.quantity, x.status, x.donation.city, x.createdAt.toISOString()]
        .map(csvCell)
        .join(","),
    ),
  ].join("\r\n");
}
