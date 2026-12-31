import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
const db = new PrismaClient();
const base = "http://127.0.0.1:4310";
function futureLocal(hours: number) {
  const d = new Date(Date.now() + hours * 3600000);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
async function signIn(page: Page, role: string) {
  await page.goto(base + "/login");
  await page.getByRole("button", { name: role, exact: true }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Welcome/ })).toBeVisible({
    timeout: 30000,
  });
}
test("homepage, navigation, responsive and dark theme", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A little surplus. A lot of good." }),
  ).toBeVisible();
  await expect(
    page.getByText("Available servings", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Toggle theme" }).click();
  for (const path of [
    "/about",
    "/mission",
    "/how-it-works",
    "/discover",
    "/impact",
    "/donate",
    "/request",
    "/volunteer",
    "/partner",
    "/safety",
    "/resources",
    "/contact",
    "/help",
    "/privacy",
    "/terms",
    "/login",
    "/register",
  ]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    expect(await page.locator("main h1").innerText()).not.toContain(
      "Page not found",
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A little surplus. A lot of good." }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(
    page.getByRole("link", { name: "How it works", exact: true }).first(),
  ).toBeVisible();
});
test("donor → recipient → volunteer → verified completion using browser", async ({
  browser,
}) => {
  const prefix = "Browser QA " + randomUUID().slice(0, 8);
  const donorCtx = await browser.newContext({
      geolocation: { latitude: 17.4412, longitude: 78.3912 },
      permissions: ["geolocation"],
    }),
    recCtx = await browser.newContext(),
    volCtx = await browser.newContext();
  const donor = await donorCtx.newPage(),
    rec = await recCtx.newPage(),
    vol = await volCtx.newPage();
  try {
    await signIn(donor, "Donor");
    await donor
      .getByRole("button", { name: "New donation", exact: true })
      .click();
    await donor.getByLabel("Food name", { exact: true }).fill(prefix);
    await donor
      .getByLabel("Description", { exact: true })
      .fill("Fictional browser test listing");
    await donor.getByLabel("Estimated servings").fill("5");
    await donor.getByLabel("Food condition").selectOption("fresh");
    await donor.getByLabel("Available until").fill(futureLocal(3));
    await donor
      .getByLabel("Private pickup address")
      .fill("Fictional QA pickup location");
    await donor.getByRole("button", { name: "Use my location" }).click();
    await expect(donor.getByLabel("Approximate latitude")).toHaveValue("17.44");
    await donor
      .getByLabel("Food photograph")
      .setInputFiles("apps/web/public/hero.jpg");
    await expect(donor.getByAltText("Food photo preview")).toBeVisible();
    await donor.getByRole("checkbox", { name: /I declare/ }).check();
    await donor.getByRole("button", { name: "Publish donation" }).click();
    await expect(donor.getByRole("heading", { name: prefix })).toBeVisible({
      timeout: 30000,
    });
    await expect(donor.getByAltText("Food photo: " + prefix)).toBeVisible();
    await rec.goto(base + "/discover");
    await rec.getByPlaceholder("Search food...").fill(prefix);
    const publicCard = rec
      .locator(".donation-card")
      .filter({ hasText: prefix });
    await expect(publicCard).toBeVisible();
    await publicCard.getByRole("link", { name: "Reserve food" }).click();
    await rec.getByRole("button", { name: "Recipient A", exact: true }).click();
    await rec.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      rec.getByRole("heading", {
        name: "Discover eligible food",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    await expect(
      rec.getByText("Selected from discovery.", { exact: false }),
    ).toBeVisible();
    const card = rec.locator(".donation-card").filter({ hasText: prefix });
    await expect(card).toBeVisible();
    await expect(card).toContainText("5 of 5 servings available");
    await card.getByRole("spinbutton").fill("4");
    await rec
      .getByLabel("Delivery address", { exact: true })
      .fill("Fictional QA delivery address");
    await card.getByRole("button", { name: "Reserve" }).click();
    await expect(
      rec.getByText("Saved successfully. Reservation confirmed.", {
        exact: false,
      }),
    ).toContainText("Saved");
    await expect(
      rec.getByRole("heading", {
        name: "Delivery tracking",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    await expect(rec.getByRole("heading", { name: prefix })).toBeVisible();
    await rec
      .locator(".tracking-card")
      .filter({ hasText: prefix })
      .getByText("Private allocation messages", { exact: true })
      .click();
    await rec
      .getByRole("textbox", { name: "Allocation message" })
      .fill("Fictional pickup coordination");
    await rec.getByRole("button", { name: "Send", exact: true }).click();
    await expect(
      rec.getByText("Fictional pickup coordination", { exact: true }),
    ).toBeVisible();
    await signIn(vol, "Volunteer");
    await vol.getByRole("button", { name: "Available pickups" }).click();
    const job = vol.locator(".donation-card").filter({ hasText: prefix });
    await expect(job).toBeVisible();
    await job.getByRole("button", { name: "Accept pickup" }).click();
    await expect(
      vol.getByText("Saved successfully. Pickup assigned.", { exact: false }),
    ).toContainText("Saved");
    await expect(
      vol.getByRole("heading", {
        name: "Delivery tracking",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    const vtrack = vol.locator(".tracking-card").filter({ hasText: prefix });
    const directions = vtrack.getByRole("link", {
      name: "Get pickup directions",
    });
    await expect(directions).toBeVisible();
    const destination = new URL((await directions.getAttribute("href"))!);
    expect(destination.hostname).toBe("www.google.com");
    expect(destination.searchParams.get("destination")).toContain(
      "Fictional QA pickup location",
    );
    await expect(directions).toHaveAttribute("target", "_blank");
    await vtrack.getByRole("button", { name: "Generate handoff code" }).click();
    await expect(vtrack.getByTestId("handoff-code")).toBeVisible();
    const pickupCode = await vtrack.getByTestId("handoff-code").innerText();
    await donor.getByRole("button", { name: "Delivery tracking" }).click();
    await donor.getByRole("button", { name: "Refresh dashboard" }).click();
    const track = donor.locator(".tracking-card").filter({ hasText: prefix });
    await expect(track).toBeVisible();
    const qrSource = await vtrack
      .getByAltText("QR containing the handoff code")
      .getAttribute("src");
    expect(qrSource).toMatch(/^data:image\/png;base64,/);
    await track.getByLabel("Select QR image").setInputFiles({
      name: "synthetic-pickup.png",
      mimeType: "image/png",
      buffer: Buffer.from(qrSource!.split(",")[1], "base64"),
    });
    await expect(
      track.getByRole("textbox", { name: "One-time handoff code" }),
    ).toHaveValue(pickupCode);
    await track.getByRole("button", { name: "Confirm collection" }).click();
    await expect(track.locator(".tag")).toHaveText("Collected");
    await vol.getByRole("button", { name: "Refresh dashboard" }).click();
    const dropoffLink = vtrack.getByRole("link", {
      name: "Get delivery directions",
    });
    await expect(dropoffLink).toBeVisible();
    expect(
      new URL((await dropoffLink.getAttribute("href"))!).searchParams.get(
        "destination",
      ),
    ).toContain("Fictional QA delivery address");
    await vtrack.getByRole("button", { name: "Start transit" }).click();
    await vtrack.getByRole("button", { name: "Mark arrived" }).click();
    await expect(vtrack.locator(".tag")).toHaveText("Delivered");
    await vtrack.getByRole("button", { name: "Generate handoff code" }).click();
    await expect(vtrack.getByTestId("handoff-code")).toBeVisible();
    const deliveryCode = await vtrack.getByTestId("handoff-code").innerText();
    await rec.getByRole("button", { name: "Refresh dashboard" }).click();
    const rtrack = rec.locator(".tracking-card").filter({ hasText: prefix });
    await rtrack
      .getByRole("textbox", { name: "One-time handoff code" })
      .fill(deliveryCode);
    await rtrack.getByLabel("Servings actually received").fill("3");
    await rtrack.getByRole("button", { name: "Confirm delivery" }).click();
    await expect(rtrack.locator(".tag")).toHaveText("Completed");
    await donor.getByRole("button", { name: "Refresh dashboard" }).click();
    await vol.getByRole("button", { name: "Refresh dashboard" }).click();
    await expect(track.locator(".tag")).toHaveText("Completed");
    await expect(vtrack.locator(".tag")).toHaveText("Completed");
    for (const x of [track, vtrack, rtrack])
      await expect(
        x.getByText("Received 3 of 4 reserved servings.", { exact: true }),
      ).toBeVisible();
    await expect(
      track.getByText("Fictional QA delivery address", { exact: false }),
    ).toHaveCount(0);
    await rec.reload();
    await expect(
      rec.getByRole("heading", {
        name: "Delivery tracking",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    await rec.getByRole("button", { name: "Delivery tracking" }).click();
    await expect(
      rec.locator(".tracking-card").filter({ hasText: prefix }).locator(".tag"),
    ).toHaveText("Completed");
    await rec.setViewportSize({ width: 390, height: 844 });
    expect(
      await rec.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  } finally {
    await Promise.all([donorCtx.close(), recCtx.close(), volCtx.close()]);
    const d = await db.donation.findFirst({ where: { name: prefix } });
    if (d) {
      const as = await db.allocation.findMany({
        where: { donationId: d.id },
        select: { id: true },
      });
      const ids = as.map((x) => x.id);
      await db.$transaction([
        db.incident.deleteMany({
          where: { allocationId: { in: as.map((x) => x.id) } },
        }),
        db.trackingEvent.deleteMany({ where: { allocationId: { in: ids } } }),
        db.delivery.deleteMany({ where: { allocationId: { in: ids } } }),
        db.allocation.deleteMany({ where: { id: { in: ids } } }),
        db.notification.deleteMany({ where: { text: { contains: prefix } } }),
        db.donation.delete({ where: { id: d.id } }),
      ]);
    }
    await db.$disconnect();
  }
});

test("registration, coordinator verification, request and incident review through UI", async ({
  browser,
}) => {
  const token = randomUUID().slice(0, 8),
    name = "Browser NGO " + token,
    email = "browser-ngo-" + token + "@example.invalid",
    pw = "Local" + "-only-" + token;
  const rc = await browser.newContext(),
    ac = await browser.newContext();
  const recipient = await rc.newPage(),
    admin = await ac.newPage();
  try {
    await recipient.goto(base + "/register/RECIPIENT");
    await recipient.getByLabel("Full name or organization").fill(name);
    await recipient.getByLabel("Local area").fill("Demo area");
    await recipient.getByLabel("Email", { exact: true }).fill(email);
    await recipient.getByLabel("Password", { exact: true }).fill(pw);
    await recipient
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    await expect(
      recipient.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    await recipient.getByLabel("Email", { exact: true }).fill(email);
    await recipient.getByLabel("Password", { exact: true }).fill(pw);
    await recipient
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await expect(
      recipient.getByRole("heading", { name: /Welcome/ }),
    ).toBeVisible();
    await expect(recipient.locator(".workspace-heading .tag")).toContainText(
      "Pending",
    );
    await signIn(admin, "Coordinator");
    await admin
      .getByRole("button", { name: "Account verification", exact: true })
      .click();
    const row = admin.locator(".admin-row").filter({ hasText: name });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Approve demo" }).click();
    await expect(row).toContainText("VERIFIED");
    await recipient.getByRole("button", { name: "Refresh dashboard" }).click();
    await expect(recipient.locator(".workspace-heading .tag")).toContainText(
      "Demo verified",
    );
    await recipient.getByRole("button", { name: "Food requests" }).click();
    await recipient.getByLabel("Servings needed").fill("30");
    await recipient.getByRole("button", { name: "Publish request" }).click();
    await expect(
      recipient.getByText("30 servings · Any", { exact: true }),
    ).toBeVisible();
    await recipient.getByRole("button", { name: "Safety & support" }).click();
    await recipient
      .getByLabel("Describe the issue")
      .fill("Fictional incident " + token);
    await recipient
      .getByRole("button", { name: "Submit local report" })
      .click();
    await expect(
      recipient.getByText("Fictional incident " + token, { exact: true }),
    ).toBeVisible();
    await admin.getByRole("button", { name: "Safety & support" }).click();
    await admin.getByRole("button", { name: "Refresh dashboard" }).click();
    const incident = admin
      .locator(".row")
      .filter({ hasText: "Fictional incident " + token });
    await expect(incident).toBeVisible();
    await incident.getByRole("button", { name: "Mark reviewed" }).click();
    await expect(incident).toContainText("REVIEWED");
    await admin.getByRole("button", { name: "Audit log" }).click();
    await expect(
      admin.getByText("Incident reviewed", { exact: true }).first(),
    ).toBeVisible();
  } finally {
    await Promise.all([rc.close(), ac.close()]);
    const u = await db.user.findUnique({ where: { email } });
    if (u) {
      const incidents = await db.incident.findMany({
        where: { userId: u.id },
        select: { id: true },
      });
      await db.$transaction([
        db.auditLog.deleteMany({
          where: { target: { in: [u.id, ...incidents.map((x) => x.id)] } },
        }),
        db.incident.deleteMany({ where: { userId: u.id } }),
        db.foodRequest.deleteMany({ where: { recipientId: u.id } }),
        db.user.delete({ where: { id: u.id } }),
      ]);
    }
    await db.$disconnect();
  }
});
test("PWA offline fallback never caches private API or pages", async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.goto(base + "/");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
    );
    const cached = await page.evaluate(async () => {
      const entries = await caches
        .open("surplus-offline-v1")
        .then((c) => c.keys());
      return entries.map((r) => new URL(r.url).pathname).sort();
    });
    expect(cached).toEqual(["/logo.svg", "/offline.html"]);
    await ctx.setOffline(true);
    await page.goto(base + "/discover?offline-test=1");
    await expect(
      page.getByRole("heading", { name: "You're offline." }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "No donation, pickup or reservation was submitted offline.",
        { exact: false },
      ),
    ).toBeVisible();
    await ctx.setOffline(false);
  } finally {
    await ctx.close();
  }
});

test("multi-item donor form preserves separate portions and deadlines", async ({
  page,
}) => {
  const prefix = "Browser Group QA " + randomUUID().slice(0, 8);
  const names = [prefix + " A", prefix + " B"];
  try {
    await signIn(page, "Donor");
    await page
      .getByRole("button", { name: "New donation", exact: true })
      .click();
    await page.getByLabel("Food name", { exact: true }).fill(names[0]);
    await page
      .getByLabel("Description", { exact: true })
      .fill("Fictional first item");
    await page.getByLabel("Estimated servings").fill("5");
    await page.getByLabel("Food condition").selectOption("fresh");
    await page.getByLabel("Available until").fill(futureLocal(3));
    await page
      .getByLabel("Private pickup address")
      .fill("Fictional group pickup");
    await page.getByRole("button", { name: "Add another food item" }).click();
    const item = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Food item 2", exact: true }),
    });
    await item.getByLabel("Food name 2").fill(names[1]);
    await item
      .getByLabel("Description", { exact: true })
      .fill("Fictional second item");
    await item.getByLabel("Estimated servings").fill("17");
    await item.getByLabel("Food category").selectOption("PACKAGED");
    await item.getByLabel("Food condition").selectOption("sealed");
    await expect(item.getByLabel("Available until")).toBeVisible();
    await expect(
      item.getByLabel("Recorded temperature / condition"),
    ).toHaveCount(0);
    const firstDeadline = await page
      .getByLabel("Available until")
      .first()
      .inputValue();
    const secondDate = new Date(new Date(firstDeadline).getTime() + 60 * 60000);
    const secondLocal = new Date(
      secondDate.getTime() - secondDate.getTimezoneOffset() * 60000,
    )
      .toISOString()
      .slice(0, 16);
    await item.getByLabel("Available until").fill(secondLocal);
    await page.getByRole("checkbox", { name: /I declare/ }).check();
    await page.getByRole("button", { name: "Publish 2 food items" }).click();
    await expect(
      page.getByRole("heading", { name: names[0], exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: names[1], exact: true }),
    ).toBeVisible();
    const list = await db.donation.findMany({
      where: { name: { in: names } },
      orderBy: { name: "asc" },
    });
    expect(list).toHaveLength(2);
    expect(list[0].groupId).toBeTruthy();
    expect(list[0].groupId).toEqual(list[1].groupId);
    expect(list.map((x) => x.total)).toEqual([5, 17]);
    await expect(
      page.locator(".donation-card").filter({ hasText: names[0] }),
    ).toContainText("5 of 5 servings available");
    expect(+list[1].consumeBy).toBeGreaterThan(+list[0].consumeBy);
    const itemCard = page
      .locator(".donation-card")
      .filter({ hasText: names[0] });
    await itemCard.getByText("Repeat donation", { exact: true }).click();
    await itemCard.getByLabel("Repeat frequency").selectOption("DAILY");
    await itemCard.getByLabel("Next draft time").fill(futureLocal(24));
    await itemCard
      .getByRole("button", { name: "Save recurring schedule" })
      .click();
    await expect(
      itemCard.getByText("Recurring draft scheduled", { exact: true }),
    ).toBeVisible();
    await itemCard.getByRole("button", { name: "Pause schedule" }).click();
    await expect(
      itemCard.getByText("Repeat donation", { exact: true }),
    ).toBeVisible();
  } finally {
    await db.donation.deleteMany({ where: { name: { in: names } } });
  }
});
