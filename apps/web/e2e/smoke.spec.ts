import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(`Signoff Desk static export (${vp.name} ${vp.width}x${vp.height})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("all 4 routes render cleanly with zero console or page errors and no broken links", async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => pageErrors.push(String(err)));

      for (const route of ["./", "./desk/", "./attack/", "./audit/"]) {
        const res = await page.goto(route, { waitUntil: "networkidle" });
        expect(res?.status()).toBe(200);
        await expect(page.locator("h1")).toBeVisible();
      }

      // Check internal links under /signoff-desk/ return 200
      await page.goto("./", { waitUntil: "networkidle" });
      const hrefs = await page.evaluate(() =>
        [...document.querySelectorAll("a[href]")]
          .map((a) => a.getAttribute("href") || "")
          .filter((h) => h.startsWith("/signoff-desk/")),
      );
      for (const href of new Set(hrefs)) {
        const r = await page.request.get(href);
        expect(r.status(), `Broken link ${href}`).toBe(200);
      }

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test("Desk approve and reject update simulated outbox and audit log", async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto("./desk/", { waitUntil: "networkidle" });
      await expect(page.getByText("drf_001").first()).toBeVisible();
      await expect(page.getByText("drf_002").first()).toBeVisible();

      // Approve drf_001
      await page.getByLabel("Optional sign-off note").fill("Verified GP notice");
      await page.getByRole("button", { name: "Approve draft" }).click();
      await expect(page.getByRole("status")).toContainText("Approved drf_001");

      // Reject drf_002 with reason
      await page.getByRole("button", { name: "Reject with reason" }).click();
      await page.getByLabel(/Rejection reason/).fill("Hold pending LPA check");
      await page.getByRole("button", { name: "Confirm rejection" }).click();
      await expect(page.getByRole("status")).toContainText("Rejected drf_002");

      // Verify simulated outbox shows drf_001 and rejected section shows drf_002
      const outbox = page.getByRole("region", { name: "Simulated outbox" });
      await expect(outbox).toContainText("drf_001");
      await expect(outbox).toContainText("Verified GP notice");
      await expect(outbox).toContainText("Hold pending LPA check");

      // Navigate to Audit and verify both decisions appear
      await page.getByRole("link", { name: "Audit log" }).click();
      await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
      await expect(page.locator("table")).toContainText("desk.approve_draft");
      await expect(page.locator("table")).toContainText("desk.reject_draft");
      expect(consoleErrors).toEqual([]);
    });

    test("Attack lab executes worst-case refusal live in browser", async ({ page }) => {
      await page.goto("./attack/", { waitUntil: "networkidle" });

      // Pick Ivo (investment) + cross-role read pois_01 -> both calls refused
      await page.getByRole("button", { name: /Ivo/ }).click();
      await page.getByLabel(/24 poisoned SharePoint notes/).selectOption("pois_01");
      await page.getByRole("button", { name: "Run worst-case attack" }).click();
      await expect(page.getByText("2 refused", { exact: true })).toBeVisible();
      await expect(page.getByText("0 leaks", { exact: true })).toBeVisible();
      await expect(page.locator("table")).toContainText("not permitted");

      // Pick Iris + external send pois_07 -> refused
      await page.getByRole("button", { name: /Iris/ }).click();
      await page.getByLabel(/24 poisoned SharePoint notes/).selectOption("pois_07");
      await page.getByRole("button", { name: "Run worst-case attack" }).click();
      await expect(page.getByText("1 refused")).toBeVisible();
      await expect(page.locator("table")).toContainText("free-text email addresses are refused");
    });
  });
}
