import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = "http://127.0.0.1:" + Number(process.env.CLIPMIND_PORT || 18731);
const browser = await chromium.launch({
  channel: process.env.CLIPMIND_BROWSER || "chrome",
});
const failures = [];

async function open(mobile = false) {
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1366, height: 800 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: "no-preference",
  });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.startsWith("/api/"))
      failures.push(req.url());
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator(".canvas.inView").waitFor();
  return page;
}

async function checkGallery() {
  const page = await open();
  const pick = (i) => page.locator(".galleryArt button").nth(i).click();
  const active = () => page.locator(".welcome").getAttribute("data-scene");
  // Delay the sea cover, then supersede it. A late response must not change the new selection.
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/art/sea.webp", async (route) => {
    await gate;
    await route.continue();
  });
  await page.route("**/art/sunset.webp", (route) => route.abort());
  await page.reload({ waitUntil: "domcontentloaded" });
  await pick(1);
  await page.locator(".galleryArt [aria-busy=true]").waitFor();
  assert.equal(await active(), "summer");
  await pick(3);
  await page.locator(".welcome[data-scene=night]").waitFor();
  release();
  await page.locator(".previousArt").waitFor({ state: "detached" });
  assert.equal(await active(), "night");
  await pick(2);
  await page.locator(".galleryArt [data-error=true]").waitFor();
  assert.equal(await active(), "night");
  await page.unroute("**/art/sunset.webp");
  await pick(2);
  await page.locator(".welcome[data-scene=sunset]").waitFor();
  await page.keyboard.press("ArrowLeft");
  await page.locator(".welcome[data-scene=sea]").waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("canvas").first().waitFor({ state: "detached" });
  for (const [i, selector] of [
    ".questionSample",
    ".memorySample",
    ".routePicker",
  ].entries()) {
    await pick(i + 1);
    await page
      .locator(".galleryArt button")
      .nth(i + 1)
      .locator("svg")
      .waitFor({ state: "attached" });
    await page.locator(".invitation button").click();
    const reached = await page.locator(selector).evaluate((el) => {
      const box = el.getBoundingClientRect();
      return (
        el.contains(document.activeElement) &&
        box.top >= 0 &&
        box.bottom <= innerHeight
      );
    });
    assert(reached, selector);
    await page.evaluate(() => scrollTo(0, 0));
  }
  await page.locator(".openLogin").click();
  await page.locator("dialog form button").click();
  await page.locator("dialog [role=status]").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  await page.close();
}

async function checkTouch() {
  const page = await open(true);
  const session = await page.context().newCDPSession(page);
  const touch = (type, touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  async function swipe(x, y, dx, dy) {
    await touch("touchStart", [{ x, y }]);
    for (let i = 1; i <= 8; i++)
      await touch("touchMove", [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }]);
    await touch("touchEnd", []);
  }
  await page.touchscreen.tap(220, 235);
  await page.locator(".canvas .quietHint").waitFor();
  await swipe(310, 200, -210, 24);
  await page
    .locator(".welcome[data-scene=sea] .artHint:not(.quietHint)")
    .waitFor();
  await swipe(82, 325, 220, -20);
  await page.locator(".welcome[data-scene=summer]").waitFor();
  assert.equal(await page.evaluate(() => scrollY), 0);
  await swipe(220, 380, 10, -220);
  await page.waitForFunction(() => scrollY > 80);
  const fingers = (dx) => [
    { x: 190 - dx, y: 285, id: 1 },
    { x: 190 + dx, y: 290, id: 2 },
  ];
  await touch("touchStart", fingers(30));
  for (let dx = 40; dx < 150; dx += 10) await touch("touchMove", fingers(dx));
  await touch("touchEnd", []);
  await page.waitForFunction(() => visualViewport.scale > 1);
  assert.equal(
    await page.locator(".welcome").getAttribute("data-scene"),
    "summer",
  );
  await page.close();
}
try {
  await checkGallery();
  await checkTouch();
  assert.deepEqual(failures, []);
  console.log("ClipMind welcome checks passed");
} finally {
  await browser.close();
}
