# ClipMind 界面规范

## 页面如何衔接

- 网站根路径和 `#welcome` 显示宣传页。用「免费开始学习」进入 `#discover`。短课、学习包、路线分享链接直接到达内容，带 `?media=` 的无锚点链接进入本地工作台。双击离线 HTML 仍从课程库开始。
- `web/welcome.tsx` 只渲染展示内容与试读弹窗。演示登录不接受密码，不调用账号接口，也不写本机存储。真实登录和跨设备同步归 `StudyRoom` 下的 `ProgressAccount` 管理。
- `web/tour.tsx` 从站内课程、路线和知识卡片取样。问答示例用现成的知识卡片，引用链接指向对应小节，不调用模型。更换示例课程时，同步核对试读内容、问答主题、来源链接与卡片。
- `#guide` 提供试学、选课与续学、知识卡片、学习包和问答、分享与共学、本地工作台六个主题。容器和演示版隐藏工作台，离线版只展示前三项。
- 学习平台从 `web/main.tsx` 打开，工作台从 `/studio.html#work` 和 `web/studio-entry.tsx` 打开。两者共用本机服务和视觉变量，导航、脚本和页面状态独立。平台内的工作台链接用 `studioUrl` 新开标签页，标注跳转方向。旧书签 `#work`、`#work/tasks` 和视频时间链接自动转到工作台。用户主动选择「制作学习包」后，在工作台标签页打开学习包编辑器。
- `/studio.html#work/tasks` 进入任务中心。上传区沿用工作台的夜港画面、金色主按钮与纸面卡片。传输和分析分别显示进度，暂停后主操作位留给「继续」或「选择原文件」。[上传组件](../web/transfers.tsx)只保留续传所需的本机记录。

- 首页为有记录的用户依次检查错题、到期卡片、未学完的短课与学习计划。首次访问可直接试学。社区作品在作者主动选择分享后才进入广场，转为私密时移除展示资格。

## 交互式练习

在 `web/practice-map.ts` 按课程 ID 和小节顺序配置练习类型、目标、提示与模式。新增类型时在 `web/lab.tsx` 登记组件与图标。组件用 `respond` 返回反馈，公共外壳负责重置、提示和读屏通知。示例表格只允许固定区域的求和和条件求和，不执行用户输入的脚本。摄影示意图用于观察相对变化，曝光与虚化仅模拟视觉效果。练习不覆盖小节完成状态。

## 小翼与问答

`wing.tsx` 提供主导航与随课入口，复用 `Dialog` 和 `StudyAssistant`。保留键盘关闭、返回焦点、减少动态效果和深色模式。顶部导航只自动关闭账号菜单，避免在点击提问时意外折叠高级设置。访客与离线检索使用 `wing-guide.ts`，搜索范围只包含当前阅读范围的短课和公开章节，不读取个人草稿或录屏。模型设置沿用账号问答的发送确认与本地录屏限制。

## 后续页面复用

| 用途 | 组件或变量 | 用法 |
| --- | --- | --- |
| 品牌和导航 | `Wordmark`、`SiteHeader`、`MainLinks`、`Sections` | 完整版栏目在 `navigation.tsx` 维护。桌面、移动菜单与底栏共用链接，离线版和宣传页保留各自入口。 |
| 背景和文字 | `--paper`、`--sheet`、`--ink`、`--muted` | 米色底，白色阅读面，墨绿正文。大标题用 `--display` 的系统宋体，正文、按钮和表单用系统无衬线体。 |
| 操作和强调 | `--green`、`--sun`、`--seal` | 明亮底色上的主要操作用深绿。主画的按钮和标题下划线共用画面的高光色，按钮用深色文字。朱红用于当前栏目、收藏状态和小面积标记。 |
| 下拉选择 | `select`、`controls.css` | 保持原生表单和键盘操作。支持 `base-select` 的浏览器使用纸面选项、选中标记与旋转箭头，其余保留系统弹层。 |
| 栏目封面 | `cmHero`、`shelfTitle` | 在 `reading-room.css` 按 `data-page` 选择 `--picture` 和 `--crop`，标题靠画面暗部。阅读正文不用大幅背景。 |
| 图文与操作 | `Cover`、`cmTile`、`cmPanel`、`cmActions`、`primary` | 课程封面按课程 ID 映射，定义在 `cover.tsx`。信息卡按内容扩展，主要动作放在卡片底部。 |
| 对话框 | `Dialog` | 提供可读标题、关闭按钮和键盘退出，关闭后焦点回到触发按钮。 |

