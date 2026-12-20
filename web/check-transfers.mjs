import assert from "node:assert/strict";
import { chromium } from "playwright-core";
assert(
  process.env.CLIPMIND_TEST_PORT,
  "Run evaluation/check_transfer_ui.py against a temporary server",
);
const b = await chromium.launch({
  channel: process.env.CLIPMIND_BROWSER || "chrome",
});
try {
  const page = await b.newPage({ viewport: { width: 1330, height: 910 } });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const url = "http://127.0.0.1:" + process.env.CLIPMIND_TEST_PORT;
  const task = () => page.locator(".top nav button").last().click();
  await page.goto(url + "/#work");
  await task();
  let pause,
    release,
    seen = 0;
  const block = new Promise((res) => (release = res));
  const pending = new Promise((res) => (pause = res));
  await page.route(
    "**/api/uploads/*/1",
    async (route) => {
      pause();
      await block;
      await route.abort().catch(() => {});
    },
    { times: 1 },
  );
  page.on("request", (req) => {
    if (req.method() === "PUT" && req.url().endsWith("/0")) seen++;
  });
  const payload = {
    name: "窗边摄影课.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.alloc(6 * 1024 * 1024, 4),
  };
  await page.locator("header input[type=file]").setInputFiles(payload);
  await Promise.race([
    pending,
    page
      .waitForSelector(".transferInfo [role=alert]")
      .then(() => assert.fail("upload failed")),
  ]);
  await page.locator(".transferActions button").first().click();
  release();
  await page.locator(".transferActions button").nth(1).waitFor();

  await page.reload();
  assert.equal(new URL(page.url()).hash, "#work/tasks");
  await page.locator(".transferPick").waitFor();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(200);

    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
      0,
      "overflow at " + width,
    );
  }
  const pick = page.locator(".transferPick input");
  await pick.setInputFiles({
    ...payload,
    buffer: Buffer.alloc(payload.buffer.length, 1),
  });
  await page.locator(".transferInfo [role=alert]").waitFor();
  await pick.setInputFiles(payload);
  await page.locator(".transfer").waitFor({ state: "detached" });
  await page.locator(".task").first().waitFor();
  assert.equal(seen, 1);

  await page.goto(url + "/#discover");
  const sort = page.locator(".catalogHead select");
  await sort.selectOption({ index: 3 });
  await page.locator(".noteTraffic").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS transfer pause, reload, wrong-file check, resume, course sorting, responsive layout",
  );
} finally {
  await b.close();
}
