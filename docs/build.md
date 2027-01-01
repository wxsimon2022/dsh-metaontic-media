# 构建、打包与清理规范

根目录 `package.json` 是唯一版本来源。完整工程有四类正式发布产物：MCP npm 包、DSH npm 插件、WorkBuddy Connector ZIP、WorkBuddy Expert ZIP。媒体 MCP、教育 MCP 和 DSH 通过一个 `npm-vX.Y.Z` 标签同版发布，详见[发布手册](release.md)；Connector 与 Expert 由用户提交 WorkBuddy 审核。Skill 只作为 Expert 内部资源，不独立打包或发布。

## 打包速查

日常交付优先用 `pack:final`。它按当前版本构建、打包并逐项验收，确认归档 SHA-512 未变化后只删除指定目标在根 `dist/` 下的构建目录。它不递增版本、不发 npm、不提交审核，也不清理其他专家、连接器候选包或公共编译缓存。

| 交付内容        | 一次打包、验证并清理                                                       |
| --------------- | -------------------------------------------------------------------------- |
| 自媒体助手      | `pnpm pack:final --targets=expert:copywriter`                              |
| 图片设计师      | `pnpm pack:final --targets=expert:image-designer`                          |
| 通用备课助手    | `pnpm pack:final --targets=expert:lesson-planner`                          |
| 英语老师        | `pnpm pack:final --targets=expert:metaontic-english`                       |
| 两个教育专家    | `pnpm pack:final --targets=expert:lesson-planner,expert:metaontic-english` |
| 媒体 MCP 与 DSH | `pnpm pack:final --targets=mcp,dsh`                                        |
| 教育 MCP        | `pnpm pack:final --targets=education`                                      |

已经执行普通打包时，用 `pnpm clean:packed --targets=expert:copywriter` 验收并清理已有工作副本。全部目标通过才开始清理。若存在待续发任务，先核对 `pnpm release:status`。清理后可直接复验专家归档；再次校验 npm 包或打教育连接器候选前，请重新构建所需的工作副本。

连接器本地包只用于联调，所以以上两个命令不接受 connector 和 all。媒体候选使用 `pnpm pack:connector --id=metaontic-ai`，教育候选使用 `pnpm pack:education && pnpm pack:education:connector`。正式提审包按[发布手册](release.md)核验已发布 MCP 后单独生成。确实不再需要任何本地候选、构建目录和编译缓存时才使用 `pnpm clean`。

## 构建目录

| 目录                                                                          | 内容                                         |
| ----------------------------------------------------------------------------- | -------------------------------------------- |
| `dist/mcp/`、`dist/dsh/`、`dist/education/`                                   | 各 npm 包工作副本                            |
| `dist/workbuddy/experts/<id>/`                                                | 专家清单、Agent、头像和内部技能              |
| `dist/workbuddy/connectors/<id>/`                                             | 媒体连接器组装资源，教育连接器在临时目录组装 |
| `dist/workbuddy/connector-candidate/<id>/<id>-connector-<版本>-candidate.zip` | 仅本地候选，禁止提审                         |

每个应用产物必须能够独立运行，不得引用 workspace 源码。公共 packages 的内部 dist 是编译缓存。

## 正式命令

每次构建或打包前加载 nvm 并执行 `nvm use 22`，核对 Node.js 22.x 与 pnpm 10.20.0。

| 用途               | 命令                                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| 开发               | `pnpm dev:dsh`、`pnpm dev:mcp`、`pnpm dev:workbuddy`                                                                         |
| 全量构建           | `pnpm build`                                                                                                                 |
| 公共模块           | `pnpm build:packages`                                                                                                        |
| 独立构建           | `pnpm build:mcp`、`pnpm build:dsh`、`pnpm build:workbuddy`                                                                   |
| WorkBuddy 单项构建 | `pnpm build:workbuddy:connector`、`pnpm build:workbuddy:expert`                                                              |
| WorkBuddy 补丁     | `pnpm patch:workbuddy:expert`、`pnpm verify:workbuddy:expert:patch`                                                          |
| 全量打包           | `pnpm pack:all`（仅全部已注册产品都发版时使用）                                                                              |
| 按需发版准备       | `pnpm release:prepare --targets=expert`、`pnpm release:prepare --targets=mcp,dsh`、`pnpm release:prepare --targets=all`      |
| 单项打包           | `pnpm pack:mcp`、`pnpm pack:dsh`、`pnpm pack:workbuddy`、`pnpm pack:workbuddy:connector:local`、`pnpm pack:workbuddy:expert` |
| 组合目标打包与验收 | `pnpm pack:targets --targets=mcp,expert`、`pnpm verify:targets --targets=mcp,expert`                                         |
| 目标验收           | `pnpm verify:mcp`、`pnpm verify:dsh`、`pnpm verify:workbuddy:connector`、`pnpm verify:workbuddy:expert` 或 `pnpm verify`     |
| 清理构建产物       | `pnpm clean`、`pnpm clean:mcp`、`pnpm clean:education`、`pnpm clean:dsh`、`pnpm clean:workbuddy`                             |

构建和清理不改动 `releases/`。清理命令保留历史发布归档；`pnpm clean` 只移除平台和公共包构建目录。打包遇到本版本已存在的不同字节归档时，仅当它尚未正式发布才可重建；manifest 已标记 published 的归档禁止覆盖。

## 按需打包规范

