import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.env.CLIPMIND_BROWSER || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 960 },
  });
  const external = [],
    errors = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) external.push(r.url());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().setOffline(true);
  await page.goto(
    new URL("../local/ClipMind-portfolio.html", import.meta.url).href,
  );
  await page.waitForFunction(
    () => document.querySelector("video").readyState >= 2,
  );
  const preview = new URL("../local/build/preview/", import.meta.url);
  await page.waitForTimeout(750);
  await mkdir(preview, { recursive: true });
  await page.screenshot({
    path: fileURLToPath(new URL("showcase.jpeg",preview)),
    quality: 88,
  });
  for (const [index, duration] of [
    [0, 31],
    [1, 42],
    [0, 31],
  ]) {
    await page.locator("nav button").nth(index).click();
    await page.waitForFunction(
      (d) => Math.abs(document.querySelector("video").duration - d) < 2,
      duration,
    );
    for (const b of await page.locator("aside button").all()) {
      await b.click();
      const at = Number(await b.getAttribute("data-time"));
      await page.waitForFunction((t) => {
        const v = document.querySelector("video");
        return (
          !v.paused &&
          !v.seeking &&
          v.currentTime >= t &&
          v.currentTime < t + 1.5
        );
      }, at);
    }
  }
  for (const width of [320, 390, 768, 960, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log(
    "PASS two offline videos, chapter seeks, five widths, no external requests",
  );
} finally {
  await browser.close();
}
