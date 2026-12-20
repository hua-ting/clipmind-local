import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Compass,
  Layers,
  NotebookPen,
  MonitorPlay,
} from "lucide-react";
import { studioUrl, studioEnabled } from "./studio-link";
import { TravelKit } from "./travel";
import { covers } from "./cover";

const topics = [
  {
    name: "第一次来",
    Icon: Compass,
    title: "从一张卡片开始",
    image: "/art/airfield.webp",
    steps: [
      [
        "挑一个感兴趣的话题",
        "在「新手试学」选一个主题，先看问题，再翻开卡片对照例子。试学无需注册，也不会改变正式进度。",
      ],
      [
        "完成一次小测",
        "连看三张卡片，按提示做一道题。答错可以重试，也可以随时回到之前的卡片。",
      ],
      [
        "开始正式学习",
        "点「进入完整短课」，学完一节就点完成。游客的进度保存在当前浏览器里。",
      ],
    ],
    href: "#starter",
    action: "开始试学",
  },
  {
    name: "选课与续学",
    Icon: BookOpen,
    title: "把一个目标拆成几门短课",
    image: covers.weekend,
    steps: [
      [
        "选一条路线",
        "在「学习」中打开「学习路线」，选择一个想做出来的成果。每个站点都对应一门短课。",
      ],
      ["记录进度", "从第一站开始。学完三节并通过自测，就可以接着学下一门。"],
      ["下次接着学", "回到发现页的「继续学习」，或从学习记录打开刚学过的课。"],
    ],
    href: "#routes",
    action: "选择学习路线",
  },
  {
    name: "知识卡片",
    Icon: NotebookPen,
    title: "把容易忘的内容留到明天",
    image: covers.read,
    steps: [
      [
        "收下一张卡片",
        "打开短课中的小节，在知识卡片区域读题、回忆，再对照答案。",
      ],
      [
        "安排复习",
        "将卡片加入复习，在「知识库」的「知识卡片」里查看到期内容。",
      ],
      [
        "按记忆程度反馈",
        "用自己的话作答后再翻面。根据掌握情况选择反馈，查看下一次复习的时间。",
      ],
    ],
    href: "#course/photo/0",
    action: "去摄影课试一试",
  },
  {
    name: "学习包和问答",
    Icon: Layers,
    title: "带着问题学，回到原文核对",
    image: covers.minutes,
    steps: [
      [
        "先看别人整理的材料",
        "打开学习包，按章节看笔记、卡片与练习。阅读公开内容不需要配置模型。",
      ],
      [
        "找到证据",
        "在「知识库」打开「课程问答」，输入关键词查找出处。登录后可追问、保存卡片，或在高级设置中选择模型。",
      ],
      [
        "保留自己的笔记",
        "需要跨设备续学时，使用「登录同步进度」。账号保存在当前平台服务，另一台设备也需要连接同一服务。",
      ],
    ],
    href: "#packs",
    action: "查看学习包",
  },
  {
    name: "分享与共学",
    Icon: BookOpen,
    title: "从一件作品，学到一门课",
    image: covers.photo,
    steps: [
      [
        "跟着作品学",
        "在「作品广场」按分类找灵感。点「我也想学会这个」进入关联课程，有配套路线时也可以按顺序学。",
      ],
      [
        "分享你的收获",
        "在「我的 → 学习成果」保存作品，关联你学的课程。公开后再点「分享到作品广场」，才会出现在广场。",
      ],
      [
        "帮下一位读者",
        "在学习包底部按清晰度、准确性和实用性评分，也可以提交纠错或补充。采纳后默认匿名，愿意公开名字时再勾选署名。",
      ],
    ],
    href: "#works",
    action: "浏览作品广场",
  },
  {
    name: "本地工作台",
    Icon: MonitorPlay,
    title: "有自己的视频时，再打开工作台",
    image: "/art/studio.webp",
    steps: [
      [
        "独立打开",
        "工作台是本机的音视频工具，会在新标签页打开。原来的学习页会留在原处。",
      ],
      [
        "整理素材",
        "导入自己的录音或视频，等待处理完成。按字幕或画面文字检索，点结果回放并标记时间点。",
      ],
      [
        "按需带回学习平台",
        "制作学习包时才会带入所选素材。保存草稿和公开发布是两步操作。本地媒体库不会跟着学习账号同步。",
      ],
    ],
    href: studioUrl,
    action: "打开本地工作台",
  },
];
export function Handbook({ offline }: { offline: boolean }) {
  const [index, select] = useState(0);
  const topic = topics[index];
  return (
    <section className="handbook">
      <a href="#discover">← 发现课程</a>
      <h1>ClipMind 使用指南</h1>
      <p>
        在这里，你可以跟着短课动手练习，沿着学习路线进阶，用知识卡片复习。
        {offline
          ? "离线版的学习记录保存在本浏览器。"
          : "点顶部的纸飞机小翼，可随时查原文、看提示。学公开课程无需配置 AI 或导入视频。"}
      </p>
      <a href="#trial">参加两分钟剪辑体验，留下学习反馈 →</a>
      <div className="handbookLayout">
        <div role="group" aria-label="选择教学主题">
          {topics
            .slice(
              0,
              offline ? 3 : studioEnabled ? topics.length : topics.length - 1,
            )
            .map(({ name, Icon }, i) => (
              <button
                key={name}
                aria-pressed={index === i}
                onClick={() => select(i)}
              >
                <Icon />
                {name}
              </button>
            ))}
        </div>
        <article aria-live="polite" key={topic.name}>
          <img src={topic.image} alt="" />
          <div>
            <h2>{topic.title}</h2>
            <ol>
              {topic.steps.map(([t, p]) => (
                <li key={t}>
                  <strong>{t}</strong>
                  <p>{p}</p>
                </li>
              ))}
            </ol>
            <a
              className="primary"
              href={topic.href}
              target={topic.href === studioUrl ? "_blank" : undefined}
              rel="noopener"
            >
              {topic.action}
              {topic.href === studioUrl ? <ArrowUpRight /> : <ArrowRight />}
            </a>
          </div>
        </article>
      </div>
      {!offline && <TravelKit />}
    </section>
  );
}
