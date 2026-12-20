export type Exercise = { title: string; goal: string; hint: string } & (
  | { kind: "camera"; mode: "light" | "frame" | "lens" }
  | { kind: "sheet"; mode: "entry" | "total" | "category" }
  | {
      kind: "conversation";
      mode: "order" | "preference" | "confirm" | "airport" | "hotel";
    }
);
export const practiceMap: Record<string, Exercise[]> = {
  photo: [
    {
      kind: "camera",
      mode: "light",
      title: "窗边的侧光",
      goal: "把光源移到左侧，再靠近反光板，保留杯子右侧的细节。",
      hint: "光源移到左边三分之一，补光滑块调到一半以上。",
    },
    {
      kind: "camera",
      mode: "frame",
      title: "给杯柄留白",
      goal: "拖动杯子，让杯身中心落在左侧三分线上。",
      hint: "试试横向位置 33%，让杯柄朝向画面开阔的一侧。",
    },
    {
      kind: "camera",
      mode: "lens",
      title: "让主体从背景里跳出来",
      goal: "调低过亮的曝光，同时虚化背景，让杯沿清晰可见。",
      hint: "曝光尽量接近 0 EV，背景虚化调到 60% 以上。",
    },
  ],
  sheet: [
    {
      kind: "sheet",
      mode: "entry",
      title: "录入一笔消费",
      goal: "在 C4 录入 22 元餐费。只填数字，观察自动合计。",
      hint: "在第三笔金额的空格里输入 22，货币单位由表格显示。",
    },
    {
      kind: "sheet",
      mode: "total",
      title: "补上漏掉的一行",
      goal: "新增了一笔 10 元的车费。修改 E2 的公式，把四笔支出都算进去。",
      hint: "范围从 C2 延伸到 C5，输入 =SUM(C2:C5)。",
    },
    {
      kind: "sheet",
      mode: "category",
      title: "算一算吃饭花了多少",
      goal: "用 SUMIF 筛选 B 列的餐饮，再把对应的 C 列金额相加。",
      hint: '输入 =SUMIF(B2:B5,"餐饮",C2:C5)，留意两个范围的起止行。',
    },
  ],
  english: [
    {
      kind: "conversation",
      mode: "order",
      title: "第一杯咖啡",
      goal: "点一杯小杯冰拿铁，选出你要说的话。",
      hint: "small 表示小杯，iced 是冰的，latte 是拿铁。",
    },
    {
      kind: "conversation",
      mode: "preference",
      title: "回应店员的追问",
      goal: "把咖啡带走，不额外加糖。",
      hint: "选 to go 表示带走，婉拒时可以说 No, thanks.",
    },
    {
      kind: "conversation",
      mode: "confirm",
      title: "临时换个杯型",
      goal: "把小杯改成中杯，再确认外带冰拿铁。",
      hint: "用 Actually 开头改订单，最后确认 medium、iced 和 to go。",
    },
  ],
};
type Turn = [string, string, [string, string][], number];
export const scenes: Record<
  string,
  { place: string; goal?: string; hint?: string; turns: Turn[] }
> = {
  order: {
    place: "街角咖啡馆",
    turns: [
      [
        "Welcome! What can I get you?",
        "欢迎光临，您想喝点什么？",
        [
          ["A large iced latte, please.", "Large 是大杯。试试小杯。"],
          [
            "Could I have a small iced latte, please?",
            "One small iced latte. 小杯冰拿铁，好的。",
          ],
          [
            "A small hot chocolate, please.",
            "Hot chocolate 是热巧克力。再看看饮品名称。",
          ],
        ],
        1,
      ],
    ],
  },
  preference: {
    place: "街角咖啡馆",
    turns: [
      [
        "For here or to go?",
        "堂食还是外带？",
        [
          ["To go, please.", "好的，外带。"],
          ["For here, please.", "For here 是在店里喝。"],
        ],
        0,
      ],
      [
        "Would you like any sugar?",
        "需要加糖吗？",
        [
          ["Yes, please.", "这会请店员加糖。"],
          ["No, thanks.", "No extra sugar. 好的，不加糖。"],
        ],
        1,
      ],
    ],
  },
  confirm: {
    place: "街角咖啡馆",
    turns: [
      [
        "One small iced latte, right?",
        "是一杯小杯冰拿铁，对吗？",
        [
          ["That's right.", "这样会保留原来的小杯。"],
          ["Actually, could you make that a medium?", "当然，改成中杯。"],
        ],
        1,
      ],
      [
        "Anything else?",
        "还需要其他的吗？",
        [
          ["Just a medium iced latte to go, thanks.", "Perfect! 订单已确认。"],
          ["A medium hot latte for here.", "留意冷热和是否外带。"],
        ],
        0,
      ],
    ],
  },
  airport: {
    place: "机场值机柜台",
    goal: "去上海，托运一个箱子，并选择靠窗座位。",
    hint: "check a bag 表示托运，window seat 是靠窗座位。",
    turns: [
      [
        "Where are you flying today?",
        "今天飞往哪里？",
        [
          ["To Shanghai, please.", "好的，上海。"],
          ["From Shanghai.", "From 表示出发地。"],
        ],
        0,
      ],
      [
        "Any bags to check?",
        "有行李要托运吗？",
        [
          ["Just a carry-on.", "Carry-on 是随身行李。"],
          ["I'd like to check one suitcase.", "好的，托运一个箱子。"],
        ],
        1,
      ],
      [
        "Window or aisle?",
        "靠窗还是靠过道？",
        [
          [
            "A window seat, please.",
            "Here’s your boarding pass. 请拿好登机牌。",
          ],
          ["An aisle seat, please.", "Aisle 指过道。"],
        ],
        0,
      ],
    ],
  },
  hotel: {
    place: "酒店前台",
    goal: "以 Lin 的名字入住已预订的房间，并询问早餐。",
    hint: "预订可以说 reservation，询问是否包含可用 included。",
    turns: [
      [
        "Do you have a reservation?",
        "您预订了吗？",
        [
          ["I'd like to check out.", "Check out 表示退房。"],
          ["Yes, under the name Lin.", "查到您的预订了。"],
        ],
        1,
      ],
      [
        "Do you have any questions?",
        "您有什么问题吗？",
        [
          [
            "Is breakfast included?",
            "Yes, from seven to ten. 含早餐，七点到十点。",
          ],
          ["Can I get a late checkout?", "这句话是在申请延迟退房。"],
        ],
        0,
      ],
    ],
  },
};
