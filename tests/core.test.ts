import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { checkTimes, matchScore } from "../apps/api/src/donations";
import { haversine, approximateLocation } from "../apps/api/src/geo";
import { hashPassword } from "../apps/api/src/auth";
import { recurringNext } from "../apps/api/src/operations";
import QRCode from "qrcode";
import sharp from "sharp";
import { decodeHandoffPixels } from "../apps/web/app/handoff-scanner";
const host = "http://127.0.0.1:4311/api/";
const origin = "http://127.0.0.1:4310";
const db = new PrismaClient();
type Session = { cookie: string; id: string };
async function req(
  path: string,
  body?: unknown,
  s?: Session,
  withOrigin = true,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (withOrigin) headers.Origin = origin;
  if (s) headers.Cookie = s.cookie;
  const r = await fetch(host + path, {
    method: body === undefined ? "GET" : "POST",
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get("set-cookie")?.split(";")[0] ?? "",
  };
}
const password = "test" + "-only-" + randomUUID();
const prefix = "qa-" + randomUUID().slice(0, 8);
const users: string[] = [];
async function login(email: string, password: string): Promise<Session> {
  const r = await req("auth/login", { email, password });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return { cookie: r.cookie, id: r.data.id };
}
async function account(role: string, n: string) {
  const email = prefix + "-" + n + "@example.invalid";
  const r = await req("auth/register", {
    role,
    name: "QA " + n,
    email,
    password,
    city: "Hyderabad",
    area: "Demo Test Area",
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  users.push(r.data.id);
  return login(email, password);
}
const demoLogin = "Demo" + "-local-" + 2026;
const makeDonation = (name: string, total = 100) => ({
  name: prefix + " " + name,
  description: "Fictional QA listing.",
  category: "COOKED",
  dietary: "VEGETARIAN",
  total,
  preparedAt: new Date(Date.now() - 3600000).toISOString(),
  pickupFrom: new Date(Date.now() - 600000).toISOString(),
  pickupUntil: new Date(Date.now() + 3600000).toISOString(),
  consumeBy: new Date(Date.now() + 7200000).toISOString(),
  storage: "QA storage",
  temperature: "QA temperature",
  approxLat: 17.4412,
  approxLng: 78.3912,
  packaging: "QA packaging",
  allergens: "QA allergen disclosure",
  location: "Private QA address",
  city: "Hyderabad",
  area: "Test area",
  declaration: true,
  draft: false,
});
test("recurring schedule skips missed occurrences and advances exactly once", () => {
  assert.equal(
    recurringNext(
      new Date("2026-12-01T12:00:00Z"),
      7,
      new Date("2026-12-20T12:00:00Z"),
    ).toISOString(),
    "2026-12-22T12:00:00.000Z",
  );
});
test("QR decoder accepts only real handoff-formatted codes from pixels", async () => {
  for (const [value, expected] of [
    ["A1B2C3D4E5F6", "A1B2C3D4E5F6"],
    ["https://example.invalid", null],
  ] as const) {
    const png = await QRCode.toBuffer(value, { width: 200, margin: 3 });
    const { data, info } = await sharp(png)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    assert.equal(
      decodeHandoffPixels(new Uint8ClampedArray(data), info.width, info.height),
      expected,
    );
  }
});
test("time validation blocks invalid food and score never passes ineligible candidates", () => {
  assert.throws(() =>
    checkTimes({
      preparedAt: new Date(Date.now() - 10000),
      pickupFrom: new Date(Date.now() - 1000),
      pickupUntil: new Date(Date.now() - 1),
      consumeBy: new Date(Date.now() + 10000),
    }),
  );
  assert.equal(
    matchScore({
      city: "Hyderabad",
      dietary: "ANY",
      quantity: 100,
      remaining: 100,
      capacity: 100,
      minutesLeft: 0,
      verified: true,
    }),
    0,
  );
  assert.equal(
    matchScore({
      city: "Hyderabad",
      dietary: "ANY",
      quantity: 100,
      remaining: 100,
      capacity: 100,
      minutesLeft: 120,
      verified: true,
    }),
    100,
  );
  assert.notEqual(
    hashPassword("sample-not-real"),
    hashPassword("sample-not-real"),
  );
});
test("coarse geolocation and radius distance", () => {
  assert.deepEqual(approximateLocation(17.44123, 78.38942), {
    approxLat: 17.44,
    approxLng: 78.39,
  });
  assert.equal(
    haversine(
      { approxLat: 17, approxLng: 78 },
      { approxLat: 17, approxLng: 78 },
    ),
    0,
  );
  assert.equal(
    haversine(
      { approxLat: null, approxLng: null },
      { approxLat: 17, approxLng: 78 },
    ),
    null,
  );
  assert.throws(() => approximateLocation(17, null));
});
test("live PostgreSQL lifecycle, concurrent split reservations, isolation and audit", async (t) => {
  let donor: Session,
    a: Session,
    b: Session,
    c: Session,
    volunteer: Session,
    admin: Session;
  let donationId = "",
    fullId = "",
    expiredId = "",
    allocationId = "";
  try {
    await t.test(
      "health, register, sign in, CSRF and denial of admin registration",
      async () => {
        assert.equal((await req("health")).status, 200);
        assert.equal(
          (await req("auth/register", { role: "ADMIN" }, undefined)).status,
          400,
        );
        assert.equal(
          (await req("auth/logout", {}, undefined, false)).status,
          403,
        );
        donor = await account("INDIVIDUAL_DONOR", "donor");
        a = await account("RECIPIENT", "recipient-a");
        b = await account("RECIPIENT", "recipient-b");
        c = await account("RECIPIENT", "recipient-c");
        volunteer = await account("VOLUNTEER", "volunteer");
        admin = await login("demo-admin@example.invalid", demoLogin);
        assert.equal(
          (await req("me", undefined, donor)).data.role,
          "INDIVIDUAL_DONOR",
        );
      },
    );
    await t.test(
      "coordinator reviews recipients and volunteer; non-admin cannot verify",
      async () => {
        assert.equal(
          (
            await req(
              "admin/users/" + a.id + "/verify",
              { verification: "VERIFIED", note: "QA" },
              donor,
            )
          ).status,
          403,
        );
        for (const x of [a, b, c, volunteer])
          assert.equal(
            (
              await req(
                "admin/users/" + x.id + "/verify",
                {
                  verification: "VERIFIED",
                  note: "Fictional integration test approval",
                },
                admin,
              )
            ).status,
            201,
          );
      },
    );
    await t.test(
      "donor publishes and public view hides private pickup details",
      async () => {
        const r = await req("donations", makeDonation("split"), donor);
        assert.equal(r.status, 201, JSON.stringify(r.data));
        donationId = r.data.id;
        const list = await req("donations");
        const d = list.data.find(
          (x: { id: string; status?: string }) => x.id === donationId,
        );
        assert.ok(d);
        assert.equal(d.location, undefined);
        assert.equal(d.approxLat, undefined);
        assert.equal(d.available, 100);
        assert.equal(
          (
            await req(
              "profile",
              {
                name: "QA recipient-a",
                area: "Demo Test Area",
                capacity: 100,
                dietary: "ANY",
                available: true,
                approxLat: 17.44,
                approxLng: 78.39,
                serviceRadiusKm: 5,
              },
              a,
            )
          ).status,
          201,
        );
        const match = (await req("matches", undefined, a)).data.find(
          (x: { id: string; status?: string }) => x.id === donationId,
        );
        assert.equal(match.distanceKm, 0);
        assert.equal(match.approxLat, undefined);
        assert.equal(
          (await req("donations", makeDonation("not-allowed"), a)).status,
          403,
        );
      },
    );
    await t.test(
      "100 portions split 40/35/25; idempotent repeat and no over-allocation",
      async () => {
        const key = randomUUID();
        const body = {
          quantity: 40,
          dropoffAddress: "Private QA delivery address",
          requestKey: key,
        };
        const r = await req("donations/" + donationId + "/reserve", body, a);
        assert.equal(r.status, 201, JSON.stringify(r.data));
        allocationId = r.data.id;
        assert.equal(
          (await req("donations/" + donationId + "/reserve", body, a)).data.id,
          allocationId,
        );
        assert.equal(
          (
            await req(
              "donations/" + donationId + "/reserve",
              {
                quantity: 35,
                dropoffAddress: "Private QA delivery address",
                requestKey: randomUUID(),
              },
              b,
            )
          ).status,
          201,
        );
        assert.equal(
          (
            await req(
              "donations/" + donationId + "/reserve",
              {
                quantity: 25,
                dropoffAddress: "Private QA delivery address",
                requestKey: randomUUID(),
              },
              c,
            )
          ).status,
          201,
        );
        assert.equal(
          (
            await req(
              "donations/" + donationId + "/reserve",
              {
                quantity: 1,
                dropoffAddress: "Private QA delivery address",
                requestKey: randomUUID(),
              },
              a,
            )
          ).status,
          409,
        );
        assert.equal(
          (await db.donation.findUniqueOrThrow({ where: { id: donationId } }))
            .available,
          0,
        );
      },
    );
    await t.test(
      "Private allocation messaging, authorization and draft duplication",
      async () => {
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/message",
              { text: "Fictional collection coordination" },
              a,
            )
          ).status,
          201,
        );
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/messages",
              undefined,
              donor,
            )
          ).data.length,
          1,
        );
        assert.equal(
          (await req("allocations/" + allocationId + "/messages", undefined, b))
            .status,
          403,
        );
        assert.equal(
          (
            await req(
              "donations/" + donationId + "/edit",
              makeDonation("changed"),
              donor,
            )
          ).status,
          409,
        );
        const dup = await req(
          "donations/" + donationId + "/duplicate",
          {},
          donor,
        );
        assert.equal(dup.status, 201, JSON.stringify(dup.data));
        assert.equal(dup.data.status, "DRAFT");
        assert.equal(dup.data.declaration, false);
        assert.equal(
          (await req("donations/" + dup.data.id + "/publish", {}, donor))
            .status,
          409,
        );
        assert.equal(
          (
            await req(
              "donations/" + dup.data.id + "/edit",
              makeDonation("edited-draft", 30),
              donor,
            )
          ).status,
          201,
        );
      },
    );
    await t.test(
      "volunteer accepts, donor confirms pickup, volunteer transits and arrives, recipient completes",
      async () => {
        assert.equal(
          (await req("allocations/" + allocationId + "/assign", {}, volunteer))
            .status,
          201,
        );
        const donorDash = await req("dashboard", undefined, donor);
        const owned = donorDash.data.allocations.find(
          (x: { id: string }) => x.id === allocationId,
        );
        assert.equal(owned.dropoffAddress, undefined);
        const privateDash = await req("dashboard", undefined, volunteer);
        assert.equal(
          privateDash.data.allocations.find(
            (x: { id: string }) => x.id === allocationId,
          ).dropoffAddress,
          "Private QA delivery address",
        );
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/dropoff-address",
              { dropoffAddress: "Unauthorized QA address" },
              b,
            )
          ).status,
          404,
        );
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/dropoff-address",
              { dropoffAddress: "Updated private QA delivery address" },
              a,
            )
          ).status,
          201,
        );
        assert.equal(
          (await req("allocations/" + allocationId + "/collect", {}, b)).status,
          403,
        );
        assert.equal(
          (await req("allocations/" + allocationId + "/collect", {}, donor))
            .status,
          409,
        );
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/custody-code",
              { kind: "PICKUP" },
              donor,
            )
          ).status,
          403,
        );
        const pickup = await req(
          "allocations/" + allocationId + "/custody-code",
          { kind: "PICKUP" },
          volunteer,
        );
        assert.equal(pickup.status, 201);
        assert.match(pickup.data.code, /^[A-F0-9]{12}$/);
        assert.match(pickup.data.qr, /^data:image\/png;base64,/);
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/collect",
              { code: "000000000000" },
              donor,
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/collect",
              { code: pickup.data.code },
              donor,
            )
          ).status,
          201,
        );
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/collect",
              { code: pickup.data.code },
              donor,
            )
          ).status,
          409,
        );
        assert.equal(
          (await req("allocations/" + allocationId + "/transit", {}, volunteer))
            .status,
          201,
        );
        assert.equal(
          (await req("allocations/" + allocationId + "/arrive", {}, volunteer))
            .status,
          201,
        );
        const dropoff = await req(
          "allocations/" + allocationId + "/custody-code",
          { kind: "DROPOFF" },
          volunteer,
        );
        assert.equal(dropoff.status, 201);
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/confirm",
              { code: pickup.data.code },
              a,
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await req(
              "allocations/" + allocationId + "/confirm",
              { code: dropoff.data.code },
              a,
            )
          ).status,
          201,
        );
        assert.equal(
          (await req("allocations/" + allocationId + "/confirm", {}, a)).status,
          409,
        );
        assert.equal(
          (await req("dashboard", undefined, b)).data.allocations.some(
            (x: { id: string; status?: string }) => x.id === allocationId,
          ),
          false,
        );
        assert.equal(
          (await req("dashboard", undefined, donor)).data.allocations.find(
            (x: { id: string; status?: string }) => x.id === allocationId,
          ).status,
          "COMPLETED",
        );
      },
    );
    await t.test(
      "Confirmed acknowledgement and admin CSV privacy",
      async () => {
        const receipt = await fetch(
          host + "allocations/" + allocationId + "/receipt.csv",
          { headers: { Cookie: a.cookie } },
        );
        assert.equal(receipt.status, 200);
        assert.match(await receipt.text(), /DEMONSTRATION ACKNOWLEDGEMENT/);
        const outsider = await fetch(
          host + "allocations/" + allocationId + "/receipt.csv",
          { headers: { Cookie: b.cookie } },
        );
        assert.equal(outsider.status, 403);
        assert.equal(
          (
            await fetch(host + "admin/report.csv", {
              headers: { Cookie: donor.cookie },
            })
          ).status,
          403,
        );
        assert.match(
          await (
            await fetch(host + "admin/report.csv", {
              headers: { Cookie: admin.cookie },
            })
          ).text(),
          /Allocation ID,Servings/,
        );
      },
    );
    await t.test(
      "transactional food group, per-item expiry and verified distribution ledger",
      async () => {
        const items = [
          { ...makeDonation("group-expiring", 10), batch: "A-TEST" },
          { ...makeDonation("group-fresh", 20), batch: "B-TEST" },
        ];
        const bad = await req(
          "donations/group",
          {
            items: [items[0], { ...items[1], consumeBy: items[1].pickupFrom }],
          },
          donor,
        );
        assert.equal(bad.status, 400);
        assert.equal(
          await db.donation.count({
            where: { name: { in: items.map((x) => x.name) } },
          }),
          0,
        );
        const g = await req("donations/group", { items }, donor);
        assert.equal(g.status, 201);
        const group = await db.donation.findMany({
          where: { groupId: g.data.groupId },
          orderBy: { name: "asc" },
        });
        assert.equal(group.length, 2);
        assert.equal(group[0].total, 10);
        assert.equal(group[1].total, 20);
        const expired = await req(
          "donations/" + group[0].id + "/reserve",
          {
            quantity: 5,
            dropoffAddress: "Private QA delivery address",
            requestKey: randomUUID(),
          },
          a,
        );
        const fresh = await req(
          "donations/" + group[1].id + "/reserve",
          {
            quantity: 7,
            dropoffAddress: "Private QA delivery address",
            requestKey: randomUUID(),
          },
          a,
        );
        assert.equal(expired.status, 201);
        assert.equal(fresh.status, 201);
        await db.donation.update({
          where: { id: group[0].id },
          data: {
            pickupUntil: new Date(Date.now() - 1000),
            consumeBy: new Date(Date.now() - 500),
          },
        });
        assert.equal(
          (
            await req(
              "allocations/" + expired.data.id + "/assign",
              {},
              volunteer,
            )
          ).status,
          409,
        );
        assert.equal(
          (await req("allocations/" + expired.data.id + "/cancel", {}, a))
            .status,
          201,
        );
        const route = "allocations/" + fresh.data.id + "/";
        assert.equal((await req(route + "assign", {}, volunteer)).status, 201);
        let c = await req(
          route + "custody-code",
          { kind: "PICKUP" },
          volunteer,
        );
        assert.equal(c.status, 201);
        await db.custodyChallenge.update({
          where: {
            allocationId_kind: { allocationId: fresh.data.id, kind: "PICKUP" },
          },
          data: { expiresAt: new Date(Date.now() - 1) },
        });
        assert.equal(
          (await req(route + "collect", { code: c.data.code }, donor)).status,
          409,
        );
        c = await req(route + "custody-code", { kind: "PICKUP" }, volunteer);
        assert.equal(c.status, 201);
        const attempts = await Promise.all([
          req(route + "collect", { code: c.data.code }, donor),
          req(route + "collect", { code: c.data.code }, donor),
        ]);
        assert.equal(attempts.filter((x) => x.status === 201).length, 1);
        assert.equal(attempts.filter((x) => x.status === 409).length, 1);
        assert.equal((await req(route + "transit", {}, volunteer)).status, 201);
        assert.equal((await req(route + "arrive", {}, volunteer)).status, 201);
        const d = await req(
          route + "custody-code",
          { kind: "DROPOFF" },
          volunteer,
        );
        assert.equal(d.status, 201);
        const impactBefore = (await req("impact")).data.meals;
        assert.equal(
          (await req(route + "confirm", { code: d.data.code, received: 8 }, a))
            .status,
          400,
        );
        assert.equal(
          (await req(route + "confirm", { code: d.data.code, received: 6 }, a))
            .status,
          201,
        );
        assert.equal((await req("impact")).data.meals - impactBefore, 6);
        assert.equal(
          (
            await db.allocation.findUniqueOrThrow({
              where: { id: fresh.data.id },
            })
          ).confirmedQuantity,
          6,
        );
        assert.match(
          await (
            await fetch(host + route + "receipt.csv", {
              headers: { Cookie: a.cookie },
            })
          ).text(),
          /,"6",/,
        );
        const csv = await (
          await fetch(host + "admin/report.csv", {
            headers: { Cookie: admin.cookie },
          })
        ).text();
        const rows = csv.split("\r\n");
        assert.match(
          rows.find((row) => row.includes(expired.data.id)) ?? "",
          /"CANCELLED".*?"A-TEST".*?"0",""$/,
        );
        assert.match(
          rows.find((row) => row.includes(fresh.data.id)) ?? "",
          /"COMPLETED".*?"B-TEST".*?"6","[^"]+"$/,
        );
        assert.equal(
          (await db.donation.findUniqueOrThrow({ where: { id: group[1].id } }))
            .available,
          13,
        );
      },
    );
    await t.test(
      "recurring schedules make only one new unreviewed draft and can pause",
      async () => {
        const source = await req(
          "donations",
          makeDonation("recurring template", 10),
          donor,
        );
        assert.equal(source.status, 201);
        const path = "donations/" + source.data.id + "/recurring";
        assert.equal(
          (
            await req(
              path,
              {
                cadence: "DAILY",
                nextAt: new Date(Date.now() - 1000).toISOString(),
              },
              donor,
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await req(
              path,
              {
                cadence: "WEEKLY",
                nextAt: new Date(Date.now() + 86400000).toISOString(),
              },
              a,
            )
          ).status,
          403,
        );
        const schedule = await req(
          path,
          {
            cadence: "DAILY",
            nextAt: new Date(Date.now() + 86400000).toISOString(),
          },
          donor,
        );
        assert.equal(schedule.status, 201);
        await db.recurringSchedule.update({
          where: { id: schedule.data.id },
          data: { nextAt: new Date(Date.now() - 1000) },
        });
        await Promise.all([
          req("admin/reconcile", {}, admin),
          req("admin/reconcile", {}, admin),
        ]);
        const row = await db.recurringSchedule.findUniqueOrThrow({
          where: { id: schedule.data.id },
        });
        assert.ok(row.lastDraftId);
        const d = await db.donation.findUniqueOrThrow({
          where: { id: row.lastDraftId! },
        });
        assert.equal(d.status, "DRAFT");
        assert.equal(d.declaration, false);
        assert.equal(d.available, 10);
        assert.equal(d.photoKey, null);
        assert.equal(d.temperature, "Not yet declared");
        assert.equal(
          (await req("donations/" + d.id + "/publish", {}, donor)).status,
          409,
        );
        await req("admin/reconcile", {}, admin);
        assert.equal(
          await db.donation.count({
            where: { name: d.name, donorId: donor.id },
          }),
          2,
        );
        assert.equal(
          (await req("recurring/" + row.id + "/pause", {}, a)).status,
          403,
        );
        assert.equal(
          (await req("recurring/" + row.id + "/pause", {}, donor)).status,
          201,
        );
        assert.equal(
          (
            await db.recurringSchedule.findUniqueOrThrow({
              where: { id: row.id },
            })
          ).active,
          false,
        );
      },
    );
    await t.test(
      "volunteer failure requeues eligible food; expiry closes reservation; after custody dispute never redistributes",
      async () => {
        const r = await req("donations", makeDonation("failure", 12), donor);
        assert.equal(r.status, 201);
        const reserve = await req(
          "donations/" + r.data.id + "/reserve",
          {
            quantity: 3,
            requestKey: randomUUID(),
            dropoffAddress: "Fictional QA destination",
          },
          a,
        );
        assert.equal(reserve.status, 201);
        const path = "allocations/" + reserve.data.id + "/";
        assert.equal((await req(path + "assign", {}, volunteer)).status, 201);
        const code = await req(
          path + "custody-code",
          { kind: "PICKUP" },
          volunteer,
        );
        assert.equal(code.status, 201);
        assert.equal(
          (
            await req(
              path + "fail-handoff",
              { reason: "UNABLE_TO_COLLECT" },
              volunteer,
            )
          ).status,
          201,
        );
        assert.equal(
          (
            await db.allocation.findUniqueOrThrow({
              where: { id: reserve.data.id },
            })
          ).status,
          "RESERVED",
        );
        assert.equal(
          (
            await db.delivery.findUniqueOrThrow({
              where: { allocationId: reserve.data.id },
            })
          ).volunteerId,
          null,
        );
        assert.equal(
          (await db.donation.findUniqueOrThrow({ where: { id: r.data.id } }))
            .available,
          9,
        );
        assert.equal((await req(path + "assign", {}, volunteer)).status, 201);
        await db.donation.update({
          where: { id: r.data.id },
          data: {
            pickupUntil: new Date(Date.now() - 1000),
            consumeBy: new Date(Date.now() - 500),
          },
        });
        await req("admin/reconcile", {}, admin);
        assert.equal(
          (
            await db.allocation.findUniqueOrThrow({
              where: { id: reserve.data.id },
            })
          ).status,
          "CANCELLED",
        );
        assert.equal(
          (await db.donation.findUniqueOrThrow({ where: { id: r.data.id } }))
            .available,
          12,
        );
        assert.equal(
          (await req(path + "collect", { code: code.data.code }, donor)).status,
          409,
        );
        const second = await req(
          "donations",
          makeDonation("post pickup failure", 15),
          donor,
        );
        const rs = await req(
          "donations/" + second.data.id + "/reserve",
          {
            quantity: 4,
            requestKey: randomUUID(),
            dropoffAddress: "Fictional QA destination",
          },
          a,
        );
        const p2 = "allocations/" + rs.data.id + "/";
        assert.equal((await req(p2 + "assign", {}, volunteer)).status, 201);
        const c = await req(p2 + "custody-code", { kind: "PICKUP" }, volunteer);
        assert.equal(
          (await req(p2 + "collect", { code: c.data.code }, donor)).status,
          201,
        );
        assert.equal((await req(p2 + "transit", {}, volunteer)).status, 201);
        assert.equal(
          (
            await req(
              p2 + "fail-handoff",
              { reason: "UNABLE_TO_DELIVER" },
              volunteer,
            )
          ).status,
          201,
        );
        assert.equal(
          (await db.allocation.findUniqueOrThrow({ where: { id: rs.data.id } }))
            .status,
          "DISPUTED",
        );
        assert.equal(
          (
            await db.donation.findUniqueOrThrow({
              where: { id: second.data.id },
            })
          ).available,
          11,
        );
        assert.equal((await req(p2 + "arrive", {}, volunteer)).status, 409);
        assert.equal(
          (
            await fetch(host + "allocations/" + rs.data.id + "/receipt.csv", {
              headers: { Cookie: a.cookie },
            })
          ).status,
          409,
        );
        assert.equal(
          (
            await req(
              p2 + "fail-handoff",
              { reason: "UNABLE_TO_DELIVER" },
              volunteer,
            )
          ).status,
          409,
        );
      },
    );
    await t.test(
      "simultaneous competing reservations and eligible cancellation release",
      async () => {
        const r = await req("donations", makeDonation("race"), donor);
        assert.equal(r.status, 201);
        fullId = r.data.id;
        const inputs = await Promise.all([
          req(
            "donations/" + fullId + "/reserve",
            {
              quantity: 70,
              dropoffAddress: "Private QA delivery address",
              requestKey: randomUUID(),
            },
            a,
          ),
          req(
            "donations/" + fullId + "/reserve",
            {
              quantity: 40,
              dropoffAddress: "Private QA delivery address",
              requestKey: randomUUID(),
            },
            b,
          ),
        ]);
        assert.equal(inputs.filter((x) => x.status === 201).length, 1);
        assert.equal(inputs.filter((x) => x.status === 409).length, 1);
        const winner = inputs[0].status === 201 ? 0 : 1;
        const win = inputs[winner].data;
        assert.equal(
          (
            await req(
              "allocations/" + win.id + "/cancel",
              {},
              winner === 0 ? a : b,
            )
          ).status,
          201,
        );
        assert.equal(
          (await db.donation.findUniqueOrThrow({ where: { id: fullId } }))
            .available,
          100,
        );
      },
    );
    await t.test(
      "expired reservation rejected and no public availability",
      async () => {
        const r = await req("donations", makeDonation("expired"), donor);
        assert.equal(r.status, 201);
        expiredId = r.data.id;
        await db.donation.update({
          where: { id: expiredId },
          data: {
            pickupUntil: new Date(Date.now() - 1000),
            consumeBy: new Date(Date.now() - 500),
          },
        });
        assert.equal(
          (
            await req(
              "donations/" + expiredId + "/reserve",
              {
                quantity: 1,
                dropoffAddress: "Private QA delivery address",
                requestKey: randomUUID(),
              },
              a,
            )
          ).status,
          409,
        );
        assert.equal(
          (await req("donations")).data.some(
            (d: { id: string; status?: string }) => d.id === expiredId,
          ),
          false,
        );
      },
    );
    await t.test(
      "incident visible to coordinator, resolved and audit recorded",
      async () => {
        const r = await req(
          "incidents",
          {
            description: "Fictional test issue for safety review",
            allocationId,
          },
          a,
        );
        assert.equal(r.status, 201);
        assert.ok(
          (await req("dashboard", undefined, admin)).data.incidents.some(
            (x: { id: string; status?: string }) => x.id === r.data.id,
          ),
        );
        assert.equal(
          (await req("admin/incidents/" + r.data.id + "/resolve", {}, admin))
            .status,
          201,
        );
        assert.equal(
          (await db.incident.findUniqueOrThrow({ where: { id: r.data.id } }))
            .status,
          "REVIEWED",
        );
      },
    );
    await t.test(
      "sign out invalidates server session; re-login preserves history",
      async () => {
        assert.equal((await req("auth/logout", {}, a)).status, 201);
        assert.equal((await req("me", undefined, a)).status, 401);
        const relog = await login(
          prefix + "-recipient-a@example.invalid",
          password,
        );
        assert.equal(
          (await req("dashboard", undefined, relog)).data.allocations.some(
            (x: { id: string; status?: string }) =>
              x.id === allocationId && x.status === "COMPLETED",
          ),
          true,
        );
      },
    );
    await t.test(
      "Session revocation, password change and reversible deactivation",
      async () => {
        const login2 = await login(
          prefix + "-recipient-a@example.invalid",
          password,
        );
        const sessionCount = await req("auth/sessions", undefined, login2);
        assert.ok(sessionCount.data.active >= 1);
        assert.equal(
          (await req("auth/sessions/revoke", {}, login2)).status,
          201,
        );
        const newPassword = "changed" + "-local-" + randomUUID();
        assert.equal(
          (
            await req(
              "auth/password",
              { current: password, next: newPassword },
              login2,
            )
          ).status,
          201,
        );
        assert.equal((await req("me", undefined, login2)).status, 401);
        const updated = await login(
          prefix + "-recipient-a@example.invalid",
          newPassword,
        );
        assert.equal(
          (await req("auth/deactivate", { password: newPassword }, updated))
            .status,
          201,
        );
        assert.equal((await req("me", undefined, updated)).status, 401);
        assert.equal(
          (
            await req(
              "admin/users/" + a.id + "/suspend",
              { suspended: false },
              admin,
            )
          ).status,
          201,
        );
        assert.equal(
          (await login(prefix + "-recipient-a@example.invalid", newPassword))
            .id,
          a.id,
        );
      },
    );
  } finally {
    if (users.length) {
      const ds = await db.donation.findMany({
        where: { donorId: { in: users } },
        select: { id: true },
      });
      const as = await db.allocation.findMany({
        where: { donationId: { in: ds.map((x) => x.id) } },
        select: { id: true },
      });
      const allIds = as.map((x) => x.id);
      const incidentRows = await db.incident.findMany({
        where: { userId: { in: users } },
        select: { id: true },
      });
      await db.$transaction([
        db.trackingEvent.deleteMany({
          where: { allocationId: { in: allIds } },
        }),
        db.delivery.deleteMany({ where: { allocationId: { in: allIds } } }),
        db.allocation.deleteMany({ where: { id: { in: allIds } } }),
        db.donation.deleteMany({ where: { donorId: { in: users } } }),
        db.incident.deleteMany({ where: { userId: { in: users } } }),
        db.auditLog.deleteMany({
          where: {
            target: { in: [...users, ...incidentRows.map((x) => x.id)] },
          },
        }),
        db.user.deleteMany({ where: { id: { in: users } } }),
      ]);
    }
    await db.$disconnect();
  }
});
