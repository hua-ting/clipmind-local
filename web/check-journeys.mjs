import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
assert(process.env.CLIPMIND_TEST_PORT, "Use evaluation/check_journeys.py");
const url = "http://127.0.0.1:" + process.env.CLIPMIND_TEST_PORT + "/";
const browser = await chromium.launch({
  channel: process.env.CLIPMIND_BROWSER || "chrome",
});
const errors = [];
const make = async () => {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 900 },
  });
  page.setDefaultTimeout(process.env.CI ? 15000 : 5500);
  page.on("pageerror", (err) => errors.push(err.message));
  return page;
};
await mkdir("../local/build/preview", { recursive: true });
let page = await make();
const loc = (s) => page.locator(s);
const click = async (s) => loc(s).first().click();
const button = (name, p = page) =>
  p.getByRole("button", { name, exact: true }).first().click();
const picture = (name, p = page) =>
  p.screenshot({
    path: "../local/build/preview/phase-" + name + ".jpeg",
    quality: 87,
  });
const sizes = async (p = page) => {
  for (const width of [320, 390, 768, 1024, 1366]) {
    await p.setViewportSize({ width, height: 850 });
    await p.waitForTimeout(100);
    const overflow = await p.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    assert.equal(overflow, 0, p.url() + " at " + width);
  }
};
async function login(user, p = page, register = true) {
  await p.goto(url + "#discover");
  const account = p.locator("#progress-account");
  await account.locator("summary").click();
  await enterAccount(user, p, register);
}
async function enterAccount(user, p, register) {
  const account = p.locator("#progress-account[open]");
  await button(register ? "注册账号" : "登录账号", p);
  await account.locator("input[name=username]").fill(user);
  await account.locator("input[name=password]").fill("demo-pass-34567");
  await account.locator("form .primary").click();
  await account.locator("summary").filter({ hasText: user }).waitFor();
  await p.keyboard.press("Escape");
}
async function garden() {
  await page.goto(url + "#discover");
  await click(".cmPaths a[href='#garden']");
  await loc(".treePanel").waitFor();
  assert.equal(await loc(".sprigs a").count(), 3);
  await loc(".garden select").selectOption("photo");
  await loc(".arbor button").last().click();
  assert.equal(await loc(".needLesson").count(), 3);
  await loc(".needLesson").first().click();
  await loc(".treePanel").scrollIntoViewIfNeeded();
  await picture("garden");
  await sizes();
  await login("learner");
  await click(".cmPaths a[href='#garden']");
  await click(".garden a[href='#plan']");
  await loc(".cmPanel textarea").first().fill("想学摄影和构图");
  await button("保存计划");
  await page.getByText(/计划已保存/).waitFor();
  await click(".desktopLinks a[href='#garden']");
  await loc(".treePanel").waitFor();
  assert.equal(
    await loc(".sprigs a").first().getAttribute("href"),
    "#course/photo",
  );
  await loc(".garden select").selectOption("photo");
  await click(".treeInspect a");
  await button("完成，下一节");
  await button("完成，下一节");
  await button("完成并自测");
  await loc(".answer").nth(1).click();
  await page
    .getByText(/再试一次/)
    .first()
    .waitFor();
  await click("a[href='#garden/photo']");
  await page.getByRole("link", { name: "订正错题" }).click();
  await loc(".answer").first().click();
  await page
    .getByText(/答对了/)
    .first()
    .waitFor();
  await click("a[href='#garden/photo']");
  await loc(".bloom").first().waitFor();
  await page.reload();
  await loc(".bloom").first().waitFor();
  assert.equal(await loc(".arbor [data-done=true]").count(), 4);
  await page.setViewportSize({ width: 390, height: 844 });
  await loc(".arbor").scrollIntoViewIfNeeded();
  await picture("garden-phone");
  await sizes();
  console.log(
    "PASS guest, goals, suggestions, prerequisites, error correction, persistence, tree, five widths",
  );
}
const api = (p, path, body, status = 200) =>
  p.evaluate(
    async ([path, body, status]) => {
      const r = await fetch(
        "/api/" + (path.startsWith("/") ? path.slice(1) : "community/" + path),
        {
          method: body ? "POST" : "GET",
          headers: {
            "Content-Type": "application/json",
            "X-ClipMind": "local",
          },
          body: JSON.stringify(body),
        },
      );
      const text = await r.text();
      if (r.status !== status && !(r.status === 201 && status === 200))
        throw Error(path + " " + r.status + " " + text.slice(0, 160));
      return text ? JSON.parse(text) : null;
    },
    [path, body, status],
  );
