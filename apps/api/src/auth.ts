import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
  HttpException,
} from "@nestjs/common";
import { Role, User, Prisma } from "@prisma/client";
import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { db, demo, publicDemo } from "./db";
export const fixedDemo = (u: Pick<User, "email">) =>
  demo && u.email.startsWith("demo-") && u.email.endsWith("@example.invalid");
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success)
    throw new BadRequestException(
      r.error.issues.map((x) => x.path.join(".") + ": " + x.message).join("; "),
    );
  return r.data;
}
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
function verifyPassword(value: string, hash: string) {
  try {
    const [salt, key] = hash.split(":");
    return timingSafeEqual(
      Buffer.from(key, "hex"),
      scryptSync(value, salt, 64),
    );
  } catch {
    return false;
  }
}
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const safeUser = (u: User) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  verification: u.verification,
  city: u.city,
  area: u.area,
  capacity: u.capacity,
  approxLat: u.approxLat,
  approxLng: u.approxLng,
  serviceRadiusKm: u.serviceRadiusKm,
  dietary: u.dietary,
  available: u.available,
  suspended: u.suspended,
});
export const cookieName = "surplus_session";
export const mobileEnabled = process.env.MOBILE_API_ENABLED === "true";
export const mobileBearer = (req: Request): string | undefined => {
  if (!mobileEnabled || req.cookies?.[cookieName] !== undefined) return undefined;
  const value = req.headers.authorization;
  const match = typeof value === "string" && value.match(/^Bearer (m_[A-Za-z0-9_-]{43})$/);
  return match ? match[1] : undefined;
};
function sessionToken(req: Request): string | undefined {
  const value = req.cookies?.[cookieName];
  if (req.headers.authorization !== undefined) return mobileBearer(req);
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
}
const attempts = new Map<string, { count: number; until: number }>();
export function limit(key: string, max = 12) {
  const now = Date.now();
  if (attempts.size > 2000) {
    for (const [k, v] of attempts) {
      if (v.until <= now) attempts.delete(k);
    }
    if (attempts.size > 2000)
      throw new HttpException("Try again shortly.", 429);
  }
  const a = attempts.get(key);
  if (a && a.until > now) {
    if (a.count >= max)
      throw new HttpException(
        "Too many login attempts. Try again in a few minutes.",
        429,
      );
    a.count++;
  } else attempts.set(key, { count: 1, until: now + 300000 });
}
export async function register(body: unknown, req: Request) {
  const s = parse(
    z.object({
      name: z.string().trim().min(2).max(100),
      email: z
        .email()
        .max(180)
        .transform((s) => s.toLowerCase()),
      password: z.string().min(10).max(128),
      role: z.enum([
        "INDIVIDUAL_DONOR",
        "BUSINESS_DONOR",
        "RECIPIENT",
        "VOLUNTEER",
      ]),
      city: z.enum(["Hyderabad", "Mahabubnagar"]),
      area: z.string().trim().min(2).max(100),
    }),
    body,
  );
  if (publicDemo && !s.email.endsWith("@example.invalid"))
    throw new BadRequestException(
      "Hosted demo: use a fictional @example.invalid email, not personal information.",
    );
  if (s.email.startsWith("google-") && s.email.endsWith("@example.invalid")) throw new ForbiddenException("Reserved Google sign-in account.");
  if (publicDemo && fixedDemo(s))
    throw new ForbiddenException("Reserved demo email prefix.");
  limit("register:" + req.ip);
  try {
    const u = await db.user.create({
      data: {
        name: s.name,
        email: s.email,
        passwordHash: hashPassword(s.password),
        role: s.role,
        city: s.city,
        area: s.area,
      },
    });
    return safeUser(u);
  } catch (e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      throw new ConflictException("Email is already registered.");
    throw e;
  }
}
export async function signIn(body: unknown, req: Request, res: Response, mobile = false) {
  const s = parse(
    z.object({
      email: z
        .email()
        .max(180)
        .transform((v) => v.toLowerCase()),
      password: z.string().min(1).max(128),
    }),
    body,
  );
  limit("login:" + req.ip, 40);
  limit("email:" + s.email, 10);
  const u = await db.user.findUnique({ where: { email: s.email } });
  const fallback = hashPassword("not-a-user-fixture");
  if (
    !verifyPassword(s.password, u?.passwordHash ?? fallback) ||
    !u ||
    u.suspended
  )
    throw new UnauthorizedException("Email or password is incorrect.");
  attempts.delete("email:" + s.email);
  return issueSession(u, req, res, mobile);
}
export async function issueSession(u: User, req: Request, res: Response, mobile = false) {
  if (mobile && (!mobileEnabled || req.cookies?.[cookieName] !== undefined || req.headers.authorization !== undefined)) throw new ForbiddenException("Mobile login must not use an existing browser session.");
  const old = req.cookies?.[cookieName];
  if (typeof old === "string")
    await db.session.deleteMany({ where: { tokenHash: sha(old) } });
  const token = (mobile ? "m_" : "") + randomBytes(32).toString("base64url");
  await db.session.create({
    data: {
      tokenHash: sha(token),
      userId: u.id,
      expiresAt: new Date(Date.now() + 7 * 86400000),
    },
  });
  if (!mobile) res.cookie(cookieName, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: publicDemo || (process.env.NODE_ENV === "production" && !demo),
    maxAge: 7 * 86400000,
    path: "/",
  });

  return mobile ? { user: safeUser(u), token } : safeUser(u);
}
export async function authenticate(req: Request): Promise<User> {
  const token = sessionToken(req);
  if (typeof token !== "string" || token.length > 100)
    throw new UnauthorizedException("Sign in to continue.");
  const s = await db.session.findUnique({
    where: { tokenHash: sha(token) },
    include: { user: true },
  });
  if (!s || s.expiresAt <= new Date() || s.user.suspended)
    throw new UnauthorizedException("Your session has ended.");
  return s.user;
}
export async function signOut(req: Request, res: Response) {
  const token = sessionToken(req);
  if (typeof token === "string" && token.length <= 100)
    await db.session.deleteMany({ where: { tokenHash: sha(token) } });
  res.clearCookie(cookieName, { path: "/" });
  return { ok: true };
}
export function requireRole(u: User, ...roles: Role[]) {
  if (!roles.includes(u.role))
    throw new ForbiddenException("This action is not available to your role.");
}
export function verified(u: User) {
  if (u.verification !== "VERIFIED")
    throw new ForbiddenException("Account verification is required.");
}

