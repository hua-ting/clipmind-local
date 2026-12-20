import type { Course } from "./courses";
import { courses } from "./courses";

type RouteStep = { course: Course; purpose: string };
export type LearningRoute = {
  id: string;
  title: string;
  outcome: string;
  steps: RouteStep[];
};

function step(id: string, purpose: string): RouteStep {
  const course = courses.find((item) => item.id === id);
  if (!course) throw new Error("Unknown course in learning route: " + id);
  return { course, purpose };
}

export const learningRoutes: LearningRoute[] = [
  {
    id: "office",
    title: "办公技能入门",
    outcome: "做一张能自动汇总的表，再用一页幻灯片讲清结论。",
    steps: [
      step("sheet", "录入一组消费记录，算出总额和分类小计。"),
      step("slides", "挑一个值得说明的数字，为它写出标题和证据。"),
    ],
  },
  {
    id: "visual",
    title: "用手机拍出一支短片",
    outcome: "从拍好一张照片开始，剪出有起因、过程和结果的短片。",
    steps: [
      step("photo", "用窗边侧光和九宫格找出合适的取景方式。"),
      step("cut", "拍下三个连续动作，把它们剪成 15 秒故事。"),
      step("color", "为短片做一张封面，让标题和关键信息容易读清。"),
    ],
  },
  {
    id: "english",
    title: "开口说旅行英语",
    outcome: "完成一次英文点单，并练习听清一小段对话。",
    steps: [
      step("english", "练习点单、回答追问和修改订单，再录一段对话。"),
      step("listen", "用预测、听写和跟读复盘一段短对话。"),
    ],
  },
  {
    id: "review",
    title: "把学过的内容记牢",
    outcome: "复习一次英语对话，把容易漏掉的内容整理成记忆卡片。",
    steps: [
      step("listen", "记录听写时漏掉的词，找出最常遇到的困难。"),
      step("recall", "把漏词或难点写成问题，安排下一次回忆练习。"),
    ],
  },
  {
    id: "shoot",
    title: "从街景到人物",
    outcome: "交出一组远、中、近三个景别的照片。",
    steps: [
      step("nightshot", "拍一张能看清灯牌的环境照。"),
      step("portrait", "在窗边拍清人物的眼神。"),
      step("sequence", "画出从环境切到细节的三格分镜。"),
    ],
  },
  {
    id: "trip",
    title: "第一次独立出行",
    outcome: "准备好过夜行李，练完问路和入住对话。",
    steps: [
      step("packing", "按活动勾选要带的东西。"),
      step("directions", "问一次路，再复述方向。"),
      step("clarify", "听不清时核对数字。"),
      step("hotel", "用英文核对预订和退房时间。"),
    ],
  },
  {
    id: "meeting",
    title: "做一次项目汇报",
    outcome: "带着一张图去开会，再给每个人留下一条明确任务。",
    steps: [
      step("sort", "整理交付日期和未完成项。"),
      step("chart", "画出可读的对比图。"),
      step("mail", "用英语确认会议时间。"),
      step("minutes", "记录决定与分工。"),
      step("files", "将定稿和素材分开归档。"),
    ],
  },
  {
    id: "brand",
    title: "设计读书会邀请卡",
    outcome: "用一张小卡片讲清时间、地点和活动亮点。",
    steps: [
      step("sketch", "画一个杯子作为插图。"),
      step("icons", "将草图简化为图标。"),
      step("type", "标清活动信息的主次。"),
      step("grid", "在统一的边界内对齐图文。"),
    ],
  },
  {
    id: "study",
    title: "用一刻钟解决一个难点",
    outcome: "把易错内容变成可以隔天复测的材料。",
    steps: [
      step("focus", "给练习定一个可以检查的结果。"),
      step("read", "找到原文中支持答案的依据。"),
      step("errors", "更换条件再做一遍。"),
      step("recall", "将错因写进明天要回顾的卡片。"),
    ],
  },
  {
    id: "walk",
    title: "收拾好，出门走走",
    outcome: "完成一次周末漫游，寄出一张手写明信片。",
    steps: [
      step("closet", "给随身物品设置固定位置。"),
      step("weekend", "留出行程缓冲时间。"),
      step("photo", "拍下旅途中的一处细节。"),
      step("letters", "把细节写给一个朋友。"),
    ],
  },
];