[界面基础样式](../web/theme.css)定义主题和交互，[站内样式](../web/reading-room.css)控制课程阅读和工作台。首页的[首屏](../web/welcome.css)与[介绍段落](../web/tour.css)单独维护。大图使用本地 WebP，手动选择画作，以下段落的图片延迟加载。滚动时沿用浏览器原生滚动和视图时间轴。没有视图时间轴时，段落进入视口后使用短入场动画。

## 组件与状态

[共享组件](../web/ui.tsx)沿用现有阅读区的类名。新页面可直接复用下列组合。跨页导航用链接，改变当前页数据用按钮。把按钮名称写成读者下一步会做的事。

| 组件 | 约定 |
| --- | --- |
| `Sheet` | 语义化 section。提供标题和 `aria-labelledby`，内部按标题、内容、操作、反馈排序。 |
| `Action` | 主要按钮默认 `type="button"`。表单需要提交时指定 `type="submit"`。提交中禁用按钮并给出文字反馈。 |
| `ReadingStatus` | 公用的等待或失败区域，带礼貌播报。错误说明之后提供恢复操作，保留用户已经输入的内容。 |
| `Chapter` | 包裹延迟加载的独立区域。展示翻页提示，加载异常时可重新加载，保留外层导航。 |
| `SkipToContent` | 放在顶栏之前，第一个 Tab 显示入口。页面只放一个 `main`，使用 `tabIndex={-1}` 接住焦点。 |

```tsx
import { Action, Sheet } from "./ui";

<Sheet aria-labelledby="review-heading">
  <h2 id="review-heading">今日复习</h2>
  <p>先回忆，再对照原文。</p>
  <div className="cmActions">
    <Action disabled={busy} onClick={reveal}>翻开答案</Action>
    <a href="#review">查看全部卡片</a>
  </div>
  <p role="status">{message}</p>
</Sheet>
```

[随身课堂](../web/travel.tsx)是可运行的组合示例。桌面用横向插画和纸面文字，680px 以下改为上图下文，操作最小高度 44px。保存成功同时使用文字和勾号，失败保留可用课包。底栏给手机安全区留出空间，弹窗关闭后应恢复原焦点。

## 首屏与离线

官网只预载第一幅画，直接访问课程时跳过。主画完成、失败或等待 1.2 秒后加载下方介绍，试读可单独触发载入。平台主模块、管理中心、知识花园独立按需加载。构建时使用 [预算脚本](../evaluation/check_frontend.py) 校验入口引用、图标尺寸和离线包。单文件版有意内联所有脚本与插画，独立于在线入口体积预算。

[离线课包与安装检查](experience.md)包括更新失败、断网刷新、键盘练习、重连和移除。[Service Worker](../web/public/sw.js)不拦截 API 或工作台的读写。

## 阅读界面与日夜主题

- 用 `ReadingLight` 切换阅读配色。首次打开时读取系统偏好，手动选择后在当前浏览器保留。深色变量限定在学习端与工作台，官网使用原画配色。新增页面的底色、边框和正文使用上表的主题变量，避免把浅色背景写死在子组件里。
- [阅读组件](../web/reading.tsx)中的 `ChapterHeading` 展示小节、测验和当前位置。`AskHere` 复用课程问答，跟随课程切换并在关闭时取消未完成请求。`LearningMap` 用相同的进度字段展示官方与自定义路线，移动端按阅读顺序纵向排列。
- [时间点笔记](../web/time-notes.tsx)按媒体标识在当前浏览器中保存，点击记录时调用播放器已有的跳转逻辑。个人成果日历来自账号活动，公开主页不自动读取日历。
- 在 web 目录运行 `npm run build` 和 `py -3.12 offline.py`，随后从根目录运行 `mvn clean package` 和 `local/runtime/Scripts/python.exe -X utf8 evaluation/check_journeys.py`。测试使用临时数据目录和独立浏览器上下文，覆盖实际课程操作、审核、暗色界面、移动端与离线版。媒体测试使用仓库中的 MP4 和固定字幕。截图位于 `local/build/preview`。对比度检测只筛查纯色背景下明显过暗的文本，插画上的标题还需看截图。

## 插画互动和章节导航

[画面组件](../web/painting.tsx)负责触控、键盘、暂停和章节书签。[画笔与运动轨迹](../web/brush.ts)在原画上方的透明 Canvas 上绘制。主画与介绍段落共用同一套互动，账号、课程阅读和工作台保持静态。

| 画面 | 自然变化 | 点击或轻触 | 体验入口 |
| --- | --- | --- | --- |
| 夏日翻页 | 阳光、叶片和书脊上升起的金线，蝴蝶会靠近鼠标 | 从落点飞出一组蝴蝶 | 试读摄影课 |
| 深海漫游 | 水下光束、气泡与鱼群 | 泛起涟漪，鱼群从落点散开 | 查看问答和出处 |
| 落日来信 | 暖光与掠过窗外的燕子 | 一群归鸟飞过屋顶 | 翻转知识卡片 |
| 灯火归航 | 远处的灯和水面的碎光 | 一盏暖色小灯浮上夜空 | 选择学习路线 |