export async function sessionSummary(u: User) {
  return {
    active: await db.session.count({
      where: { userId: u.id, expiresAt: { gt: new Date() } },
    }),
  };
}
export async function revokeOthers(u: User, req: Request) {
  if (publicDemo && fixedDemo(u))
    throw new ForbiddenException(
      "Shared demo sessions cannot revoke other visitors’ sessions.",
    );
  await db.session.deleteMany({
    where: { userId: u.id, tokenHash: { not: sha(sessionToken(req)!) } },
  });
  return { ok: true };
}
export async function changePassword(
  u: User,
  req: Request,
  res: Response,
  body: unknown,
) {
  if (
    demo &&
    u.email.startsWith("demo-") &&
    u.email.endsWith("@example.invalid")
  )
    throw new ForbiddenException(
      "Demo credentials are fixed. Create a local account to test password changes.",
    );
  const parseBody = parse(
    z.object({
      current: z.string().min(1).max(128),
      next: z.string().min(10).max(128),
    }),
    body,
  );
  limit("change:" + u.id);
  if (!verifyPassword(parseBody.current, u.passwordHash))
    throw new UnauthorizedException("Current password is incorrect.");
  if (parseBody.next === parseBody.current)
    throw new BadRequestException("Choose a different password.");
  await db.$transaction([
    db.user.update({
      where: { id: u.id },
      data: { passwordHash: hashPassword(parseBody.next) },
    }),
    db.session.deleteMany({ where: { userId: u.id } }),
  ]);
  res.clearCookie(cookieName, { path: "/" });
  return { ok: true };
}
export async function deactivate(u: User, res: Response, body: unknown) {
  if (
    u.role === "ADMIN" ||
    (demo &&
      u.email.startsWith("demo-") &&
      u.email.endsWith("@example.invalid"))
  )
    throw new ForbiddenException(
      "Demo seed and coordinator accounts cannot be deactivated.",
    );
  const { password } = parse(
    z.object({ password: z.string().min(1).max(128) }),
    body,
  );
  limit("deactivate:" + u.id);
  if (!verifyPassword(password, u.passwordHash))
    throw new UnauthorizedException("Password is incorrect.");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${u.id} FOR UPDATE`;
    const active = await tx.allocation.count({
      where: {
        OR: [
          { recipientId: u.id },
          { donation: { donorId: u.id } },
          { delivery: { volunteerId: u.id } },
        ],
        status: {
          in: ["RESERVED", "ASSIGNED", "COLLECTED", "IN_TRANSIT", "DELIVERED"],
        },
      },
    });
    if (active)
      throw new ConflictException(
        "Resolve active allocations before deactivating your account.",
      );
    await tx.user.update({ where: { id: u.id }, data: { suspended: true } });
    await tx.session.deleteMany({ where: { userId: u.id } });
    await tx.donation.updateMany({
      where: { donorId: u.id, status: "PUBLISHED", available: { gt: 0 } },
      data: { status: "CANCELLED" },
    });
  });
  res.clearCookie(cookieName, { path: "/" });
  return { ok: true };
}
