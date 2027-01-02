# 正式发布操作手册

项目发布三个公开 npm 包，另有供 WorkBuddy 审核的 Connector ZIP 和 Expert ZIP。Skill 只包含在 Expert 中。未获得本次发布授权时，只做本地开发、打包或 dry-run。

## 一个 Git 标签发布三个 npm 包

正式联发入口为 `.github/workflows/npm-release.yml`。新建并推送 `npm-vX.Y.Z` 会以根 `package.json` 的同一版本发布以下三个包。即使只改动其中一个包，联发也会发布全部三个。

| npm 包                    | 使用方                                       |
| ------------------------- | -------------------------------------------- |
| `metaontic-media-mcp`     | 媒体 MCP 客户端和 metaontic-ai 连接器        |
| `metaontic-education-mcp` | 教育 MCP 客户端和 metaontic-education 连接器 |
| `dsh-metaontic-media`     | DSH 插件                                     |

### 一次性配置

1. 在 GitHub 创建 `npm` 环境，只允许 `npm-v*` 标签部署。用标签规则集限制创建者，禁止移动和删除发布标签。工作流只接受已合入 `master` 的提交。需要全自动时，环境无需额外人工审批。
2. 在三个包各自的 npm 设置中添加 [GitHub Actions Trusted Publisher](https://docs.npmjs.com/trusted-publishers/)。Owner 为 `wxsimon2022`，Repository 为 `dsh-metaontic-media`，Workflow filename 为 `npm-release.yml`，Environment 为 `npm`。每个包都要同时允许 `npm publish` 和 `npm dist-tag`。工作流使用 npm 11.21.0、OIDC 和 provenance，无需保存 npm Token。
3. 允许发布作业申请 OIDC 令牌，允许归档作业写入 GitHub Releases。构建作业仅有仓库读取权限。

### 每次发版

用 `pnpm version:next` 查看下一版，确认高于三个包的 latest 和 next。只改一次根版本，执行 `pnpm version:sync`、`pnpm version:check`，更新 CHANGELOG 并将版本变更合入 master。在已同步的干净 master 上经授权执行以下命令。

```bash
version=$(node -p "require('./package.json').version")
git tag "npm-v$version"
git push origin "refs/tags/npm-v$version"
```

CI 不递增版本。源码检查通过后只打包并验收三个 tgz，封存同一提交的摘要。发布作业复核归档，先检查所有远程版本，再并行发 next。三个包并行下载核对 SHA-512、integrity，两个 MCP 还要通过精确版本 npx 验收。全部通过并复核三包渠道后并行提升 latest，最后生成 GitHub Release，附三个 tgz、清单和校验文件。下载后将 tgz 放入 npm/ 目录再运行 `sha256sum -c checksums.sha256`。

每个包最多等待 15 分钟，版本元数据和标准 tgz 下载地址共用这段时间。遇到 404 时从 5 秒开始逐次加倍，最长间隔 60 秒。元数据查询带时间戳，下载使用 npx 所需的标准地址。权限错误或摘要冲突立即终止该包验收。上传成功后记录包名、版本、提交和 integrity，失败时保存在 `npm-submitted-*`。重跑原任务会读取回执并跳过已成功的上传，仍须完成三包远程验收。

npm 不支持跨包原子发布。如中断，先核实远程状态，再在原 Actions 运行中重跑失败作业，复用原归档。已存在且摘要匹配的版本只复验，已提升的包不重复提升。摘要冲突、渠道已被更新或版本回退时停止，禁止移动标签或覆盖历史包。同一版本的三个包并行执行，不同版本之间串行发版。任一任务失败会等待同阶段其他任务结束，阻止后续阶段。一次只推送一个发布标签。

### 故障处理

| 失败位置            | 处理方式                                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 构建或测试          | 查看 build 日志。临时故障可重跑原任务。若需改源码，走新的版本 PR 和新标签。                                                                                 |
| 发布或验收          | 在官方源逐包执行 `npm view <包名>@<版本> dist.integrity` 和 `npm view <包名> dist-tags`，对照 npm-candidates 中的 manifest.json。确认一致后只重跑失败作业。 |
| 部分 latest 已提升  | 保留已成功的包，核对其余包的 next 和摘要。重跑 publish 会复验三包并补齐未完成的提升。                                                                       |
| GitHub Release 归档 | 三包已验收，单独重跑 release，复用 npm-verified 补齐附件。                                                                                                  |

发现同版本摘要冲突时停止重试，核对来源并安排新版本。禁止通过删除 npm 版本或重打原标签恢复。

联发不上传 WorkBuddy ZIP、不改连接器锁定的版本、不触发镜像同步。连接器仍需单独打包和提审。以下本地命令保留原有目标范围，同一版本不要混用本地发布与标签联发。

## 日常开发

1. 读取 `AGENTS.md` 与对应平台规范。
2. 加载 nvm，在仓库根目录执行 `nvm use`，确认 Node.js 22.x、pnpm 10.20.0。兼容性检查、构建和发布均从根目录 `.nvmrc` 读取 Node.js 版本。GitHub 托管的 Action 自身使用平台提供的运行时。
3. 执行 `pnpm install --frozen-lockfile`、相关测试和构建。
4. 日常构建/打包不递增版本；完整验收执行 `pnpm verify`。
5. 历史工程归档位于 `releases/{version}/`，正式 Connector 位于 `releases/{connectorVersion}/workbuddy/connector/<id>/`，旧修订目录只读保留，`pnpm clean` 永远不删除它们。

普通打包、分目标清理和命名规则见[打包速查](build.md)。发版任务中不要清理工作副本。

## 本地分模块命令与授权边界

所有命令均从仓库根目录执行。下列发布入口支持 --dry-run（只读 status 和 verify 除外）。预览不会执行上传、写入版本、创建提交或标签，也不能替代联网预检。status 和 verify 是只读命令。

| 命令                                | 行为                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| pnpm release:status                 | 列出当前及历史归档、摘要和进行中的步骤                                                                      |
| pnpm release:check --offline        | 检查 Node、pnpm、干净工作区、main/master 分支、版本、标签、目标归档、安装依赖与锁文件，再运行源码测试和构建 |
| pnpm release:check                  | 加查 origin 的目标标签（已配置时）、官方 npm 登录、两个包的 owner 权限及目标版本冲突                        |
| pnpm release:check --preflight-only | 只检查运行时、Git、版本、依赖/锁文件和相应远程权限，不运行测试构建；不能作为正式验收                        |
| pnpm release:prepare                | 在线预检，升级一次，生成日志草稿，测试，并只构建、打包、验证、封存 --targets 指定的模块。到此停止           |
| pnpm release:build                  | 无任务时按 --targets 打包当前版本。有任务时完成准备或复用封存归档                                           |
| pnpm release:verify                 | 复核本次目标归档的版本、文件大小与校验和。--remote 加查目标 npm 包                                          |
| pnpm release:npm                    | 核查归档和 Git，创建本地版本提交，发布 MCP，验收远程包与精确版本 npx，再发布和验证 DSH                      |
| pnpm release:tag                    | 两个包验收成功后创建本地标签并提示独立 Connector 打包和 Expert 交付路径                                     |
| pnpm release:resume                 | 沿用失败前的目标阶段继续。不会把仅准备任务扩展成发布                                                        |
| pnpm release                        | 在一次任务中执行准备、版本提交、两个 npm 包的发布和验收、本地标签及人工交付提示                             |

发版机先加载 nvm，使用 Node 22 与 pnpm 10.20.0。预检前执行 pnpm install --frozen-lockfile。预检严格比较 pnpm-lock.yaml 与已安装的 node_modules/.pnpm/lock.yaml。只有目标包含 MCP 或 DSH 时才要求对应公开包的 npm 登录、owner 权限和远程版本检查；只发 Expert 或 Connector 时不要求 npm 发布权限。执行准备时按新版本重新运行 verify:source，并只打包、验证 --targets 指定的模块。预检、准备和发布分段执行时不要同时运行其他打包任务。

## 发布前预览及完整准备

常规发版直接执行明确目标的 `release:prepare` 即可，它会自行执行严格预检和新版本源码测试。无需先另跑一次完整 `release:check`；需要提前核对环境时使用 `--preflight-only`（可附 `--targets=expert` 等）。旧的完整 `release:check` 仍保留原检查，快速预检不能代替发版验收。组合目标由同一流水线先构建公共包一次，再并行打包和验收，失败仍按原步骤恢复。独立 Expert 仅构建 prompts 和专家资源，不重建运行时。

```sh
pnpm release:check --offline --preflight-only --targets=expert
pnpm release:prepare --targets=expert --dry-run
pnpm release:prepare --targets=mcp,dsh --dry-run
pnpm release:prepare --targets=all --dry-run
pnpm release:prepare --targets=expert --version 2.0.0 --dry-run
pnpm release --dry-run
pnpm release:npm --dry-run
pnpm release:status
```

dry-run 只读，不递增版本、不写清单、不打包、不发布。获准准备一个正式版本后必须显式指定目标模块：`pnpm release:prepare --targets=expert` 只生成 Expert 归档和清单，`--targets=mcp,dsh` 只生成两个 npm 包，`--targets=all` 才生成所有注册产品的归档。未指定 `--targets` 时拒绝执行，避免误打全量。命令检查运行时与统一版本、递增一次版本、执行源码测试，并只构建、打包、验证和封存目标模块。中断后执行 `pnpm release:prepare --resume`；恢复沿用原目标，不再次 bump。准备命令不会发布 npm 或同步镜像。

## 独立构建和打包

```sh
pnpm pack:mcp && pnpm verify:mcp
pnpm pack:dsh && pnpm verify:dsh
pnpm pack:workbuddy:connector:local && pnpm verify:workbuddy:connector
pnpm pack:workbuddy:expert && pnpm verify:workbuddy:expert
```

`pack:workbuddy:expert` 会先构建 Expert 再打包，`pack:workbuddy:connector:local` 会先构建 Connector 离线候选。只发 Expert 时只执行 Expert 命令，不要使用 `pnpm pack:all` 或重打 MCP、DSH、Connector。`pnpm pack:all` 仅用于全部已注册产品都发版的全量本地包集合；`pnpm pack:workbuddy` 生成两个 WorkBuddy 本地 ZIP，其中 Connector 为离线候选，不能直接提审。独立 Skill/SkillHub 命令和归档不再生成。独立改动不要求发布其他产品；任何已有归档不得静默覆盖。

## 归档与断点

每个 releases/{version}/ 目录按本次发版目标包含以下对应内容。

- 目标包含 MCP/DSH 时，npm/ 保存验收通过的对应 tgz。为兼容原工具保留 mcp/、dsh/ 原件，上传前只按相同字节复制到 dist 对应子目录。
- 目标包含 WorkBuddy 模块时，workbuddy/expert/<id>/ 保存专家 ZIP。连接器候选只保存在 dist，正式 ZIP 独立验收后写入 workbuddy/connector/<id>/。默认 Expert 内有四个 Skill，依赖 metaontic-ai。新增视频工具须先发布 MCP 再按其已发布精确版本重新打包、审核 Connector；然后发布 DSH 和自媒体 Expert。图片设计师 Expert 无需更新。
- manifest.json 记录产品及依赖版本、构建时间、Node、pnpm、Git、文件大小及摘要。准备时记录来源提交，提交成功时绑定正式提交。gitTag 是预期标签，是否已创建以 release-status.json 和 Git 为准。release-manifest.json 为旧工具保留。
- checksums.sha256 可在版本目录用 shasum -a 256 -c checksums.sha256 复核。CHANGELOG.md 从最近已合并版本标签之后的 Git 标题生成，没有标签时读取全部提交，按六类输出。正式准备前应先核对提交标题，封存后不要手改日志。
- release-status.json 记录 pending、running、success、failed、skipped。每次更新使用同目录暂存与重命名。发布锁 releases/.publish-lock 保存主机、PID 和令牌。异常中断后先执行 pnpm release:status 和 pnpm release:resume --dry-run。确认后运行 pnpm release:resume，只接管本机已退出进程的锁。旧版遗留 .release-in-progress.json 时停止，须先人工核对历史归档与远程状态。

准备成功后，目标包含 MCP/DSH 时执行 release:npm；全量发版再执行 release:tag。部分发版不创建全量版本标签，后续使用对应单项发布或人工上传流程。全流程命令与分段方式二选一。版本提交仅包含产品清单和更新日志，格式为 chore(release): vX.Y.Z。不推送 Git，不自动提交市场。提交、上传、打标签均需相应授权。交互终端在缺少批准值时逐个要求核对并输入 SHA-512。非交互环境需先使用分段准备，审核摘要后提供批准值。禁止把 npm 凭证、验证码写入归档或日志。

## 本地 npm 发布（独立授权）

先完成准备并检查 `release-manifest.json` 的哈希。只发布已验收的指定 tgz，命令不重新构建或打包。登录 npm 官方源后，在当前 shell 明确设置与 manifest SHA-512 一致的批准值：

```sh
MEDIA_MCP_APPROVED_SHA512=<MCP记录的sha512十六进制值> pnpm release:mcp
MEDIA_APPROVED_SHA512=<DSH记录的sha512十六进制值> pnpm release:dsh
```

发布脚本先查精确版本。若远程已存在且 integrity 一致，按已发布处理；不一致立即停止。发布请求返回不明确时先查询远程，不重复提交。发布后查询 npm 官方 registry 并核对 integrity。`pnpm release:npm --dry-run` 预览阶段和已准备产物的摘要；真实 `release:npm` 按 MCP、DSH 顺序发布，并且需要两个哈希批准值。

## npm 镜像

国内镜像同步是独立外部操作。明确授权同步后设置 `MEDIA_MIRROR_APPROVED=true` 并执行 `pnpm release:mirror`。镜像授权与 npm 上传分开执行。脚本使用 npmmirror 官方同步入口，持久记录 task ID，轮询实际版本清单与 tgz，检查 `versions[version]`、`time[version]`、`dist.integrity`、适用的 latest 标签和 tgz SHA-512。同步请求成功不等于镜像就绪。镜像是单独授权的后置操作，多个已发布目标在同一进程并行轮询，使用发布锁和串行清单写入，某个失败仍保存另一个目标的状态。超时保留 npm 官方发布状态，重试 `release:mirror` 先复用已有 task ID，不重新发布 npm。

## WorkBuddy 提审顺序

1. 先发布 MCP 并完成 npm 稳定版本验收。独立 MCP 发布不打包 Connector、DSH 或 Expert。
2. 正式打包 Connector，指定连接器自身版本（例如 2.0.1）：

   ```sh
   pnpm release:connector --version 2.0.1 --dry-run
   pnpm release:connector --version 2.0.1
   pnpm release:delivery --version 2.0.1
   ```

   默认读取官方 npm latest 实际版本；若 latest 落后于共享该 Connector 的专家在注册表中锁定的最高精确版本，则仅查询该已登记版本并记录选取原因，不跟随 next 标签。`--mcp-version X.Y.Z` 可显式指定已发布精确版本且优先。先查精确元数据、校验下载 tgz 的 SHA-512 integrity，再分别启动下载的真实 tgz 和隔离缓存的精确 npx 命令验证完整工具协议，不执行付费请求。查询、下载或协议失败即停止，不回退到本地版本、不输出可提审 ZIP。最终配置为 `npx -y metaontic-media-mcp@X.Y.Z`，不会出现 @latest；明确声明官方 npmRegistry，避免宿主使用滞后镜像。正式 ZIP 独立保存于 `releases/2.0.1/workbuddy/connector/metaontic-ai/`，清单记录 Connector 版本、MCP 依赖版本、npm integrity、Git commit、ZIP 摘要。无需修改根版本、发布 npm 或其他产品。`pack:workbuddy:connector` 和 `repack:workbuddy:connector` 为正式命令的别名。需要原样恢复历史已封存 ZIP 时可显式指定 `--restore --version X.Y.Z`，仍重新验证其精确 MCP 依赖；不使用当前模板覆盖历史。先提交 Connector 并确认 `metaontic-ai` 已上架。

3. Expert ZIP：`releases/{version}/workbuddy/expert/copywriter/metaontic-creator-{version}.zip`。确认依赖 `metaontic-ai` 已上架且工具协议满足专家需要后提交。只发 Expert 时使用 `pnpm release:prepare --targets=expert` 或 `pnpm pack:workbuddy:expert && pnpm verify:workbuddy:expert`，不要重打 MCP、DSH 或 Connector。若只需修正已发布 Expert 且不递增基础版本，执行 `pnpm patch:workbuddy:expert` 生成 `releases/{version}/patchN/` 补丁包（从 `patch1` 递增），补丁版本标签为 semver 预发布格式 `{version}-patchN`；`pnpm verify:workbuddy:expert:patch` 校验全部补丁包，不修改根版本、基础归档或 npm 包。WorkBuddy 平台要求上传版本严格大于当前最新版本，`-patchN` 仅作为仓库内补丁归档，正式上传需递增基础版本。
4. 本地 ZIP 打包成功不代表审核通过或市场已发布。审核状态须人工更新到 release manifest。

## 发布核验及状态

`pnpm release:verify` 校验本次目标归档和清单 SHA-512/integrity。加 `--remote` 会只读查询目标 npm 包的精确版本及 integrity。`pnpm release:status` 展示版本、Git commit、目标归档路径、本地验证、npm、镜像与 WorkBuddy 审核状态；缺少记录时显示 unknown，不猜测结果。

每个归档成功发布后，脚本更新其独立状态，另一产品失败不重复发布已成功产品。首次发布后核对：npm 官方版本、远程 integrity、隔离下载/启动、MCP initialize/tools/list/tool call、DSH 独立 tgz 加载、npmmirror 完整清单和下载 tgz 哈希。DSH Node.js 加载与真实 DSH 宿主安装应分别记录。

## 回滚

1. 用 pnpm release:status 查找目标归档，核对 checksums.sha256、manifest.json 和 git show vX.Y.Z。用 git worktree add --detach ../media-recovery vX.Y.Z 在独立目录还原源码。
2. MCP 按下文独立回滚步骤执行。DSH 使用 pnpm release:rollback dsh X.Y.Z --dry-run 预览，单独授权。
3. 重启后核实运行版本，旧固定版本 Connector 须一次性升级。
4. 在主线修复并以更高版本重新发布，保留事故版本、原始归档和操作记录。

## 本地发版的常见恢复

- 版本已存在且 integrity 相同：核验并记录已发布，不能再 publish。
- 版本已存在但 integrity 不同：终止，查明归档来源；禁止覆盖或换文件冒充原包。
- npm 发布超时：先读官方 registry 精确版本与 integrity，再决定状态；绝不盲目重试。
- MCP 成功、DSH 失败：保留 MCP published 状态，只重试 DSH。
- 镜像未就绪：保留 npm published，运行 `pnpm release:mirror` 续查。
- Connector/Expert 审核失败：使用历史 ZIP 重新提交。内容变化时另行准备新归档，禁止覆盖原包。
- 同版本未发布本地归档发生变化：重新验证后更新当前未发布归档；manifest 已标记 published 的文件禁止覆盖。

## 发布前清单

- 已确认正式发布授权与官方 registry。标签联发检查三个包的 OIDC 配置，本地发布检查登录账号。
- 根版本和所有 apps/packages 通过 `pnpm version:check`。
- 只发生一次统一版本递增；恢复流程没有再次 bump。
- 完整工程 `pnpm verify` 或本次目标对应的验证通过；目标归档均有 SHA-512 和验证记录。
- 三个 npm 包均无 workspace 依赖、凭证和本机绝对路径。
- 正式 Connector 构建时解析 npm latest 或专家注册表已锁定的更新精确版本，ZIP 锁定实际精确版本，Expert 依赖 Connector source。
- 归档 Git commit、文件哈希和 release manifest 一致。

## 发布后清单

- 标签联发后，三个包的 latest 都指向根版本，官方 registry 的 integrity 与 GitHub Release 归档逐包匹配。
- 媒体与教育 MCP 分别在隔离缓存通过 npx 启动和 MCP 协议验收。
- DSH tgz 独立加载通过，真实宿主状态单独记录。
- 如另行授权同步镜像，单独核验镜像清单和 tarball SHA-512。
- Connector/Expert 市场审核状态来自人工实际结果，不由本地脚本推断。

## MCP 文档验收

- npm 展示内容来自 `apps/mcp/README.md`。工具或启动方式变更时同步检查 `docs/mcp/`、客户端示例和 WorkBuddy 专家说明。保留中文「能力」表，每项工具占一行，首列用行内代码写工具名。
- 通用示例不写死包版本，不记录 latest 数字快照或临时未发布结论。需要锁定版本时先查询官方源，再将确认的完整版本写入客户端。正式 Connector 不使用 @latest。
- 发布前运行 `pnpm verify`，核对源码与构建 README、包内能力表和 stdio 实测工具清单。人工检查参数、权限、费用和中英文说明。已发布版本的归档不可覆盖，同版本开发验证使用隔离副本。
- 发布后核对官方版本、integrity、下载包 SHA-512，并比对 registry 的 readme 和 tgz 中的 README。若有差异，记录状态并排查，禁止重复发布同一版本。

## 本地独立发布与回滚

先用 `pnpm release:mcp --dry-run` 预览。获得授权后运行 `pnpm release:mcp`，核准 MCP SHA-512，流程以 next 发布候选，核对官方精确版本下载摘要及隔离 npx 协议后才提升 latest 并回读。候选阶段失败保留原 latest。提升请求结果不确定时先回读标签。使用 `pnpm release:resume` 续发，沿用版本和归档。仅 MCP 业务变化无需重发 DSH 或 Expert。旧 Connector 不自动升级；希望用户端使用新的 MCP 时，单独打包并重提 Connector。修改启动参数、凭证表单、图标或元数据时同样重提 Connector。修改专家提示、内置技能或依赖时重提 Expert。

使用 `pnpm release:mcp:rollback --version 1.0.6 --dry-run` 核对历史稳定归档、摘要、当前和目标标签。用隔离副本确认旧版可读取当前偏好、素材与文章索引；未经确认禁止回退。授权后设置 MEDIA_ROLLBACK_APPROVED_SHA512 为目标摘要，执行 `pnpm release:mcp:rollback --version 1.0.6 --data-compatible`。只切换 latest 并回读，不删除版本或更改用户文件。所有跟随该标签的客户端下次启动可能运行较低版本，已有进程需重启。

执行 pnpm build:mcp 后运行 pnpm test:updates，在允许回环监听的环境验证冷缓存、升级和回退。

## WorkBuddy 交付目录

正式打包通过后，脚本将媒体连接器归档到 `releases/{连接器版本}/workbuddy/connector/metaontic-ai/metaontic-ai-connector-{连接器版本}.zip`。同版本 Expert 在 `workbuddy/expert/<id>/` 目录。提审以 releases 下的正式包为准，本地候选包不可提审。原修订和清单保留在独立修订目录。运行 `pnpm release:delivery --version 1.0.8 --sync` 可从已有修订恢复交付副本，省略 `--sync` 只查看。最新修订校验失败时保留原副本。

多 Expert / Connector 的注册、独立打包及产品 ID 选择详见 [多产品扩展](products.md)。旧命令和历史产物路径保持兼容；新增产品使用独立目录。

### 媒体专家市场连接器提审

两个媒体专家均通过 `dependencies.connectors` 声明市场连接器 `metaontic-ai`。教育专家使用 `metaontic-education`。专家 ZIP 不包含 MCP 启动配置、凭证表单或密钥。只改专家且已上架连接器仍兼容时，无需重新发布 npm 或连接器。

### 备课助手单独打包与验收

只打当前版本时执行 `pnpm pack:expert --id=lesson-planner` 和 `pnpm verify:expert --id=lesson-planner`。正式准备目标为 `expert:lesson-planner`，如需同时更新 DSH，使用 `dsh,expert:lesson-planner`。无需重发 MCP 或 Connector。

两个教育专家均声明已上架的 metaontic-education。英语专家使用相同命令，将 ID 替换为 metaontic-english。仅修改专家时无需重新发布教育 MCP。

- 本地预检先运行 `pnpm pack:education` 与 `pnpm pack:education:connector`，再运行 `pnpm verify:expert:preflight --id=lesson-planner --local`。候选校验不能证明已上架版本可用。
- 正式预检使用 `pnpm verify:expert:preflight --id=lesson-planner --connector-zip=/path/to/approved.zip`，核对专家与教育连接器声明、版本和摘要，并验证精确 npm 包及协议。
- 通过 `pnpm release:expert:review --id=lesson-planner --connector-zip=/path/to/approved.zip --template` 生成验收模板。实测市场连接、跳过连接、工具发现、课堂隐私、课件与师生分版交付。用 `--evidence=/path/to/host-evidence.json` 替换 `--template` 核对脱敏验收记录。

### 两个媒体专家发布前依赖预检

先构建并打包对应 Expert（`pnpm pack:expert --id=copywriter` 或 `--id=image-designer`），再执行：

| Expert     | 正式依赖预检                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------ |
| 自媒体助手 | `pnpm verify:expert:preflight --id=copywriter --connector-zip=/path/to/formal-connector.zip`     |
| 图片设计师 | `pnpm verify:expert:preflight --id=image-designer --connector-zip=/path/to/formal-connector.zip` |

两个媒体专家均须提供拟使用的实际正式 Connector ZIP；从其 `mcp.json` 读取 npm 精确版本，不读取 latest、不假设它等于 Expert/Connector 版本。预检验证归档及安全凭证表单、npm 精确版本及下载 integrity、隔离 npx 初始化与实际服务版本、声明所需工具的输入 Schema（忽略说明性字段）、无 Key 或未替换占位符的结构化 CONFIG_MISSING 与测试 Key 本地注入。只检查本地健康，不提交生成任务、不请求真实账户、不打印原始诊断或凭证。失败返回非零退出码和结构化阶段/code；正式模式绝不回退到候选包。所需工具契约不一致时应复核新版 MCP 与 Expert 能力清单，不能只改版本号掩盖问题。

本地开发先执行 `pnpm pack:all`，再对上述两个 ID 执行 `pnpm verify:expert:preflight --id=... --local`（外部依赖自动读取离线 Connector 候选）。本地候选及其测试版本与 ZIP 声明锁定版本分别记录，`publishedDependencyVerified=false`，不能代替正式预检。`pnpm verify` 已包含双专家离线集成验收。预检通过不代表市场审核、真实宿主连接/安全表单、真实账户或生成交付验证通过；JSON 中保留 `not-tested` 与 `reviewReady=false`。正式预检后仍须在 WorkBuddy 中实测对应依赖及真实工具交付。

### 媒体专家正式提审关卡

`release:prepare`、`pack:expert`、`pnpm verify` 仍只准备与验收本地候选，不能证明已上架 Connector 或宿主授权。正式提审统一执行：

- 自媒体助手：`pnpm release:expert:review --id=copywriter --connector-zip=/path/to/formal-connector.zip --evidence=/path/to/host-evidence.json`
- 图片设计师：`pnpm release:expert:review --id=image-designer --connector-zip=/path/to/approved-connector.zip --evidence=/path/to/host-evidence.json`

先运行对应 `verify:expert:preflight` 获取实际 ZIP SHA-512、精确 npm 版本及 integrity（独立 Connector 同时记录版本、ZIP SHA-512）。正式预检新增已校验 integrity 的发布 tgz 独立启动与契约检查，之后仍必须通过 ZIP 原始精确 npx 启动；两者独立缓存，失败不回退到本地候选。工具 Schema 不匹配一次列出缺失和不一致的工具名。不能将项目版本直接写成未发布的 MCP 版本；如确需新 MCP，先发布并核验，再重打市场 Connector 并上架，最后重新验证对应专家。

从真实 WorkBuddy 会话采集人工证据（不得包含 API Key、推广链接、未经授权的素材或原始日志），记录 JSON 字段：`source: "manual-host"`、`host: "workbuddy"`、`checkedAt`（ISO 日期时间）、`expertId`、`expertVersion`、`expertSha512`、`mcpVersion`、`npmIntegrity`；市场依赖另填 `connectorVersion`、`connectorSha512`。上述版本与摘要从正式预检报告复制，不手写猜测。每项人工验收记录到 `checks` 对象，键为下列 ID，值含 `status`（passed/failed/skipped）和 `reference`（真实脱敏会话/截图/文件实测记录的索引）。不得以 Mock 或用户自称沙箱填写 passed。

| 验收 ID                           | 实际验收内容                                                       |
| --------------------------------- | ------------------------------------------------------------------ |
| market-connector-approved         | 两位媒体专家均须确认拟使用的 metaontic-ai 正式 ZIP 对应版本已上架  |
| market-connector-connected        | 两位媒体专家均须通过市场依赖实际连接成功                           |
| image-redelivery-same-version     | 附件不可见时免费重交付同一版本，没有重提交                         |
| image-content-and-size-checked    | 实测尺寸，复核画面文字、主体和可见性                               |
| article-resume-missing-slots      | 自媒体只补缺图并核对原文插槽                                       |
| video-resume-same-task            | 自媒体恢复原任务、取件并交付 MP4                                   |
| secure-key-configured             | 用户通过宿主安全表单配置 Key，真实连接测试通过，不记录密钥         |
| skipped-recovery-safe             | 实际未连接/未授权时不提交任务；安全配置后重新发现工具              |
| required-tools-exposed            | 核对该专家声明的必需 MCP 工具在真实宿主中可见、Schema 匹配         |
| preview-plan-and-authorization    | 先展示方案、明确预览授权，再实际提交；备用服务也不例外             |
| wechat-ratio-conflict-clarified   | 1080×1440 封面与 2.35:1 冲突先澄清，正文使用确认的 16:9            |
| image-preview-visible             | 真实 MetaOntic 1K 任务提交/取件，交付最长边 768px 预览且用户可查看 |
| history-and-compression-delivered | 真实查询历史版本/取件，保留原图，核对并交付压缩后的宽高与字节      |
| article-images-embedded           | 仅自媒体：真实配图与正文按 slot 组装，打开可访问图文文件           |
| video-submitted-and-delivered     | 仅自媒体：真实授权后视频任务提交/取件，成片文件可查看              |

关卡会再次运行正式预检，核对证据所属的精确 Expert ZIP、npm integrity 及市场 Connector ZIP（如适用），拒绝缺项、失败、skipped、Mock、版本/摘要不匹配以及离线候选。只有机器预检通过且人工真实验收记录完整才返回 `reviewReady=true`，其宿主状态为 `manual-attested`（人工记录，**不等于**自动证明宿主有效或 WorkBuddy 已审核通过）。没有真实授权/工具不可用时关卡必须失败；不得伪造记录、绕过宿主登录或把备用生图作为 MetaOntic 专属能力的验收。该命令不提交市场审核、不发布 npm、不更改版本，直接在平台后台上传前仍需由发布者执行本关卡。

### 审核通过后的维护检查

- `pnpm release:status --remote`：保留本地发布记录，并只读查询官方 npm 的 latest、next、当前项目版本是否存在及本地清单摘要是否匹配。网络错误为 unknown，摘要不一致必须先找回原始归档并核对 Git commit，不以重建同版本包或重复发布修复。独立发版时标签不一致可能正常，不自动修改标签。
- `pnpm release:expert:review --id=copywriter --connector-zip=/path/to/approved-connector.zip --template`：对正式市场连接器 ZIP 和当前专家归档预检，输出带准确版本、摘要以及待填写项目的 JSON 模板。图片设计师仅将 ID 改为 `image-designer`，同样传市场连接器 ZIP。将输出中的 JSON 保存为验收记录，实际完成宿主操作后填写 checkedAt、检查状态和证据引用，再用原有 `--evidence=...` 命令验收。模板本身不能通过验收；没有实际验证不允许填 passed。
- 已审核通过的 Connector 不因源码维护自动重打、改版本或发布。后续 MCP 新版必须锁定精确已发布版本并按新的 Connector 版本提交审核；已审核版本继续按原锁定依赖运行。

### 专家单独打包的提示词编译

单独执行 `pnpm pack:expert --id=lesson-planner` 和 `pnpm verify:expert --id=lesson-planner` 时，专家命令直接从当前 TypeScript 和 Markdown 源码生成内存模块，不改写共享 dist，不生成 ZIP 不使用的类型声明。验收进程独立编译源码，重新生成参考文件，逐字节比对归档。完整构建仍生成声明，正式发版和 CI 仍须通过类型、源码和产物检查。

## 教育 MCP 本地独立发版与连接器

在本地发布命令中，教育 MCP 是独立的 npm 发布目标，沿用根版本、发版锁、日志、归档、审核摘要和断点恢复。只接受单独的 education 目标，不改变已有 all、npm 或媒体连接器的发布范围。无需同步发布媒体 MCP。

1. 本地运行 pnpm pack:education、pnpm verify:education 和 pnpm pack:education:connector。检查 dist/workbuddy/connector-candidate/metaontic-education 下的候选 ZIP。候选版本可能尚未上架，本地启动请按[本机配置](../apps/mcp/education.md)安装 tgz，禁止提交候选 ZIP。
2. 在干净主线执行 pnpm release:prepare --targets=education --dry-run 预览。获准后去掉 --dry-run 准备独立版本。首次发布且 npm 明确返回包不存在时，确认名称和发布账号后才设置 EDUCATION_FIRST_PUBLISH=1。对已有包仍校验所有者。
3. 核对 releases/{version}/manifest.json、Git 来源及 education 的 SHA-512。获准发布后执行 pnpm release:education，按提示核准摘要，非交互环境用 EDUCATION_APPROVED_SHA512。按 next、远端摘要与下载、精确 npx 协议验证、latest 的顺序执行。中断用 pnpm release:resume --dry-run 核对后续发，不重复升版。完成首次发布后清除首次发布标记。
4. 执行 pnpm release:education:connector --version 1.0.0（示例为独立连接器版本）。从官方 npm 查询教育包的稳定标签，再对照精确版本和下载摘要，隔离验证 tgz 和 npx。ZIP 内只写精确版本。正式 ZIP 位于 releases/{连接器版本}/workbuddy/connector/metaontic-education/，同版本不覆盖。
5. 提审前在桌面 WorkBuddy 验证安装、API Key 拒绝与成功授权、20 项工具发现、Chrome 自检、临时窗口和个人设备复用、跳转登录、过期重登、未知状态、等待超时、当前页选课、确认清除、有字幕采样、无字幕暂停、恢复、导出和关闭。在 DSH 用自定义 MCP 重测，记录宿主版本、包摘要、脱敏结果和未通过项。停用连接器后确认附件备课仍可继续。禁止把离线通过当作真实课堂通过。
6. 待连接器审核通过后再按 expert:lesson-planner 或 dsh,expert:lesson-planner 准备备课助手。两个教育专家均绑定教育市场连接器。

教育连接器发版前解压核对根目录的 connector-meta.json、token-schema.json、mcp.json 和 icon.svg。确认密码表单必填、凭证通过环境占位符注入、安装包不含真实密钥。用授权课例在两端各做一次整套导出，核验 ZIP 内六份 Word、可编辑 PPTX 与板书 PNG，抽查投影、中文字体、课时、讲稿关联和学生卷答案隔离。按页修改后复查原版不变，再测无实录和无 Chrome 的缺件提示。记录未通过项，真实账号、桌面宿主与 npm 远程验收不可用离线结果替代。
