import { useState } from "react";
import type { Report } from "./admin";
import { courses } from "./courses";
import { ChartNoAxesCombined, FlaskConical } from "lucide-react";
import "./insights.css";

export type Insights = {
  registered: number;
  started: number;
  medianMs: number;
  studyDays: number;
  eligible: number[];
  back: number[];
  practice: Record<string, [number, number]>;
  groups: Record<string, [number, number]>;
  run: number;
  stopped: number;
};
const ratio = (n: number, total: number) =>
  total ? ((100 * n) / total).toFixed(1) + "%" : "待观察";
function rate(title: string, n: number, total: number) {
  return (
    <div key={title}>
      <small>{title}</small>
      <strong>{ratio(n, total)}</strong>
      <span>
        {n} / {total}
      </span>
    </div>
  );
}
function waitText(ms: number) {
  if (ms < 0) return "待观察";
  if (ms < 60000) return Math.floor(ms / 1000) + " 秒";
  if (ms < 3600000) return Math.floor(ms / 60000) + " 分钟";
  return (ms / 3600000).toFixed(1) + " 小时";
}

export function InsightsPanel({
  report,
  act,
  busy,
}: {
  report: Report;
  act: (on: boolean) => void;
  busy: boolean;
}) {
  const [course, choose] = useState("");
  const d = report.data,
    s = d.insights!;
  const [confirm, ask] = useState(false);
  const running = !!s.run && !s.stopped;
  const rows = courses
    .filter((c) => !course || c.id === course)
    .map((c) => ({
      c,
      progress: report.courses[c.id] || { started: 0 },
      labs: Object.entries(s.practice).filter(([k]) =>
        k.startsWith(c.id + "/"),
      ),
    }));
  const starts = rows.reduce((n, r) => n + r.progress.started, 0);
  const complete = rows.reduce((n, r) => n + (r.progress.finished || 0), 0);
  const labs = rows.flatMap((r) => r.labs);
  const turns = labs.reduce((n, [, [count]]) => n + count, 0);
  const passes = labs.reduce((n, [, [, count]]) => n + count, 0);
  const [generated, own, shared, merged] = [
    "generated",
    "privateHits",
    "publicHits",
    "merged",
  ].map((k) => d.stats[k] || 0);
  let cost = 0,
    charged = 0,
    unpriced = 0;
  for (const [key, m] of Object.entries(d.models || {})) {
    if (key.startsWith("ollama/")) continue;
    const r = d.settings.price?.[key];
    if (!r) {
      unpriced += m.calls;
      continue;
    }
    charged += m.calls - m.unknown;
    unpriced += m.unknown;
    cost +=
      (Math.max(0, m.input - m.cached) * r.input +
        m.cached * r.cached +
        m.output * r.output) /
      1e6;
  }
  return (
    <section className="insights" aria-label="学习数据分析">
      <div className="cmPanel">
        <div className="cmSpread">
          <h2>
            <ChartNoAxesCombined /> 新用户与留存
          </h2>
          <small>本实例累计 · 东八区自然日</small>
        </div>
        <div className="metricStrip">
          {rate("首次学习率", s.started, s.registered)}
          <div>
            <small>首次学习耗时中位数</small>
            <strong>{waitText(s.medianMs)}</strong>
            <span>{s.started} 个账号</span>
          </div>
          {rate("次日留存", s.back[0], s.eligible[0])}
          {rate("七日留存", s.back[1], s.eligible[1])}
        </div>
        <details>
          <summary>统计方法与样本范围</summary>
          <p>
            从注册到首次打开短课小节、参与练习、完成学习包章节、自测或复习。留存按首次学习后第
            1 或第 7
            天再次学习计算，只统计观察日已结束的账号。访客、缺少注册时间的旧账号不计入本栏。样本少时请谨慎解读。
          </p>
        </details>
      </div>
      <div className="cmPanel">
        <div className="cmSpread">
          <h2>课程与练习</h2>
          <select
            aria-label="分析课程"
            value={course}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">全部短课</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
        <div className="metricStrip pair">
          {rate("短课完成率", complete, starts)}
          {rate("互动练习通过率", passes, turns)}
        </div>
        <h3>下一待学步骤</h3>
        <small>
          按未学完账号的首个未完成步骤统计，暂时离开也会计入。点击课程查看分节数据。
        </small>
        {!starts && !turns && <p>还没有这组课程的学习记录。</p>}
        {rows
          .filter((r) => r.progress.started || r.labs.length)
          .sort((a, b) => b.progress.started - a.progress.started)
          .map(({ c, progress: p, labs: items }) => (
            <details key={c.id} className="insightSteps">
              <summary>
                {c.title} · 学完 {p.finished || 0} / {p.started}
              </summary>
              {[...c.lessons.map((l) => l[0]), "课后自测"].map((name, i) => {
                const n = p["step" + i] || 0;
                const practice = items.find(([k]) => k === c.id + "/" + i)?.[1];
                return (
                  <div key={i}>
                    <a href={"#course/" + c.id + "/" + i}>{name}</a>
                    <progress
                      aria-label={name}
                      max={p.started || 1}
                      value={n}
                    />
                    <span>{n} 人待学</span>
                    {practice && (
                      <small>
                        练习通过 {practice[1]} / {practice[0]}
                      </small>
                    )}
                  </div>
                );
              })}
            </details>
          ))}
        <small>
          学习进度含同步到账号的短课。练习按本次升级后的账号和小节去重，首次操作计尝试，任意一次达标计通过。
        </small>
      </div>
      <div className="cmPanel">
        <h2>AI 复用与成本</h2>
        <div className="metricStrip pair">
          {rate(
            "分析复用率",
            own + shared + merged,
            generated + own + shared + merged,
          )}
          <div>
            <small>每学习人日的已知模型费用</small>
            <strong>
              {!s.studyDays || (!charged && unpriced)
                ? "待观察"
                : "¥ " + (cost / s.studyDays).toFixed(6)}
            </strong>
            <span>{s.studyDays} 个学习人日</span>
          </div>
        </div>
        <p>
          生成 {generated} 次 · 个人缓存 {own} 次 · 社区授权 {shared} 次 ·
          合并请求 {merged} 次
        </p>
        <small>
          一次学习按同一账号同日的有效学习记录合并。按当前设置单价估算章节分析费用，未计价或用量未知{" "}
          {unpriced} 次。未含问答、本地电费和其他服务。
        </small>
      </div>
      <div className="cmPanel splitTest">
        <div className="cmSpread">
          <h2>
            <FlaskConical /> 发现页入口实验
          </h2>
          <b>{running ? "进行中" : s.run ? "已结束" : "未开启"}</b>
        </div>
        <p>
          开启后新注册账号随机等分，跨设备保持分组。比较注册后开始正式学习的比例。仅保留最近一轮汇总。
        </p>
        <div className="metricStrip pair">
          {["A", "B"].map((k) =>
            rate(
              k === "A" ? "A · 免费试学卡片" : "B · 直达摄影第一节",
              s.groups[k][1],
              s.groups[k][0],
            ),
          )}
        </div>
        {s.run > 0 && (
          <small>
            开启于 {new Date(s.run).toLocaleString()}
            {s.stopped > 0 &&
              " · 结束于 " + new Date(s.stopped).toLocaleString()}
          </small>
        )}
        {confirm ? (
          <div className="cmActions">
            <span>
              {running ? "结束后全部恢复默认入口。" : "新一轮将替换上轮汇总。"}
            </span>
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                ask(false);
                act(!running);
              }}
            >
              {running ? "确认结束" : "确认开启"}
            </button>
            <button onClick={() => ask(false)}>取消</button>
          </div>
        ) : (
          <button disabled={busy} onClick={() => ask(true)}>
            {running ? "结束实验" : "开启实验"}
          </button>
        )}
      </div>
    </section>
  );
}
