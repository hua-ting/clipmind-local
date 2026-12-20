# ClipMind 系统架构

[项目首页](README.md) · [数据模型](docs/schema.md) · [本机体验与容器](docs/experience.md)

## 从一节课到一次复习

```mermaid
flowchart TB
    Start["官网与试读"] --> Learn["学习平台 · React + TypeScript"]
    Learn -->|主动保存| Offline["公开课包 · Service Worker"]
    Offline -->|断网| Guest["游客进度 · 浏览器"]
    Learn -->|新标签页| Studio["本地工作台"]
    Learn -->|同源会话| App["Spring Boot · 账号与权限"]
    App --> Hub["进度、路线、复习、作品与管理"]
    App --> Search["课程检索与章节分析"]
    Hub --> Core[("PostgreSQL · community")]
    Hub -.文件模式.-> Files["社区 JSON 与作品附件"]
    Search -->|可见范围内双路打分| Evidence["小节、公开笔记与学习包"]
    Search -->|显式选择| Model["本机模型或云端接口"]
    Studio --> Library["分片上传与媒体服务"]
    Library --> Disk["原件、字幕、帧与检查点"]
    Library --> Jobs[("PostgreSQL · job 与 outbox")]
    Jobs --> Queue["Redis Streams"]
    Queue --> Runner["Java 消费者与 Python 处理进程"]
    Runner --> Disk
    Runner --> Media[("PostgreSQL · pgvector 与 OCR")]
    Library -->|定位与回放| Media
```

- **浏览器**　官网先绘制主画，试读与下方章节延迟加载。进入学习平台后才读取学习会话。游客记录留在浏览器，账号进度通过同一实例同步。离线课包是自包含页面，只在导航请求断网失败时接管首页。
- **学习服务**　[WebPolicy](src/main/java/com/clipmind/WebPolicy.java) 恢复会话并检查请求权限。课程进度、收藏、复习和学习包都经过业务校验。共享内容的读取和二次复用使用不同授权，详见[复用规则](docs/reuse.md)。问答默认可以只读原文，[检索流程](docs/retrieval.md)保留出处。
- **本地工作台**　用户主动打开独立页面。导入、检索和回放依赖本机媒体库，账号同步不上传原始录屏。只有选中的材料会进入学习包编辑流程。
- **运行边界**　完整版使用下面的媒体处理链路。面试演示与 Compose 只提供学习服务，以文件模式保存社区内容，禁用工作台页面和非社区 API。演示用临时目录，容器使用命名卷。每个数据目录仅供单实例使用。

## 写入和恢复

每个媒体文件的 SHA-256 是目录名和媒体 ID。Java 保存原件与 input.json，再将任务排队。处理进程提取单声道音频、识别语音、选取候选帧并构建检索向量。字幕、帧时间和索引分别写入 transcript.json、frames.json、index.npz。summary.json 表示基础索引可用，screen.json 记录后续 OCR 结果。

重启后 Java 扫描媒体目录。缺少产物且没有失败标记的任务重新入队，Python 跳过已有的阶段产物。失败标记由手动重试清除。恢复粒度为阶段，不保证文件损坏或进程中断时的逐句恢复。

## 查询和回放

浏览器向 /api/search 提交问题。Java 将可用的媒体 ID 和查询交给常驻 Python 进程。检索进程编码查询，PostgreSQL 对指定媒体的字幕窗口做向量相似度与关键词加权，在同一媒体内抑制相邻 9 秒的重复结果。播放器根据片段起点跳转，也可按画面时间轴回看。画面 OCR 走独立的归一化文本匹配，和字幕候选按分数合并。

## 边界

当前设计针对单机个人媒体库。入库串行执行。数据库精确计算余弦相似度，按综合分排序并使用游标分批取回，不依赖近似索引。大库耗时和并发能力仍待量化。

## PostgreSQL 存储与迁移

启动器在 Java 启动前执行 worker/schema.sql，按文件指纹和已写入的向量行数检查媒体。新媒体在处理进程返回成功之前完成入库。每份媒体独立事务，使用事务级咨询锁串行化同一媒体的替换。失败时回滚原版本，重启或重试可复用本地阶段产物。

