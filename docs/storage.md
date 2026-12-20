# 社区存储维护

标准启动器在处理媒体索引之后启动 Spring。社区业务使用独立的 `community` 模式，媒体任务和向量仍在 `clipmind` 模式。直接运行 jar 且不设置环境变量时仍支持文件模式。可单独设置 `CLIPMIND_COMMUNITY_STORE=files` 或 `postgres`。同一数据目录和数据库只运行一个实例。

## 迁移与恢复

1. 关闭旧服务。备份服务数据目录中的所有 community JSON 文件（含 community-governance.json）、community-works 附件、library 及已有数据库。不要提交账号文件或备份。
2. 在已完成本地环境安装及构建的项目根目录运行 `py -3.12 -X utf8 community_data.py --export local/backup-01`。目标须是全新目录。此命令启动本地数据库，执行迁移，导出快照并停止数据库。也可以正常启动，由应用自动执行首次迁移。
3. 对照导出内容与原文件，确认登录、收藏、复习和已发布版本。保留原 JSON，后续 PostgreSQL 启动不重复导入，也不双写。附件继续使用原文件路径。
4. 回退前再次停服，导出到新的私密目录。将最新导出的 JSON 与对应的 community-works 附件放在新数据目录中，用 CLIPMIND_HOME 指向它并选择文件模式。媒体库另行复制。直接切换到原文件只能看到迁移前的状态。

版本脚本在 src/main/resources/db 下。按编号新增文件并加入 CommunityStore 的脚本列表。启动时校验已执行版本的 SHA-256，使用事务级咨询锁串行化迁移，建表和八个分区首次导入在同一个事务内。解析、主键或关联约束失败则回滚并阻止启动。修复源数据后重试。全量备份请同时保留 PostgreSQL 和文件目录。

## 业务边界

- account、course、recommendation、note、route、pack 各自按实体存储。路线步骤、收藏、学习进度、发布版本和个人活动拆为独立行。富文本、嵌套草稿和兼容字段使用 JSONB，常用查询键有索引。课程来自前后端共用的 web/catalog.json。
- 控制器保留单实例内存读模型。写入按业务域检测变化，使用版本条件更新和事务提交差异行。检测到其他实例更新会拒绝旧快照，需重启刷新。此设计仍有内存和全域比较成本。
- Spring Security 从已有登录会话恢复学习者身份。审核员通过 clipmind.moderator 指定，内容归属由业务层校验。变更请求需带 X-ClipMind=local，服务只监听回环地址。保留成功响应结构以兼容旧前端。业务错误统一返回 status、code、message。
- 运行 `local\runtime\Scripts\python.exe -X utf8 evaluation/check_community_db.py` 可在临时目录验证迁移，不读取真实账号。