- [换画逻辑](../web/gallery.ts)支持缩略图、方向键和单指横滑，保留原生竖向滚动和双指缩放。大图解码完成后再同步切换主画、文案和体验入口。加载失败保留当前画面，点缩略图重试。
- 纸页与油画交界处复用[干刷笔触](../web/paper-edge.svg)。`FlightTrail` 将当前画面的小图案引到学习路线。无滚动时间轴或暂停时，图案停在笔迹末端。

- 画面内的按钮支持键盘操作。右上角可暂停整页动效。系统启用减少动态效果时，直接展示静态画面。演示对话框、课程链接和卡片正反面始终可用。
- 离开视口或隐藏标签页时暂停绘制。每幅画最多保留五次互动，画布分辨率按实际显示大小调整，上限约 190 万像素。
- 桌面右侧书签可往返各章节，窄屏改为顶部进度线。章节顺序变动时，同步更新 `ReadingRibbon` 的章节名。添加新场景时检查 16∶9 原图在手机裁切后的光源位置。

## 改动后检查

在本机运行新版服务后，可在 `web` 下执行 `npm run check:welcome`。检查使用系统 Chrome 模拟慢网、图片失败、键盘和触控，验证减少动态效果、示例焦点与演示登录。可用 `CLIPMIND_BROWSER=msedge` 切换至 Edge，用 `CLIPMIND_PORT` 指定本机端口，默认 18731。

1. 在 `web` 下运行 `npm run build` 和 `py -3.12 -X utf8 offline.py`，用浏览器打开 `ClipMind.html`。确认离线封面、收藏和复习可用。
2. 在 320、390、768、1024 和 1440 像素宽度检查导航、菜单、标题、图片和表单。开启「减少动态效果」重复检查，确认没有横向滚动或不可见的正文。
3. 切换四幅画，试读一节，切换学习目标和问答示例，打开来源，再翻转卡片。使用 Tab、方向键和 Esc 检查菜单与弹窗。测试演示登录时，网络面板不应出现账号请求。
4. 点击各幅主画和下方画面，确认互动从落点出现。上下滚动并用书签切换章节，翻转知识卡片，再暂停和恢复动效。
5. 在独立测试账号上检查真实登录、退出、课程收藏、路线和问答入口。打开分享链接和本地媒体链接，确认绕过宣传页。

## 画面来源与提示词