async function admin() {
  const peer = await make();
  await login("editor", peer);
  const trace = await peer.evaluate(async () => {
    const r = await fetch("/api/community/assistant/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-ClipMind": "local" },
      body: JSON.stringify({
        username: "editor",
        question: "星际航行",
        scope: "all",
      }),
    });
    return [
      r.headers.get("X-Request-ID"),
      (await r.text()).includes("没有找到足够证据"),
    ];
  });
  assert.match(trace[0], /^[a-f0-9-]{36}$/);
  assert.equal(trace[1], true);
  await api(peer, "admin", undefined, 403);
  const note = await api(peer, "notes/photo", {
    chapter: 0,
    summary: "拍摄时让光线从侧面照进来",
  });
  const src = await api(peer, "recommendations", {
    title: "拍摄光线",
    creator: "老师",
    category: "摄影剪辑",
    reason: "练习构图",
    url: "https://example.org/course",
    confirmedFree: true,
  });
  const draft = {
    title: "窗边摄影",
    summary: "光线方向",
    chapters: [{ name: "背景", note: "将杯子移到窗边" }],
  };
  const pack = await api(peer, "hub/save", {
    username: "editor",
    course: "photo",
    draft,
    content: draft,
    confirmed: true,
    publish: true,
  });
  await login("owner");
  await api(page, "hub/report", {
    ...pack,
    username: "owner",
    text: "测试举报核实",
  });
  await click(".desktopLinks a[href='#portfolio']");
  await click(".sectionLinks a[href='#admin']");
  await loc(".ledger").waitFor();
  await sizes();
  await loc(".opsRuntime").filter({ hasText: "Redis 读取命中" }).waitFor();
  const runtime = (await api(page, "admin")).data.runtime;
  assert(runtime.requests > 0 && runtime.nanos > 0);
  assert(runtime.emptyCount >= 1 && runtime.answerCount >= 1);
  assert(runtime.answerP95 > 0 && runtime.searchP95 > 0);
  await loc(".opsRuntime").filter({ hasText: "问答链路" }).waitFor();
  await picture("admin");
  if ((await loc("html").getAttribute("data-reading")) !== "night")
    await button("切换到深色模式");
  await page.waitForTimeout(450);
  assert.equal(await contrast("admin"), 0);

  const row = (name) => loc(".opsRow").filter({ hasText: name }).first();
  const save = async (area, name) => {
    await area.getByRole("button", { name, exact: true }).click();
    await loc(".ops [role=status]").filter({ hasText: "已保存" }).waitFor();
  };
  await button("用户管理");
  await save(row("editor"), "授权审核");
  await peer.goto(url + "#admin");
  await peer.reload();
  await peer.locator(".ledger").waitFor();
  assert.equal(await peer.getByText("用户管理").count(), 0);
  const limited = await api(peer, "admin");
  assert(!limited.data.insights);
  assert(
    !limited.data.users && !limited.data.settings.log && !limited.data.runtime,
  );
  await api(
    peer,
    "admin",
    { username: "editor", type: "disable", id: "owner", value: true },
    403,
  );
  await save(row("editor"), "撤销审核");
  await api(peer, "admin", undefined, 403);
  await button("内容审核");
  await page.getByText(/测试举报核实/).waitFor();
  await save(row("测试举报核实"), "屏蔽学习包");
  const guest = await make();
  await guest.goto(url + "#discover");
  assert(!(await api(guest, "hub")).packs.some((p) => p.id === pack.id));
  await save(row("窗边摄影"), "恢复学习包");
  assert((await api(guest, "hub")).packs.some((p) => p.id === pack.id));
  assert((await api(guest, "notes/photo")).some((n) => n.id === note.id));
  await save(row("拍摄时让光线"), "下架");
  assert(!(await api(guest, "notes/photo")).some((n) => n.id === note.id));
  await save(row("拍摄时让光线"), "恢复展示");
  assert((await api(guest, "notes/photo")).some((n) => n.id === note.id));
  await save(row("拍摄光线"), "下架");
  assert(!(await api(guest, "recommendations")).some((n) => n.id === src.id));
  await save(row("拍摄光线"), "恢复展示");
  await save(loc("[data-course=photo]"), "发现页置顶");
  await guest.reload();
  const first = guest.locator(".courseCard h3").first();
  await first.filter({ hasText: /摄影|构图|拍/ }).waitFor();
  await sizes();
  await button("模型与成本");
  await save(row("Ollama"), "暂停服务");
  await api(
    peer,
    "assistant/ask",
    { username: "editor", provider: "ollama", question: "光线" },
    403,
  );
  await api(peer, "/study/notes", { provider: "ollama" }, 403);
  await save(row("Ollama"), "恢复服务");
  const cost = loc(".opsCost").first();
  for (const key of ["input", "cached", "output"])
    await cost.locator("input[name=" + key + "]").fill("3.25");
  await save(cost, "保存单价");
  await page.reload();
  await button("模型与成本");
  assert.equal(await cost.locator("input").first().inputValue(), "3.25");
  await sizes();
  await button("用户管理");
  await save(row("editor"), "停用账号");
  assert(!(await api(peer, "session")).username);
  await api(
    peer,
    "session/login",
    { username: "editor", password: "demo-pass-34567" },
    403,
  );
  await save(row("editor"), "恢复账号");
  await login("editor", peer, false);
  await button("操作日志");
  await row("单价调整").waitFor();
  await row("学习包屏蔽").waitFor();
  await sizes();
  await peer.close();
  await guest.close();
  console.log(
    "PASS roles, revocation, suspension, pack reports, notes and public cache, course visibility, model controls, prices and audit",
  );
}
async function studio() {
  await page.goto(url + "#course/photo/0");
  await button("专注阅读");
  await button("随课问答");
  await button("登录后提问");
  await loc("#progress-account[open]").waitFor();
  await page.keyboard.press("Escape");
  await login("painter");
  if ((await loc("html").getAttribute("data-reading")) !== "night")
    await button("切换到深色模式");
  await page.reload();
  await loc(".siteTools [aria-label=切换到日间模式]").waitFor();
  await picture("night");
  await click(".trialLink");
  await click(".flipPractice");
  assert.equal(await loc(".sampler a[href^='https://']").count(), 6);
  await click(".desktopLinks a[href='#today']");
  await click(".sectionLinks a[href='#routes']");
  await click("a[href='#routes/visual']");
  await sizes();
  await picture("route");
  await click(".cmMap [aria-current]");
  await loc(".chapterHeading").waitFor();
  assert(page.url().endsWith("#routes/visual/photo/0"));
  await button("专注阅读");
  await button("随课问答");
  assert.equal(await loc(".studyDrawer select").first().inputValue(), "photo");
  await loc(".studyDrawer textarea").fill("怎样用白纸改变杯子暗部的亮度？");
  await button("查找原文");
  await loc(".studyDrawer .qaSource").first().waitFor();
  await button("保存为复习卡片");
  await loc(".studyDrawer")
    .getByText("已保存为卡片", { exact: true })
    .waitFor();
  await picture("drawer");
  await sizes();
  await page.keyboard.press("Escape");
  assert.equal(await loc("dialog[open]").count(), 0);
  await click(".chapterHeading button:nth-child(2)");
  await loc(".chapterHeading h1").filter({ hasText: "九宫格" }).waitFor();
  await button("上一节");
  await button("退出专注");
  await page.setViewportSize({ width: 390, height: 844 });
  await picture("lesson-mobile");
  await button("完成，下一节");
  await button("完成，下一节");
  await button("完成并自测");
  await click(".answer");
  await button("继续下一门课");
  await page.waitForURL("**/#routes/visual/cut/0");
  await click(".routeContext a");
  await loc(".cmMap .done").first().waitFor();
  assert.match(await loc(".cmMap [aria-current]").textContent(), /剪/);
  await picture("map-mobile");
  await click(".pocketNav a[href='#portfolio']");
  await loc(".dayTiles").waitFor();
  assert.equal(await loc(".dayTiles button").count(), 28);
  await loc(".dayTiles button").last().click();
  await loc(".journal [role=status]").filter({ hasText: "3 节" }).waitFor();
  await picture("journal-mobile");
  await sizes();
  await page.getByLabel("作品标题").fill("摄影练习");
  await page.getByLabel("过程与收获").fill("仅自己可见的底稿");
  await button("保存作品");
  await page.getByText("作品已保存。").waitFor();
  await click(".journal a.primary");
  await page.getByText("编辑我的成果").first().waitFor();
  assert.equal(await page.getByText("仅自己可见的底稿").count(), 0);
  const route = await api(page, "learning-routes", {
    title: "我的摄影课",
    category: "摄影剪辑",
    shared: true,
    description: "摄影和剪辑",
    steps: [
      { kind: "course", id: "photo" },
      { kind: "course", id: "cut" },
    ],
  });
  await page.goto(url + "#custom-route/" + route.id);
  await loc(".cmMap .done").waitFor();
  await click(".cmMap [aria-current]");
  assert(page.url().includes("course/cut/0/route/"));
  await sizes();
  await picture("reading");
  await button("切换到日间模式");
  await page.waitForTimeout(400);
  await picture("reading-day");
  const learning = page;
  const before = learning.url();
  const popup = learning.waitForEvent("popup");
  await click(".siteTools .studioLink");
  page = await popup;
  page.setDefaultTimeout(7000);
  page.on("pageerror", (e) => errors.push(e.message));
  await loc(".studioTools").waitFor();
  assert.equal(learning.url(), before);
  assert.equal(new URL(page.url()).pathname, "/studio.html");
  await sizes();
  await loc("header input[type=file]").setInputFiles("../demo/cache.mp4");
  await page
    .getByRole("button", { name: "查看内容" })
    .first()
    .click({ timeout: 20000 });
  await loc("video").waitFor();
  await loc(".scroll .row").filter({ hasText: "缓存命中" }).click();
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime >= 16,
  );
  await click(".timeNotes>div:first-child button");
  await loc(".timeNotes textarea").fill("留意这个缓存命中示例");
  await button("保存笔记");
  const at = await loc(".timePin button").first().textContent();
  await button("编辑时间点笔记");
  await loc(".timeNotes textarea").fill("第二次读取时命中缓存");
  await button("保存笔记");
  const mediaId = (await loc("video").getAttribute("src")).split("/")[3];
  await loc("video").evaluate((v) => v.play());
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime > 17,
  );
  await page.reload();
  await button("媒体库");
  await click(".localResume .localItem button");
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime >= 16,
  );
  await page.goto(url + "?media=" + mediaId + "&t=12");
  await page.waitForFunction(
    () => Math.abs(document.querySelector("video")?.currentTime - 12) < 0.25,
  );
  assert.equal(new URL(page.url()).pathname, "/studio.html");
  await loc(".timePin").filter({ hasText: "第二次读取时命中缓存" }).waitFor();
  await click(".timePin button");
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime >= 16,
  );
  await loc(".timePin[aria-current]").waitFor();
  assert.equal(await loc(".timePin button").first().textContent(), at);
  await button("切换到深色模式");
  await sizes();
  await picture("video");
  assert.equal(await contrast("video"), 0);
  page.once("dialog", (d) => d.accept());
  await button("删除时间点笔记");
  await loc(".timePin").waitFor({ state: "detached" });
  await button("制作学习包");
  await loc(".cmMaker").waitFor();
  assert.equal(new URL(page.url()).pathname, "/");
  await click(".cmGenerator summary");
  await page
    .getByText(/片段 1/)
    .first()
    .waitFor({ state: "attached" });
  await page.close();
  page = learning;
  assert.equal(page.url(), before);
  console.log(
    "PASS lesson focus, guest login, persistence, scoped Q&A, saved evidence, maps, private journal, real video sync and annotation CRUD",
  );
}
async function contrast(label) {
  const weak = await page.evaluate(() => {
    const issues = new Set();
    const lum = (rgb) =>
      rgb
        .match(/[\d.]+/g)
        .slice(0, 3)
        .reduce((n, k, i) => {
          let x = Number(k) / 255;
          return (
            n +
            [0.2126, 0.7152, 0.0722][i] *
              (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
          );
        }, 0);
    for (const el of document.querySelectorAll("body *")) {
      if (
        !(el instanceof HTMLElement) ||
        !el.offsetHeight ||
        !el.innerText.trim() ||
        el.matches("[disabled],option") ||
        !Array.from(el.childNodes).some(
          (n) => n.nodeType === 3 && n.textContent.trim(),
        )
      )
        continue;
      const style = getComputedStyle(el);
      if (!parseFloat(style.fontSize)) continue;
      for (let p = el; p; p = p.parentElement) {
        const bg = getComputedStyle(p);
        if (bg.backgroundImage !== "none") break;
        if (bg.backgroundColor.startsWith("rgba")) continue;
        const a = lum(style.color) + 0.05,
          b = lum(bg.backgroundColor) + 0.05;
        if (Math.max(a, b) / Math.min(a, b) < 3)
          issues.add(
            (el.className || el.parentElement.className || el.tagName) +
              ":" +
              el.innerText.trim().slice(0, 7),
          );
        break;
      }
    }
    return [...issues].slice(0, 9);
  });
  if (weak.length) console.log("CONTRAST", label, weak.join(", "));
  return weak.length;
}
async function night() {
  await login("sunrise");
  if ((await loc("html").getAttribute("data-reading")) !== "night")
    await button("切换到深色模式");
  await api(page, "notes/photo", { chapter: 0, summary: "明暗之间，光影变换" });
  await api(page, "learning-routes", {
    title: "摄影入门",
    category: "摄影剪辑",
    shared: true,
    listed: true,
    description: "摄影和剪辑",
    steps: [
      { kind: "course", id: "photo" },
      { kind: "course", id: "cut" },
    ],
  });
  await api(page, "progress", {
    username: "sunrise",
    courses: {
      photo: { current: 1, done: [0], passed: false, updated: Date.now() },
    },
    recommendations: {},
    bookmarks: { photo: { saved: true, updated: Date.now() } },
  });
  await api(page, "recommendations", {
    title: "咖啡拉花",
    creator: "老师",
    category: "其他",
    reason: "练习拉花",
    url: "https://example.org/coffee",
    confirmedFree: true,
  });
  let issues = 0;
  for (const path of [
    "discover",
    "guide",
    "starter/packing",
    "pack-template/chart",
    "course/photo",
    "course/photo/0",
    "course/sheet/2",
    "course/english/1",
    "routes",
    "routes/visual",
    "garden/photo",
    "review",
    "practice",
    "plan",
    "today",
    "works",
    "notes",
    "settings",
    "portfolio",
    "packs",
    "pack-new",
    "route-plaza",
    "my-routes",
    "ask",
    "recommendations",
    "mine",
    "saved",
    "updates",
    "work",
    "work/tasks",
  ]) {
    await page.goto(url + "#" + path);
    if (path === "discover") await page.reload();
    await page.waitForTimeout(490);
    if (path === "routes/visual") {
      await button("分享路线");
      await loc(".shareDialog[open]").waitFor();
      issues += await contrast("share");
      await button("关闭分享");
    }
    if (
      path === "discover" ||
      path === "recommendations" ||
      path === "route-plaza"
    )
      await picture("night-" + path);
    issues += await contrast(path);
    for (const width of [320, 390, 1024]) {
      await page.setViewportSize({ width, height: 825 });
      await page.waitForTimeout(50);
      if (width === 390) issues += await contrast(path + " mobile");
      const spill = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      if (spill > 0) {
        issues++;
        console.log("OVERFLOW", path, width, spill);
        await picture("spill-" + path.replaceAll("/", "-"));
      }
    }
  }
  assert.equal(issues, 0, "night contrast and responsive layout");
  console.log("PASS night reading in 30 views, contrast and overflow");
}
async function offline() {
  const external = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) external.push(request.url());
  });
  await page.context().setOffline(true);
  await page.goto(new URL("./ClipMind.html", import.meta.url).href);
  await loc(".courseCard").first().waitFor();
  await click(".startHere a[href='#guide']");
  await loc(".handbook").waitFor();
  assert.equal(await loc(".handbook button").count(), 3);
  await click(".handbook a[href='#discover']");
  await click(".trialLink");
  await click(".flipPractice");
  assert.equal(await loc(".sampler a[href^='https://']").count(), 0);
  await click(".desktopLinks a[href='#routes']");
  await click("a[href='#routes/visual']");
  await click(".cmMap [aria-current]");
  await loc(".chapterHeading").waitFor();
  await page.waitForFunction(
    () => document.querySelector(".chapterHeading img")?.naturalWidth > 0,
  );
  await button("随课问答");
  await loc(".wingAdvice input").fill("白纸");
  await button("查找原文");
  await loc(".wingSource").first().waitFor();
  assert.equal(
    await loc(".wingDrawer button").filter({ hasText: "登录后提问" }).count(),
    0,
  );
  await page.keyboard.press("Escape");
  await page.getByRole("slider", { name: "光源位置" }).press("Home");
  await page.getByRole("slider", { name: "反光板补光" }).press("End");
  await loc(".labFoot [data-done=true]").waitFor();
  await button("专注阅读");
  await button("完成，下一节");
  await loc(".chapterHeading h1").filter({ hasText: "九宫格" }).waitFor();
  await sizes();
  await page.goto(
    new URL("./ClipMind.html#course/sheet/2", import.meta.url).href,
  );
  await page.getByLabel("E2 公式").fill('=SUMIF(B2:B5,"餐饮",C2:C5)');
  await loc(".microLab [data-done=true]").waitFor();
  assert.equal(await loc(".assignment").count(), 0);
  await page.goto(
    new URL("./ClipMind.html#course/english/0", import.meta.url).href,
  );
  await button("Could I have a small iced latte, please?");
  await loc(".microLab [data-done=true]").waitFor();
  assert.deepEqual(external, []);
  console.log(
    "PASS standalone file navigation, artwork, lesson and no network",
  );
}
async function polish() {
  await page.goto(url + "#discover");
  await loc(".courseCard")
    .filter({ hasText: "手机摄影" })
    .getByRole("button", { name: "收藏课程" })
    .click();
  await loc(".learnSearch input").fill("词条不存在xyz");
  await loc(".noCourse").waitFor();
  await click(".desktopLinks a[href='#garden']");
  await click(".sectionLinks a[href='#saved']");
  await loc(".courseCard").filter({ hasText: "手机摄影" }).waitFor();
  await page.goto(url + "#course/unknown");
  await click(".readingStatus a");
  await page.route("**/api/community/hub", (r) => r.abort(), { times: 1 });
  await page.goto(url + "#garden");
  await page.reload();
  await button("重新加载");
  await loc(".treePanel").waitFor();
  await login("longusername123456789");
  await sizes();
  await page.goto(url + "#ask/photo");
  await page.route("**/api/study/models", (r) => r.abort(), { times: 1 });
  await click(".qaSettings summary");
  await loc(".qa select").nth(1).selectOption("ollama");
  await button("改用原文摘录");
  await loc(".qa textarea").fill("白纸");
  await button("查找原文");
  await loc(".qaSource").first().waitFor();
  console.log(
    "PASS filter isolation, broken links, failure recovery, long username and model fallback",
  );
}
async function real() {
  await login("modeltest");
  await page.goto(url + "#course/photo/0");
  await button("随课问答");
  await click(".qaSettings summary");
  await loc(".qa select").nth(1).selectOption("ollama");
  await loc(".qa select").nth(2).selectOption("gemma3:1b");
  await loc(".qa textarea").fill(
    "请只用中文回答，根据课程，白纸越靠近杯子，暗部会怎样？",
  );
  await button("提问");
  const save = page.getByRole("button", { name: "保存为复习卡片" });
  await page.waitForFunction(
    () =>
      document.querySelector(".qaAnswer")?.getAttribute("aria-busy") ===
      "false",
    {},
    { timeout: 150000 },
  );
  const answer = await loc(".qaAnswer").textContent();
  console.log("Local answer", answer.slice(0, 270));
  assert.match(answer, /亮|明/);
  await save.click();
  await page.getByText("已保存为卡片", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.goto(url + "#practice");
  await page.reload();
  assert(
    Object.values((await api(page, "hub")).me.qaCards).some(
      (c) => c.answer === answer && c.sources.length,
    ),
  );
  console.log("PASS Ollama -> course Q&A -> cited review card -> reload");
}
async function coach() {
  await login("coachuser");
  await page.goto(url + "#course/photo/0");
  await button("完成，下一节");
  await button("完成，下一节");
  await button("完成并自测");
  await loc(".answer").nth(1).click();
  await page
    .getByText(/再试一次/)
    .first()
    .waitFor();
  await page.goto(url + "#today");
  await page.reload();
  await loc(".mentor").filter({ hasText: "先订正一道错题" }).waitFor();
  await sizes();
  if (process.argv.includes("real")) {
    await button("查看本机模型");
    await loc(".mentor select").selectOption("gemma3:1b");
    await button("生成 AI 周报");
    await loc(".coachResult,.mentor [role=alert]")
      .first()
      .waitFor({ timeout: 130000 });
    assert.ok(
      await loc(".coachResult").count(),
      await loc(".mentor").textContent(),
    );
    console.log(
      "Mentor",
      (await loc(".coachResult").textContent()).slice(0, 220),
    );
  }
  await click(".mentor a");
  await click(".answer");
  await page.goto(url + "#portfolio");
  await loc(".journalTrail a").first().waitFor();
  await button("制作成果海报");
  await loc(".poster select").selectOption("2");
  await loc(".poster img").waitFor();
  const dl = page.waitForEvent("download");
  await click(".poster a[download]");
  const file = await dl;
  await file.saveAs("../local/build/preview/achievement.png");
  assert.match(file.suggestedFilename(), /\.png$/);
  assert.equal(
    await loc(".poster img").evaluate((el) => el.naturalWidth),
    1080,
  );
  await page.keyboard.press("Escape");
  await click(".journalLine[href='#garden/photo']");
  await loc(".skyOrbit button").first().click();
  assert.notEqual(await loc(".skyOrbit strong").textContent(), "摄影");
  await loc(".skyLinks").scrollIntoViewIfNeeded();
  await picture("stars");
  await sizes();
  await page.goto(url + "#pack-new/photo");
  await click(".cmGenerator summary");
  await loc(".cmGenerator textarea")
    .first()
    .fill(
      "白纸越靠近杯子，暗部通常越亮。\n\n白纸越靠近杯子，暗部通常越亮。\n\n先摆好杯子。",
    );
  await button("按段拆分");
  await button("核对后续选文 · 最多 30 段");
  await page
    .getByText(/本批重复/)
    .first()
    .waitFor();
  if (process.argv.includes("real")) {
    await button("读取本机模型");
    await loc(".cmGenerator select").last().selectOption("gemma3:1b");
    await button("生成当前章节");
    await loc(".cmGenerator [role=status]")
      .filter({ hasText: /已加入 1 章|未完成|失败|不完整|超时|未返回/ })
      .waitFor({ timeout: 145000 });
    assert.match(
      await loc(".cmGenerator [role=status]").textContent(),
      /已加入 1 章/,
    );
    await page.reload();
    await click(".cmGenerator summary");
    await loc(".cmGenerator textarea")
      .first()
      .fill(
        "白纸越靠近杯子，暗部通常越亮。\n\n白纸越靠近杯子，暗部通常越亮。\n\n先摆好杯子。",
      );
    await button("按段拆分");
    await button("核对后续选文 · 最多 30 段");
    await loc(".matchList").filter({ hasText: "个人缓存" }).waitFor();
    await button("只加入匹配章节 · 跳过重复");
    await page.getByText(/复用或合并 1 章/).waitFor();
    assert.equal((await api(page, "analysis/stats")).generated, 1);
  }
  console.log(
    "PASS mentor guidance, mistakes, footprint, PNG, constellation, duplicate detection",
  );
}
async function content() {
  const { readFile } = await import("node:fs/promises");
  const catalog = JSON.parse(await readFile("catalog.json", "utf8"));
  assert.ok(catalog.length >= 30);
  await page.goto(url + "#discover");
  await click(".trialLink");
  await loc(".sampler .sampleSide").waitFor();
  await sizes();
  assert.equal(await loc(".sampler a[href^='https://']").count(), 6);
  await click(".sampler a[href='#starter/packing']");
  await click(".flipPractice");
  await loc(".flipPractice").filter({ hasText: "乘车" }).waitFor();
  await picture("starter");
  await button("下一张");
  await button("下一张");
  await button("试一题");
  await loc(".sampleChoice").nth(1).click();
  await loc(".sampler [role=status]").filter({ hasText: "再试一次" }).waitFor();
  await click(".sampleChoice");
  await loc(".sampler [role=status]").filter({ hasText: "答对了" }).waitFor();
  await click(".sampler a[href='#course/packing']");
  await button("开始学习");
  await button("完成，下一节");
  await button("完成，下一节");
  await button("完成并自测");
  await click(".answer");
  await page
    .getByText(/答对了/)
    .first()
    .waitFor();
  await login("explorer");
  await page.goto(url + "#starter/type");
  await click(".sampler a[href='#pack-template/type']");
  const title = await page.getByLabel("学习包标题").inputValue();
  assert.match(title, /字阶练习册/);
  await button("保存私密草稿");
  await page.waitForURL("**/#packs/mine");
  await page.getByText(title).first().waitFor();
  const updated = Date.now(),
    courses = {},
    bookmarks = {},
    reviews = {};
  for (const c of catalog) {
    assert.equal(c.lessons.length, 3);
    assert.ok(c.quiz[1][c.quiz[2]]);
    if (c.prompts) assert.equal(new Set(c.prompts).size, 3);
    courses[c.id] = { done: [0], passed: false, current: 1, updated };
    bookmarks[c.id] = { saved: true, updated };
    c.lessons.forEach(
      (_, i) =>
        (reviews[c.id + "/" + i] = {
          active: true,
          due: updated,
          updated,
          stage: 1,
        }),
    );
  }
  await api(page, "progress", {
    username: "explorer",
    courses,
    bookmarks,
    reviews,
    recommendations: {},
  });
  const other = await make();
  await login("explorer", other, false);
  const record = await api(other, "progress");
  assert.equal(Object.keys(record.reviews).length, catalog.length * 3);
  assert.equal(Object.keys(record.bookmarks).length, catalog.length);
  assert.equal(Object.keys(record.courses).length, catalog.length);
  await other.goto(url + "#saved");
  await other
    .locator(".courseCard")
    .nth(catalog.length - 1)
    .waitFor();
  await other.goto(url + "#garden/letters");
  await other.locator(".skyOrbit button").first().waitFor();
  await other.close();
  await page.goto(url + "#routes/trip");
  await loc(".cmMap [aria-current]").first().waitFor();
  await sizes();
  console.log(
    "PASS guest trial, real lesson, editable template, route, 2 sessions,",
    catalog.length,
    "courses and",
    catalog.length * 3,
    "reviews",
  );
}
async function entrance() {
  const loaded = [];
  page.on("request", (req) => {
    if (req.resourceType() === "script") loaded.push(req.url());
  });
  await page.goto(url);
  const enter = ".welcomeActions a[href='#discover']";
  await loc(".canvas.inView").first().waitFor();
  await loc(enter).first().waitFor();
  assert.ok(!loaded.some((x) => x.includes("/assets/main-")));
  await page.route("**/assets/main-*.js", (route) => route.abort(), {
    times: 1,
  });
  await click(enter);
  await page.getByText("学习平台加载失败").waitFor();
  await button("重新加载");
  await loc(".trialLink").waitFor();
  assert.ok(loaded.some((x) => x.includes("/assets/main-")));
  await page.goto(url + "#welcome");
  await loc(".canvas.inView").first().waitFor();
  await click(enter);
  await loc(".courseCard").first().waitFor();
  console.log(
    "PASS deferred startup, recovery after failed script request, return navigation",
  );
}
async function layout() {
  const requests = [];
  page.context().on("request", (r) => {
    if (r.url().startsWith(url)) requests.push(r.url().slice(url.length));
  });
  await page.goto(url + "#discover");
  await loc(".courseCard").first().waitFor();
  await page.waitForTimeout(510);
  await picture("discover-updated");
  await sizes();
  await click(".startHere a[href='#guide']");
  await loc(".handbook").waitFor();
  await page.waitForTimeout(510);
  await picture("guide");
  await sizes();
  for (const key of [
    "选课与续学",
    "知识卡片",
    "学习包和问答",
    "分享与共学",
    "本地工作台",
    "第一次来",
  ]) {
    await button(key, loc(".handbook"));
    assert.ok(
      await loc(".handbook article img").evaluate(async (img) => {
        await img.decode();
        return img.naturalWidth > 500;
      }),
    );
  }
  await click(".handbook .primary");
  await click(".sampler a[href='#discover']");
  await loc(".courseCard").first().waitFor();
  assert.equal(await loc(".courseCard").count(), 8);
  while (await loc(".nextShelf button").count())
    await click(".nextShelf button");
  const art = await loc(".courseCard img").evaluateAll(async (imgs) =>
    Promise.all(
      imgs.map(async (i) => {
        i.loading = "eager";
        await i.decode();
        return i.src;
      }),
    ),
  );
  assert.equal(new Set(art).size, 30);
  assert.ok(
    !requests.some((p) => p.includes("/studio-") || p.startsWith("api/media")),
  );
  await button("生活技能");
  await loc(".learnSearch input").fill("行李");
  const dropdown = loc(".catalogHead select");
  assert.equal(
    await dropdown.evaluate((el) => getComputedStyle(el).appearance),
    "base-select",
  );
  await dropdown.click();
  await page.waitForTimeout(250);
  await picture("dropdown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal(await dropdown.inputValue(), "最近学习");
  const original = page.url();
  // Click where a user sees the sticky link. Locator.click() first scrolls
  // it into the padded content area, which changes the position being tested.
  await page.setViewportSize({ width: 1366, height: 720 });
  await page.mouse.wheel(0, 600);
  await page.waitForFunction(
    () =>
      scrollY > 0 && scrollY + innerHeight >= document.body.scrollHeight - 1,
  );
  const link = await loc(".siteTools .studioLink").boundingBox();
  assert.ok(link && link.y >= 0 && link.y < 76);
  const scrolled = await page.evaluate(() => scrollY);
  const popup = page.waitForEvent("popup");
  const next = requests.length;
  await page.mouse.click(link.x + link.width / 2, link.y + link.height / 2);
  const studio = await popup;
  studio.setDefaultTimeout(7000);
  studio.on("pageerror", (e) => errors.push(e.message));
  await studio.locator(".studioIntro").waitFor();
  await studio.waitForTimeout(500);
  assert.equal(new URL(studio.url()).pathname, "/studio.html");
  assert.ok(
    !requests
      .slice(next)
      .some(
        (p) => p.startsWith("api/community") || p.startsWith("assets/main-"),
      ),
  );
  await picture("workspace", studio);
  await sizes(studio);
  await button("工作台使用指南", studio);
  await studio.locator(".studioHelp[open]").waitFor();
  await studio.keyboard.press("Escape");
  await button("任务中心", studio);
  await button("媒体库", studio);
  const closed = studio.waitForEvent("close");
  await button("返回学习页", studio);
  await closed;
  assert.equal(page.url(), original);
  assert.equal(await page.evaluate(() => scrollY), scrolled);
  assert.equal(await loc(".learnSearch input").inputValue(), "行李");
  assert.equal(await dropdown.inputValue(), "最近学习");
  assert.equal(await loc(".categories .selected").textContent(), "生活技能");
  assert.equal(await loc(".courseCard").count(), 1);
  await page.goto(url + "#discover");
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  await loc(".trialLink").waitFor();
  await page.waitForTimeout(500);
  await picture("discover-phone");
  await button("打开导航");
  await loc(".mobileMenu .studioLink").waitFor();
  await page.keyboard.press("Escape");
  console.log(
    "PASS standalone studio tab, stable filters, one-to-one course artwork, keyboard picker and guide",
  );
}
async function accountFlow() {
  await page.goto(url + "#course/photo");
  await button("写一份笔记");
  const summary = loc("#course-community textarea");
  await summary.fill("观察光线，再确定主体。");
  await button("登录后发布");
  await enterAccount("notewriter", page, true);
  await loc("#course-community .communityEditor")
    .filter({ hasText: "notewriter" })
    .waitFor();
  assert.equal(await summary.inputValue(), "观察光线，再确定主体。");
  const logout = async () => {
    await click("#progress-account summary");
    await button("退出账号");
    await loc("#progress-account summary")
      .filter({ hasText: "登录同步进度" })
      .waitFor();
    await page.keyboard.press("Escape");
  };
  await logout();
  await summary.waitFor({ state: "detached" });
  await page.goto(url + "#recommendations");
  await button("推荐课程");
  await enterAccount("notewriter", page, false);
  await loc(".recommendForm").waitFor();
  await logout();
  await loc(".recommendForm").waitFor({ state: "detached" });
  await page.goto(url + "#my-routes");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("登录后创建路线");
  await loc("#progress-account[open]").waitFor();
  await page.keyboard.press("Escape");
  await loc("#progress-account[open]").waitFor({ state: "detached" });
  console.log(
    "PASS shared account menu, guest note preservation and draft cleanup on logout",
  );
}
async function navigation() {
  await page.goto(url + "#discover");
  await loc(".trialLink").waitFor();
  assert.deepEqual(await loc(".desktopLinks>a").allTextContents(), [
    "发现",
    "学习",
    "社区",
    "知识库",
    "我的",
  ]);
  await click(".desktopLinks a[href='#today']");
  await click(".sectionLinks a[href='#routes']");
  await click("a[href='#routes/visual']");
  await click(".cmMap [aria-current]");
  await button("完成，下一节");
  await click(".desktopLinks a[href='#discover']");
  await button("接着学");
  await loc(".chapterHeading h1").filter({ hasText: "九宫格" }).waitFor();
  await login("galleryowner");
  await loc(".nextStep").waitFor();
  await picture("returning");
  await click(".desktopLinks a[href='#portfolio']");
  await page.getByLabel("作品标题").fill("初夏的树影");
  await page.getByLabel("过程与收获").fill("练习窗边的自然光");
  await button("保存作品");
  await button("公开作品");
  await page.getByRole("button", { name: "分享到作品广场" }).waitFor();
  const other = await make();
  await other.goto(url + "#works");
  await other.getByText(/第一件作品/).waitFor();
  assert.equal((await api(other, "hub/works")).length, 0);
  await button("分享到作品广场");
  await page.getByRole("button", { name: "移出作品广场" }).waitFor();
  await other.reload();
  await other
    .getByRole("heading", { name: "初夏的树影", exact: true })
    .waitFor();
  await sizes(other);
  await button("转为私密");
  await page.getByRole("button", { name: "公开作品", exact: true }).waitFor();
  assert.equal((await api(other, "hub/works")).length, 0);
  await other.close();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const id of ["today", "packs", "garden", "portfolio", "discover"]) {
    await click(".pocketNav a[href='#" + id + "']");
    await page.waitForURL("**/#" + id);
    await loc(".pocketNav [aria-current][href='#" + id + "']").waitFor();
  }
  await page.waitForTimeout(550);
  const navRect = await loc(".pocketNav").boundingBox();
  assert.ok(navRect && navRect.y >= 750 && navRect.height <= 94);
  await picture("returning-phone");
  await click(".pocketNav a[href='#portfolio']");
  await click(".sectionLinks a[href='#settings']");
  await button("管理同步与账号");
  await loc("#progress-account[open]").waitFor();
  await page.keyboard.press("Escape");
  console.log(
    "PASS five destinations, return task, guest resume, opt-in public gallery and account settings",
  );
}
async function labs() {
  await page.goto(url + "#course/sheet/0");
  const input = (s) => page.getByLabel(s, { exact: true });
  const good = () => loc(".microLab [data-done=true]").waitFor();
  const explain = (s) =>
    loc(".labFoot [role=status]").filter({ hasText: s }).waitFor();
  await input("C4 金额").fill("22元");
  await explain("非负金额");
  await input("C4 金额").fill("22");
  await good();
  assert.equal(await loc(".formula output").textContent(), "¥46.00");
  await button("完成，下一节");
  // The next lab reuses the E2 label. Wait for the new worksheet before editing.
  await loc(".microLab").filter({ hasText: "补上漏掉的一行" }).waitFor();
  await input("E2 公式").fill("=SUM(C2:C4) ");
  await explain("高亮");
  await input("E2 公式").fill("=sum(C2:C5)");
  await good();
  await input("C3 金额").fill("8");
  assert.equal(await loc(".formula output").textContent(), "¥58.00");
  await button("完成，下一节");
  await loc(".microLab").filter({ hasText: "算一算吃饭花了多少" }).waitFor();
  await input("E2 公式").fill('=SUMIF(B2:B4,"餐饮",C2:C5)');
  await explain("同一行");
  await input("E2 公式").fill('=SUMIF(B2:B5,"餐饮",C2:C5)');
  await good();
  assert.equal(await loc(".formula output").textContent(), "¥40.00");
  await loc(".microLab").scrollIntoViewIfNeeded();
  await picture("lab-sheet");
  await sizes();
  await button("重来");
  assert.equal(await loc(".formula output").textContent(), "¥16.00");
  await page.goto(url + "#course/english/0");
  await button("看看中文意思");
  await click(".replyList button");
  await explain("大杯");
  await button("Could I have a small iced latte, please?");
  await good();
  await button("完成，下一节");
  await button("To go, please.");
  await button("No, thanks.");
  await good();
  await button("完成，下一节");
  await button("Actually, could you make that a medium?");
  await button("Just a medium iced latte to go, thanks.");
  await good();
  await button("机场");
  await button("To Shanghai, please.");
  await button("I'd like to check one suitcase.");
  await button("A window seat, please.");
  await good();
  await button("酒店");
  await button("Yes, under the name Lin.");
  await button("Is breakfast included?");
  await good();
  await page.setViewportSize({ width: 390, height: 844 });
  await loc(".microLab").scrollIntoViewIfNeeded();
  await picture("lab-phone");
  await sizes();
  await login("studentlab");
  await page.goto(url + "#course/photo/0");
  await input("光源位置").press("Home");
  await input("反光板补光").press("End");
  await good();
  await button("完成，下一节");
  const scene = loc(".cameraScene");
  await scene.scrollIntoViewIfNeeded();
  const rect = await scene.boundingBox();
  await page.mouse.move(rect.x + rect.width * 0.56, rect.y + rect.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 3, rect.y + rect.height * 0.6, {
    steps: 10,
  });
  await page.mouse.up();
  await good();
  await picture("lab-camera");
  await button("重来");
  await input("横向位置").press("Home");
  await explain("向右");
  await button("给我提示");
  await loc(".labHint").waitFor();
  await button("完成，下一节");
  await input("曝光").press("Home");
  await input("曝光").press("PageUp");
  for (let i = 0; i < 16; i++) await input("曝光").press("ArrowRight");
  await input("背景虚化").press("End");
  await good();
  await click(".assignment summary");
  await sizes();
  await input("我的实践心得").fill("左侧入光，杯柄朝右。");
  await loc(".assignment input[type=file]").setInputFiles(
    "public/art/photo.webp",
  );
  await button("保存为私密作品");
  await click(".assignment a");
  await loc(".cmTile").filter({ hasText: "左侧入光" }).first().waitFor();
  const work = Object.values((await api(page, "hub")).me.works).find(
    (w) => w.course === "photo",
  );
  assert.equal(work.published, false);
  assert.equal(work.mime, "image/webp");
  await click(".cmTile a[href='#course/photo']");
  await page.waitForURL("**/#course/photo");
  console.log(
    "PASS nine interactive lessons, corrected totals, three dialogues, camera drag + keyboard and private assignment",
  );
}
async function wing() {
  const sent = [];
  page.on("request", (r) => {
    if (r.url().endsWith("assistant/ask")) sent.push(r.url());
  });
  await page.goto(url + "#discover");
  await button("小翼学习助手");
  await loc(".wingAdvice a[href='#starter']").waitFor();
  await page.waitForTimeout(430);
  await picture("wing-first");
  await button("查资料与提问");
  const q = loc(".wingAdvice input");
  await q.fill("zznomatchzz");
  await button("查找原文");
  await loc(".wingAdvice [role=status]")
    .filter({ hasText: "没找到" })
    .waitFor();
  await q.fill("白纸补光");
  await button("查找原文");
  await click(".wingSource[href='#course/photo/0']");
  await loc(".chapterHeading").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await button("小翼学习助手");
  await click(".wingAdvice details summary");
  await loc(".wingAdvice details p").first().waitFor();
  await page.waitForTimeout(440);
  await picture("wing-hint");
  await sizes();
  await page.keyboard.press("Escape");
  assert.equal(await loc("dialog[open]").count(), 0);
  await page.goto(url + "#course/photo/3");
  await loc(".answer").nth(2).click();
  await click(".wingQuiz summary");
  await loc(".wingQuiz details p").waitFor();
  await click(".answer");
  await click(".wingQuiz summary");
  assert.equal(await loc(".wingQuiz li").count(), 3);
  assert.equal(sent.length, 0);
  await page.goto(url + "#ask/photo");
  await loc(".wingAdvice input").fill("补光");
  await button("查找原文");
  await loc(".wingSource").first().waitFor();
  assert.equal(sent.length, 0);
  await login("wingtester");
  await button("小翼学习助手");
  await button("查资料与提问");
  await loc(".wingDrawer .qa textarea").fill("白纸");
  await click(".qaSettings summary");
  const source = loc(".qa select").first(),
    mode = loc(".qa select").nth(1);
  await mode.selectOption("deepseek");
  await loc(".qa input[type=password]").waitFor();
  assert.equal(await loc(".qa fieldset>.primary").isDisabled(), true);
  await source.selectOption("media");
  assert.equal(await mode.inputValue(), "extract");
  assert.equal(await loc(".qa input[type=password]").count(), 0);
  assert.equal(sent.length, 0);
  await source.selectOption("photo");
  await loc(".qaSettings[open]").waitFor();
  await button("查找原文");
  await loc(".qaSource").first().waitFor();
  await button("保存为复习卡片");
  await page.getByText("已保存为卡片", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await button("小翼学习助手");
  await click(".wingAdvice a[href='#practice']");
  await page.waitForURL("**/#practice");
  await page.goto(url + "#settings");
  await page.getByLabel("默认回答方式").selectOption("ollama");
  await page.route("**/api/study/models", (r) => r.abort(), { times: 1 });
  await page.goto(url + "#course/photo/0");
  await button("随课问答");
  await button("直接查原文");
  assert.equal(await mode.inputValue(), "extract");
  assert.equal(sent.length, 1);
  await page.keyboard.press("Escape");
  await page.goto(url + "#settings");
  await page.getByLabel("默认回答方式").selectOption("extract");
  const pack = (note) => ({
    title: "小翼来源示例",
    summary: "光线对比",
    chapters: [{ name: "日落", note }],
  });
  await api(page, "hub/save", {
    username: "wingtester",
    course: "photo",
    draft: pack("onlyprivatedraft"),
    content: pack("goldenhour 让金色光线进入镜头"),
    confirmed: true,
    publish: true,
  });
  const visitor = await make();
  await visitor.goto(url + "#ask/photo");
  const guestSearch = visitor.locator(".wingAdvice input");
  await guestSearch.fill("goldenhour");
  await button("查找原文", visitor);
  await visitor
    .locator(".wingSource")
    .filter({ hasText: "金色光线" })
    .first()
    .waitFor();
  await guestSearch.fill("onlyprivatedraft");
  await button("查找原文", visitor);
  await visitor.getByText(/暂时没找到/).waitFor();
  // Advance a guest's last-visited date without changing the computer clock.
  await visitor.evaluate(() =>
    localStorage.setItem(
      "clipmind.learning.1",
      JSON.stringify({
        photo: { updated: Date.now() - 4 * 86400000, current: 1, done: [0] },
      }),
    ),
  );
  await visitor.goto(url + "#discover");
  await visitor.reload();
  await visitor.locator(".nextStep").waitFor();
  await button("小翼学习助手", visitor);
  await visitor.getByText(/隔了 4 天/).waitFor();
  await visitor.locator(".wingAdvice a[href='#course/photo/1']").click();
  await visitor
    .locator(".chapterHeading h1")
    .filter({ hasText: "九宫格" })
    .waitFor();
  await visitor.close();
  console.log(
    "PASS Wing orientation, offline quotes, hints, recap, explicit cloud consent, local fallback and review links",
  );
}
async function meadow() {
  await page.goto(url + "#garden");
  await click(".firstSeed");
  await page.goto(url + "#course/photo");
  await button("收藏课程");
  await page.goto(url + "#garden");
  await loc(".firstSeed").waitFor();
  await login("meadowreader");
  await page.goto(url + "#course/photo");
  await button("开始学习");
  await page.goto(url + "#garden");
  await loc('.plantRow a[aria-label$="种子"]').waitFor();
  await click(".plantRow a");
  await click(".treeInspect a");
  await button("完成，下一节");
  await page.goto(url + "#garden");
  await loc('.plantRow a[aria-label$="1 片叶"]').waitFor();
  await click(".plantRow a");
  await click(".treeInspect a");
  await button("完成，下一节");
  await button("完成并自测");
  await loc(".answer").first().click();
  await click("a[href='#garden/photo']");
  await loc('.plantRow a[aria-label$="已开花"]').waitFor();
  await page.goto(url + "#portfolio");
  await page.getByLabel("作品标题").fill("绿叶");
  await page.getByLabel("过程与收获").fill("仅自己可见的练习");
  await button("保存作品");
  await page.getByText("作品已保存。").waitFor();
  // Older calendar days and several other courses are fixtures. The real lesson above supplies today's activity.
  const now = new Date();
  const day = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
  for (const dt of [1, 2, 3])
    await api(page, "hub/event", {
      username: "meadowreader",
      key: "course/photo/0",
      day: day(new Date(now.getFullYear() - 1, 9, dt)),
      type: "review",
      right: true,
    });
  await api(page, "learning-routes", {
    title: "我的绿叶路线",
    category: "摄影剪辑",
    shared: false,
    description: "练习",
    steps: [
      { kind: "course", id: "photo" },
      { kind: "course", id: "cut" },
    ],
  });
  await api(page, "progress", {
    username: "meadowreader",
    courses: Object.fromEntries(
      ["cut", "english", "sheet", "listen", "recall"].map((id, i) => [
        id,
        {
          done: [0, 1, 2],
          passed: true,
          current: 3,
          updated: Date.now() - 60000 - i,
        },
      ]),
    ),
    recommendations: {},
  });
  const other = await make();
  await login("meadowreader", other, false);
  await page.close();
  page = other;
  await page.goto(url + "#garden");
  await loc(".laurel").waitFor();
  await loc(".gardenCopy small").filter({ hasText: "最长 3 天" }).waitFor();
  await loc(".windmill").waitFor();
  assert.equal(await loc(".firefly").count(), 9);
  assert.equal(await loc(".plantRow a").count(), 4);
  await button("下一组植物");
  assert.equal(await loc(".plantRow a").count(), 2);
  await button("上一组植物");
  const witnessed = new Set();
  for (let i = 0; i < 4; i++) {
    await button("切换季节");
    witnessed.add(await loc(".gardenWindow").getAttribute("data-season"));
  }
  assert.equal(witnessed.size, 4);
  await button("暂停花园动画");
  assert.equal(
    await loc(".flock").evaluate(
      (el) => getComputedStyle(el).animationPlayState,
    ),
    "paused",
  );
  await button("继续花园动画");
  await click(".gardenBar button");
  await page.getByText("我的绿叶路线").waitFor();
  assert.ok(
    await loc(".badges svg")
      .first()
      .evaluate((el) => el.getBoundingClientRect().width >= 40),
  );
  await page.setViewportSize({ width: 320, height: 820 });
  assert.ok(
    await loc(".plantRow a span").evaluateAll((nodes) =>
      nodes.every(
        (n) => n.scrollWidth <= n.clientWidth && n.innerText.length === 2,
      ),
    ),
  );
  await sizes();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(450);
  await picture("meadow");
  await page.setViewportSize({ width: 360, height: 800 });
  await picture("meadow-phone");
  await button("学习报告");
  await loc(".almanac dl").waitFor();
  assert.equal(await loc(".almanac dd").nth(2).textContent(), "3 节次");
  await button("上个月");
  await loc(".almanac [role=status]").waitFor();
  await button("下个月");
  await button("年度回顾");
  await button("上一年");
  assert.equal(await loc(".almanac dd").first().textContent(), "3 天");
  assert.equal(await loc(".almanac dd").nth(3).textContent(), "3 次");
  await button("制作分享海报");
  await loc(".poster img").waitFor();
  const png = page.waitForEvent("download");
  await click(".poster a[download]");
  assert.match((await png).suggestedFilename(), /\.png$/);
  await page.keyboard.press("Escape");
  await sizes();
  console.log(
    "PASS seed, leaf, bloom, decorative windmill, route tree, 4 seasons, pause, account sync, month/year and poster",
  );
}
async function exchange() {
  await login("pineauthor");
  await page.goto(url + "#recommendations");
  await button("推荐课程");
  await page.getByLabel("课程名称").fill("一张有温度的照片");
  await page.getByLabel("原作者或机构").fill("松林课堂");
  await page
    .getByLabel("原课程链接")
    .fill("https://www.bilibili.com/video/BVtest1234/");
  await loc(".recommendForm select").first().selectOption("摄影剪辑");
  await page.getByLabel("课程难度").selectOption("零基础");
  await page.getByLabel("适合人群").fill("第一次拍静物的同学");
  await page.getByLabel("学习建议", { exact: true }).fill("先看看台灯");
  await page.getByLabel("为什么值得学").fill("有手机就能试");
  await loc(".recommendCheck input").check();
  await sizes();
  await button("发布推荐");
  await page.getByText("课程推荐已发布。").waitFor();
  await button("编辑学习建议");
  await page.getByLabel("学习建议", { exact: true }).fill("先看第二章的侧光");
  await button("保存学习建议");
  await page.getByText("学习建议已更新。").waitFor();
  await page.getByLabel("搜索推荐课程").fill("静物");
  await page.getByLabel("按难度筛选").selectOption("进阶");
  await page.getByText("没有符合条件的推荐。").waitFor();
  await page.getByLabel("按难度筛选").selectOption("零基础");
  await click(".recommendedCourse a[href^='#recommendations/']");
  await button("写一份笔记");
  await page.getByLabel(/章节名称/).fill("第二章");
  await page.getByLabel(/视频时间点/).fill("03:20");
  await page.getByLabel("公开摘要").fill("灯在左前方");
  await button("公开发布");
  await loc(".externalAnchor a[href*='t=200']").first().waitFor();
  await sizes();
  await picture("courseguide");
  const source = page.url().split("#recommendations/")[1];
  await api(page, "learning-routes", {
    title: "两种侧光",
    category: "摄影剪辑",
    shared: true,
    listed: true,
    description: "看看太阳和灯光",
    steps: [
      { kind: "course", id: "photo" },
      { kind: "recommendation", id: source },
    ],
  });
  await page.goto(url + "#portfolio");
  await page.getByLabel("关联学习课程").selectOption("photo");
  await page.getByLabel("作品标题").fill("午后咖啡");
  await page.getByLabel("过程与收获").fill("用白纸来补光");
  await button("保存作品");
  await button("公开作品");
  await button("分享到作品广场");
  await button("分享作品");
  const link = await loc(".shareDialog[open] input").inputValue();
  assert.ok(link.includes("#works/"));
  await button("关闭分享");
  const visitor = await make();
  await visitor.goto(url + "#works");
  await visitor.getByLabel("搜索作品").fill("午后");
  await visitor.getByLabel("作品分类").selectOption("摄影剪辑");
  await sizes(visitor);
  await visitor.locator(".workLesson a[href='#routes/visual']").first().click();
  await visitor.locator(".cmMap").waitFor();
  await visitor.goto(link);
  await visitor.locator(".workLesson a.primary").click();
  await visitor.waitForURL("**/#course/photo");
  await button("更改关联课程");
  await loc(".editWorkCourse select").selectOption("external-" + source);
  await button("保存关联");
  await loc(".workLesson a[href='#recommendations/" + source + "']").waitFor();
  await visitor.goto(link);
  await visitor.locator(".workLesson a[href^='#custom-route/']").waitFor();
  await visitor.setViewportSize({ width: 390, height: 820 });
  await visitor.waitForTimeout(550);
  await picture("workleaf", visitor);
  await button("移出作品广场");
  await page.getByRole("button", { name: "分享到作品广场" }).waitFor();
  await visitor.evaluate(() => window.dispatchEvent(new Event("focus")));
  await visitor.getByText("这件作品暂未在广场展示。").waitFor();
  await visitor.reload();
  await visitor.getByText("这件作品暂未在广场展示。").waitFor();
  assert.equal(await visitor.getByText("午后咖啡").count(), 0);
  await visitor.close();
  await page.goto(url + "#recommendations/" + source);
  await button("撤回推荐");
  await page.getByText("链接所指的推荐不可见。").waitFor();
  console.log(
    "PASS course guide editing, difficulty, 03:20 note, gallery filtering, built-in & community routes, revoke shared link",
  );
}
async function editions() {
  await login("packeditor");
  await page.goto(url + "#pack-new/photo");
  const text = "转到窗户侧面，观察杯壁，然后用一张白纸提亮暗面。";
  const setPart = async (name, note) => {
    await page.getByLabel("章节标题").fill(name);
    await page.getByLabel("章节笔记").fill(note);
  };
  await page.getByLabel("学习包标题").fill("从窗口开始拍照");
  await page.getByLabel("课程总结").fill("一扇窗和一只杯子");
  await setPart("窗边", text);
  await button("＋ 添加章节");
  await setPart("私密备忘", text);
  await button("选择内容并预览");
  await loc(".similarNote").waitFor();
  await page.getByLabel(/2. 私密备忘/).uncheck();
  assert.equal(await loc(".similarNote").count(), 0);
  const publish = async () => {
    await page.getByLabel("我已逐项人工校对").check();
    await page.getByLabel(/我已核对预览/).check();
    await button("确认发布");
    await page.waitForURL("**/#pack/*");
    await loc(".cmChapter").first().waitFor();
  };
  await publish();
  const permalink = page.url();
  const reader = await make();
  await login("leafreader", reader);
  await reader.goto(permalink);
  await button("讲解清晰 4 分", reader);
  await button("内容准确 5 分", reader);
  await button("练习实用 3 分", reader);
  await button("提交评分", reader);
  await reader.getByText("评分已保存。").waitFor();
  await reader.reload();
  await reader.getByRole("button", { name: "更新评分" }).waitFor();
  await button("撤销评分", reader);
  await reader.getByText("已撤销本版评分。").waitFor();
  await reader
    .getByLabel("提供纠错或举报理由")
    .fill("私下反馈在背光面增加一张纸");
  await reader.getByLabel(/采纳时允许/).check();
  await button("提交补充", reader);
  await reader.getByText("建议已发送给作者。").waitFor();
  await sizes(reader);
  await reader.goto(url + "#pack-new/photo");
  await reader.getByLabel("学习包标题").fill("另一份示例");
  await reader.getByLabel("课程总结").fill("练习");
  await reader.getByLabel("章节标题").fill("示例");
  await reader.getByLabel("章节笔记").fill(text + "再看。");
  await button("选择内容并预览", reader);
  await reader.locator(".similarNote a").waitFor();
  await click("a[href^='#pack-edit/']");
  await loc(".authorInbox input").check();
  await setPart("窗边", text + "试着改变白纸到杯子的距离。");
  await button("选择内容并预览");
  await publish();
  await reader.goto(permalink);
  await reader
    .locator(".mySuggestion")
    .filter({ hasText: "已被 v2 采纳" })
    .waitFor();
  await reader.close();
  const guest = await make();
  await page.close();
  page = guest;
  await page.goto(permalink);
  await click(".sourceNote summary");
  await loc(".sourceNote a[href='#contributor/leafreader']").waitFor();
  await button("历史版本");
  await loc(".editionDiff article").filter({ hasText: "改变白纸" }).waitFor();
  assert.doesNotMatch(await loc("body").innerText(), /私密备忘|私下反馈/);
  await button("v1");
  await page.getByText(/正在预览历史版本/).waitFor();
  assert.equal(await loc(".readerRating").count(), 0);
  await button("返回最新版");
  await loc(".readerRating").waitFor();
  await sizes();
  await loc(".editionDiff").scrollIntoViewIfNeeded();
  await picture("diff");
  if ((await loc("html").getAttribute("data-reading")) !== "night")
    await button("切换到深色模式");
  await page.setViewportSize({ width: 360, height: 840 });
  await loc(".editionDiff").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await picture("diffphone");
  assert.equal(
    await loc(".editionDiff select")
      .first()
      .evaluate((el) => getComputedStyle(el).resize),
    "none",
  );
  assert.equal(await contrast("editions"), 0);
  console.log(
    "PASS real publication, hidden chapter, duplicate alert, signed feedback, rating, consent, anonymous visitor diff",
  );
}
async function metrics() {
  await login(
    "owner",
    page,
    process.argv.length > 2 && !process.argv.includes("admin"),
  );
  await page.goto(url + "#admin");
  await button("数据分析");
  await loc(".insights").waitFor();
  await button("开启实验");
  await button("确认开启");
  await loc(".splitTest b").filter({ hasText: "进行中" }).waitFor();
  const learner = await make();
  await login("measures", learner);
  const cta = learner.locator(".trialLink[data-group]");
  await cta.waitFor();
  const group = await cta.getAttribute("data-group");
  assert.ok(["A", "B"].includes(group));
  await api(learner, "admin", undefined, 403);
  await cta.click();
  await learner.waitForURL(
    "**/#" + (group === "B" ? "course/photo/0" : "starter"),
  );
  await learner.goto(url + "#course/sheet/0");
  const input = learner.getByLabel("C4 金额", { exact: true });
  await input.fill("22元");
  await input.fill("22");
  await learner.locator(".microLab [data-done=true]").waitFor();
  await input.fill("23");
  await input.fill("22");
  await button("完成，下一节", learner);
  await learner.locator(".chapterHeading h1").waitFor();
  const other = await make();
  await login("measures", other, false);
  await other.locator('.trialLink[data-group="' + group + '"]').waitFor();
  assert.equal((await api(other, "hub")).me.learningSignals, undefined);
  const result = (await api(page, "admin")).data.insights;
  assert.deepEqual(result.groups[group], [1, 1]);
  assert.deepEqual(result.practice["sheet/0"], [1, 1]);
  assert.equal(result.eligible[0], 0);
  await button("刷新数据");
  await loc(".splitTest").getByText("1 / 1", { exact: true }).waitFor();
  await page.getByLabel("分析课程").selectOption("sheet");
  await click(".insightSteps summary");
  await loc(".insightSteps")
    .filter({ hasText: "练习通过 1 / 1" })
    .first()
    .waitFor();
  await loc(".insights").scrollIntoViewIfNeeded();
  await picture("metrics");
  await sizes();
  if ((await loc("html").getAttribute("data-reading")) !== "night")
    await button("切换到深色模式");
  await page.setViewportSize({ width: 360, height: 845 });
  await loc(".splitTest").scrollIntoViewIfNeeded();
  await page.waitForTimeout(440);
  await picture("experiment");
  assert.ok(
    await page.evaluate(() => {
      const toast = document.querySelector(
        ".ops .cmHero [role=status]:not(:empty)",
      );
      return (
        !toast ||
        toast.getBoundingClientRect().bottom <=
          document.querySelector(".pocketNav").getBoundingClientRect().top
      );
    }),
  );
  assert.equal(await contrast("experiment"), 0);
  await button("结束实验");
  await button("确认结束");
  await loc(".splitTest b").filter({ hasText: "已结束" }).waitFor();
  await other.reload();
  await other.locator(".trialLink").waitFor();
  assert.equal((await api(other, "hub")).group, undefined);
  await learner.close();
  await other.close();
  console.log(
    "PASS administrator experiment, first lesson, retry deduplication, retention window, two sessions, stop and layout",
  );
}
async function pwa() {
  // Chrome won't install apps in incognito. An empty path makes a disposable
  // profile, independent of both the learner's browser and the other journeys.
  const profile = await chromium.launchPersistentContext("", {
    channel: process.env.CLIPMIND_BROWSER || "chrome",
    viewport: { width: 1366, height: 900 },
  });
  const original = page;
  try {
    page = await profile.newPage();
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(8000);
    await offlineJourney();
  } catch (error) {
    await picture("pwa-failure");
    throw error;
  } finally {
    page = original;
    await profile.close();
  }
}
async function offlineJourney() {
  const requests = [];
  page.on("request", (req) => requests.push(req.url()));
  await page.goto(url + "#discover");
  await loc(".courseCard").first().waitFor();
  assert.ok(
    !requests.some(
      (s) => /assets\/(admin|garden)-/.test(s) || s.endsWith("offline.html"),
    ),
  );
  await page.keyboard.press("Tab");
  assert.equal(
    await loc(".skipReader").evaluate((b) => b === document.activeElement),
    true,
  );
  await page.keyboard.press("Enter");
  assert.ok(await loc("main").evaluate((m) => m === document.activeElement));
  await click(".helpLink");
  await loc(".travelKit").scrollIntoViewIfNeeded();
  await sizes();
  await button("保存离线短课");
  await loc(".travelKit [role=status]")
    .filter({ hasText: "已保存" })
    .waitFor({ timeout: 15000 });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Page.enable");
  const manifest = await devtools.send("Page.getAppManifest");
  assert.deepEqual(manifest.errors, []);
  assert.equal(JSON.parse(manifest.data).start_url, "/#discover");
  const { installabilityErrors } = await devtools.send(
    "Page.getInstallabilityErrors",
  );
  assert.deepEqual(installabilityErrors, []);
  await devtools.detach();
  await page.setViewportSize({ width: 390, height: 810 });
  await loc(".travelKit").scrollIntoViewIfNeeded();
  await picture("pwa");
  await page.route("**/offline.html", (route) => route.abort(), { times: 1 });
  await button("更新离线短课");
  await loc(".travelKit [role=status]")
    .filter({ hasText: "未能保存" })
    .waitFor();
  assert.deepEqual(
    await page.evaluate(async () =>
      (await (await caches.open("clipmind-lessons-v1")).keys()).map(
        (r) => new URL(r.url).pathname,
      ),
    ),
    ["/offline.html"],
  );
  await page.goto(url + "#course/photo/0");
  await loc(".chapterHeading").waitFor();
  await page.context().setOffline(true);
  requests.length = 0;
  await page.reload({ waitUntil: "domcontentloaded" });
  await loc(".offlineStrip").waitFor();
  assert.equal(await loc("#progress-account").count(), 0);
  await page.getByRole("slider", { name: "光源位置" }).press("Home");
  await page.getByRole("slider", { name: "反光板补光" }).press("End");
  await loc(".labFoot [data-done=true]").waitFor();
  await button("完成，下一节");
  await loc(".chapterHeading h1").filter({ hasText: "九宫格" }).waitFor();
  await page.reload();
  await loc(".offlineStrip").waitFor();
  assert.ok(
    !requests.some((s) => s.includes("/api/") || s.includes("/assets/")),
    requests.join(","),
  );
  await sizes();
  await page.context().setOffline(false);
  await button("重新连接");
  await loc("#progress-account").waitFor();
  await click(".helpLink");
  await button("更新离线短课");
  await loc(".travelKit [role=status]")
    .filter({ hasText: "已保存。" })
    .waitFor({ timeout: 15000 });
  await button("移除离线短课");
  await loc(".travelKit [role=status]").filter({ hasText: "已移除" }).waitFor();
  assert.equal(
    await page.evaluate(() => caches.has("clipmind-lessons-v1")),
    false,
  );
  console.log(
    "PASS keyboard skip, lazy chunks, mobile offline install, failed update recovery, offline reload, practice, reconnect and removal",
  );
}
async function retrieval() {
  await login("searchreader");
  await page.goto(url + "#ask/all");
  await loc(".qa textarea").fill(
    "两个视频片段接起来很突兀，能让下一段的音频提前响吗？",
  );
  await button("查找原文");
  const source = loc(".qaSource").first();
  await source.waitFor();
  assert.equal(await source.getAttribute("href"), "#course/cut/2");
  const [lesson] = await Promise.all([
    page.waitForEvent("popup"),
    source.click(),
  ]);
  await lesson
    .locator(".chapterHeading h1")
    .filter({ hasText: "声音" })
    .waitFor();
  await lesson.close();
  await button("保存为复习卡片");
  await page.getByText("已保存为卡片", { exact: true }).first().waitFor();
  await page.getByLabel("结合这个范围的上一个问题追问").uncheck();
  await loc(".qa textarea").fill("星际航行");
  await button("查找原文");
  await loc(".qaAnswer").filter({ hasText: "没有找到足够证据" }).waitFor();
  assert.equal(await loc(".qaSource").count(), 0);
  console.log(
    "PASS paraphrase → exact chapter → review card, no-evidence refusal",
  );
}

async function trial() {
  await page.goto(url + "#guide");
  await click(".handbook a[href='#trial']");
  await loc(".postcard").waitFor();
  await sizes();
  await button("开始体验");
  await click(".trialChoices button");
  await button("同时开始");
  assert.equal(
    await page.getByRole("button", { name: "换个场景试试" }).isDisabled(),
    true,
  );
  await button("提前半秒");
  await sizes();
  await picture("trial");
  await button("切换到深色模式");
  await page.waitForTimeout(480);
  await sizes();
  await picture("trial-night");
  await button("切换到日间模式");
  await button("换个场景试试");
  await click(".trialChoices button");
  await button("很清楚");
  await loc(".trialAccept input").check();
  await loc(".postcard textarea").first().fill("怎样让音乐比画面更早开始？");
  assert.equal(
    await page.getByRole("button", { name: "下载反馈" }).isDisabled(),
    true,
  );
  await loc(".trialAccept input").check();
  const download = page.waitForEvent("download");
  await button("下载反馈");
  const file = await download;
  const path = "../local/build/preview/trial-test.json";
  await file.saveAs(path);
  const { readFile } = await import("node:fs/promises");
  const data = JSON.parse(await readFile(path, "utf8"));
  assert.deepEqual(Object.keys(data).sort(), [
    "first",
    "id",
    "last",
    "note",
    "order",
    "question",
    "rating",
    "seconds",
    "version",
  ]);
  assert.equal(data.rating, 3);
  assert.equal(data.question, "怎样让音乐比画面更早开始？");
  await sizes();
  await button("清空并重来");
  await button("开始体验");
  await click(".trialChoices button");
  await button("提前半秒");
  await button("换个场景试试");
  await click(".trialChoices button");
  assert.equal(await loc(".postcard textarea").first().inputValue(), "");
  const external = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) external.push(r.url());
  });
  await page.context().setOffline(true);
  await page.goto(
    new URL("../local/ClipMind-trial.html", import.meta.url).href,
  );
  await button("开始体验");
  await click(".trialChoices button");
  await button("提前半秒");
  await button("换个场景试试");
  await click(".trialChoices button");
  await button("还算清楚");
  await loc(".trialAccept input").check();
  const copy = page.waitForEvent("download");
  await button("下载反馈");
  assert.match((await copy).suggestedFilename(), /反馈-.+\.json$/);
  assert.deepEqual(external, []);
  console.log(
    "PASS guided trial, correction, explicit consent, minimal export, reset, no-network invitation",
  );
}

const journeys = {
  trial,
  retrieval,
  pwa,
  exchange,
  editions,
  meadow,
  layout,
  wing,
  labs,
  navigation,
  accountFlow,
  entrance,
  garden,
  admin,
  metrics,
  studio,
  night,
  offline,
  polish,
  coach,
  content,
};
try {
  const names = process.argv.slice(2);
  if (names.includes("real")) journeys.real = real;
  const list = names.length ? names : Object.keys(journeys);
  for (const [i, key] of list.entries()) {
    if (i) {
      await page.close();
      page = await make();
    }
    await journeys[key]();
  }
  assert.deepEqual(errors, []);
} catch (e) {
  await picture("failure");
  console.error(page.url(), errors);
  throw e;
} finally {
  await browser.close();
}
