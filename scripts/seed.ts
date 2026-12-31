import { PrismaClient, Role } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
const db = new PrismaClient();
function hash(p: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(p, salt, 64).toString("hex");
}
async function run() {
  if (process.env.DEMO_MODE !== "true") throw Error("Demo mode only");
  const pass = "Demo" + "-local-" + 2026;
  const data: [string, string, Role, string, string][] = [
    [
      "demo-donor",
      "Meadow Kitchen (Demo)",
      "BUSINESS_DONOR",
      "Hyderabad",
      "Madhapur",
    ],
    [
      "demo-individual",
      "Asha (Demo)",
      "INDIVIDUAL_DONOR",
      "Mahabubnagar",
      "Town centre",
    ],
    [
      "demo-ngo",
      "Community Table (Demo)",
      "RECIPIENT",
      "Hyderabad",
      "Kondapur",
    ],
    [
      "demo-ngo-b",
      "Hope Kitchen (Demo)",
      "RECIPIENT",
      "Hyderabad",
      "Gachibowli",
    ],
    ["demo-ngo-c", "Open Hands (Demo)", "RECIPIENT", "Hyderabad", "Hitec City"],
    ["demo-volunteer", "Ravi (Demo)", "VOLUNTEER", "Hyderabad", "Madhapur"],
    [
      "demo-admin",
      "Local Coordinator (Demo)",
      "ADMIN",
      "Hyderabad",
      "City centre",
    ],
  ];
  for (const [login, name, role, city, area] of data) {
    await db.user.upsert({
      where: { email: login + "@example.invalid" },
      update: {},
      create: {
        name,
        email: login + "@example.invalid",
        role,
        city,
        area,
        passwordHash: hash(pass),
        verification: "VERIFIED",
        capacity: 150,
      },
    });
  }
  const a = await db.user.findUniqueOrThrow({
      where: { email: "demo-donor@example.invalid" },
    }),
    now = Date.now();
  if (
    !(await db.donation.count({
      where: {
        donorId: a.id,
        status: "PUBLISHED",
        pickupUntil: { gt: new Date() },
        consumeBy: { gt: new Date() },
      },
    }))
  ) {
    for (const [name, total, category] of [
      ["Vegetable pulao meal boxes", 100, "COOKED"],
      ["Fresh bakery bread", 35, "BAKERY"],
      ["Seasonal fruit baskets", 45, "PRODUCE"],
    ] as const) {
      await db.donation.create({
        data: {
          donorId: a.id,
          name,
          description:
            "Illustrative sample listing only; not real food or pickup.",
          category,
          dietary: "VEGETARIAN",
          total,
          available: total,
          preparedAt: new Date(now - 3600000),
          pickupFrom: new Date(now - 1800000),
          pickupUntil: new Date(now + 10800000),
          consumeBy: new Date(now + 14400000),
          storage: "Packaging and storage declared in demo only",
          temperature: "Demo — not measured",
          packaging: "Covered food-grade containers (demo)",
          allergens: "Wheat, check individual items (demo)",
          location: "Demo location — no real pickup",
          area: "Madhapur",
          city: "Hyderabad",
          declaration: true,
          status: "PUBLISHED",
        },
      });
    }
  }
  console.log("Development-only sample users and listings initialized.");
}
run().finally(() => db.$disconnect());
