# 正式发布操作手册

本项目有四个正式产物：公开 npm 的 `metaontic-media-mcp`、公开 npm 的 `dsh-metaontic-media`、供 WorkBuddy 审核的 Connector ZIP 和 Expert ZIP。Skill 只包含在 Expert 中。未获得本次发布授权时，只做本地开发、打包或 dry-run。

## 日常开发

1. 读取 `AGENTS.md` 与对应平台规范。
2. 加载 nvm，执行 `nvm use 22`，确认 Node.js 22.x、pnpm 10.20.0。
3. 执行 `pnpm install --frozen-lockfile`、相关测试和构建。
4. 日常构建/打包不递增版本；完整验收执行 `pnpm verify`。
5. 所有历史发布归档位于 `releases/{version}/`，`pnpm clean` 永远不删除它们。

## 发布前预览及完整准备

```sh
pnpm release:prepare --dry-run
pnpm release:npm --dry-run
pnpm release:status
```

dry-run 只读，不递增版本、不写清单、不打包、不发布。获准准备一个正式版本后执行 `pnpm release:prepare`。该命令检查运行时与统一版本、递增一次版本、执行 `pnpm verify` 并生成四个归档和清单。中断后执行 `pnpm release:prepare --resume`；恢复沿用原版本，不再次 bump。准备命令不会发布 npm 或同步镜像。

## 独立构建和打包

```sh
pnpm build:mcp && pnpm pack:mcp && pnpm verify:mcp
pnpm build:dsh && pnpm pack:dsh && pnpm verify:dsh
pnpm build:workbuddy:connector && pnpm pack:workbuddy:connector && pnpm verify:workbuddy:connector
pnpm build:workbuddy:expert && pnpm pack:workbuddy:expert && pnpm verify:workbuddy:expert
```

完整本地包集合使用 `pnpm pack:all`；WorkBuddy 只用 `pnpm pack:workbuddy` 生成两个 ZIP。独立 Skill/SkillHub 命令和归档不再生成。独立改动不要求发布其他产品；任何已有归档不得静默覆盖。

## 正式 npm 发布

先完成准备并检查 `release-manifest.json` 的哈希。只发布已验收的指定 tgz，命令不重新构建或打包。登录 npm 官方源后，在当前 shell 明确设置与 manifest SHA-512 一致的批准值：

```sh
MEDIA_MCP_APPROVED_SHA512=<MCP记录的sha512十六进制值> pnpm release:mcp
MEDIA_APPROVED_SHA512=<DSH记录的sha512十六进制值> pnpm release:dsh
```

发布脚本先查精确版本。若远程已存在且 integrity 一致，按已发布处理；不一致立即停止。发布请求返回不明确时先查询远程，不重复提交。发布后查询 npm 官方 registry 并核对 integrity。`pnpm release:npm --dry-run` 只显示两份 tgz、版本和 integrity；真实 `release:npm` 按 MCP、DSH 顺序发布，并且需要两个哈希批准值。

## npm 镜像

国内镜像同步是独立外部操作。明确授权同步后设置 `MEDIA_MIRROR_APPROVED=true` 并执行 `pnpm release:mirror`；或在完整 npm 发版命令执行前同时设置该授权。脚本使用 npmmirror 官方同步入口，持久记录 task ID，轮询实际版本清单与 tgz，检查 `versions[version]`、`time[version]`、`dist.integrity`、适用的 latest 标签和 tgz SHA-512。同步请求成功不等于镜像就绪。超时保留 npm 官方发布状态，重试 `release:mirror` 先复用已有 task ID，不重新发布 npm。

## WorkBuddy 提审顺序

1. 先确认 Connector 引用的 MCP 版本已在目标 npm 源可下载，并通过本地 tgz npx 协议验证。
2. Connector ZIP：`releases/{version}/workbuddy/connector/metaontic-ai-{version}.zip`。确认连接器 `metaontic-ai` 已上架后提交。
3. Expert ZIP：`releases/{version}/workbuddy/expert/metaontic-creator-{version}.zip`。确认依赖 `metaontic-ai` 已上架且工具协议满足专家需要后提交。
4. 本地 ZIP 打包成功不代表审核通过或市场已发布。审核状态须人工更新到 release manifest。

## 发布核验及状态

`pnpm release:verify` 校验本地四个归档和清单 SHA-512/integrity。加 `--remote` 会只读查询两个 npm 精确版本及 integrity。`pnpm release:status` 展示版本、Git commit、归档路径、本地验证、npm、镜像与 WorkBuddy 审核状态；缺少记录时显示 unknown，不猜测结果。

每个归档成功发布后，脚本更新其独立状态，另一产品失败不重复发布已成功产品。首次发布后核对：npm 官方版本、远程 integrity、隔离下载/启动、MCP initialize/tools/list/tool call、DSH 独立 tgz 加载、npmmirror 完整清单和下载 tgz 哈希。DSH Node.js 加载与真实 DSH 宿主安装应分别记录。

## 常见恢复

- 版本已存在且 integrity 相同：核验并记录已发布，不能再 publish。
- 版本已存在但 integrity 不同：终止，查明归档来源；禁止覆盖或换文件冒充原包。
- npm 发布超时：先读官方 registry 精确版本与 integrity，再决定状态；绝不盲目重试。
- MCP 成功、DSH 失败：保留 MCP published 状态，只重试 DSH。
- 镜像未就绪：保留 npm published，运行 `pnpm release:mirror` 续查。
- Connector/Expert 审核失败：只修复并重打对应 ZIP，不重发无关 npm 包。
- 同版本未发布本地归档发生变化：重新验证后更新当前未发布归档；manifest 已标记 published 的文件禁止覆盖。

## 发布前清单

- 已确认正式发布授权、目标 registry 与 npm 登录账号。
- 根版本和所有 apps/packages 通过 `pnpm version:check`。
- 只发生一次统一版本递增；恢复流程没有再次 bump。
- `pnpm verify` 通过，四个归档均有 SHA-512 和验证记录。
- MCP/DSH 包无 workspace 依赖、凭证和本机绝对路径。
- Connector 引用固定且可下载的 MCP 版本，Expert 依赖 Connector source。
- 归档 Git commit、文件哈希和 release manifest 一致。

## 发布后清单

- npm 官方 registry 版本和 integrity 与本地 tgz 匹配。
- MCP 在隔离缓存通过 npx 启动和 MCP 协议验收。
- DSH tgz 独立加载通过，真实宿主状态单独记录。
- 镜像完整清单和 tarball SHA-512 均通过。
- Connector/Expert 市场审核状态来自人工实际结果，不由本地脚本推断。

## MCP 文档验收

- npm 展示内容来自 `apps/mcp/README.md`。工具或启动方式变更时同步检查 `docs/mcp/`、客户端示例和 WorkBuddy 专家说明。保留中文「能力」表，每项工具占一行，首列用行内代码写工具名。
- 通用示例不写死包版本，不记录 latest 数字快照或临时未发布结论。需要锁定版本时先查询官方源，再将确认的完整版本写入客户端。正式 Connector 仍须固定到已公开并通过 npx 验收的 MCP 版本。
- 发布前运行 `pnpm verify`，核对源码与构建 README、包内能力表和 stdio 实测工具清单。人工检查参数、权限、费用和中英文说明。已发布版本的归档不可覆盖，同版本开发验证使用隔离副本。
- 发布后核对官方版本、integrity、下载包 SHA-512，并比对 registry 的 readme 和 tgz 中的 README。若有差异，记录状态并排查，禁止重复发布同一版本。
