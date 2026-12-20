import { courses } from "./courses";

const material: Record<string, [question: string, answer: string][]> = {
  sheet: [
    [
      "怎样录入金额，才能让 Excel 稳定求和？",
      "每行记录一笔消费，金额列输入纯数字。货币符号使用单元格格式显示。",
    ],
    [
      "如何用一个公式把 C2 至 C4 的金额相加？",
      "输入 =SUM(C2:C4)。冒号表示连续区域，合计单元格放在求和区域之外。",
    ],
    [
      "用 SUMIF 只汇总餐饮金额时，三个参数分别是什么？",
      "依次是类别区域、条件“餐饮”和金额区域。类别与金额区域的首尾行应对齐。",
    ],
  ],
  photo: [
    [
      "杯子暗面太黑，怎样保留侧光并给暗部补光？",
      "把白纸放在杯子暗面一侧。它会反射窗光，通常越靠近杯子补光越明显。",
    ],
    [
      "杯柄朝右时，怎样用九宫格给主体留空间？",
      "试着把杯身放在左边三分线，给杯柄和影子在右侧留出空间。",
    ],
    [
      "怎样让杯子从杂乱背景里突出？",
      "增大杯子与背景的距离，避开穿过杯沿的线条，并点按杯身对焦。",
    ],
  ],
  english: [
    [
      "怎样礼貌地用英语点一杯小杯冰拿铁？",
      "Could I have a small iced latte, please? 杯型、冷热、饮品依次说明。",
    ],
    [
      "店员问 For here or to go? 想外带怎么答？",
      "To go, please. 表示请打包带走。For here 表示堂食。",
    ],
    [
      "怎样礼貌地把已点饮品改成中杯？",
      "Actually, could you make that a medium? 然后可以复述整单核对。",
    ],
  ],
  cut: [
    [
      "15 秒短片里的三个镜头可以分别承担什么任务？",
      "依次交代起因、呈现过程、展示结果。每个镜头尽量只负责传递一条新信息。",
    ],
    [
      "从倒水全景切到特写时，怎么避免手部动作跳跃？",
      "让两个镜头的手势和运动方向接得上，在同一动作进行中切换，避免重复壶嘴倾斜。",
    ],
    [
      "下一镜的倒水声先于画面出现，这叫什么剪法？",
      "J-cut。下一段的声音先进入，画面稍后切过去。",
    ],
  ],
  slides: [
    [
      "如何把“活动数据汇报”改成有结论的标题？",
      "直接写听众需要记住且可以核对的变化，例如“报名人数比上月多了 30 人”。",
    ],
    [
      "怎样让观众第一眼读到一页 PPT 的结论？",
      "拉开标题、数字和说明的大小差异，对齐同组内容，用分组间距区分不同信息。",
    ],
    [
      "比较两个月报名人数时，条形图有什么基本要求？",
      "使用相同尺度，条形从零开始，标清数值和单位，同时保留来源和时间。",
    ],
  ],
  color: [
    [
      "为什么做海报时可以先从灰阶开始？",
      "用明暗、尺寸和位置搭好阅读顺序，确认层次成立，再加入颜色。",
    ],
    [
      "初学配色时，怎样给三种颜色分工？",
      "浅色做背景，深色做文字，鲜明的颜色强调关键区域。可以用面积大小控制强调程度。",
    ],
    [
      "浅黄背景上的日期小字不清楚，优先怎么改？",
      "把日期改为更深的文字颜色，提高和背景的明暗对比，再用手机大小的预览核对。",
    ],
  ],
  listen: [
    [
      "听力第一遍先抓哪几类信息？",
      "先抓人物、地点和主要目的。预约时间时，可以重点听日期、时间和地点。",
    ],
    [
      "同一句听三遍仍有空白，怎样找原因？",
      "对照字幕，区分不认识的词和认识却没听出来的词，再判断是否与弱读或语速有关。",
    ],
    [
      "跟读后怎样检验自己有没有真的听清？",
      "先录下跟读并与原音比较，隔一天关闭字幕再盲听，比较两次漏词数量。",
    ],
  ],
  recall: [
    [
      "怎样把“如何拍好照片”改成适合记忆卡的问题？",
      "只问一个动作或判断，例如“杯子暗面太黑时，如何在不移动光源的情况下补光？”",
    ],
    [
      "复习卡片时，什么时候翻到答案？",
      "先遮住答案，用自己的话回答。再翻面检查是否漏了关键条件。",
    ],
    [
      "下一轮复习应该优先安排哪类卡片？",
      "优先重练不熟悉的卡片。已经答得稳定的可以延长间隔，并换一个场景检查能否应用。",
    ],
  ],
};

export const knowledgeCards = courses.flatMap((course) =>
  (
    material[course.id] ??
    course.prompts?.map((question, i) => [question, course.lessons[i][1]]) ??
    []
  ).map(([question, answer], lesson) => ({
    id: course.id + "/" + lesson,
    course: course.title,
    lesson: course.lessons[lesson][0],
    question,
    answer,
  })),
);

export type KnowledgeCard = (typeof knowledgeCards)[number];
export type ReviewRecord = { stage: number; due: number };
export type ReviewDeck = Record<string, ReviewRecord>;

export const reviewKey = "clipmind.review.1";
const intervalDays = [1, 3, 7, 14, 30];
const minute = 60_000;

export function readDeck(): ReviewDeck {
  const records = JSON.parse(localStorage.getItem(reviewKey) ?? "{}");
  return Object.fromEntries(
    knowledgeCards.flatMap(({ id }) => {
      const value = records?.[id];
      return Number.isInteger(value?.stage) &&
        value.stage >= 0 &&
        value.stage <= intervalDays.length &&
        Number.isFinite(value.due) &&
        value.due >= 0
        ? [[id, { stage: value.stage, due: value.due }]]
        : [];
    }),
  );
}

export function schedule(
  record: ReviewRecord,
  remembered: boolean,
  now: number,
): ReviewRecord {
  if (!remembered) return { stage: 0, due: now + 10 * minute };
  const stage = Math.min(record.stage + 1, intervalDays.length);
  return { stage, due: now + intervalDays[stage - 1] * 24 * 60 * minute };
}
