import { useState } from "react";
import type { Hub } from "./hub";

function ModelCost({
  name,
  row,
}: {
  name: string;
  row: {
    calls: number;
    input?: number;
    output?: number;
    cached?: number;
    unknown?: number;
  };
}) {
  const [prices, edit] = useState(["", "", ""]);
  const cached = Math.min(row.cached || 0, row.input || 0);
  const quantities = [(row.input || 0) - cached, cached, row.output || 0];
  const known = quantities.every(
    (v, i) =>
      !v || (!!prices[i] && Number.isFinite(+prices[i]) && +prices[i] >= 0),
  );
  const amount = quantities.reduce(
    (n, v, i) => n + (v * Number(prices[i])) / 1000000,
    0,
  );
  return (
    <div className="cmPanel">
      <strong>
        {name} · {row.calls} 次生成
      </strong>
      <p>
        输入 {row.input || 0} Token（其中缓存命中 {cached}） · 输出{" "}
        {row.output || 0} Token
      </p>
      {!!row.unknown && <p>{row.unknown} 次未返回用量，不计入估算。</p>}
      {name.startsWith("deepseek/") ? (
        <>
          <p>按账单单价估算已知用量，单位为元 / 百万 Token。</p>
          <div className="cmFields">
            {["未命中输入", "缓存输入", "输出"].map((field, i) => (
              <label key={field}>
                {field}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={prices[i]}
                  onChange={(e) =>
                    edit(prices.map((p, j) => (i === j ? e.target.value : p)))
                  }
                />
              </label>
            ))}
          </div>
          {known && <strong>估算费用 ¥{amount.toFixed(6)}</strong>}
        </>
      ) : (
        <p>本机推理，不计设备与电费。</p>
      )}
    </div>
  );
}
export function AnalysisUsage({ hub }: { hub: Hub }) {
  const stats = hub.me.analysisStats || {};
  return (
    <details className="cmPanel">
      <summary>
        我的分析用量 · 新生成 {stats.generated || 0} 章 · 免调用{" "}
        {(stats.privateHits || 0) +
          (stats.publicHits || 0) +
          (stats.merged || 0)}{" "}
        次
      </summary>
      <p>
        个人缓存 {stats.privateHits || 0} 次，社区复用 {stats.publicHits || 0}{" "}
        次，合并并发请求 {stats.merged || 0}{" "}
        次。仅统计制作学习包时成功返回的章节。
      </p>
      {Object.entries(stats.models || {}).map(([name, row]) => (
        <ModelCost key={name} name={name} row={row} />
      ))}
    </details>
  );
}