首屏编排参考了 [landing-page-design](https://github.com/elayadesign/ai-design-skills/tree/main/skills/landing-page-design) 的行动入口与信息层级建议。画面根据项目提供的笔触和色彩参考，使用内置 imagegen 生成。素材放在 [web/public/art](../web/public/art/) 下，未引入外部图片服务或第三方字体。四幅主画分别由以下通用提示词加对应的画面说明生成。缩略图以后缀 `-small.webp` 区分。

<details>
<summary>查看生成提示词</summary>

### 共用画面要求

Use case: illustration-story. Make ONE beautiful landscape panoramic 16:9 full bleed painting, edge to edge, for a learning website as the illustration ONLY, with no text whatsoever. Aspect wide 16:9. The style is a luminous hand-painted Chinese art animation film still with thick chunky palette-knife impasto gouache and scratchy, bristly oil pastel textures and deliberate broken-color marks, strong art direction, cinematic, poetic magic in an everyday moment, painterly and tactile, bold gestural strokes, very saturated, strong light-shadow chiaroscuro, full of wind and movement. NOT photorealistic, NO 3D, NO smooth digital gradients, no vectors. Asymmetrical wide composition. Left 40% must be calm, shaded, deep dark brushwork with low detail (space for typography to be overlaid later, keep this part empty but still painted). Main subject in RIGHT half centered at 72% across, medium close-up, NOT central. A little darker along top and bottom edge. SINGLE contiguous panoramic scene, NEVER panels, no frame, no letters, no signature, no UI, no logos, no subtitles, no writing.

### summer.webp

Summer page. Gorgeous intimate close up of an open hardcover book set on a deep emerald wooden windowsill on the right half of the painting. A breeze lifts one ivory page up in a graceful arc, the edges glowing butter-yellow. A tiny vivid vermilion-orange butterfly hovering just over the lifted paper in the green light. A slender scarlet ribbon bookmark. Dappled sunlight spots on the warm cream blank pages and on the green wood. View just beyond open window on the right is a riot of green summer leaves, tangles of leaves dancing in the breeze, daubs of bright lime and yellow, bright warm sunlight breaking through, mint sky. The sunlit leaves and sparkling light occupy the upper right, very atmospheric. Dark shaded teal-green room wall and window shadows on the left. Fresh, lush deep emerald and bottle green, tropical jade, pure bright chartreuse sunshine and golden yellows, joyful and uplifting. Make the book large, visibly a book and say nothing in the painting.

### sea.webp

Sea of knowledge. A sweeping majestic blue humpback whale seen from below soaring up through an ultramarine sea, its face on the right looking up to the left at a little bright yellow folded paper boat on a ripple in the surface in the top right, pectoral fins spread like wings, its belly and fins streaked with white, periwinkle and cyan paint. Glorious warm light streams down through the ripples of the ocean's surface on the upper right and forms a slanting shaft of sunshine, tiny silver fish and a few glowing bubbles. Intense cobalt blue and luminous turquoise and rich Prussian blue, deep indigo shadows on left, a couple of dashes of golden yellow in the foam. Magical feeling of weightlessness, expansiveness.

### sunset.webp

Flight of the letter. From inside a charming high attic room over a city of old tiled rooftops and TV aerials, a gorgeous little black cat in silhouette seen from behind, rim-lit orange, sitting upright on the windowsill on the right looking at a large white folded origami paper airplane sailing up and to the right, high above the terracotta rooftop skyline toward a brilliant yellow-orange sun in a sky of sweeping fiery red, vermilion and scarlet clouds with small cobalt accents. Graceful swirling gold wind trails. Slanted open dark window frame, fluttering translucent curtain, mahogany dark burgundy shadows on left. Poetic, glowing warmth, hope and longing, masterful vivid saturation.

### night.webp

A light on the water. Looking from aboard a small wooden ferry on a deep aubergine indigo sea to a tiny secluded hillside coastal village at twilight, the one warm-lit golden orange window of a small white cottage on the opposite shore on the right third throwing a striking long zigzag reflection across the water in rich yellow and amber contrasting with dark blue violet ripples and thick paint. On the far right edge, the ship's railing and a warmly glowing old brass hanging lantern. Two small white seabirds in the luminous purple and orange dusk cobalt sky with first few stars above the hills on the right. Left dark quiet violet night and waves. Cozy, poetic sense of coming home.

### 短课封面

30 门短课各有独立封面。新增课程时将横幅插画放在 `web/public/art/<id>.webp`，在 `web/cover.tsx` 登记完整路径字符串，供离线版构建时嵌入。在 `web/catalog.json` 填写两字星图名 `label`、概念 `tags`、每节预计分钟数 `minutes` 和三个复习问题 `prompts`。每题答案取对应小节的知识点。课程 ID 使用唯一的小写字母串，发布后保持不变，便于跨设备定位原有进度。

Illustration-story. Artwork for an educational magazine. Make ONE square full-bleed contact sheet: EXACTLY TWO COLUMNS by FOUR ROWS of individual horizontal paintings (eight equal-sized 2:1 wide tiles, precisely aligned to 50% horizontally and 25%, 50%, 75% vertically). Zero spacing: adjacent rectangles of art touch with absolutely NO gaps, frames or separator lines. Each rectangle is a unique gorgeous cinematic sunny illustration in a matching rich vivid Chinese animation art direction, thick impasto gouache paint knife strokes, oil pastels, a little abstracted, dancing color, lush highlights, bristly energetic painterly surfaces. Strong visual contrast, saturated, warm rim light and dappled sunlight, beautiful close-up editorial compositions. EACH subject in center of its tile, close up, with generous space around the subject for cropping. NO words, NO typography, no numbers, symbols, watermarks, borders or letters anywhere. Not 3D, not photographs, no faces.

- Row 1 left: morning light over open account ledger with a gridded blank sheet, a yellow pencil and a slim green calculator on wooden desk, emerald green leafy garden light.
- Row 1 right: close up classic little silver and black camera resting on stone at a deep blue Mediterranean seaside, vivid blue sky and white clouds.
- Row 2 left: close up white cup of coffee with beautiful latte art, croissant and warm apricot light at cafe terrace of Paris, red awning.
- Row 2 right: black and white movie clapperboard and round movie film reel seen against rich violet and pink city skyline at twilight.
- Row 3 left: a white folded paper airplane catching golden light, flying through blue sky above fluffy sunlit orange clouds.
- Row 3 right: several paintbrushes standing in a pot next to a palette full of bright paints, scarlet, turquoise and warm sunflowers on a studio table.
- Row 4 left: orange over-ear headphones resting on blue-green books on a desk by sunny window with deep teal shadows.
- Row 4 right: a few warm ivory study cards and colorful blank paper notes scattered with a pencil and green leaves on a rich red surface with the summer afternoon shadows.

</details>
