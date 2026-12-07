/**
 * Capture AI invoice audit screens for PDF/video refresh.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, "captures-vendor");
const ART = "/opt/cursor/artifacts";
const BASE = process.env.VENDOR_URL || "http://127.0.0.1:5174/";

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(ART, { recursive: true });

async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  fs.copyFileSync(file, path.join(ART, `${name}.png`));
  console.log("saved", file);
}

async function fill(page, sel, value) {
  await page.waitForSelector(sel, { timeout: 15000 });
  await page.focus(sel);
  await page.keyboard.down("Control");
  await page.keyboard.press("KeyA");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await page.type(sel, value, { delay: 15 });
}

async function clickText(page, re) {
  const ok = await page.evaluate((pattern) => {
    const rx = new RegExp(pattern, "i");
    const el = [...document.querySelectorAll("button, a")].find((b) =>
      rx.test((b.textContent || "").trim()),
    );
    if (!el) return false;
    el.click();
    return true;
  }, re.source || re);
  if (!ok) throw new Error(`No clickable match for ${re}`);
}

async function login(page, { role, id, password }) {
  if (role === "shop") {
    await clickText(page, /^Shop portal$/);
  } else {
    await clickText(page, /^Vendor workspace$/);
  }
  await new Promise((r) => setTimeout(r, 200));
  await fill(page, "#vendor-id", id);
  await fill(page, "#vendor-secret", password);
  await clickText(page, /^Sign in$/);
  await page.waitForFunction(
    () => /Sign out/i.test(document.body.innerText),
    { timeout: 25000 },
  );
  await new Promise((r) => setTimeout(r, 800));
}

async function main() {
  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1280,900"],
    defaultViewport: { width: 1280, height: 900 },
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(30000);

  await page.goto(BASE, { waitUntil: "networkidle0", timeout: 60000 });
  await page.waitForSelector("#vendor-id", { timeout: 30000 });
  await shot(page, "01-login");

  await login(page, {
    role: "vendor",
    id: "VND-SPEEDCO",
    password: "TmtVendor!42",
  });
  await shot(page, "02-dashboard");

  await clickText(page, /^Repair orders$/);
  await new Promise((r) => setTimeout(r, 700));
  await shot(page, "04-orders");

  await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(
      (b) => (b.textContent || "").trim() === "VRO-09991",
    );
    if (!btn) throw new Error("VRO-09991 button missing");
    btn.click();
  });
  await page.waitForFunction(
    () => /Fifth-wheel|AI invoice audit|Run AI/i.test(document.body.innerText),
    { timeout: 20000 },
  );
  await new Promise((r) => setTimeout(r, 500));
  await shot(page, "08-ai-audit-before");

  await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((b) =>
      /run ai invoice audit|run ai audit now/i.test(b.textContent || ""),
    );
    if (!btn) throw new Error("AI audit button missing");
    btn.click();
  });
  await page.waitForFunction(
    () =>
      /Hold for correction|Approve with exceptions|Approve for payment/i.test(
        document.body.innerText,
      ),
    { timeout: 20000 },
  );
  await new Promise((r) => setTimeout(r, 600));
  await page.evaluate(() => {
    const h = [...document.querySelectorAll("h2")].find((el) =>
      /AI invoice audit/i.test(el.textContent || ""),
    );
    if (h) h.scrollIntoView({ block: "start" });
  });
  await new Promise((r) => setTimeout(r, 350));
  await shot(page, "09-ai-audit-result");
  fs.copyFileSync(
    path.join(OUT, "09-ai-audit-result.png"),
    path.join(ART, "e2e_ai_invoice_audit.png"),
  );

  await clickText(page, /^Sign out$/);
  await page.waitForSelector("#vendor-id", { timeout: 15000 });
  await login(page, {
    role: "shop",
    id: "SHOP-ALL",
    password: "ShopPortal!42",
  });
  await shot(page, "02b-shop-ops");

  await clickText(page, /Approvals/);
  await new Promise((r) => setTimeout(r, 700));
  await shot(page, "03-shop-filter");

  await clickText(page, /Vendor performance/);
  await new Promise((r) => setTimeout(r, 800));
  await shot(page, "07-post-ro");

  await browser.close();
  console.log("done");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
