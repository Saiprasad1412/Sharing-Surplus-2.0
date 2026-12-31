import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "./db";
import { parse, requireRole, verified } from "./auth";

const kinds = z.enum(["PICKUP", "DROPOFF"]);
type Kind = z.infer<typeof kinds>;
const digest = (code: string, salt: string) =>
  scryptSync(code, salt, 32).toString("hex");

export async function generateCustody(u: User, id: string, body: unknown) {
  requireRole(u, "VOLUNTEER");
  verified(u);
  const { kind } = parse(z.object({ kind: kinds }), body);
  const code = randomBytes(6).toString("hex").toUpperCase(),
    salt = randomBytes(16).toString("hex");
  const qr = await QRCode.toDataURL(code, {
    width: 180,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  const hash = digest(code, salt);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Allocation" WHERE id=${id} FOR UPDATE`;
    const a = await tx.allocation.findUnique({
      where: { id },
      include: { donation: true, delivery: true },
    });
    if (!a) throw new NotFoundException("Allocation not found.");
    if (a.delivery?.volunteerId !== u.id)
      throw new ForbiddenException(
        "Only the assigned volunteer may issue a code.",
      );
    const now = new Date();
    if (a.status !== (kind === "PICKUP" ? "ASSIGNED" : "DELIVERED"))
      throw new ConflictException("Handoff is not ready.");
    const deadline =
      kind === "PICKUP" ? a.donation.pickupUntil : a.donation.consumeBy;
    if (
      deadline <= now ||
      a.donation.consumeBy <= now ||
      (kind === "PICKUP" && a.donation.pickupFrom > now)
    )
      throw new ConflictException("Handoff window is closed.");
    const prior = await tx.custodyChallenge.findUnique({
      where: { allocationId_kind: { allocationId: id, kind } },
    });
    if (
      prior &&
      now.getTime() - prior.issuedAt.getTime() < 30000 &&
      prior.expiresAt > now &&
      prior.attempts < 5
    )
      throw new ConflictException(
        "Wait 30 seconds before regenerating a code.",
      );
    const expiresAt = new Date(
      Math.min(
        now.getTime() + 5 * 60000,
        deadline.getTime(),
        a.donation.consumeBy.getTime(),
      ),
    );
    const fields = {
      hash,
      salt,
      issuedAt: now,
      expiresAt,
      attempts: 0,
      consumedAt: null,
    };
    await tx.custodyChallenge.upsert({
      where: { allocationId_kind: { allocationId: id, kind } },
      create: { allocationId: id, kind, ...fields },
      update: fields,
    });
    return { code, qr, expiresAt };
  });
}
export async function verifyCustody(
  tx: Prisma.TransactionClient,
  id: string,
  kind: Kind,
  body: unknown,
  now: Date,
) {
  const parsed = z.object({ code: z.string().max(14) }).safeParse(body);
  if (!parsed.success) return false;
  const code = parsed.data.code.replaceAll("-", "").toUpperCase();
  if (!/^[0-9A-F]{12}$/.test(code))
    throw new BadRequestException("Enter the twelve-character handoff code.");
  const c = await tx.custodyChallenge.findUnique({
    where: { allocationId_kind: { allocationId: id, kind } },
  });
  if (!c || c.expiresAt <= now || c.consumedAt || c.attempts >= 5) return false;
  const valid = timingSafeEqual(
    Buffer.from(digest(code, c.salt), "hex"),
    Buffer.from(c.hash, "hex"),
  );
  await tx.custodyChallenge.update({
    where: { allocationId_kind: { allocationId: id, kind } },
    data: { attempts: { increment: 1 }, ...(valid ? { consumedAt: now } : {}) },
  });
  return valid;
}
