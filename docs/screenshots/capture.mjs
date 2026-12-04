// Captures the README screenshots from the app running against demo-api.mjs.
// puppeteer-core is not a project dependency: install it somewhere else and point PUPPETEER_DIR at it.
//   PUPPETEER_DIR=/tmp/pp node docs/screenshots/capture.mjs
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const puppeteer = createRequire(path.join(process.env.PUPPETEER_DIR, "x.js"))("puppeteer-core");
const sharp = createRequire(import.meta.url)("sharp");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });

async function save(page, name) {
  // A sticky header would land mid-image in a full-page capture.
  await page.addStyleTag({ content: "header{position:static!important} nextjs-portal{display:none!important}" });
  const png = await page.screenshot({ type: "png", fullPage: true });
  // Palette PNG keeps each file well under 300 KB.
  await sharp(png).png({ palette: true, quality: 90, effort: 10 }).toFile(path.join(here, `${name}.png`));
  console.log("saved", name);
}

async function pressKey(page, label, key, times) {
  await page.focus(`[aria-label="${label}"]`);
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
}

async function play(viewport, prefix) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.waitForSelector('[role="slider"]');
  await new Promise((r) => setTimeout(r, 900));

  // Round 1: narrow the window around the 1980s and lock it in.
  await pressKey(page, "Earliest year", "ArrowLeft", 14);
  await pressKey(page, "Latest year", "ArrowLeft", 8);
  await save(page, `${prefix}-guess`);

  const click = async (text) => {
    const handle = await page.evaluateHandle(
      (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(t)),
      text,
    );
    await handle.asElement().evaluate((el) => el.scrollIntoView({ block: "center" }));
    await handle.asElement().click();
  };

  await click("Lock in this range");
  await page.waitForSelector(".stamp");
  await new Promise((r) => setTimeout(r, 1700));
  await save(page, `${prefix}-reveal`);

  // Remaining rounds with a few different windows so the results grid has variety.
  const windows = [
    [1990, 1995],
    [1985, 1999],
    [1998, 2004],
    [1993, 1996],
  ];
  for (const [from, to] of windows) {
    await click(/* next */ "Next round");
    await page.waitForSelector('[role="slider"]');
    const cur = await page.$$eval('[role="slider"]', (n) => n.map((e) => Number(e.getAttribute("aria-valuenow"))));
    const key = (a, b) => (a < b ? "ArrowRight" : "ArrowLeft");
    // Move the end first when widening so the start never passes it.
    await pressKey(page, "Latest year", key(cur[1], to), Math.abs(to - cur[1]));
    await pressKey(page, "Earliest year", key(cur[0], from), Math.abs(from - cur[0]));
    await click("Lock in this range");
    await page.waitForSelector(".stamp");
  }
  await click("See your results");
  await page.waitForSelector("ol");
  await new Promise((r) => setTimeout(r, 900));
  await save(page, `${prefix}-results`);

  await page.goto(`${BASE}/leaderboard`, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 900));
  await save(page, `${prefix}-leaderboard`);
  await page.close();
}

await play({ width: 1280, height: 900, deviceScaleFactor: 1 }, "desktop");
await play({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, "mobile");
await browser.close();
