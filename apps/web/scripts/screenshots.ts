import { execFileSync } from "node:child_process";
import { mkdirSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const DOCS_DIR = path.join(REPO_ROOT, "docs");
const base = process.argv[2] || "http://127.0.0.1:3950/signoff-desk";
const reviewDir = process.argv[3] || "";

mkdirSync(DOCS_DIR, { recursive: true });
if (reviewDir) mkdirSync(reviewDir, { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });

// 1. Primary required screenshot: Desk at 1440x900 PNG + 960x540 WebP card
const desktopPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await desktopPage.goto(`${base}/desk/`, { waitUntil: "networkidle" });
await desktopPage.evaluate(() => document.fonts.ready);
const deskPng = path.join(DOCS_DIR, "signoff-desk-1440x900.png");
await desktopPage.screenshot({ path: deskPng, fullPage: false });

// Convert 1440x900 PNG to 960x540 WebP preview card using cwebp
const deskWebp = path.join(DOCS_DIR, "signoff-desk-card.webp");
execFileSync("cwebp", ["-quiet", "-q", "88", "-resize", "960", "540", deskPng, "-o", deskWebp]);

// Optional review captures for visual inspection
if (reviewDir) {
  for (const [name, route] of [
    ["home", "/"],
    ["desk", "/desk/"],
    ["attack", "/attack/"],
    ["audit", "/audit/"],
  ] as const) {
    await desktopPage.goto(`${base}${route}`, { waitUntil: "networkidle" });
    await desktopPage.evaluate(() => document.fonts.ready);
    if (name === "attack") {
      await desktopPage.getByRole("button", { name: "Run worst-case attack" }).click();
    }
    await desktopPage.screenshot({
      path: path.join(reviewDir, `1440-${name}.png`),
      fullPage: name === "home",
    });
  }

  const mobilePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const [name, route] of [
    ["home", "/"],
    ["desk", "/desk/"],
    ["attack", "/attack/"],
    ["audit", "/audit/"],
  ] as const) {
    await mobilePage.goto(`${base}${route}`, { waitUntil: "networkidle" });
    await mobilePage.evaluate(() => document.fonts.ready);
    await mobilePage.screenshot({
      path: path.join(reviewDir, `390-${name}.png`),
      fullPage: false,
    });
  }
  await mobilePage.close();
}

await desktopPage.close();
await browser.close();
void unlinkSync;
console.log(`Saved ${deskPng} and ${deskWebp}`);
