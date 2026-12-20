// A bounded worksheet evaluator. Only references to the visible rows are accepted.
export const rows = [
  ["6 月 1 日", "餐饮"],
  ["6 月 1 日", "交通"],
  ["6 月 2 日", "餐饮"],
  ["6 月 3 日", "交通"],
];
export function total(cells: string[], formula: string) {
  const expr = formula
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[“”]/g, '"')
    .replace(/，/g, ",");
  const sum = /^=SUM\(C([2-5]):C([2-5])\)$/.exec(expr);
  const grouped =
    /^=SUMIF\(B([2-5]):B([2-5]),"(餐饮|交通)",C([2-5]):C([2-5])\)$/.exec(expr);
  if (!sum && !grouped)
    return {
      error: "请检查函数、英文括号和范围。这里支持 SUM 和 SUMIF 两种写法。",
    };
  if (grouped && (grouped[1] !== grouped[4] || grouped[2] !== grouped[5]))
    return { error: "条件范围与金额范围需要从同一行开始，在同一行结束。" };
  const match = (sum || grouped)!;
  const start = Number(match[1]),
    end = Number(match[2]);
  if (start > end || end > cells.length + 1)
    return { error: "请按从上往下的顺序选择表内的行。" };
  const used: number[] = [];
  let cents = 0;
  for (let i = start - 2; i <= end - 2; i++) {
    if (grouped && rows[i][1] !== grouped[3]) continue;
    const v = cells[i].trim();
    if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(v))
      return {
        error: "C" + (i + 2) + " 请填入非负金额，整数最多七位，小数最多两位。",
      };
    used.push(i);
    cents += Math.round(Number(v) * 100);
  }
  return {
    value: (cents / 100).toFixed(2),
    used,
    category: grouped?.[3],
    full: start === 2 && end === cells.length + 1,
  };
}