发版前先确定本次需要发布的模块，只构建、打包、验证这些模块。`mcp`、`dsh`、`connector`、`expert` 是四类目标的默认 ID 别名；`pnpm release:prepare --targets=expert` 只处理 Expert，`--targets=mcp,dsh` 只处理两个 npm 包，`--targets=all` 处理媒体 MCP、DSH、媒体连接器候选与注册专家。教育 MCP 用独立目标 education，教育连接器另行处理。未指定 `--targets` 时 `release:prepare` 和 `release:build` 拒绝执行，避免误打全量。

日常不递增版本的打包使用对应单项命令；`pnpm pack:workbuddy:expert` 会先构建 Expert 再打包，`pnpm pack:workbuddy:connector:local` 会先构建 Connector 离线候选。`pnpm pack:all` 仅用于全部已注册产品都发版的全量归档，不能作为部分发版的快捷方式。

## 流水线性能与隔离

- `pnpm verify:source` 在版本校验后并行执行两条只读静态检查队列（类型与 ESLint、格式与边界），之后独立执行单元、工具契约、双端兼容性测试，避免 CPU 密集的图片测试与编译检查竞争。任一失败阻止后续构建。
- `pnpm verify` 完整验收：公共包只按依赖拓扑构建一次，MCP、DSH 与 WorkBuddy 应用构建并行；各注册产品使用独立暂存目录并行打包与验收，全部通过后执行原有集成测试并串行写入已验证清单。Expert 仍独立从提示词和模板重建参考并逐字节检查 ZIP。
- `pack:targets --targets=mcp,dsh`（或其他显式组合）只构建选择的目标，公共包一次构建；仅 Expert 或 Expert 加 Connector 时只构建 prompts；仅 Connector 时不构建公共包。Expert 独立构建、打包与补丁只组装专家资源，不重建 WorkBuddy 应用运行时。全量构建仍保留该运行时构建。
- `verify:targets` 或独立 `verify:artifacts` 从源码重建 Expert 所需 prompts，不缓存跨进程的验收结果，不修改历史封存归档；其余目标沿用原有独立加载、归档内容和协议校验。仅全量验收运行涉及所有产物的集成测试。
- 并行失败等待所有已启动任务退出才报告失败，避免恢复任务与仍在写文件的子进程竞争；任一产物失败不得写入 VERIFIED 清单。单个发版任务的日志、版本提交、归档封存、npm 候选发布及 latest 提升仍串行。每条子命令输出耗时，供后续测量。
- GitHub 双端 CI 只由 PR、main/master push 或人工触发，取消同一 PR/分支过期任务，仍完整运行 `pnpm verify`。普通分支 push 不再重复跑 CI；没有 PR 时可手工触发。HTTP MCP 独立流水线不变。

## 版本归档

所有新归档以版本为第一层。专家使用工程版本，连接器使用独立连接器版本。目录用注册 ID，文件名保留公开包名。默认别名 expert 与 connector 分别定位 copywriter 与 metaontic-ai。

| 产物           | 相对 `releases/<版本>/` 的路径                                                                                             |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 专家           | `workbuddy/expert/<id>/<packageId>-<版本>.zip`                                                                             |
| 正式连接器     | `workbuddy/connector/<id>/<id>-connector-<版本>.zip`                                                                       |
| 自媒体专家补丁 | `patchN/workbuddy/expert/copywriter/metaontic-creator-<版本>-patchN.zip`                                                   |
| npm 本地归档   | `mcp/metaontic-media-mcp-<版本>.tgz`、`dsh/dsh-metaontic-media-<版本>.tgz`、`education/metaontic-education-mcp-<版本>.tgz` |
| npm 正式封存   | `npm/<包名>-<版本>.tgz`，和本地归档字节一致                                                                                |

例如自媒体助手 ZIP 位于 `releases/1.0.20/workbuddy/expert/copywriter/metaontic-creator-1.0.20.zip`。Skill 仅随所属专家交付。历史目录不迁移，旧任务按清单中的 relativePath 读取。正式发版以 manifest.json 和 checksums.sha256 为准，历史补丁仍按原清单验证。普通打包不会自动发布或封存。

媒体 MCP、教育 MCP 和 DSH 分别从 `dist/mcp`、`dist/education` 和 `dist/dsh` 生成 npm tgz。媒体 Connector 通过 `npx -y metaontic-media-mcp@{精确版本}` 启动 MCP，本地构建使用工作区 MCP 版本供离线验证；正式 ZIP 使用 `pnpm release:connector --version X.Y.Z`（或 `pnpm pack:workbuddy:connector --version X.Y.Z`）读取 npm 已发布版本并验证后锁定；不跟踪 next。新包指定官方 npmRegistry，历史归档仍按原配置校验，Connector 自身版本独立。正式打包使用隔离暂存目录，不污染本地构建与历史归档。Connector 只包含官方元数据、Token 表单、图标和 mcp.json。两个媒体专家均通过 `dependencies.connectors` 声明市场连接器 `metaontic-ai`。教育专家使用 `metaontic-education`。专家 ZIP 不包含 MCP 启动配置、凭证表单或密钥。

## 本地验收边界

`pnpm verify` 是完整工程验收，包含类型、lint、格式、架构边界、单元、契约、兼容性、全量构建、全部已注册产品打包和验证、集成测试，并刷新本版本归档的 manifest 验收状态。发版打包只按目标执行，不因完整工程验收重打无关模块。Mock 和本地 MCP 子进程验证不代表真实 DSH 或 WorkBuddy 客户端验收。

正式发布步骤见[发布操作手册](release.md)。真实 npm publish、镜像同步及 WorkBuddy 提审必须单独授权，不属于 build、pack 或 verify。

多 Expert / Connector 的注册、独立打包及产品 ID 选择详见 [多产品扩展](products.md)。旧命令继续可用，读取新包的外部脚本需按上表更新路径。
