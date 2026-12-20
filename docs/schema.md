# 数据库设计

[架构总览](../ARCHITECTURE.md) · [迁移、备份与回退](storage.md) · [版本脚本](../src/main/resources/db)

## 学习与社区

下图只画 PostgreSQL 外键。带有 `parent` 和 `item` 的子表以这两列构成联合主键。`ordinal` 保留顺序，`payload` 保存兼容数据。部分查询字段从 JSONB 生成并建立索引。

```mermaid
erDiagram
    ACCOUNT ||--o{ ROUTE : creates
    ROUTE ||--o{ ROUTE_STEP : orders
    ACCOUNT ||--o{ ROUTE_FAVORITE : saves
    ROUTE ||--o{ ROUTE_FAVORITE : saved_by
    ACCOUNT ||--o{ PROGRESS : syncs
    ACCOUNT ||--o| LEARNER : has
    LEARNER ||--o{ ACTIVITY : records
    ACCOUNT ||--o{ PACK : edits
    PACK ||--o{ PACK_VERSION : publishes
    ACCOUNT |o--o{ NOTE : writes
    ACCOUNT |o--o{ RECOMMENDATION : suggests
    ACCOUNT {
        text id PK
        jsonb payload
    }
    ROUTE {
        text id PK
        text owner_id FK
        boolean listed
    }
    ROUTE_STEP {
        text parent PK,FK
        text item PK
        int ordinal
        text kind
        text target
    }
    ROUTE_FAVORITE {
        text parent PK,FK
        text item PK,FK
    }
    PROGRESS {
        text parent PK,FK
        text item PK
        text kind
        text target
        jsonb payload
    }
    LEARNER {
        text id PK,FK
        jsonb payload
    }
    ACTIVITY {
        text parent PK,FK
        text item PK
        text kind
    }
    PACK {
        text id PK
        text owner_id FK
        text course_id
        boolean published
    }
    PACK_VERSION {
        text parent PK,FK
        text item PK
        int ordinal
        text title
    }
    NOTE {
        text id PK
        text owner_id FK
        text course_id
        boolean withdrawn
    }
    RECOMMENDATION {
        text id PK
        text contributor FK
        boolean withdrawn
    }
```

| 查询 | 实际读写位置 |
| --- | --- |
| 课程目录 | 内置短课从 [catalog.json](../web/catalog.json) 同步到 `community.course`。`catalog` 视图合并可见的推荐课，排除已撤回或被治理规则隐藏的资源。 |
| 学到哪一步 | `progress` 的类型与目标区分课程、社区课、收藏和复习记录。路线步骤按顺序引用课程，沿用课程已有进度，收藏路线不会复制进度。 |
| 谁能看到 | `route.listed` 决定广场收录。学习包编辑草稿和发布版本分离。角色、内容治理及配置保存在 `governance`，写入冲突通过 `revision` 检测。 |
| 学习结果 | 个人数据由 `learner` 与 `activity` 分担，作品附件保存在文件目录。管理员通过服务端读取[汇总指标](analytics.md)。 |

`route_step.target`、`progress.target`、`note.course_id` 和 `pack.course_id` 可以指向不同种类的内容，由服务校验。推荐课程下架后，相关个人记录可以保留。备份要同时保留数据库和附件。

## 工作台

[媒体建表脚本](../worker/schema.sql)使用独立的 `clipmind` 模式。任务可能在媒体完成索引之前产生，因此 `job.media_id` 和 `media.id` 共享同一文件标识，两者之间没有外键。

```mermaid
erDiagram
    MEDIA ||--o{ SUBTITLE : contains
    MEDIA ||--o{ FRAME : samples
    MEDIA ||--o{ SCREEN : recognizes
    MEDIA ||--o{ SEGMENT : indexes
    JOB ||--o| OUTBOX : schedules
    MEDIA {
        text id PK
        text title
        text model
    }
    SUBTITLE {
        text media_id PK,FK
        int seq PK
        text content
    }
    FRAME {
        text media_id PK,FK
        int at_s PK
    }
    SCREEN {
        text media_id PK,FK
        int at_s PK
        text normalized
    }
    SEGMENT {
        text media_id PK,FK
        int seq PK
        vector embedding
    }
    JOB {
        text media_id PK
        text state
        int attempt
        uuid lease
    }
    OUTBOX {
        text media_id PK,FK
        timestamptz due
    }
```

字幕和向量片段带起止秒数，画面文字按秒定位。原始文件、候选帧与阶段检查点留在本地。Redis Streams 负责唤醒消费者，重试状态和租约以数据库为准。