| 表 | 内容 |
|---|---|
| clipmind.media | 媒体哈希、标题、时长、语言、指纹和模型版本 |
| clipmind.subtitle | 逐条字幕与起止秒数 |
| clipmind.frame | 画面时间点，JPEG 仍在文件系统 |
| clipmind.segment | 字幕窗口、词项和 384 维向量 |

媒体列表和播放仍依赖文件，数据库为可重建的检索层。迁移不自动清除已移除媒体的数据库记录，检索只查询当前媒体库里处于 READY 状态的 ID。

## 任务可靠性

[第四阶段设计与实测](docs/reliability.md)记录了公开笔记两级缓存、访问统计、接口配额、分片上传及故障恢复验证。上传分片合并后沿用整文件导入的 SHA-256 去重与任务提交逻辑。过期租约不能续期或提交结果，达到尝试上限时由队列主动通知媒体库。

默认启动器管理 PostgreSQL 与回环地址上的 Redis 进程。每个媒体库运行一个 Java 消费者。文件先落盘，再在同一 SQL 事务写 job 和 outbox。未被领取的事件每隔 6 秒可再次投递，Redis 不持久化媒体和模型数据。消费者用状态条件领取 20 秒租约，心跳每 3 秒续期，完成时按租约 ID 校验状态提交，再 ACK。失败等待 2 秒、4 秒，第三次失败进入 DEAD，支持手动重试。失效租约由 SQL 扫描恢复，Streams 待确认消息用 XAUTOCLAIM 回收。状态表保护任务提交，不提供跨机器文件写入隔离。

## 画面和代码

基础索引先开放语音检索，随后执行 RapidOCR。90 帧以内全部识别，更多时按三帧一组结合局部边缘变化选帧，并保留首尾。每帧单独保存检查点。clipmind.screen 保存时间和文字，screen.json 保留框坐标和置信度。代码回放根据 OCR 文件名和相邻可见代码做行级最长公共子序列比较，忽略空白差异，展示原始画面和相邻口播。只代表可见文字的变化，不能当作完整文件版本历史。

## 从一次提问到可追踪的结果

```mermaid
sequenceDiagram
    participant U as 浏览器
    participant J as Java 接口
    participant K as 课程检索
    participant P as 本地 Python
    participant H as 个人历史
    U->>J: 提问并选择范围
    J->>J: 生成请求编号，检查账号和授权
    alt 内置课、公开笔记、已发布学习包
        J->>K: 过滤不可见版本
        K->>K: 词项打分
        opt 向量模型可用且不超过 1024 块
            K->>P: 按批比较全部可见段落
            P-->>K: 相似度
        end
        K-->>J: 过滤、融合、去重
    else 个人媒体，仅本机
        J->>P: 字幕与 OCR 检索
        P-->>J: 片段及回放时间
    end
    J-->>U: SSE 先传来源，再传回答或无证据提示
    J->>H: 保存个人问答
    J-->>U: 最终确认
    J->>J: 记录分段时长与失败阶段
```

请求编号只用于本次 HTTP 请求与服务端异步任务的关联。课程路径的扩展词只参与检索。录屏语音段落和 OCR 画面另行处理，不经过课程词表。个人录屏范围拒绝云端问答。个人媒体目录仍是本机边界，不能作为多租户存储。

### 任务中断与恢复

```mermaid
stateDiagram-v2
    [*] --> WAIT : 事务写入任务和 Outbox
    WAIT --> RUN : 消费者领取租约并删除 Outbox
    RUN --> RUN : 心跳续期
    RUN --> WAIT : 中断或失败且可重试
    RUN --> DEAD : 第三次失败或过期
    DEAD --> WAIT : 手动重试
    RUN --> DONE : 产物检查通过且租约有效
    DONE --> [*]
```

Redis 消息只唤醒消费者。数据库通过租约令牌判断提交权。服务重启先读取非完成状态，避免把残留文件误当成已提交的结果。文件系统和数据库没有跨资源事务，仍限定单实例。[可复现实验](evaluation/check_lease.py)
