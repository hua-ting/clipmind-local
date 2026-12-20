# ClipMind · 从一段录屏找到一条可核对的答案

在本地搜「如何避免重复扣款」，直接跳回讲解的第 27.54 秒。换成画面文字搜索 `cache.put`，可以对照第 29 秒和第 43 秒的代码。两者均来自仓库中的合成示例。[查看 31 秒工作台实录](docs/engineering.mp4) · [查看 42 秒学习平台实录](docs/clipmind-tour.mp4)

**Java 21 / Spring Boot · Python · PostgreSQL / pgvector · Redis Streams · React / TypeScript**

[![ClipMind 知识花园，展示示例账号的学习进度](docs/garden.jpeg)](docs/clipmind-tour.mp4)

## 三条可以复现的工程路径

|问题|如何验证|边界|
|---|---|---|
|同一件事换种问法还能找到吗？|[课程检索](docs/retrieval.md)在 30 道口语改写题上，首条命中从 15 道增至 24 道，前三条从 20 道增至 28 道。|开发题，包含人工扩词收益。|
|转写过程被中断怎么办？|[故障实验](docs/reliability.md)覆盖失去租约、产物缺失、缺少待投递记录以及重启恢复。|真实 PostgreSQL 和 Redis，合成故障进程，单机部署。|
|怎么判断用户学会了？|[试学流程](docs/trial.md)把体验前后两次作答配对，用户可自主下载反馈。|只评估即时理解，尚无外部样本。|

[系统架构](ARCHITECTURE.md) · [数据模型](docs/schema.md) · [技术问答](docs/interview.md) · [本机体验](docs/experience.md) · [完整手册](docs/manual.md)

在项目根目录运行 `python evaluation/showcase.py` 可生成 `local/ClipMind-portfolio.html`，双击离线观看两段演示并按章节跳转。只嵌入仓库内两段示例实录，不读取任何个人资料。

## 从一节短课开始

| 想做什么 | 可以怎么试 |
| --- | --- |
| 先练一次 | 30 门图文短课、90 张知识卡片。手机摄影、Excel 记账和旅行英语共 9 个小节可直接操作。 |
| 核对答案 | 向「小翼」提问，沿引用回到原文。默认可用原文检索，选用生成模型时再配置服务。 |
| 接着学 | 收藏别人的路线，或把站内课与社区推荐课排成自己的顺序。账号同步进度、收藏和复习时间。 |
| 让成果被复用 | 从公开作品回到课程，给学习包提交纠错。作者另行授权后，其他人可复用已公开的章节分析。 |
| 处理自己的录屏 | 完整版附独立本地工作台，支持分片续传、字幕与画面检索、时间点回放和笔记。 |

## 在本机试一遍

需要 JDK 21、Maven、Node.js 22 和 Python 3.12。在仓库根目录运行以下命令。Windows 可将 `python` 换成 `py -3.12`，将 `npm` 换成 `npm.cmd`。

```sh
npm ci --prefix web
npm run build --prefix web
python web/offline.py
mvn -B clean verify
python demo.py
```

浏览器将打开独立的本机学习平台。点击右上角「登录同步进度 → 登录账号」，输入 **`reader` / `clipmind-demo`**。试试收藏的「窗边的第一组照片」，再到知识花园查看进度。按 Ctrl+C 正常退出后删除本次临时服务数据。演示使用样例资料，不连接个人媒体库。

- **离线学习**　直接打开生成的 `web/ClipMind.html`，或在站内「使用指南 → 随身课堂」保存短课。断网时记录为本机游客进度。
- **容器体验**　安装 Docker Compose 后直接运行 `docker compose up --build -d`，访问[本机课堂](http://127.0.0.1:18732/#discover)。容器从空白账号库开始，使用命名卷保存数据。
- **完整工作台**　见 [Windows 本机启动与数据维护](docs/manual.md)。完整版单独安装媒体处理环境，默认使用 PostgreSQL 与 Redis。

## 工程实现与验证

| 设计问题 | 实现与验证 |
| --- | --- |
| 怎么让回答可核对 | [课程检索评测](docs/retrieval.md)记录双路检索、引用与无证据处理。 |
| 怎么减少重复生成 | [复用与并发验证](docs/reuse.md)说明个人缓存、公开授权、版本变化和撤回。 |
| 服务重启后任务怎么办 | [可靠性报告](docs/reliability.md)覆盖分片、任务租约、重试和恢复。[数据库维护](docs/storage.md)说明迁移与回退。 |
| 怎样判断学习是否发生 | [统计口径](docs/analytics.md)区分首次学习、留存观察窗口、练习达标和费用估算。发现页 A/B 实验默认关闭。 |
| 新页面怎样保持一致 | [交互与组件规范](docs/interface.md)覆盖纸面配色、插画、键盘和深色模式。[浏览器回归](web/check-journeys.mjs)覆盖 320 至 1366 像素宽度。 |

[验证流程](.github/workflows/verify.yml)包含构建、体积预算、Java 测试、真实浏览器操作、上传恢复、隔离演示与容器重建检查。[复现命令](docs/experience.md)可在本机运行。项目以本机使用为设计边界，仓库不包含公网部署步骤。

## 许可

原创代码采用 [MIT](LICENSE)。内置演示使用合成课程；第三方模型、媒体与依赖遵循各自的授权条件。请只导入有使用权的材料。
