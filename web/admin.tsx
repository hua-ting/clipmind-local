import { useEffect, useState } from "react";
import {
  RefreshCw,
  ShieldCheck,
  ChartNoAxesCombined,
  Library,
  Users,
  Cpu,
  ScrollText,
} from "lucide-react";
import { community } from "./community-api";
import { courses } from "./courses";
import { type Hub } from "./hub";
import "./admin.css";
import { InsightsPanel, type Insights } from "./insights";

type Rate = { input: number; cached: number; output: number };
type Log = {
  by: string;
  at: number;
  type: string;
  target: string;
  value: boolean | Rate;
};
type Item = {
  id: string;
  title: string;
  author: string;
  reason?: string;
  url?: string;
  course?: string;
};
export type Report = {
  courses: Record<
    string,
    { started: number; finished?: number; [k: string]: number | undefined }
  >;
  data: {
    insights?: Insights;
    actor: string;
    owner: boolean;
    count: number;
    users?: { name: string; owner: boolean }[];
    notes: Item[];
    sources: Item[];
    daily: Record<string, number>;
    stats: Record<string, number>;
    runtime?: Record<string, number>;
    active: number;
    asking: number;
    models?: Record<
      string,
      Rate & {
        unknown: number;
        calls: number;
        estimatedCalls: number;
        saved_input: number;
        saved_cached: number;
        saved_output: number;
      }
    >;
    settings: Partial<
      Record<
        "role" | "disable" | "feature" | "source" | "note" | "pause",
        Record<string, boolean>
      >
    > & { price?: Record<string, Rate>; log?: Log[] };
    moderation?: Log[];
  };
};
const titles: Record<string, string> = {
  role: "审核权限",
  disable: "账号停用",
  feature: "课程置顶",
  source: "推荐课下架",
  note: "笔记下架",
  moderate: "学习包屏蔽",
  pause: "模型暂停",
  price: "单价调整",
  experiment: "入口实验",
};
const tabs = [
  ["概览", ChartNoAxesCombined],
  ["内容审核", Library],
  ["用户管理", Users],
  ["模型与成本", Cpu],
  ["操作日志", ScrollText],
  ["数据分析", ChartNoAxesCombined],
] as const;
const title = (id: string) => courses.find((c) => c.id === id)?.title || id;
const money = (n: number) =>
  "¥ " +
  n.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
