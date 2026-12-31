import "reflect-metadata";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  Param,
  Post,
  Query,
  Req,
  Res,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { json, type Request, type Response, type NextFunction } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { z } from "zod";
import { db, demo, publicDemo } from "./db";
import {
  authenticate,
  mobileEnabled,
  mobileBearer,
  fixedDemo,
  parse,
  register,
  signIn,
  signOut,
  safeUser,
  requireRole,
  verified,
  sessionSummary,
  revokeOthers,
  changePassword,
  deactivate,
} from "./auth";
import {
  browse,
  createDonation,
  createDonationGroup,
  setDropoffAddress,
  generateCustody,
  publish,
  cancelDonation,
  reserve,
  assign,
  transition,
  publicDonationSelect,
  matchScore,
  editDonation,
  duplicateDraft,
} from "./donations";
import { photo } from "./photos";
import { approximateLocation, haversine } from "./geo";
import { listMessages, sendMessage, receipt, report } from "./coordination";
import {
  scheduleDraft,
  pauseDraft,
  failHandoff,
  runOperations,
} from "./operations";
import { googleConfigured, googleStart, googleCallback, googleWebSetup, googleMobileFinish } from "./google-auth";
@Controller("api")
class ApiController {
  @Get("health") async health() {
    await db.$queryRaw`SELECT 1`;
    return { ok: true, demo, publicDemo, authVersion: 2, googleEnabled: googleConfigured(), mobileEnabled };
  }
  @Get("impact") async impact() {
    const [delivered, available, recipients, volunteers] = await Promise.all([
      db.$queryRaw<
        { meals: bigint; deliveries: bigint }[]
      >`SELECT COALESCE(SUM(COALESCE("confirmedQuantity","quantity")),0)::bigint AS meals,COUNT(*)::bigint AS deliveries FROM "Allocation" WHERE status='COMPLETED'`,
      db.donation.aggregate({
        where: {
          status: "PUBLISHED",
          pickupUntil: { gt: new Date() },
          consumeBy: { gt: new Date() },
        },
        _sum: { available: true },
      }),
      db.user.count({
        where: {
          role: "RECIPIENT",
          verification: "VERIFIED",
          suspended: false,
        },
      }),
      db.user.count({
        where: {
          role: "VOLUNTEER",
          verification: "VERIFIED",
          suspended: false,
        },
      }),
    ]);
    return {
      demo,
      meals: Number(delivered[0]?.meals ?? 0),
      deliveries: Number(delivered[0]?.deliveries ?? 0),
      available: available._sum.available ?? 0,
      recipients,
      volunteers,
    };
  }
  @Get("auth/google/status") googleStatus() { return { enabled: googleConfigured(), mobileEnabled }; }
  @Get("auth/google/start") googleStartRoute(@Req() r:Request,@Res() s:Response){return googleStart(r,s);}
  @Get("auth/google/callback") googleCallbackRoute(@Req() r:Request,@Res() s:Response){return googleCallback(r,s);}
  @Post("auth/google/setup") googleSetup(@Req() r:Request,@Res({passthrough:true}) s:Response,@Body() b:unknown){return googleWebSetup(r,s,b);}
  @Post("mobile/auth/google/finish") mobileGoogle(@Req() r:Request,@Res({passthrough:true}) s:Response,@Body() b:unknown){return googleMobileFinish(r,s,b);}
  @Post("auth/register") register(@Body() b: unknown, @Req() r: Request) {
    return register(b, r);
  }
  @Post("auth/login") login(
    @Body() b: unknown,
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return signIn(b, r, res);
  }
  @Post("mobile/auth/register") mobileRegister(@Body() b: unknown, @Req() r: Request) {
    if (!mobileEnabled) throw new NotFoundException();
    if (r.cookies?.surplus_session !== undefined || r.headers.authorization !== undefined)
      throw new ForbiddenException("Mobile registration cannot use an existing browser session.");
    if (demo) {
      const { email } = parse(z.object({email:z.email().transform(v=>v.toLowerCase())}), b);
      if (!email.endsWith("@example.invalid") || email.startsWith("demo-"))
        throw new BadRequestException("Use a fictional @example.invalid email, not a shared demo email.");
    }
    return register(b, r);
  }
  @Post("mobile/auth/login") mobileLogin(
    @Body() b: unknown,
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!mobileEnabled) throw new NotFoundException();
    return signIn(b, r, res, true);
  }
  @Post("auth/logout") logout(
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return signOut(r, res);
  }
  @Get("auth/sessions") async sessions(@Req() r: Request) {
    return sessionSummary(await authenticate(r));
  }
  @Post("auth/sessions/revoke") async revoke(@Req() r: Request) {
    return revokeOthers(await authenticate(r), r);
  }
  @Post("auth/password") async password(
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() b: unknown,
  ) {
    return changePassword(await authenticate(r), r, res, b);
  }
  @Post("auth/deactivate") async deactivate(
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() b: unknown,
  ) {
    return deactivate(await authenticate(r), res, b);
  }
  @Get("me") async me(@Req() r: Request) {
    return safeUser(await authenticate(r));
  }
  @Post("profile") async profile(@Req() r: Request, @Body() b: unknown) {
    let u = await authenticate(r);
    const d = parse(
      z.object({
        name: z.string().trim().min(2).max(100),
        area: z.string().trim().min(2).max(100),
        capacity: z.number().int().min(1).max(10000),
        dietary: z.enum([
          "ANY",
          "VEGETARIAN",
          "NON_VEGETARIAN",
          "VEGAN",
          "OTHER",
        ]),
        available: z.boolean(),
        approxLat: z.number().nullable().optional(),
        approxLng: z.number().nullable().optional(),
        serviceRadiusKm: z.number().int().min(1).max(100).optional(),
      }),
      b,
    );
    const { approxLat, approxLng, ...rest } = d;
    return safeUser(
      await db.user.update({
        where: { id: u.id },
        data:
          publicDemo && fixedDemo(u)
            ? { available: rest.available }
            : {
                ...rest,
                ...(approxLat === undefined && approxLng === undefined
                  ? {}
                  : approximateLocation(approxLat, approxLng)),
              },
      }),
    );
  }
  @Get("donations") list(
    @Query("city") city?: string,
    @Query("category") category?: string,
    @Query("dietary") dietary?: string,
  ) {
    return browse(city, category, dietary);
  }
  @Get("donations/:id/photo") async photo(
    @Req() r: Request,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    let u;
    try {
      u = await authenticate(r);
    } catch {}
    res.type("image/webp").send(await photo(id, u?.id, u?.role === "ADMIN"));
  }
  @Post("donations") async create(@Req() r: Request, @Body() b: unknown) {
    return createDonation(await authenticate(r), b);
  }
  @Post("donations/group") async createGroup(
    @Req() r: Request,
    @Body() b: unknown,
  ) {
    return createDonationGroup(await authenticate(r), b);
  }
  @Post("donations/:id/recurring") async recurring(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return scheduleDraft(await authenticate(r), id, b);
  }
  @Post("recurring/:id/pause") async pauseRecurring(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    return pauseDraft(await authenticate(r), id);
  }
  @Post("allocations/:id/fail-handoff") async fail(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return failHandoff(await authenticate(r), id, b);
  }
  @Post("admin/reconcile") async reconcile(@Req() r: Request) {
    const u = await authenticate(r);
    requireRole(u, "ADMIN");
    return runOperations();
  }
  @Post("donations/:id/edit") async edit(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return editDonation(await authenticate(r), id, b);
  }
  @Post("donations/:id/duplicate") async duplicate(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    return duplicateDraft(await authenticate(r), id);
  }
  @Get("allocations/:id/messages") async messages(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    return listMessages(await authenticate(r), id);
  }
  @Post("allocations/:id/message") async message(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return sendMessage(await authenticate(r), id, b);
  }
  @Get("allocations/:id/receipt.csv") async receipt(
    @Req() r: Request,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const data = await receipt(await authenticate(r), id);
    res
      .type("text/csv")
      .attachment("sharing-surplus-acknowledgement.csv")
      .send(data);
  }
  @Get("admin/report.csv") async exportReport(
    @Req() r: Request,
    @Res() res: Response,
  ) {
    const data = await report(await authenticate(r));
    res
      .type("text/csv")
      .attachment("sharing-surplus-allocations.csv")
      .send(data);
  }
  @Post("donations/:id/publish") async publish(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    return publish(await authenticate(r), id);
  }
  @Post("donations/:id/cancel") async cancel(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    return cancelDonation(await authenticate(r), id);
  }
  @Post("donations/:id/reserve") async reserve(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return reserve(await authenticate(r), id, b);
  }
  @Post("allocations/:id/assign") async assign(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    return assign(await authenticate(r), id);
  }
  @Post("allocations/:id/dropoff-address") async dropoffAddress(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return setDropoffAddress(await authenticate(r), id, b);
  }
  @Post("allocations/:id/custody-code") async custodyCode(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return generateCustody(await authenticate(r), id, b);
  }
  @Post("allocations/:id/:action") async transition(
    @Req() r: Request,
    @Param("id") id: string,
    @Param("action") a: string,
    @Body() b: unknown,
  ) {
    return transition(await authenticate(r), id, a, b);
  }
  @Post("requests") async requests(@Req() r: Request, @Body() b: unknown) {
    let u = await authenticate(r);
    requireRole(u, "RECIPIENT");
    verified(u);
    const d = parse(
      z.object({
        category: z.enum(["COOKED", "PRODUCE", "PACKAGED", "BAKERY", "ANY"]),
        quantity: z.number().int().min(1).max(10000),
        neededBy: z.iso
          .datetime({ offset: true })
          .transform((v) => new Date(v)),
        notes: z.string().trim().max(500),
      }),
      b,
    );
    if (d.neededBy <= new Date())
      throw new BadRequestException("Deadline must be in the future.");
    return db.foodRequest.create({ data: { ...d, recipientId: u.id } });
  }
  @Post("requests/:id/cancel") async cancelRequest(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    let u = await authenticate(r);
    requireRole(u, "RECIPIENT");
    const x = await db.foodRequest.updateMany({
      where: { id, recipientId: u.id, status: "OPEN" },
      data: { status: "CANCELLED" },
    });
    if (!x.count) throw new NotFoundException("Request not found.");
    return { ok: true };
  }
  @Get("matches") async matches(@Req() r: Request) {
    const u = await authenticate(r);
    requireRole(u, "RECIPIENT");
    verified(u);
    const reqs = await db.foodRequest.findMany({
      where: {
        recipientId: u.id,
        status: "OPEN",
        neededBy: { gt: new Date() },
      },
      orderBy: { neededBy: "asc" },
    });
    const ds = await db.donation.findMany({
      where: {
        city: u.city,
        status: "PUBLISHED",
        donor: { suspended: false },
        available: { gt: 0 },
        pickupUntil: { gt: new Date() },
        consumeBy: { gt: new Date() },
        ...(u.dietary === "ANY" ? {} : { dietary: u.dietary }),
      },
      select: { ...publicDonationSelect, approxLat: true, approxLng: true },
      take: 100,
      orderBy: { pickupUntil: "asc" },
    });
    const active = await db.allocation.aggregate({
      where: {
        recipientId: u.id,
        status: {
          in: ["RESERVED", "ASSIGNED", "COLLECTED", "IN_TRANSIT", "DELIVERED"],
        },
      },
      _sum: { quantity: true },
    });
    const capacity = Math.max(0, u.capacity - (active._sum.quantity ?? 0));
    return ds
      .map((d) => {
        const req = reqs.find(
          (r) => r.category === "ANY" || r.category === d.category,
        );
        const demand = req?.quantity ?? capacity;
        const mins = (+d.pickupUntil - Date.now()) / 60000;
        const distanceKm = haversine(u, d);
        const { approxLat: _approxLat, approxLng: _approxLng, ...visible } = d;
        const base = matchScore({
          city: u.city,
          dietary: u.dietary,
          quantity: demand,
          remaining: d.available,
          minutesLeft: mins,
          capacity,
          verified: true,
        });
        const score =
          base === 0
            ? 0
            : distanceKm === null
              ? base
              : Math.round(
                  base * 0.8 +
                    20 * Math.max(0, 1 - distanceKm / u.serviceRadiusKm),
                );
        return {
          ...visible,
          distanceKm,
          score,
          reason:
            "Same city • " +
            Math.min(d.available, demand, capacity) +
            " possible servings • " +
            Math.ceil(mins) +
            " min pickup window • " +
            (distanceKm === null
              ? "distance not shared"
              : distanceKm + " km approximate"),
        };
      })
      .filter(
        (x) =>
          x.score > 0 &&
          (x.distanceKm === null || x.distanceKm <= u.serviceRadiusKm),
      )
      .sort((a, b) => b.score - a.score);
  }
  @Get("dashboard") async dashboard(@Req() r: Request) {
    const u = await authenticate(r);
    const donor = u.role === "INDIVIDUAL_DONOR" || u.role === "BUSINESS_DONOR";
    const isAdmin = u.role === "ADMIN";
    const allocationWhere = donor
      ? { donation: { donorId: u.id } }
      : u.role === "RECIPIENT"
        ? { recipientId: u.id }
        : u.role === "VOLUNTEER"
          ? { delivery: { volunteerId: u.id } }
          : {};
    const [
      donations,
      allocations,
      jobs,
      requests,
      notifications,
      users,
      incidents,
      audit,
    ] = await Promise.all([
      donor || isAdmin
        ? db.donation.findMany({
            where: donor ? { donorId: u.id } : {},
            orderBy: { createdAt: "desc" },
            take: 100,
            select: {
              ...publicDonationSelect,
              location: true,
              donorId: true,
              approxLat: true,
              approxLng: true,
              batch: true,
              recurringSchedule: {
                select: {
                  id: true,
                  cadence: true,
                  nextAt: true,
                  active: true,
                  lastDraftId: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      db.allocation.findMany({
        where: allocationWhere,
        select: {
          id: true,
          quantity: true,
          confirmedQuantity: true,
          status: true,
          recipientId: true,
          dropoffAddress: !donor,
          createdAt: true,
          donation: {
            select: { ...publicDonationSelect, location: true, donorId: true },
          },
          recipient: { select: { name: true, city: true, area: true } },
          delivery: {
            select: {
              status: true,
              volunteerId: true,
              volunteer: { select: { name: true } },
            },
          },
          events: {
            select: { state: true, createdAt: true, note: true },
            orderBy: { createdAt: "asc" },
          },
        },
        take: 100,
        orderBy: { createdAt: "desc" },
      }),
      u.role === "VOLUNTEER" && u.verification === "VERIFIED" && u.available
        ? db.allocation.findMany({
            where: {
              status: "RESERVED",
              quantity: { lte: u.capacity },
              donation: {
                city: u.city,
                status: "PUBLISHED",
                pickupUntil: { gt: new Date() },
                consumeBy: { gt: new Date() },
              },
              delivery: { volunteerId: null },
            },
            select: {
              id: true,
              quantity: true,
              status: true,
              donation: {
                select: {
                  ...publicDonationSelect,
                  approxLat: true,
                  approxLng: true,
                },
              },
              recipient: { select: { city: true, area: true } },
            },
            take: 100,
            orderBy: { createdAt: "asc" },
          })
        : Promise.resolve([]),
      u.role === "RECIPIENT" || isAdmin
        ? db.foodRequest.findMany({
            where: isAdmin ? {} : { recipientId: u.id },
            orderBy: { createdAt: "desc" },
            take: 100,
          })
        : Promise.resolve([]),
      db.notification.findMany({
        where: { userId: u.id },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      isAdmin
        ? db.user.findMany({
            where: { role: { not: "ADMIN" } },
            take: 100,
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      db.incident.findMany({
        where: isAdmin ? {} : { userId: u.id },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      isAdmin
        ? db.auditLog.findMany({
            orderBy: { createdAt: "desc" },
            take: 50,
            select: {
              action: true,
              target: true,
              createdAt: true,
              actor: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
    ]);
    return {
      user: safeUser(u),
      donations,
      allocations,
      jobs: allocations.some(
        (a) =>
          a.delivery?.volunteerId === u.id &&
          ["ASSIGNED", "COLLECTED", "IN_TRANSIT", "DELIVERED"].includes(
            a.status,
          ),
      )
        ? []
        : jobs
            .map((j) => {
              const distanceKm = haversine(u, j.donation);
              const {
                approxLat: _lat,
                approxLng: _lng,
                ...donation
              } = j.donation;
              return { ...j, donation, distanceKm };
            })
            .filter(
              (j) => j.distanceKm === null || j.distanceKm <= u.serviceRadiusKm,
            ),
      requests,
      notifications,
      users: users.map(safeUser),
      incidents,
      audit,
      demo,
    };
  }
  @Post("notifications/read") async markRead(@Req() r: Request) {
    let u = await authenticate(r);
    await db.notification.updateMany({
      where: { userId: u.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }
  @Post("incidents") async report(@Req() r: Request, @Body() b: unknown) {
    let u = await authenticate(r);
    const d = parse(
      z.object({
        description: z.string().trim().min(8).max(1000),
        allocationId: z.uuid().optional(),
      }),
      b,
    );
    if (d.allocationId) {
      const a = await db.allocation.findUnique({
        where: { id: d.allocationId },
        include: { donation: true, delivery: true },
      });
      if (
        !a ||
        ![a.recipientId, a.donation.donorId, a.delivery?.volunteerId].includes(
          u.id,
        )
      )
        throw new ForbiddenException("You are not a participant.");
    }
    return db.incident.create({ data: { ...d, userId: u.id } });
  }
  @Post("admin/users/:id/verify") async verify(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    let u = await authenticate(r);
    requireRole(u, "ADMIN");
    const d = parse(
      z.object({
        verification: z.enum(["VERIFIED", "REJECTED"]),
        note: z.string().trim().min(3).max(300),
      }),
      b,
    );
    return db.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: { id, role: { not: "ADMIN" } },
      });
      if (!target) throw new NotFoundException("User not found");
      if (publicDemo && fixedDemo(target))
        throw new ForbiddenException(
          "Shared demo accounts cannot be suspended or reconfigured.",
        );
      await tx.user.update({
        where: { id },
        data: { verification: d.verification, verificationNote: d.note },
      });
      await tx.auditLog.create({
        data: {
          actorId: u.id,
          target: id,
          action: "VERIFICATION_" + d.verification,
        },
      });
      await tx.notification.create({
        data: {
          userId: id,
          text: "Account review: " + d.verification.toLowerCase(),
        },
      });
      return { ok: true };
    });
  }
  @Post("admin/users/:id/suspend") async suspend(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    let u = await authenticate(r);
    requireRole(u, "ADMIN");
    const { suspended } = parse(z.object({ suspended: z.boolean() }), b);
    return db.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: { id, role: { not: "ADMIN" } },
      });
      if (!target) throw new NotFoundException("User not found");
      if (publicDemo && fixedDemo(target))
        throw new ForbiddenException(
          "Shared demo accounts cannot be suspended or reconfigured.",
        );
      await tx.user.update({ where: { id }, data: { suspended } });
      if (suspended) await tx.session.deleteMany({ where: { userId: id } });
      await tx.auditLog.create({
        data: {
          actorId: u.id,
          target: id,
          action: suspended ? "SUSPENDED" : "RESTORED",
        },
      });
      return { ok: true };
    });
  }
  @Post("admin/incidents/:id/resolve") async resolveIncident(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    let u = await authenticate(r);
    requireRole(u, "ADMIN");
    return db.$transaction(async (tx) => {
      const x = await tx.incident.updateMany({
        where: { id, status: "OPEN" },
        data: { status: "REVIEWED" },
      });
      if (!x.count) throw new NotFoundException("Open incident not found.");
      await tx.auditLog.create({
        data: { actorId: u.id, target: id, action: "INCIDENT_REVIEWED" },
      });
      return { ok: true };
    });
  }
}
@Module({ controllers: [ApiController] })
class ApiModule {}
async function main() {
  const app = await NestFactory.create(ApiModule, {
    logger: ["error", "warn", "log"],
    bodyParser: false,
  });
  if (publicDemo)
    app.getHttpAdapter().getInstance().set("trust proxy", "loopback");
  // Only the exact local Expo preview origin gets browser CORS; native clients send no Origin.
  const mobileOrigin = mobileEnabled && process.env.NODE_ENV !== "production" ? process.env.MOBILE_WEB_ORIGIN : undefined;
  if (mobileOrigin) app.enableCors({ origin: mobileOrigin, credentials: false, methods: ["GET","POST","OPTIONS"], allowedHeaders: ["Content-Type","Authorization"] });
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.use(json({ limit: "1mb" }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.headers.authorization !== undefined && (!mobileBearer(req) ||
      (req.headers.origin !== undefined && req.headers.origin !== mobileOrigin))) {
      return res.status(403).json({ message: "Mobile authorization not allowed." });
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const allowed =
        process.env.APP_ORIGIN ||
        process.env.RENDER_EXTERNAL_URL ||
        "http://127.0.0.1:4310";
      const mobileRequest = mobileEnabled &&
        (["/api/mobile/auth/login", "/api/mobile/auth/register", "/api/mobile/auth/google/finish"].includes(req.path) || !!mobileBearer(req)) &&
        req.cookies?.surplus_session === undefined &&
        (req.headers.origin === undefined || req.headers.origin === mobileOrigin);
      if (req.headers.origin !== allowed && !mobileRequest)
        return res.status(403).json({ message: "Request origin not allowed." });
      if (!req.is("application/json"))
        return res.status(415).json({ message: "JSON requests only." });
    }
    return next();
  });
  app.enableShutdownHooks();
  await db.$connect();
  await app.listen(Number(process.env.API_PORT || 4311), "127.0.0.1");
  const timer = setInterval(() => {
    void runOperations().catch(() =>
      console.warn("Local operations reconcile failed; will retry."),
    );
  }, 60000);
  timer.unref();
}
main().catch(() => {
  console.error(
    "Sharing Surplus API startup failed. Check local database and configuration.",
  );
  process.exit(1);
});
