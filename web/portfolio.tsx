import { useState, useEffect } from "react";
import { community } from "./community-api";
import { Share } from "./share";
import { learningRoutes } from "./learning-routes";
import type { RouteCourse } from "./route-progress";
import { courseLink, type Hub, type Profile, type Work } from "./hub";
import { courses, type Course } from "./courses";
import { readAttachment } from "./lab";
import { Journal } from "./reading";
import { PackTile } from "./packs";
import { Login } from "./pack-maker";

type Related = { id: string; title: string; availableSteps: RouteCourse[] };
function CourseSelect({
  hub,
  value,
  choose,
}: {
  hub: Hub;
  value: string;
  choose: (s: string) => void;
}) {
  return (
    <label>
      关联学习课程
      <select value={value} onChange={(e) => choose(e.target.value)}>
        <option value="">不关联课程</option>
        {hub.sources.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </select>
    </label>
  );
}
function WorkCard({
  routes = [],
  item: w,
  name,
  hub,
  publicView = false,
}: {
  routes?: Related[];
  publicView?: boolean;
  item: Work;
  name: string;
  hub: Hub;
}) {
  const url =
    "/api/community/hub/work/" + encodeURIComponent(name) + "/" + w.id;
  const [ask, confirm] = useState(false);
  const [link, setLink] = useState<string>();
  const course = hub.sources.find((c) => c.id === w.course);
  const built =
    course &&
    learningRoutes.find((r) => r.steps.some((s) => s.course.id === course.id));
  const publicRoute =
    course &&
    routes.find((r) =>
      r.availableSteps.some(
        (s) =>
          (s.kind === "recommendation" ? "external-" : "") + s.id === course.id,
      ),
    );
  const path = built
    ? "#routes/" + built.id
    : publicRoute
      ? "#custom-route/" + publicRoute.id
      : "";
  return (
    <article className="cmTile">
      {w.mime &&
        (w.mime.startsWith("image/") ? (
          <img loading="lazy" src={url} alt={w.title} />
        ) : (
          <audio controls preload="none" src={url} />
        ))}
      <small>
        {new Date(w.at).toLocaleDateString()} ·{" "}
        {w.published ? "公开作品" : "仅自己可见"}
      </small>
      <h3>{w.title}</h3>
      <p>{w.text}</p>
      {course ? (
        <div className="workLesson">
          <small>{course.title}</small>
          <a className="primary" href={courseLink(course.id)}>
            我也想学会这个 →
          </a>
          {path && (
            <a href={path}>跟路线学 · {built?.title || publicRoute?.title} →</a>
          )}
        </div>
      ) : w.course ? (
        <small>关联的课程已下架</small>
      ) : null}
      {(publicView || w.gallery) && (
        <div className="cmActions">
          <Share
            label="分享作品"
            title={w.title}
            path={"works/" + w.id}
            lines={["作品来自 @" + name, w.text, course?.title || ""].filter(
              Boolean,
            )}
          />
        </div>
      )}
      {publicView && <a href={"#contributor/" + name}>查看作者 · {name} →</a>}
      {!publicView && name === hub.user && (
        <div className="cmActions">
          {link === undefined ? (
            <button onClick={() => setLink(course?.id || "")}>
              {course ? "更改关联课程" : "关联课程"}
            </button>
          ) : (
            <div className="editWorkCourse">
              <CourseSelect hub={hub} value={link} choose={setLink} />
              <small>公开作品的课程信息会随作品展示。</small>
              <div className="cmActions">
                <button
                  disabled={hub.busy}
                  onClick={async () => {
                    if (await hub.change("work", { id: w.id, course: link }))
                      setLink(undefined);
                  }}
                >
                  保存关联
                </button>
                <button onClick={() => setLink(undefined)}>取消关联编辑</button>
              </div>
            </div>
          )}
          <button
            disabled={hub.busy}
            onClick={() =>
              hub.change("work", { id: w.id, published: !w.published })
            }
          >
            {w.published ? "转为私密" : "公开作品"}
          </button>
          {w.published && (
            <button
              disabled={hub.busy}
              onClick={() =>
                hub.change("work", {
                  id: w.id,
                  published: true,
                  gallery: !w.gallery,
                })
              }
            >
              {w.gallery ? "移出作品广场" : "分享到作品广场"}
            </button>
          )}
          {ask ? (
            <>
              <button
                onClick={() => hub.change("work", { id: w.id, remove: true })}
              >
                确认删除
              </button>
              <button onClick={() => confirm(false)}>取消</button>
            </>
          ) : (
            <button onClick={() => confirm(true)}>删除</button>
          )}
        </div>
      )}
    </article>
  );
}

export function WorkGallery({ hub, focus }: { hub: Hub; focus?: string }) {
  const [routes, loadRoutes] = useState<Related[]>([]);
  const [search, find] = useState(""),
    [filter, choose] = useState("");
  const itemPath = focus ? "/" + encodeURIComponent(focus) : "";
  const [items, setItems] = useState<(Work & { author: string })[]>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    fail(false);
    community<Related[]>("learning-routes/plaza?q=&category=")
      .then((data) => {
        if (active) loadRoutes(data);
      })
      .catch(() => {});
    community<(Work & { author: string })[]>("hub/works" + itemPath)
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, itemPath]);
  useEffect(() => {
    const refresh = () => retry((value) => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const visible =
    items?.filter((w) => {
      const course = hub.sources.find((c) => c.id === w.course);
      return (
        (!filter || course?.category === filter) &&
        [w.title, w.text, w.author, course?.title]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase())
      );
    }) || [];
  const available = new Set(items?.map((w) => w.course));
  return (
    <section className="cm worksShelf">
      <div className="cmHero">
        <h1>作品广场</h1>
        <p>看看大家练习之后做出了什么。</p>
        <a href="#portfolio">去学习成果里分享作品 →</a>
      </div>
      {focus ? (
        <a className="cmLine" href="#works">
          ← 全部作品
        </a>
      ) : items?.length ? (
        <div className="cmTools">
          <input
            aria-label="搜索作品"
            placeholder="搜索作品、学习者或课程"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <select
            aria-label="作品分类"
            value={filter}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">全部分类</option>
            {[
              ...new Set(
                hub.sources
                  .filter((c) => available.has(c.id))
                  .map((c) => c.category),
              ),
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
      ) : null}
      {error ? (
        <p role="alert">
          暂时无法获取作品。
          <button onClick={() => retry((a) => a + 1)}>再试一次</button>
        </p>
      ) : !items ? (
        <p className="readingStatus" role="status">
          正在整理作品…
        </p>
      ) : !items.length && focus ? (
        <p role="status">这件作品暂未在广场展示。</p>
      ) : !items.length ? (
        <div className="cmPanel">
          <h2>第一件作品，等你来分享</h2>
          <p>在「学习成果」中保存作品，公开后点击「分享到作品广场」。</p>
          <a href="#course/photo">从一张窗边静物开始 →</a>
        </div>
      ) : (
        <div className={"cmGrid" + (focus ? " focusedWork" : "")}>
          {!visible.length && <p role="status">没有符合条件的作品。</p>}
          {visible.map((w) => (
            <WorkCard
              key={w.id}
              routes={routes}
              name={w.author}
              hub={hub}
              item={w}
              publicView
            />
          ))}
        </div>
      )}
    </section>
  );
}
export function Author({ name, hub }: { name: string; hub: Hub }) {
  const [data, set] = useState<{
    profile?: Profile;
    works: Work[];
    followers: number;
    learners: number;
  }>();
  const [routes, list] = useState<
    { id: string; owner: string; title: string }[]
  >([]);
  const [error, warn] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([
      community<typeof data>("hub/profile/" + encodeURIComponent(name)),
      community<typeof routes>("learning-routes/plaza"),
    ])
      .then(([p, r]) => {
        if (active) {
          set(p);
          list(r.filter((item) => item.owner === name));
        }
      })
      .catch(() => {
        if (active) warn(true);
      });
    return () => {
      active = false;
    };
  }, [name, hub.revision]);
  const packs = hub.packs.filter((p) => p.live && p.owner === name);
  const joined = packs.reduce((n, p) => n + p.uses, 0),
    helpful = packs.reduce((n, p) => n + p.helpful, 0);
  const follow = !!hub.me.following?.[name];
  const reuses = packs.reduce((sum, p) => sum + (p.reuseCount || 0), 0);
  const profile = data?.profile;
  return (
    <div className="cm">
      <div className="cmHero">
        <small>贡献者 · @{name}</small>
        <h2>
          {packs.length} 份公开学习包　·　{joined} 人次加入学习
        </h2>
        <p>
          {data?.followers || 0} 人关注 · 帮助 {data?.learners || 0} 位学习者 ·{" "}
          {helpful} 次有帮助
        </p>
        <div className="cmActions">
          {packs.length > 0 && <span className="cmPill">学习包贡献者</span>}
          {helpful >= 3 && <span className="cmPill">社区认可</span>}
          {reuses > 0 && (
            <span className="cmPill">知识共享 · 章节被复用 {reuses} 次</span>
          )}
          {routes.length > 0 && <span className="cmPill">路线作者</span>}
          {name === hub.user ? (
            <a href="#portfolio">编辑我的成果</a>
          ) : (
            <button
              className="primary"
              disabled={hub.busy}
              onClick={() =>
                hub.change("follow", { id: name, active: !follow })
              }
            >
              {follow ? "取消关注" : "关注贡献者"}
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert">公开资料读取失败。</p>}
      {profile?.published && (
        <div className="cmPanel">
          <p>{profile.bio}</p>
          {(["skills", "courses", "routes", "timeline"] as const).map(
            (k, i) =>
              profile[k] && (
                <div key={k}>
                  <h3>
                    {["掌握的知识", "已完成课程", "在学路线", "学习时间线"][i]}
                  </h3>
                  <p>{profile[k]}</p>
                </div>
              ),
          )}
        </div>
      )}
      {!!data?.works.some((w) => w.published) && (
        <>
          <h2>公开作品</h2>
          <div className="cmGrid">
            {data.works
              .filter((w) => w.published)
              .map((w) => (
                <WorkCard item={w} name={name} hub={hub} key={w.id} />
              ))}
          </div>
        </>
      )}
      {!!routes.length && (
        <>
          <h2>公开路线</h2>
          {routes.map((r) => (
            <a key={r.id} className="cmLine" href={"#custom-route/" + r.id}>
              {r.title} →
            </a>
          ))}
        </>
      )}
      {!!packs.length && (
        <>
          <h2>贡献的学习包</h2>
          <div className="cmGrid">
            {packs.map((p) => (
              <PackTile hub={hub} key={p.id} pack={p} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function Portfolio({
  hub,
  progress,
  externalDone,
}: {
  hub: Hub;
  progress: (c: Course) => number;
  externalDone: ReadonlySet<string>;
}) {
  const [profile, edit] = useState<Profile>(
    hub.me.profile ?? {
      published: false,
      bio: "",
      skills: "",
      routes: "",
      courses: "",
      timeline: "",
    },
  );
  const [msg, tell] = useState("");
  const [selected, choose] = useState("");
  const [media, file] = useState<File>();
  const [text, write] = useState(""),
    [title, name] = useState(""),
    [publish, share] = useState(false);
  const [loading, wait] = useState(false);
  if (!hub.user) return <Login />;
  const works = Object.values(hub.me.works || {}).sort((a, b) => b.at - a.at);
  const fields = {
    bio: "个人介绍",
    skills: "掌握的知识点",
    courses: "已完成课程",
    routes: "正在学习的路线",
    timeline: "学习时间线",
  };
  const days = Object.entries(hub.me.days || {}).sort(([a], [b]) =>
    b.localeCompare(a),
  );
  async function saveWork() {
    if (!title.trim() || !text.trim()) return;
    wait(true);
    try {
      if (media && media.size > 3000000) {
        tell("请选用 3 MB 以内的图片或音频。");
        return;
      }
      const encoded = media ? await readAttachment(media) : undefined;
      if (
        await hub.change("work", {
          title,
          text,
          published: publish,
          course: selected || undefined,
          media: encoded,
          mime: media?.type,
        })
      ) {
        write("");
        name("");
        share(false);
        file(undefined);
        choose("");
        tell("作品已保存。");
      }
    } catch {
      tell("读取附件失败。");
    } finally {
      wait(false);
    }
  }
  async function fill() {
    try {
      type Route = {
        title: string;
        steps: { kind: string; id: string; available: boolean }[];
      };
      const lists = await Promise.all(
        ["learning-routes", "learning-routes/saved"].map((path) =>
          community<Route[]>(path),
        ),
      );
      const routes = lists
        .flat()
        .filter((r) =>
          r.steps.some(
            (s) =>
              s.available &&
              (s.kind === "course"
                ? progress(courses.find((c) => c.id === s.id)!) < 100
                : !externalDone.has(s.id)),
          ),
        );
      edit({
        ...profile,
        courses: hub.sources
          .filter((c) =>
            c.url
              ? externalDone.has(c.id.slice(9))
              : courses.some((x) => x.id === c.id && progress(x) === 100),
          )
          .map((c) => c.title)
          .join("、")
          .slice(0, 1200),
        routes: routes
          .map((r) => r.title)
          .join("、")
          .slice(0, 1200),
        timeline: days
          .slice(0, 10)
          .map(
            ([d, r]) =>
              d +
              " · 完成 " +
              Object.keys(r.lessons || {}).length +
              " 节，复习 " +
              (r.reviews || 0) +
              " 次",
          )
          .join("\n"),
      });
      tell("已填入最新快照，请删除不想公开的内容后再保存。");
    } catch {
      tell("读取学习记录失败。");
    }
  }
  return (
    <div className="cm">
      <Journal {...{ hub, progress, externalDone }} />
      <p>
        个人资料和每件作品单独控制可见性。已公开的学习包、路线和共享笔记由各自的发布设置决定。
      </p>
      <div className="cmColumns">
        <div className="cmPanel">
          <h2>编辑个人主页</h2>
          <button onClick={fill}>从学习记录填入课程、路线和时间线</button>
          {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
            <label key={k}>
              {fields[k]}
              <textarea
                maxLength={k === "bio" ? 350 : k === "skills" ? 600 : 1200}
                value={profile[k]}
                onChange={(e) => edit({ ...profile, [k]: e.target.value })}
              />
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={profile.published}
              onChange={(e) =>
                edit({ ...profile, published: e.target.checked })
              }
            />
            公开以上资料快照
          </label>
          <button
            className="primary"
            disabled={hub.busy}
            onClick={async () => {
              if (await hub.change("profile", profile))
                tell("主页设置已更新。");
            }}
          >
            保存主页
          </button>
        </div>
        <div className="cmPanel">
          <h2>记录一次实践</h2>
          <CourseSelect hub={hub} value={selected} choose={choose} />
          <label>
            作品标题
            <input
              value={title}
              maxLength={90}
              onChange={(e) => name(e.target.value)}
            />
          </label>
          <label>
            过程与收获
            <textarea
              rows={5}
              maxLength={1200}
              value={text}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <label>
            图片或口语音频（可选）
            <input
              key={works.length}
              type="file"
              accept="image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,audio/webm,audio/ogg,audio/mp4"
              onChange={(e) => file(e.target.files?.[0])}
            />
          </label>
          <small>
            每件最多 3
            MB，附件按原文件保存。请先检查图片定位、录音和其他私人信息。
          </small>
          <label>
            <input
              checked={publish}
              type="checkbox"
              onChange={(e) => share(e.target.checked)}
            />
            允许他人在主页查看这件作品
          </label>
          <button
            className="primary"
            disabled={hub.busy || loading || !title.trim() || !text.trim()}
            onClick={saveWork}
          >
            保存作品
          </button>
          <p role="status">{msg}</p>
        </div>
      </div>
      <h2>我的作品 · {works.length}</h2>
      <div className="cmGrid">
        {works.map((w) => (
          <WorkCard name={hub.user} item={w} hub={hub} key={w.id} />
        ))}
      </div>
    </div>
  );
}