function Runtime({ metrics: m }: { metrics: Record<string, number> }) {
  const p95 = (prefix: string) =>
    m[prefix + "Count"] ? (m[prefix + "P95"] / 1e6).toFixed(1) + " ms" : "暂无样本";
  const rate = (num: number, den: number) =>
    den ? ((100 * num) / den).toFixed(1) + "%" : "暂无样本";
  return (
    <section className="cmPanel opsRuntime">
      <h2>本次启动 · 服务状态</h2>
      <p>
        API 请求 {m.requests} 次　·　平均{" "}
        {m.requests ? (m.nanos / m.requests / 1e6).toFixed(1) : "—"}{" "}
        ms　·　耗时至少一秒 {m.slow} 次
      </p>
      <p>
        4xx 响应 {m.client} 次（含限流 {m.throttled} 次）　·　5xx 响应{" "}
        {m.failed} 次
      </p>
      <p>
        公开笔记缓存命中{" "}
        {rate(m.memory + m.redis, m.memory + m.redis + m.misses)}　·　内存{" "}
        {m.memory} 次　·　回源 {m.misses} 次
      </p>
      <p>
        Redis 读取命中 {rate(m.redis, m.redisGets)}（{m.redis} / {m.redisGets}
        ）　·　读写异常 {m.redisErrors} 次
      </p>
      <small>
        接口只统计首次处理耗时。Redis
        命中率仅统计到达第二层的读取。
      </small>
      <h3>问答链路</h3>
      <p>接口 P95 {p95("dispatch")}　·　检索 P95 {p95("search")}　·　整次问答 P95 {p95("answer")}</p>
      <p>
        已结束 {m.answerCount} 次　·　未找到资料 {m.emptyCount} 次　·　失败 {m.answerErrors} 次
        （检索 {m.searchErrors} 次，其他阶段 {m.answerErrors - m.searchErrors} 次）
      </p>
      <small>次数自启动累计。P95 取各阶段最近 128 个样本，约 95% 的耗时不超过该值。整次问答包含流式输出与历史保存。</small>
    </section>
  );
}
function Overview({ report: r }: { report: Report }) {
  const d = r.data,
    stats = d.stats;
  let starts = 0,
    finishes = 0;
  const groups: Record<string, number> = {};
  for (const c of courses) {
    const v = r.courses[c.id];
    starts += v?.started || 0;
    finishes += v?.finished || 0;
    groups[c.category] = (groups[c.category] || 0) + (v?.started || 0);
  }
  const top = Math.max(1, ...Object.values(d.daily));
  return (
    <>
      <div className="ledger">
        {[
          ["注册账号", d.count],
          [
            "短课完成率",
            starts ? Math.round((100 * finishes) / starts) + "%" : "—",
          ],
          ["AI 生成章节", stats.generated || 0],
          ["学习包复用", stats.publicHits || 0],
        ].map(([label, n]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <div className="opsGrid">
        <section className="cmPanel">
          <h2>每日学习人数</h2>
          <small>近七天有学习记录的账号，每天去重</small>
          <div className="opsWeek">
            {Object.entries(d.daily)
              .sort()
              .map(([day, n]) => (
                <div key={day}>
                  <b>{n}</b>
                  <i style={{ height: Math.max(3, (108 * n) / top) }} />
                  <small>{day.slice(5).replace("-", "/")}</small>
                </div>
              ))}
          </div>
        </section>
        <section className="cmPanel">
          <h2>热门领域</h2>
          <small>
            按短课开课人次统计，已学完 {finishes} / {starts} 门次
          </small>
          {Object.entries(groups)
            .sort((a, b) => b[1] - a[1])
            .map(([label, n]) => (
              <div className="opsBar" key={label}>
                {label}
                <progress
                  max={Math.max(1, ...Object.values(groups))}
                  value={n}
                />
                {n}
              </div>
            ))}
        </section>
      </div>
      {d.runtime && <Runtime metrics={d.runtime} />}
      <section className="cmPanel">
        <h2>任务监控</h2>
        <p>
          处理中的章节 {d.active}　·　处理中问答 {d.asking}　·　生成失败{" "}
          {stats.failed || 0}　·　命中个人缓存 {stats.privateHits || 0}
          　·　合并请求 {stats.merged || 0}
        </p>
        <small>
          点击刷新读取当前任务。生成与复用统计仅覆盖账号的学习包章节分析，失败次数从本版开始记录。
        </small>
      </section>
    </>
  );
}
export function Admin({ hub }: { hub: Hub }) {
  const [report, set] = useState<Report>(),
    [busy, lock] = useState(false),
    [message, say] = useState(""),
    [tab, go] = useState(0),
    [q, search] = useState("");
  useEffect(() => {
    if (!message || !report) return;
    const timer = setTimeout(() => say(""), 4000);
    return () => clearTimeout(timer);
  }, [message, report]);
  async function read() {
    const r = await community<Report>("admin");
    if (r.data.actor !== hub.user) throw Error("账号已切换，请刷新。");
    set(r);
  }
  async function act(type = "", id = "", value: boolean | Rate = false) {
    if (busy) return;
    lock(true);
    say("");
    try {
      if (type === "moderate") {
        if (!(await hub.change(type, { id, active: value }))) return;
      } else if (type) {
        await community("admin", "POST", {
          username: hub.user,
          type,
          id,
          value,
        });
      }
      if (type !== "moderate") await hub.reload();
      await read();
      say(type ? "已保存" : "数据已刷新");
    } catch (e) {
      say(e instanceof Error ? e.message : "请稍后重试");
      if (!type) set(undefined);
      await hub.reload();
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    if (hub.moderator) void read().catch((e) => say(e.message));
    else set(undefined);
  }, [hub.moderator]);
  if (!hub.moderator)
    return (
      <div className="cm cmPanel">
        <h1>管理中心</h1>
        <p>此页仅向管理员和审核员开放。</p>
        <a href="#discover">返回课程</a>
      </div>
    );
  if (!report)
    return (
      <div className="cm cmPanel">
        <p role="status">{message || "正在整理数据…"}</p>
        <button onClick={() => act()}>刷新数据</button>
      </div>
    );
  const d = report.data,
    s = d.settings;
  const matches = (str: string) =>
    str.toLowerCase().includes(q.trim().toLowerCase());
  const packs = hub.packs
    .filter((p) => p.content && (p.live || p.blocked || p.reports))
    .sort((a, b) => Number(!!b.reports) - Number(!!a.reports));
  function toggle(
    type: "role" | "disable" | "pause" | "source" | "note" | "feature",
    id: string,
    yes: string,
    no: string,
  ) {
    const on = !!s[type]?.[id];
    return (
      <button
        disabled={busy}
        aria-pressed={on}
        onClick={() => act(type, id, !on)}
      >
        {on ? no : yes}
      </button>
    );
  }
  return (
    <div className="cm ops">
      <section className="cmHero">
        <div>
          <small>
            <ShieldCheck size={16} /> {d.owner ? "管理员" : "审核员"}　 /　{" "}
            {hub.user}
          </small>
          <h1>管理中心</h1>
          <p>本实例的学习记录与社区动态</p>
          <button onClick={() => act()} disabled={busy}>
            <RefreshCw />
            刷新数据
          </button>{" "}
          <span role="status">{message}</span>
        </div>
      </section>
      <div className="cmActions">
        {tabs.map(
          ([label, Icon], i) =>
            (d.owner || i < 2) && (
              <button
                key={i}
                aria-pressed={i === tab}
                onClick={() => {
                  go(i);
                  search("");
                  say("");
                }}
              >
                <Icon />
                {label}
              </button>
            ),
        )}
      </div>
      {tab === 0 && <Overview report={report} />}
      {tab === 5 && d.owner && d.insights && (
        <InsightsPanel
          report={report}
          busy={busy}
          act={(on) => void act("experiment", "discovery", on)}
        />
      )}
      {(tab === 1 || tab === 2) && (
        <input
          type="search"
          aria-label="筛选"
          placeholder={tab === 1 ? "查找标题、笔记或作者" : "查找账号"}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {tab === 1 && (
        <>
          <section className="cmPanel">
            <h2>学习包与举报</h2>
            {!packs.length && <p>还没有公开或待处理的学习包。</p>}
            {packs
              .filter((p) => matches(p.content!.title + p.owner))
              .map((p) => (
                <div className="opsRow" key={p.id}>
                  <div>
                    <a href={"#pack/" + p.id}>{p.content!.title}</a> · {p.owner}
                    　{p.blocked ? "已屏蔽" : ""}
                    {Object.values(p.reports || {}).map((item, i) => (
                      <p key={i}>
                        举报 · v{item.version}　{item.text}
                      </p>
                    ))}
                  </div>
                  <div className="cmActions">
                    {!p.blocked && (
                      <button
                        disabled={busy}
                        onClick={() => act("moderate", p.id, true)}
                      >
                        屏蔽学习包
                      </button>
                    )}
                    {(p.blocked || p.reports) && (
                      <button
                        disabled={busy}
                        onClick={() => act("moderate", p.id, false)}
                      >
                        {p.blocked ? "恢复学习包" : "驳回举报"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </section>
          {(["source", "note"] as const).map((type) => {
            const list = type === "source" ? d.sources : d.notes;
            return (
              <section className="cmPanel" key={type}>
                <h2>
                  {type === "source" ? "社区推荐课" : "公开笔记"} ·{" "}
                  {list.length}
                </h2>
                {list
                  .filter((n) => matches(n.title + n.author))
                  .map((n) => (
                    <div className="opsRow" key={n.id}>
                      <div>
                        <small>
                          {n.author}　{n.course && title(n.course)}
                        </small>
                        <p>
                          {n.url ? (
                            <a href={n.url} target="_blank" rel="noreferrer">
                              {n.title} ↗
                            </a>
                          ) : (
                            n.title
                          )}
                        </p>
                        {n.reason}
                      </div>
                      {toggle(type, n.id, "下架", "恢复展示")}
                    </div>
                  ))}
              </section>
            );
          })}
          <section className="cmPanel">
            <h2>站内短课</h2>
            {courses
              .filter((c) => matches(c.title))
              .map((c) => (
                <div className="opsRow" key={c.id} data-course={c.id}>
                  <div>
                    <a href={"#course/" + c.id}>{c.title}</a>
                    <p>
                      学完 {report.courses[c.id]?.finished || 0} /{" "}
                      {report.courses[c.id]?.started || 0}
                    </p>
                  </div>
                  {d.owner && toggle("feature", c.id, "发现页置顶", "取消置顶")}
                </div>
              ))}
          </section>
        </>
      )}
      {d.owner && tab === 2 && (
        <section className="cmPanel">
          <h2>账号与角色</h2>
          <small>
            审核员可管理公开内容。停用后，账号在下次请求时退出登录。
          </small>
          {d.users
            ?.filter((u) => matches(u.name))
            .map((u) => (
              <div className="opsRow" key={u.name}>
                <div>
                  <b>{u.name}</b>　
                  {u.owner ? "管理员" : s.role?.[u.name] ? "审核员" : "学习者"}{" "}
                  {s.disable?.[u.name] && "· 已停用"}
                </div>
                {!u.owner && (
                  <div className="cmActions">
                    {toggle("role", u.name, "授权审核", "撤销审核")}
                    {toggle("disable", u.name, "停用账号", "恢复账号")}
                  </div>
                )}
              </div>
            ))}
        </section>
      )}
      {d.owner && tab === 3 && (
        <>
          <section className="cmPanel">
            <h2>模型服务</h2>
            <small>
              暂停后停止发起新的生成与对话请求。原文检索和已有章节仍可用。
            </small>
            {["deepseek", "ollama"].map((id) => (
              <div key={id} className="opsRow">
                <b>{id === "ollama" ? "Ollama · 本地" : "DeepSeek · 云端"}</b>
                {toggle("pause", id, "暂停服务", "恢复服务")}
              </div>
            ))}
          </section>
          <section className="cmPanel">
            <h2>章节分析成本</h2>
            <p>
              按当前单价回算已知用量，单位为元 / 百万
              token。未计入问答、单次笔记和缺失用量的调用。
            </p>
            {Array.from(
              new Set([
                "deepseek/deepseek-flash",
                "deepseek/deepseek-v4-pro",
                ...Object.keys(d.models || {}),
              ]),
            ).map((id) => {
              const r = s.price?.[id],
                m = d.models?.[id];
              const amount =
                r && m && m.calls > m.unknown
                  ? money(
                      ((m.input - m.cached) * r.input +
                        m.cached * r.cached +
                        m.output * r.output) /
                        1e6,
                    )
                  : null;
              return (
                <div className="opsCost" key={id}>
                  <b>{id}</b>
                  <p>
                    调用 {m?.calls || 0} 次　·　输入 {m?.input || 0}（缓存命中{" "}
                    {m?.cached || 0}）　·　输出 {m?.output || 0}　·　用量未知{" "}
                    {m?.unknown || 0} 次
                  </p>
                  {!!m?.estimatedCalls && (
                    <p>
                      合并节省估算　{m.estimatedCalls} 次 · 输入 {m.saved_input}{" "}
                      · 输出 {m.saved_output} token
                      {r &&
                        " · " +
                          money(
                            ((m.saved_input - m.saved_cached) * r.input +
                              m.saved_cached * r.cached +
                              m.saved_output * r.output) /
                              1e6,
                          )}
                      <br />
                      <small>
                        按首个请求报告的用量和当前单价估算，未计入实际调用。不含缺少用量的请求。
                      </small>
                    </p>
                  )}
                  {id.startsWith("deepseek/") && (
                    <>
                      <strong>
                        {!r
                          ? "单价未设置"
                          : amount
                            ? "已知用量估算 " + amount
                            : "暂无可估算用量"}
                      </strong>
                      <form
                        key={JSON.stringify(r)}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void act("price", id, {
                            input: Number(f.get("input")),
                            cached: Number(f.get("cached")),
                            output: Number(f.get("output")),
                          });
                        }}
                      >
                        {(["input", "cached", "output"] as const).map(
                          (key, i) => (
                            <label key={key}>
                              {["输入未命中", "输入命中", "输出"][i]}
                              <input
                                required
                                type="number"
                                name={key}
                                min="0"
                                max="1000000"
                                step="any"
                                defaultValue={r?.[key]}
                              />
                            </label>
                          ),
                        )}
                        <button disabled={busy}>保存单价</button>
                      </form>
                    </>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}
      {d.owner && tab === 4 && (
        <section className="cmPanel">
          <h2>最近操作</h2>
          {[...(s.log || []), ...(d.moderation || [])]
            .sort((a, b) => b.at - a.at)
            .slice(0, 250)
            .map((log, i) => (
              <div className="opsRow" key={i}>
                <div>
                  <small>
                    {new Date(log.at).toLocaleString()}　{log.by}
                  </small>
                  <p>
                    {titles[log.type]} · {title(log.target)}
                  </p>
                </div>
                <b>
                  {typeof log.value === "boolean"
                    ? log.value
                      ? "开启"
                      : "关闭"
                    : `未命中 ${log.value.input} / 命中 ${log.value.cached} / 输出 ${log.value.output}`}
                </b>
              </div>
            ))}
          {!s.log?.length && !d.moderation?.length && <p>暂无操作。</p>}
        </section>
      )}
    </div>
  );
}
