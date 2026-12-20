import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, rename } from "node:fs/promises";

const base = process.argv[2];
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const engineering = process.argv.includes("--engineering");
const record = process.argv.includes("--record");
const browser = await chromium.launch({
  channel: process.env.CLIPMIND_BROWSER || "chrome",
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  locale: "zh-CN",
});
page.setDefaultTimeout(8500);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const path = "../local/build";
await mkdir(path + "/preview", { recursive: true });
const fps = 15;
const film = engineering ? "engineering.mp4" : "clipmind-tour.mp4";
const file = path + "/" + film;
const encoder =
  record &&
  spawn(
    process.env.FFMPEG || "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-vcodec",
      "mjpeg",
      "-i",
      "-",
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      file,
    ],
    { stdio: ["pipe", "inherit", "inherit"], windowsHide: true },
  );
const finished = encoder && once(encoder, "close");
const loc = (s) => page.locator(s).first();
const click = (s) => loc(s).click();
const button = (name) =>
  page.getByRole("button", { name, exact: true }).first().click();
const go = async (hash, selector) => {
  await page.goto(base + "/#" + hash);
  await loc(selector).waitFor();
  await page.waitForTimeout(480);
};
async function caption(label, text) {
  if (!record) return;
  await page.evaluate(
    ({ label, text }) => {
      let el = document.getElementById("subtitles");
      if (!el) {
        el = document.createElement("div");
        el.id = "subtitles";
        Object.assign(el.style, {
          position: "fixed",
          bottom: "22px",
          left: "50%",
          transform: "translateX(-50%)",
          borderRadius: "60px",
          background: "#103b33f7",
          color: "#fffdf5",
          font: "500 21px/1.6 Microsoft YaHei, sans-serif",
          padding: "11px 28px",
          whiteSpace: "nowrap",
          boxShadow: "0 6px 22px #06191540",
          pointerEvents: "none",
          zIndex: 9999,
        });
        document.body.append(el);
      }
      const section = document.createElement("b");
      section.textContent = label;
      section.style.color = "#ffda83";
      el.replaceChildren(section, "　" + text);
    },
    { label, text },
  );
}
async function shot(ms) {
  if (!encoder) return;
  const count = Math.round((ms * fps) / 1000),
    start = performance.now();
  for (let i = 0; i < count; i++) {
    const frame = await page.screenshot({ type: "jpeg", quality: 89 });
    if (!encoder.stdin.write(frame)) await once(encoder.stdin, "drain");
    const rest = start + ((i + 1) * 1000) / fps - performance.now();
    if (rest > 0) await page.waitForTimeout(rest);
  }
}
async function preview(name) {
  await page.screenshot({
    path: path + "/preview/phase-demo-" + name + ".jpeg",
    quality: 90,
  });
}
async function center(selector) {
  await loc(selector).evaluate((e) =>
    e.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await page.waitForTimeout(300);
}
async function learningTour() {
  await page.goto(base);
  await loc(".canvas.inView").waitFor();
  await page.waitForTimeout(640);
  await caption("ClipMind", "从一束窗边的光，学会拍第一张照片");
  await shot(3000);
  await click(".invitation button");
  await loc(".sampleLesson").waitFor();
  await shot(2100);
  await page.keyboard.press("Escape");
  await click(".welcomeActions a");
  await loc(".courseCard").waitFor();
  assert.equal(await loc(".studioLink").count(), 0);
  await caption("01  选课", "从免费短课开始，也可以跟着路线一步步学");
  await shot(2100);
  await center(".courseCard");
  await shot(1700);
  await click("#progress-account summary");
  await button("登录账号");
  await loc("input[name=username]").fill("reader");
  await loc("input[name=password]").fill("clipmind-demo");
  await click("#progress-account form .primary");
  await page
    .locator("#progress-account summary")
    .filter({ hasText: "reader" })
    .waitFor();
  await page.keyboard.press("Escape");
  const cookies = await page.context().cookies(base);
  assert.ok(cookies.some((cookie) => cookie.name === "CLIPMINDDEMO"));
  assert.ok(!cookies.some((cookie) => cookie.name === "JSESSIONID"));
  await go("course/photo/0", ".chapterHeading");
  await caption("02  实践", "移动光源，再用白纸给阴影补光");
  await shot(1800);
  await center(".microLab");
  await page.evaluate(() => scrollBy(0, 45));
  await shot(1300);
  const slider = (name) => page.getByRole("slider", { name });
  for (const [name, key] of [
    ["光源位置", "Home"],
    ["反光板补光", "End"],
  ]) {
    const input = slider(name);
    const box = await input.boundingBox();
    if (record && box) {
      for (let i = 0; i <= 10; i++) {
        await page.mouse.click(
          box.x + ((key === "Home" ? 10 - i : i) * box.width) / 11 + 5,
          box.y + box.height / 2,
        );
        await shot(80);
      }
    }
    await input.press(key);
    await shot(550);
  }
  await loc(".labFoot [data-done=true]").waitFor();
  await preview("lab");
  await shot(1500);
  await go("ask/photo", ".qa textarea");
  await caption("03  提问", "在课内查找「白纸」，点出处就能回看原文");
  await loc(".qa textarea").fill("白纸");
  await shot(900);
  await button("查找原文");
  await loc(".qaSource").waitFor();
  await center(".qaSource");
  assert.match(await loc(".qaSource").innerText(), /白纸/);
  await shot(3000);
  await go("review/photo/0", ".showAnswer");
  await caption("04  复习", "先回忆，再翻开卡片。按掌握程度安排下次复习");
  await shot(1300);
  await click(".showAnswer");
  await shot(1600);
  await button("想起来了");
  await loc(".reviewCard [role=status]")
    .filter({ hasText: "下次复习" })
    .waitFor();
  await shot(1600);
  await go("works", ".worksShelf");
  await page.getByText("清晨，咖啡和一张白纸").first().waitFor();
  await caption("05  共学", "从别人分享的作品，找到背后的课程");
  await shot(3000);
  await go("packs", ".cmActions");
  await page.getByText("一张白纸的补光实验").first().waitFor();
  await caption("06  学习包", "把实验步骤整理成章节，留给下一位学习者");
  await shot(1600);
  await click("a.primary[href^='#pack/']");
  await page.getByText("找到阴影", { exact: false }).first().waitFor();
  await shot(2400);
  await go("my-routes", ".learn main");
  await page.getByText("窗边的第一组照片").first().waitFor();
  await caption("07  路线", "收藏一条学习路线，从上次停下的地方继续");
  await shot(1500);
  await click(".favoriteRouteList a");
  await loc(".customProgress").waitFor();
  await center(".customProgress");
  await shot(2100);
  await go("garden/photo", ".plantRow a");
  await center(".gardenWindow");
  await page.evaluate(() => document.getElementById("subtitles")?.remove());
  await preview("garden");
  await caption("08  花园", "每完成一节课，就为知识树添一片新叶");
  await shot(3600);
  await click(".plantRow a");
  await loc(".treePanel").waitFor();
  await center(".treePanel");
  await shot(2700);
  console.log(
    "PASS isolated reader, course, guided practice, answers, review, community, routes and garden",
  );
}

async function engineeringTour() {
  await page.goto(base + "/studio.html#work");
  await loc(".grid .card").waitFor();
  const input = loc("input[aria-label='搜索']");
  const mode = loc("select[aria-label='来源']");
  await page.waitForTimeout(500);
  await caption("ClipMind", "在两段本地录屏里，找回一句讲解和一行代码");
  await shot(3100);
  await mode.selectOption("ask");
  await input.fill("如何避免重复扣款");
  await caption("01  提问", "输入问题，检索语音字幕和画面");
  await shot(2400);
  await button("找证据");
  await loc(".extract .row").waitFor({ timeout: 30000 });
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime > 0,
  );
  await page.waitForFunction(() => {
    const clip = document.querySelector("video");
    return clip && !clip.seeking && clip.readyState >= 2;
  });
  await center(".player");
  await page.waitForTimeout(950);
  const second = await loc("video").evaluate((v) => v.currentTime);
  const evidence = await loc(".extract .row").textContent();
  console.log("Playback", second, "evidence", evidence.slice(0, 110));
  assert(second > 20 && second < 36 && /扣款|订单/.test(evidence));
  await caption(
    "02  回放",
    "跳到第 " + second.toFixed(2) + " 秒，对照原片核查证据",
  );
  await preview("evidence");
  await shot(2450);
  await loc("video").evaluate((v) => {
    v.muted = true;
    return v.play();
  });
  await shot(2000);
  await loc("video").evaluate((v) => v.pause());
  await click(".timeNotes>div:first-child button");
  await loc(".timeNotes textarea").fill("同一订单只扣款一次，先检查唯一标识。");
  await center(".timeNotes");
  await caption("03  标记", "把自己的理解留在这一秒");
  await shot(2250);
  await button("保存笔记");
  await loc(".timePin").waitFor();
  await shot(2400);
  await button("媒体库");
  await mode.selectOption("screen");
  await input.fill("cache.put");
  await caption("04  搜画面", "切换到画面文字，找出代码出现的位置");
  await shot(2700);
  await page.locator("form button.primary").first().click();
  await loc(".extract .row").waitFor({ timeout: 25000 });
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime > 0,
  );
  await page.waitForFunction(() => {
    const clip = document.querySelector("video");
    return clip && !clip.seeking && clip.readyState >= 2;
  });
  await center(".player");
  await page.waitForTimeout(950);
  const rows = await page.locator(".extract .row").allTextContents();
  assert(rows.length >= 2 && rows.every((text) => text.includes("画面文字")));
  console.log(
    "OCR",
    rows.map((t) => t.slice(0, 16)),
  );
  await caption("05  对照", "同一行代码出现在不同的画面，点击即可回看");
  await preview("screen");
  await shot(3300);
  await page.locator(".extract .row").nth(1).click();
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime >= 43,
  );
  await page.waitForTimeout(580);
  await shot(3000);
  await go("trial", ".postcard");
  await caption("06  试学", "从查到资料，到亲手试一次");
  await shot(2300);
  await button("开始体验");
  await click(".trialChoices button");
  await button("同时开始");
  await center(".trialTrack");
  await caption("剪辑练习", "把倒水声向前挪半秒，让声音先进入下一幕");
  await shot(2200);
  await button("提前半秒");
  await shot(3200);
  console.log("PASS local speech, OCR, exact replay, time note and trial");
}

try {
  if (engineering) await engineeringTour();
  else await learningTour();
  assert.deepEqual(errors, []);
} catch (e) {
  await preview("failure");
  console.error(page.url(), errors);
  throw e;
} finally {
  await browser.close();
  if (encoder) {
    encoder.stdin.end();
    const [code] = await finished;
    assert.equal(code, 0);
  }
}
if (record) await rename(file, "../docs/" + film);
