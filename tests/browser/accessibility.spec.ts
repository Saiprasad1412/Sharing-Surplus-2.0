import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
const review = ".local/review";
async function audit(page: Page, label: string) {
  const findings = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return findings.violations.map((v) => ({
    screen: label,
    id: v.id,
    impact: v.impact,
    description: v.description,
    nodes: v.nodes.map((n) => ({
      target: n.target,
      summary: n.failureSummary,
    })),
  }));
}
async function signin(page: Page, role: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: role, exact: true }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Welcome/ })).toBeVisible();
}
test("public, authentication and role workspace automated accessibility checks", async ({
  page,
  browser,
}) => {
  mkdirSync(review, { recursive: true });
  const findings: Awaited<ReturnType<typeof audit>> = [];
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A little surplus. A lot of good." }),
  ).toBeVisible();
  findings.push(...(await audit(page, "homepage light")));
  await page.screenshot({ path: review + "/01-home-light.png" });
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  findings.push(...(await audit(page, "homepage dark")));
  await page.screenshot({ path: review + "/02-home-dark.png" });
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
  findings.push(...(await audit(page, "sign-in")));
  await signin(page, "Donor");
  findings.push(...(await audit(page, "donor overview")));
  await page.getByRole("button", { name: "New donation", exact: true }).click();
  findings.push(...(await audit(page, "donation form")));
  await page.screenshot({ path: review + "/03-donation-form.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  findings.push(...(await audit(page, "mobile donation form")));
  await page.screenshot({ path: review + "/04-mobile-form.png" });
  await page.getByRole("button", { name: "Toggle theme" }).click();
  findings.push(...(await audit(page, "mobile donation form dark")));
  for (const [role, tab] of [
    ["Recipient A", "Find food"],
    ["Volunteer", "Available pickups"],
    ["Coordinator", "Account verification"],
  ]) {
    const context = await browser.newContext();
    const p = await context.newPage();
    try {
      await signin(p, role);
      await p.getByRole("button", { name: tab, exact: true }).first().click();
      findings.push(...(await audit(p, role + " " + tab)));
    } finally {
      await context.close();
    }
  }
  expect(findings, "Automated accessibility violations by screen").toEqual([]);
});
