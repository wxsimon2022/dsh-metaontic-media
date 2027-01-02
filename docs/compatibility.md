# 兼容性清单

GitHub 标签 `npm-vX.Y.Z` 将媒体 MCP、教育 MCP 和 DSH 插件按根版本一起发布。两个 WorkBuddy 连接器仍需独立生成 ZIP，已上架配置继续锁定原 MCP 版本。三个包按上传、验收、提升 latest 分阶段并行执行。自动化覆盖并发、摘要冲突、404 同步延迟、上传回执恢复、失败重试与渠道提升。

WorkBuddy 注册表同时登记媒体连接器 `metaontic-ai` 和教育连接器 `metaontic-education`。教育连接器沿用独立打包流程，使用 `metaontic-education-mcp`，不进入媒体构建目标。DSH 注册与独立 HTTP MCP 服务保持不变。

DSH 在写入新凭证前通过模型列表接口逐项鉴权，相同密钥只验证一次，失败保留原设置。WorkBuddy 的保存由宿主管理，表单提示保存后运行连接测试。

WorkBuddy Connector 经 MCP 启动时，未替换的 `${METAONTIC_API_KEY}` 按缺失处理，连接检查与生图均在本地返回 `CONFIG_MISSING`。本地 tgz 的 npx 测试覆盖此情形。DSH 使用独立凭证适配器，行为不变。

完整工程验证使用 Node.js 22 和 pnpm 10.20.0。Mock、单元测试与本地 MCP stdio/npx 子进程结果不代表 DSH 或 WorkBuddy 真实客户端已安装验证。

| 能力               | 公共实现                                     | DSH                        | WorkBuddy                                               | 自动化验证                                                                      | 真实宿主                              |
| ------------------ | -------------------------------------------- | -------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------- |
| 文章写作与改写     | 公共提示词                                   | 原生 Agent                 | Expert 内部 article-writing Skill                       | 提示词及归档检查                                                                | 待实测                                |
| 图片创作与配图     | 公共提示词、ImageService、article composer   | Agent/工具适配             | Expert 内部 image-creation、article-illustration Skills | 单测、协议与归档检查                                                            | 真实会话已复现未展示；修复后待实测    |
| 图片生成           | 公共 SDK/Core/Tool                           | DSH Tool Adapter、工具审批 | MCP Connector                                           | Mock HTTP、文件保存、协议与打包集成、审批分类单测                               | 真实会话已复现；UI 修复与弹窗待实测   |
| 连接器             | 不适用                                       | 不适用                     | `metaontic-ai`，npx 精确版本                            | ZIP、配置和本地 tgz npx                                                         | WorkBuddy 待实测                      |
| 专家               | 公共创作提示词                               | DSH Agent                  | `metaontic-creator`，依赖 `metaontic-ai`                | Expert ZIP 和内部 Skill 完整性                                                  | WorkBuddy 待实测                      |
| MCP                | 公共 ToolRegistry 与业务模块                 | 不适用                     | Connector 启动                                          | initialize、tools/list、tools/call                                              | 其他 MCP 客户端待实测                 |
| HTTP MCP（Python） | 独立 apps/mcp-http，探活、连接测试、模型列表 | 不适用                     | 不适用                                                  | pytest、Ruff、Mock 模型服务、官方 MCP 客户端真实 HTTP 协议、公网 HTTPS 部署验证 | 公网 HTTPS 已部署，真实外部宿主待实测 |
| 版本归档           | 根 package.json 唯一来源                     | npm tgz                    | Connector/Expert ZIP                                    | manifest SHA-512/integrity                                                      | 不适用                                |

四类正式产物位于 `releases/{version}/`。Skill 仅作为 Expert 内部资源维护，不生成独立 ZIP，也不发布到 SkillHub。

## 备课助手专家

DSH 通过 `lesson-planner` 子入口独立注册备课预设。WorkBuddy 的 `metaontic-lesson-planner` ZIP 包含实录分析、教学设计、教学课件和单元练习四个技能。两端共用教学规则，均无需媒体凭证。保留自媒体助手的市场依赖、图片设计师的内置依赖和现有 MCP 工具契约。

- 备课助手在 DSH 预设、WorkBuddy Agent 和四个技能中按需调用宿主 `AskUserQuestion`，可用同类工具时兼容 `ask_user_question`。复用已选规格，缺少工具或关闭弹窗时仅对未答项提供文字选项。它不属于媒体 MCP 契约，归档检查与模拟轨迹无法证明真实弹窗已出现。
- 核验归档内的预设注册、技能内容、独立打包和教育连接器声明。离线场景覆盖实录与建议分离、课时合计、学生版去答案、逐单元梳理、分层作业与教师解析。
- 实机需用获授权的课堂片段核对出处、匿名化、页码与教学目标，实际打开可编辑 PPTX。缺少视频能力时用字幕或课堂笔记继续，缺少导出能力时提供逐页讲稿。离线测试不能代替这两项宿主验证。

## 图片设计师专家

新增 image-designer 专家复用公共图片提示词、异步任务、模型偏好、素材与文件交付契约，独立声明图片能力并绑定 metaontic-ai。DSH 通过通用注册机制生成独立预设；WorkBuddy 归档包含单一图片设计 Skill、专业视觉品牌信息及 512×512 白底头像。归档集成测试核对实际 DSH 预设注册与释放、共享图片流程、两个专家入口、独立 ZIP 及连接器依赖；不代表真实宿主已安装或模型调用已实测。

## DSH 本地验收

从发布清单的统一版本选择 `releases/{version}/dsh/dsh-metaontic-media-{version}.tgz`，在隔离 DSH profile 安装，检查插件入口、工具注册、健康检查及卸载释放。Node.js tgz 安装测试不代表真实宿主验收。

## WorkBuddy 本地验收

分别提交 `releases/{version}/workbuddy/connector/metaontic-ai/metaontic-ai-connector-{version}.zip` 和 `releases/{version}/workbuddy/expert/copywriter/metaontic-creator-{version}.zip`。先确认 Connector 已上架且其锁定的 MCP 精确版本可用，再验证 Expert 的 `dependencies.connectors` 绑定、内部四个 Skill 和工具发现。尚未完成真实客户端测试时须标记待实测。

## MCP 与凭证

本地 tgz 通过 npx 子进程与官方 MCP Client 验证 initialize、tools/list、tools/call 和关闭流程。测试上游使用 Mock。文章创作及提示词不需要 API Key；真实图片生成需要用户在宿主安全配置自己的凭证，未授权不调用计费模型。

## 独立 HTTP MCP

`apps/mcp-http` 是独立 Python 服务，不属于 DSH/WorkBuddy 双端媒体能力，也不进入四类正式发布产物。默认模式提供 `system_ping`、`media_connection_test` 和 `media_model_list`，并实现 Python 原生模型 SDK、请求级模型凭证上下文和账户模型可见性查询；默认模式不实现图片、文章或视频生成，不代理现有 TypeScript MCP 的 22 个工具，不调用真实付费模型。自动化覆盖配置、Bearer Token 鉴权、模型 API Key 隔离、SDK 生命周期与错误分类、工具契约兼容、`/healthz`、`/readyz`、异常处理，以及官方 MCP Python 客户端对真实 uvicorn 子进程的 initialize、tools/list、tools/call 和 401 拒绝。旧版曾通过 `apps/mcp-http/deploy.sh` 部署到 `https://m.hadloop.com/mcp`，验证 HTTPS `/healthz`、`/readyz`、未鉴权 401、鉴权 initialize 和 tools/list；真实外部宿主、真实模型服务和付费调用仍未验证。

MCP 文档验收覆盖通用接入示例、WorkBuddy 专家说明、构建 README 和本地 tgz 的工具表与 `tools/list` 一致性。DSH 不加载 MCP README。

DSH 插件介绍由 `apps/dsh/package.json` 的 `description` 提供，构建测试检查自媒体定位、文章、图片与视频能力说明。WorkBuddy 专家与 MCP 保留各自的介绍。

## 图片编辑与素材

DSH 原生注册和 WorkBuddy Connector 所用 MCP 共用 image_generate、image_edit、image_inspect、article_compose。DSH 附件预览和 MCP image block 已有模拟验证。Expert 的 Agent 和内置图片 Skill 引用编辑和检查工具。旧生图输入保持兼容。Mock 覆盖版本分支、连续改图、有序多图、导入、重复请求、尺寸回读和文章单图替换。真实双端、跨系统安装与付费渠道效果待验证。

图片参数由公共 Core 解析。DSH 预设、WorkBuddy 图片创作与智能配图技能共享自然语言规则。MCP 保持单次 count=1，扩展 purpose，支持本地按比例调整和 maxBytes 压缩。DSH 和 MCP 使用 Mock 验证压缩文件与实测大小，参数冲突在计费前拦截。场景意图识别、询问时机和费用授权依赖宿主模型，静态规则检查无法证明真实对话行为。

MCP 图片协议沿用已发布 image_generate 的 prompt、aspectRatio、count、purpose。三端共用 Zod Schema，支持 auto、21:9、resolution、width/height 以及模型编辑的公网 HTTPS 直链。计费通道保持 n=1。真实 stdio Client 核验工具枚举、字段描述、旧参数、宽高冲突、实测大小及连续编辑。 模拟渠道返回错误比例时，两端实际归档均使用公共本地校正规则，独立保留原图；比例校正失败不重提。明确原生 1K/2K 像素不足标记未达要求，本地放大说明原生与实际输出的区别。测试覆盖默认补边、授权裁切、宽幅继承和失败保留原图；未改变工具名称或输入契约。模型 API、DNS 和第三方图片下载测试使用 Mock。

## 公共媒体协议兼容

DSH、独立 MCP 和 WorkBuddy Connector 共用图片参数与能力配置。图片素材新增 mediaType=image，保留 assetId、id、path、bytes、localPath、fileSize 和版本关系。ImageReference 兼容原有三选一来源。Expert 仍通过绑定的 Connector 使用图片工具。契约测试核对引用互斥与模型能力，集成测试核对素材类型、连续改图和 MCP Schema。生成素材与任务类型仅允许图片和视频。保留视频 generateAudio 设置及 hasAudio 属性，音频参考仅预留给视频。音乐封面继续走图片工具。MCP 与 DSH 共九项工具，新增 asset_history、asset_get、asset_restore。验证两端 Schema、跨进程分支、重启恢复和文章固定引用。旧版仅传 assetId 的调用默认使用当前版本。

## 发版验证

四个产品共享根版本，宿主协议与依赖版本独立。专项测试覆盖版本进位、临时仓库提交、Mock npm 中断、摘要冲突、锁与标签恢复。正式验收还需官方 npm 精确版本下载和 npx 验证。真实宿主安装及 WorkBuddy 审核单独记录。

## 按需打包规范

正式发版只构建、打包、验证本次目标模块：`pnpm release:prepare --targets=expert` 只生成 Expert，`--targets=mcp,dsh` 只生成两个 npm 包，`--targets=all` 才生成所有注册产品的归档；未指定目标拒绝执行。`pnpm pack:all` 仅用于全量发版，`pack:workbuddy:expert` 会先构建 Expert。专项测试覆盖目标解析、拒绝空目标、Expert 独立打包与无无关产物；Mock、协议和打包测试仍不代表真实 DSH 或 WorkBuddy 宿主验收。

## 架构整改回归

基线 1f7d216 的 typecheck、lint、check:boundaries、test、verify 通过。回归覆盖 tests/settings.test.mjs 的凭证切换和旧配置，tests/presentation.test.ts 的多附件、读取失败和预算，tests/image-edit.test.ts 的版本重放及失败插槽，tests/contracts/architecture.test.ts 和 tests/integration/mcp-npx.mjs 的九工具契约。图片 localPath 现在相对于输出根目录，外部文件读取方须显式解析。DSH 附件与 WorkBuddy 客户端显示仍需在真实宿主验证，Mock 不代表渠道能力或账户权限。

## 图片模型选择

契约 v2 保留原九项工具，image_generate 和 image_edit 增加可选 model，新增 media_model_list、media_preferences_get 和 media_preferences_set。tests/model-preferences.test.ts 覆盖优先级、配置联动、并发、失败与 Mock 报文。npx 子进程以临时主目录验证重启读取和重置。DSH 预设与 Expert 的图片创作、智能配图技能共享同一模型交互规则；模型管理意图单独进入 Expert 图片技能，不产生图片。场景规则测试覆盖默认免询问、离线候选和当前偏好查询、账户可见性、临时选择、长期保存、重置、歧义、批量一致及错误停止，归档检查核对两端包含相同规则。真实账户权限和宿主自然语言调用仍需单独验证。

### MCP 更新检查

两端共用可选 checkUpdates 参数，默认 skipped。独立 MCP 注入官方 npm 查询能力，成功缓存一分钟，超时三秒。DSH 不查询 MCP 更新。无查询能力或网络失败时返回 unavailable 及两个 null。ahead 表示当前版本高于最新标签。偏好仍按 schemaVersion 1 原子写入用户目录，图片和文章沿用原存储。Expert 明确提示精确锁定版本的 Connector 不会因 npm 更新或单纯重连而升级，须安装锁定新版 MCP 的连接器再重连。真实宿主重连、凭证保留和镜像时效待验。

## Connector 独立发布验收

本地双端验证保持离线候选 MCP 构建。正式 Connector 读取 npm 实际版本并核对 integrity、隔离 npx 启动、initialize、tools/list 和无付费调用；独立修订清单分别记录 Connector 和 MCP 版本。新增注册表模拟测试覆盖最新版本解析、精确覆盖、网络/摘要失败及版本不一致的成功打包配置。MCP/DSH 运行时及 Expert 依赖标识不变。正式 npm 联网打包与 WorkBuddy 真实宿主安装需在发版时验证。

WorkBuddy 正式 Connector 按自身版本交付到 `releases/{version}/workbuddy/connector/<id>/`，与同版本 Expert 并列。交付副本与验收修订逐字节一致，保留历史修订。DSH 和 MCP 包、协议及启动参数不变。

## 图片异步任务及分阶段交付

DSH 与 WorkBuddy/MCP 同时注册 image_task_submit、image_task_get 两个增量工具；保留二十项已有工具、参数及同步兼容路径。异步模型请求仅提交一次，查询每次最多 40 秒 SDK 预算，工作区本地记录渠道任务句柄和完成参数，不保存提示词、参考图字节或原始凭证。按 taskId 查询并在成功后保存图片；返回任务受理状态不是生成成功。预览阶段原生 1K，最长边 768px 本地文件，保留模型原图；高清阶段复用已确认预览，同一预览只允许一个高清任务，先确认构图，再明确确认 2K 费用。轻量传输预览不改变素材。真实 WorkBuddy 内联显示和渠道异步耗时需宿主实测。若进程在取件持锁阶段被强制结束，暂不自动抢占遗留锁，避免重复写入版本；查询状态未知不得重复计费提交。

## 整篇图文预览与独立 HTML

复用 article_compose、article_get、article_restore、article_image_replace；不新增工具或修改现有输入契约。两端共享 slot 到真实图片附件的映射，图文结果第一个文本块仍为原 JSON，其后按正文阅读顺序返回文本和已成功预览的图片；失败、超限或宿主不支持的预览不挪动其他图片位置。仍限制传输预览数量和字节数。新增可选 standaloneHtmlPath、standaloneHtmlQuality 字段，原 Markdown 和相对引用 HTML 保留。独立 article-preview.html 内嵌已保存的真实图片，原图合计 32 MiB 以内使用原始字节，超出时尝试轻量化且明确提示；无法生成独立文件时保留原目录和警告。Base64 只写入本地 HTML，不进入结构化工具结果。文章读取与恢复返回已绑定的图片及存在的独立文件，旧版本无此文件时保持兼容。

整篇图文任务先确定封面及正文插槽和获准预览数量，全部任务取件到终态才组装预览；确认整篇后再单独确认 2K 费用。高清升级使用成功的已确认预览任务和逐槽替换，保持文章版本历史，未升级或失败保留预览。归档验证真实图片字节、独立 HTML、插槽顺序、双端内容块与失败回退；宿主自然语言确认、WorkBuddy 聊天内联渲染及本地文件交付仍须真实客户端验证。

## WorkBuddy 图片预览交付修复

真实 WorkBuddy 1.0.9 会话已复现：`image_task_get` 的 MCP 响应包含真实 `type: "image"` 内容块，Base64 解码为有效 PNG，但 WorkBuddy 会将其转换为模型上下文中的 `image_blob_ref`，不会自动显示在用户对话界面。旧 Expert 与公共提示词把“收到 image 块或取得相对路径”当成已展示，允许仅返回 `images/<uuid>.png`，导致模型在用户看不到图片时继续询问构图确认。本机已安装 Connector 锁定 `metaontic-media-mcp@1.0.9`，实际 npx 缓存包和 `releases/1.0.9/mcp` tgz 均包含图片内容块逻辑，因此问题不在 MCP 图片返回能力。

修复策略：

- 公共图片/图文提示词与 MCP instructions 明确 MCP image 内容块只供模型读取，不等于用户界面已显示；必须先通过宿主真实支持的图片/文件交付方式交付实际图片，无法展示时明确说明限制并停止要求确认构图。
- WorkBuddy Expert 与 image-creation、article-illustration Skills 使用宿主官方 `present_files` 交付当前会话工作区内的文件；默认本地 Connector 存储根为 `~/.metaontic-media`，仅用 `Bash` 将 Connector 已生成的真实图片或 `article-preview.html` 复制到当前工作区 `outputs/` 后再交付。复制只用于展示，不生成图片、不调用模型 API、不绕过 Connector。
- 重复查询已完成任务重新交付已有预览，不重新提交或计费；2K 高清仍需用户单独授权；最终回复默认不展示 taskId、UUID 文件名和内部存储目录。
- 回归测试覆盖 MCP image 内容块、Base64 PNG 有效性、MIME、异步任务完成后交付、重复查询不重复计费、WorkBuddy adapter 不丢图片、Expert 打包内容与 Connector 精确版本。

验证边界：协议、适配器、归档与 Mock 测试通过不代表真实 WorkBuddy 用户界面展示成功。修复后的真实 WorkBuddy 桌面端展示仍需安装本次打包的 Expert ZIP 并实测；在完成真实宿主验证前，该项保持“修复后待实测”。

## WorkBuddy Expert 补丁包

不递增基础版本的 WorkBuddy Expert 修正使用补丁包归档：目录为 `releases/{version}/patchN/`，从 `patch1` 开始递增，补丁版本标签为 semver 预发布格式 `{version}-patchN`。补丁目录保存变更产物、`patch-manifest.json` 和 `checksums.sha256`；基础版本、四个正式归档、`release-manifest.json` 和 npm 包均保持不变。自动化验证覆盖补丁编号递增、禁止覆盖、ZIP 内容与摘要；WorkBuddy 平台要求上传版本严格大于当前最新版本，`-patchN` 仅作为仓库内补丁归档，正式上传需递增基础版本，真实宿主安装结果仍须单独验证。

## 固定版本本地交付

DSH 与 stdio MCP 增量注册 media_deliver（共 23 项，原 22 项契约保持不变）。仅接受 kind、assetId、versionId；读取固定版本、校验原图摘要与 MIME，图文从固定插槽版本重新渲染独立 HTML，沿用 32 MiB 图片预算。无模型请求、无版本追加或恢复指针变化。DSH 沿用原生附件通道（native）；stdio 默认根下准备 delivery/<versionId>/ 文件（default_storage），可信启动环境显式指定 METAONTIC_DELIVERY_DIR 时使用该目录（workspace），自定义存储根但未提供交付根时返回 unavailable。仅返回相对交付路径与文件信息，不输出绝对存储路径或 Base64；拒绝路径参数、符号链接、文件覆盖。同一版本同一字节可重复交付。

WorkBuddy Expert 先调用 media_deliver，默认本地模式仅用宿主 Bash 或具备等效安全检查的文件工具 将已验证交付文件复制到当前会话 outputs/，再用 present_files 实际展示。旧 Connector 没有新工具时可按旧规则免费取回一次；展示失败不重提任务。不能推断 cwd 或不同文件系统可互访；HTTP MCP 不改、不接入。真实 WorkBuddy 客户端的 Bash 权限、present_files 和附件展示仍待验收；云端/移动端若资源不共享，当前方案不保证可显示。

## 图片任务恢复与幂等提交

原有工具数、输入及两阶段授权保持兼容。预览新增可选 UUID requestId（即本地 taskId）；新专家须先记录它，再发送付费请求。同一编号与内容跨进程重复提交只登记一次。旧客户端未传 requestId 时仍支持旧接口，但响应丢失后跨进程无法保证重复提交幂等。高清阶段始终限制为同一预览一次。

状态增加 phase、retryable 和安全 errorCode：查询、产物下载以及本地保存失败可查询原任务，未知提交或不可自动恢复的错误暂停轮询。产物按摘要原子缓存，确定性素材版本与结果记录使重复取件可恢复。缓存保留于本地任务目录，勿单独删除运行中任务记录；当前未增加自动清理。三个 TypeScript 存储适配器提供原子独占写（要求本地文件系统支持硬链接），自定义适配器需实现 writeOnce 才支持新异步提交；同步操作保持兼容。旧版遗留取件锁不自动抢占。若渠道已受理但响应/句柄无法落盘，缺少渠道幂等键或查询句柄时不能保证自动找回，保留原任务号并人工核对，绝不自动重提。HTTP MCP 未改动；当前验证使用模拟渠道，仍需宿主实测。

## 专业视觉设计交互

DSH 公共 Agent 和 WorkBuddy Expert 的 image-creation、article-illustration 共用图片参数提示词中的专业视觉设计工作流。独立 stdio MCP 的 initialize instructions 同步给出相同的关键确认要求；不增加工具、不改变 Schema、底层默认参数或渠道请求协议。宿主必须在新建图片前确认缺少的比例和风格，并展示专业设计方案；只选择参数不等于授权生成。设计方案与预览费用一起确认，实际可见预览与独立 2K 授权仍按原流程。文章和组图一次性确认统一视觉风格、各图比例、数量、主题位置与预览费用，不逐图反复询问。局部改图继承既有风格，只确认变化及预览授权；纯文字、提示词、本地缩放压缩、历史查看、异步取件与重新交付不触发新设计咨询。

归档测试核对 DSH 实际预设、WorkBuddy Agent 与内部两项图片技能包含相同关键规则，npm MCP 协议初始化校验交互指引。此为宿主模型的提示词与编排规范，不是 API 层强制校验用户会话授权；直接调用公共工具的第三方客户端仍需自行管理授权。真实宿主自然语言是否遵循流程需要额外实测，未进行真实计费请求。HTTP MCP 不改动。

### 交互式选择与文字回退

公共图片、文章配图与视频提示词要求：两个专家（MetaOntic自媒体助手与 MetaOntic图片设计师）的 DSH 预设和 WorkBuddy Expert 在宿主实际暴露结构化提问工具（WorkBuddy `AskUserQuestion`、DSH `ask_user_question` 或同类能力）时，缺失比例/风格/规格、方案与预览授权、可见预览后的构图确认、2K 高清授权、视频参数/脚本/首帧确认、历史作品或目标版本选择、文章插图替换、模型或备用服务选择等有限选项确认，优先集中调用一次交互式提问，每项 2–4 个互斥选项并标出推荐。完整方案先以用户可见消息展示，或放入问题正文及工具支持的详情字段；工具不可用、调用失败或被关闭时，回退为同一组文字选项并等待用户回复，禁止猜测或自动采用推荐。交互选择只收集用户选择与授权意向，不替代 DSH 原生付费工具审批，也不改变 WorkBuddy Connector、MCP 工具契约或版本。自动化只核对提示词传递和归档内容；真实宿主交互卡仍需单独实测。

## 专家品牌介绍与头像

专家展示名称与绑定的 Connector 保持不变。统一品牌配置更新 40–50 字中文介绍、中英文介绍、欢迎语、三个标签及三个快捷对话入口，分别覆盖图文创作、专业图片设计和参考图编辑。DSH 预设与 WorkBuddy Expert 使用相同品牌介绍及欢迎语；WorkBuddy 归档同步使用新原创白底头像，512×512 PNG 且小于 500000 字节，源清单与归档的介绍、入口和头像字节均经核对。旧头像图像字节迁至独立业务测试夹具，保留既有图片处理断言，避免未来品牌素材变更影响业务回归。未调整底层工具、模型、版本、Connector 配置或 HTTP MCP。

## DSH 付费图片工具审批

DSH 适配层监听宿主 `tools/pre-execute`，对 `image_generate`、默认 `image_edit` 和 `image_task_submit`（`preview` 与 `final` 分别提示）在放行前返回 `ask`，由宿主 `ctx.approval` 与 `dsh-client-ui-approval` 弹出确认卡片；用户拒绝时工具不执行并返回 `APPROVAL_REJECTED`。`image_edit` 的本地 `resize`、`compress` 以及查询、排版、历史、交付等免费工具不弹窗。审批策略为 `ask` 时弹窗，`never` 时宿主按策略拒绝；无 Agent 的编程调用不触发弹窗。付费操作判定放在 `packages/tools`，DSH 仅负责宿主文案与事件接入；WorkBuddy/MCP 工具契约、Schema 和版本不变。自动化验证覆盖操作分类与监听行为，真实 DSH 客户端弹窗仍待实测。

## 发版流水线性能整改

完整验收仍执行版本、类型、Lint、格式、AST 边界、所有单元/契约/兼容性、全量构建、四产物验收及集成测试。优化只改变编排：一次公共构建、独立目标并行、失败等待全部子任务退出、通过后串行写清单。独立 Expert/补丁仅重建提示词和专家资源；离线 Connector 与正式 Connector 的精确 npm 锁定、远程摘要及协议检查边界不变。组合目标、失败恢复、镜像独立状态和 CI 触发策略增加回归测试。MCP/DSH 的发布授权、版本进位和 next → 精确验证 → latest 顺序保持原样。同步最新主分支的 DSH 审批监听模拟宿主，解包集成测试核对付费操作返回 ask、宿主拒绝保留、免费压缩放行。未改变工具、业务、真实宿主协议或 Python HTTP MCP。

多 Expert / Connector 的注册、独立打包及产品 ID 选择详见 [多产品扩展](products.md)。旧命令和历史产物路径保持兼容；新增产品使用独立目录。

## 单段视频兼容性

新增三项视频工具，公共工具契约 v3（保留 v2 原 23 项），DSH 与 stdio MCP 同时注册、同一 SDK/Core 实现。自媒体助手内新增 video-creation 技能，图片设计师角色不变。采用视频凭证、明确费用授权、异步任务与原账户核验、MP4 有界保存及交付；DSH 复用宿主付费确认和默认目录文件交付，WorkBuddy 通过精确锁定新版 MCP 的连接器及宿主 present_files。HTTP MCP 不接入。自动化覆盖模拟渠道报文、状态、并发防重、素材校验、重启与归档协议；真实渠道、视频可播放及宿主实际展示待实测。

## 图片设计师审核整改

公共图片提示词增加普通交互、明确委托和可信沙箱三类确认规则，缺项候选数量、前置展示、费用/上传/高清授权边界双端一致；DSH 原生审批保留。两个专家的 WorkBuddy 依赖仍指向 metaontic-ai，按真实宿主工具进行发现、授权安装/启用及重新发现；不承诺未核实的自动安装 API。独立图片设计师仅允许用户授权且真实可用的独立备用预览，不代替原任务或 MetaOntic 数据操作。两端仅在对话回复中禁止输出邀请链接，禁止照抄工具返回中的推广参数；原设置页、连接器表单、文档及错误原文保留，不改公开工具 Schema、版本和 HTTP MCP。复验场景见 [审核整改](workbuddy-review.md)，真实宿主与审核沙箱待验证。

## MetaOntic AI 连接器视频能力展示

Connector 市场介绍、中英文对话示例及 API Key 表单说明覆盖图片、图文、作品管理与单段视频创作；原连接器标识、邀请链接、唯一 API Key 密码字段、精确 npm 版本锁定及双端工具契约保持不变。文生视频和首帧图生视频沿用既有确认、异步查询及 MP4 文件交付流程。正式 Connector 打包仍须通过已发布精确版本 MCP 的完整协议验证（26 项工具，含视频提交、查询和交付），不能用旧版 MCP 宣称视频可用。本次不改变运行时，也不接入 HTTP MCP；真实宿主安装和付费生成仍需实测。

服务类目审核整改：Connector 中英文介绍与 API Key 表单说明改为如实说明使用用户配置的 API Key 调用上游媒体服务，并保留实际图片、图文与单段视频能力范围；当前没有深度合成资质，文案不声明已具备资质或完成备案。服务类目「深度合成 > AI创作」及深度合成相关资质仍须在 WorkBuddy 开放平台审核后台人工选择并提交，公开元数据没有该枚举字段；代码不新增未定义字段，实际审核结果待平台确认。

## 视频模型和本地任务恢复（公共工具契约 v4）

原 26 项工具名称、图文输入及旧版图片偏好默认调用保留。media_model_list、media_preferences_get、media_preferences_set 增量支持视频模型规格与独立偏好；连接检查可按类型使用视频凭证。DSH 设置页和视频偏好共用历史全局槽，旧高级字段保留迁移值但不再显示未实现的功能；stdio/WorkBuddy 使用独立视频偏好文件（不覆盖图片偏好）。专家依据明确指定、长期偏好、默认模型推荐方案，最终 video_task_submit 仍必须传入已获确认的完整模型。

视频历史从受控 UUID 任务目录读取元数据，不联网，不暴露任务渠道 ID、路径、原账户摘要或参考素材。仅当前视频账户可查找旧版和新版任务；DSH/MCP 原图文工作区索引未改变，视频收藏复用宿主当前工作区清单。拒绝和过期分别返回明确终止状态，网络响应丢失仍为 unknown；同进程查询合并、异常退避建议与专家有界等待不重提、不取消渠道任务。实际 MP4 仍由原交付工具校验。HTTP MCP 不接入视频或改运行实现，独立测试精确锁定原 v3 基础子集。自动化覆盖独立账户、旧任务恢复、并发查询、元数据、偏好迁移及实际归档；真实宿主和付费渠道留待实测。

## 媒体专家市场依赖与交付回归

两个媒体专家均通过 `dependencies.connectors` 声明市场连接器 `metaontic-ai`。教育专家使用 `metaontic-education`。专家 ZIP 不包含 MCP 启动配置、凭证表单或密钥。DSH 继续通过原生工具执行。两端共享跨会话视频取件、固定同一素材版本重交付、按插槽补图和质量核验。离线模拟验证操作顺序；真实附件可见性、视频播放与连接授权须按提审清单单独实测。

## 图片设计师生图规格确认

DSH 图片设计师预设与 WorkBuddy image-design 技能共用专属创作规则：普通交互先集中展示用途、比例/尺寸、风格、数量、模型或实际默认、文案/素材、交付目标，缺核心项时等待选择；已明确规格不重复询问，缺比例或风格分别提供 2–4 个候选与推荐。参数选择不等于费用授权，多张逐张按 count=1 和独立 requestId 执行，仍先 1K 原生/最长边 768px 预览、确认可见构图再独立授权 2K。明确委托、可信沙箱、历史取件、免费本地处理和局部改图保留原边界。仅修改专家提示词和说明，不改变自媒体助手、MCP 工具契约、锁定 npm 版本、连接器、HTTP MCP 或运行时。双端源码与归档检查不能证明真实宿主对话表现，真实出图仍需宿主实测。

### 两个专家的场景回归

- 公众号封面和正文自动配图分别推荐 2.35:1 与 16:9；明确指定其他可用比例时以用户指定为准，委托执行也逐插槽展示推荐方向。
- 仅写文章、配图提示词、短视频发布文案，无连接器时仍应直接交付文字；历史查询只依赖对应查询能力，不要求无关生图工具。
- 同主题多平台内容按请求分别交付，不重复收费生成可安全复用的素材；实际预览按共享授权规则及真实画面检查执行。
- 图片设计师的商品图、轮播图、Logo、历史恢复及大小限制，需检查真实素材版本、文件格式与尺寸；不得冒充可编辑矢量或宣称未核实的文字已正确。
- 自动化验收检查注册表、公共提示词和双端打包内容；上述实际对话表现、真实文件展示和平台工具授权仍需真实宿主人工验收。

### 专家专项场景回归

三名专家按最新指令处理延迟返回的选项。自媒体助手支持图文改纯文字、视频改仅脚本，图片设计师在方案变化后重新核对授权并区分关闭弹窗与取消任务，备课助手按最终选择排除教师版附件。离线场景检查规则与事件顺序，真实弹窗时序、文件内容仍需宿主验证。

`pnpm test:experts` 复用当前公共提示词资源、注册表和工具输入 Schema，覆盖三个专家的固定多轮场景、模拟轨迹与负例；已加入默认单测及双端 CI 的 `pnpm verify`。不调用真实模型、无密钥或联网要求，不能证明真实宿主模型服从性。实际宿主可按 [专项评测操作说明](../tests/experts/README.md) 安全采集脱敏轨迹，经人工确认实际可见与语义质量后检查；真实付费、安装与审核必须另行授权和报告。

## 专家连接器不可用时的授权备用路径

公共图片提示词新增共享“缺少图片生成工具时的备用路径”：MetaOntic AI 仍是默认且优先服务，用户指定必须使用 MetaOntic、专属模型、原任务、原素材版本、历史或高清时不得替代；仅在确认连接器不可用（含宿主返回 skipped）、没有已提交或状态不明的付费任务，并满足用户明确授权备用服务、方案、数量、可能费用与必要上传（或经核实的无扣费沙箱）时，才可使用宿主真实提供且 Schema 可核实的图片生成工具完成备用预览。备用结果须标明实际服务，不得伪造 MetaOntic taskId、assetId、versionId、模型偏好、历史或原生分辨率，也不得直接提交 stage=final。

自媒体助手 Agent 与 image-creation、article-illustration 技能移除“只使用 MetaOntic 工具、不得改用其他服务”的绝对限制，改为引用共享备用路径；使用宿主备用图片时保持已确认的固定 slot 编号、位置和阅读顺序，不依赖 article_compose 或 media_deliver，改用宿主真实文件能力组装可访问的 Markdown 或离线 HTML 图文文件；备用图片的本地缩放、压缩与尺寸核验仅使用宿主真实本地能力并实测字节。图片设计师同步引用同一共享规则，原有独立备用预览约束保留。DSH 与 WorkBuddy 均从同一公共提示词构建，归档与场景测试核对规则传递；真实宿主授权、备用工具可用性、实际出图和审核表现仍需实测。

## 双专家连接依赖预检

`verify:expert:preflight` 统一验证专家与市场 Connector，读取实际 ZIP 精确锁定的 npm 版本，检查工具输入契约、无密钥状态和测试密钥注入；`pnpm verify` 对两个专家使用隔离离线候选执行，不访问模型服务。新增测试覆盖不合法版本、Token 表单、缺工具/Schema 不一致、健康状态及 npm 失败分类。正式 npm 预检与宿主/市场/账户实测独立，离线通过不代表已发布依赖可用。采用同一媒体故障分层指引，不改变 DSH 注册或媒体调用实现。

## 拒审回归与正式提审关卡

共享图像规则在任何实际生图（包含宿主备用）前核对单图用途与规格、冲突澄清、可见设计方案及预览授权。新增 DSH/WorkBuddy 轨迹回归：公众号封面尺寸冲突与正文 16:9、用户自称沙箱但无真实授权、MetaOntic 专属视频/历史工具 skipped、上传实际本地文件后免费压缩、备用图片不得直接 MetaOntic final。图文混合来源按 slot 追踪真实素材来源，不能伪造原任务、历史或成品。提示词/模拟测试不证明宿主实际遵从。正式 npm 预检校验真实发布 tgz 与精确 npx 启动两者，输出所有缺失/不匹配工具；新增 `release:expert:review` 校验真实宿主人工记录与实际 ZIP、npm integrity、市场 Connector 依赖一致，拒绝 skipped、Mock 或过期归档记录。保留既有四类产物和独立发布版本，不修改根版本、模型接口或锁定版本。

## WorkBuddy 连接器精确依赖恢复

- 连接器独立锁定官方 npm 已发布精确版本。两个媒体专家分别验证同一个正式连接器的摘要和必需工具，禁止以离线候选替代。
- 新包使用 WorkBuddy v5.0.0 支持的官方 npmRegistry，避免宿主默认镜像未同步的安装失败；历史归档允许保留原有无 registry 字段，不修改历史 ZIP。
- 隔离真实 tgz、精确 npx、未配置/未替换 Key 与测试 Key 探测；仅透传无凭证网络代理及 CA 配置，不读取真实账户。实际宿主的安全表单、市场审核、连接 skipped 及真实计费媒体交付仍须单独验收，不把工具契约通过等同宿主授权。

## 连接器审核后稳定性回归

已过审 Connector 的配置、精确 MCP 锁定、展示资源与专家依赖不因本次代码维护变更。公共凭证解析统一处理空白和未替换的凭证占位符；非法凭证仍返回安全错误，MCP 保持 stdio 可启动。预览对应的高清任务登记请求摘要，相同请求并发或重放复用原任务，修改参数拒绝且不重复提交；旧登记通过原 started 摘要验证，无法核验时不自动重新提交。表单安全约束由构建、归档和线上预检共用，保持归档与源码一致性。发版状态可选只读查询官方 npm 标签与归档摘要，专家人工验收模板只从正式预检生成，默认全部 pending。双端 Mock、协议、归档及真实宿主验证仍分别记录。

## 三个专家的局部修改与课件验收

三个 DSH 预设及全部 WorkBuddy 技能共用交付核对规则。局部修改要保留原稿、仅更新目标和关联引用，不能把旧附件当成已更新版本。备课助手按学情诊断分配活动时间，检查课堂目标、独立检测和补救安排。课件从六种风格中按需展示 2–4 个候选，沿用学校模板时不重复询问。真实文件展示、母版保留、渲染及课堂适用性需在宿主和实际材料上核实。

## 外研课堂选课与字幕采样

DSH 与 WorkBuddy 备课助手共用可选教育 MCP 的调用规则。通过自定义 stdio 配置发现服务，未安装时继续处理附件。既有媒体工具清单、专家依赖和 HTTP 服务不变。新增 [安装与实机检查](../apps/mcp/education.md)，离线测试不代表外研账号、真实课例或宿主已联调。

### 教育连接器独立验收

两个宿主均可使用 11 项教育工具，备课专家不声明强依赖。新增桌面 Chrome 启动检查、错误码、连续缺字幕暂停和播放进度。WorkBuddy 市场连接器使用独立 ID 和免密钥配置。白底书本图形分别配铅笔与连接节点。模拟课例、归档校验与真实账号验收分别记录，后者按[教育发布步骤](release.md#教育-mcp-与连接器)执行。

### 教育 MCP 跨会话与 Word 导出

DSH 与 WorkBuddy 共用 12 项可选教育工具。新增本机 Word 导出，登录保留与快照恢复通过原有打开、续用工具的可选参数提供。默认保持临时浏览器和手动导出。不强制连接教育 MCP，旧版工具不可用时继续使用附件与宿主文档能力。验收需分别验证个人电脑复用与共用电脑隔离、错误课时拒绝、字幕缺口、学生卷与教师卷分离和实际附件打开。

### 本机课件和整套备课

DSH 自定义 MCP 与 WorkBuddy 教育连接器共用 20 项教育工具，新增 education_slides_export、education_kit_export 和 education_slide_update。共享备课提示词保留无连接器的附件路径。市场连接器改用 API Key 表单，独立本地启动仍支持离线制作。两端媒体工具注册表不变。自动验收覆盖归档、协议、分页和新版本交付，真实宿主及授权课例按发版清单另验。

### 视觉设计师的系列图与本地交付

DSH 图片设计预设和 WorkBuddy image-design 技能共用方案对比、系列首张授权、指定位置返修与多尺寸交付规则。WorkBuddy 对满足明确委托条件的项目先展示方案，避免重复弹窗。尺寸与字节上限并存时先缩放，必要时仅压缩该输出版本。沿用既有图片工具和 MCP 版本，模拟轨迹与本地图片测试不代替真实宿主交付。

### npm 包说明与接入入口

DSH 插件、媒体 MCP、教育 MCP 各自携带根目录 README、中英文简介、关键词及项目链接。打包时校验说明文档与源码一致，并检查产品关键词和链接。已发布教育包仍按其自身版本验收。宿主注册、工具协议、授权、版本和发布目标保持不变。

### 外研专用窗口

两端共享登录状态、打开、限时等待、确认清除和可见课时选择。登录仅依据页面可见标志，未知时由教师核对。个人设备可选择复用专用配置，默认临时窗口。旧版工具仍可手动选课，无教育 MCP 时保留附件和教材备课。

## MetaOntic小学英语教师

独立标识 metaontic-english，DSH 预设与 WorkBuddy 专家共用六项教学提示词。教育 MCP 负责可选的选课、字幕和文档导出。原版直连仅在宿主另行提供对应工具且教师授权时使用。通用备课助手保持独立。单独打包使用 `pnpm pack:expert --id=metaontic-english`。

四个专家的中文显示名统一为 MetaOntic自媒体助手、MetaOntic图片设计师、MetaOntic备课助手、MetaOntic英语老师。DSH 与 WorkBuddy 沿用原有专家 ID 和英文名。

## 打包目录兼容

默认专家、媒体连接器和教育连接器使用与新增产品相同的 ID 子目录。上游脚本请按[打包规范](build.md)更新查找路径。ZIP 内部结构、市场 ID、授权声明和 npm 包名不变。保留历史清单路径和旧版默认连接器读取能力。清理已验收的专家工作副本后仍可复验 ZIP。

## 工作室工具契约 v5

DSH 和 stdio MCP 保留原有 26 项工具，新增 media_profile、media_project、media_plan、media_compare、media_export 共 31 项。两位媒体专家仍依赖市场连接器 metaontic-ai，教育产品不变。旧连接器缺少这些工具时可交付文字方案，不声称存档、估算、比对或打包已完成。正式升级先发布媒体 MCP，再用已发布精确版本验证并重提市场连接器，确认工具暴露后再验收两位媒体专家。DSH 单独更新插件。

离线回归覆盖两端档案重启、品牌图片版本、账号分隔、并发写冲突、排期去重、未知单价、版本比较、图文与视频 ZIP 原始字节。真实宿主另验切换账号、跨会话沿用风格、模板选择、是否允许打开 ZIP 和目录可见性。真实生图或视频仍须获得单独授权。

### WorkBuddy 手机连接电脑

自媒体助手和视觉设计师共用手机交互与恢复规则，沿用电脑端 metaontic-ai 市场依赖。执行和存储均在所连电脑，未接入手机独立云端执行。独立远程连接器不会注入现有专家或桌面连接器。DSH、教育专家和 Python HTTP MCP 不变。

真机验收须分别记录手机端操作与实际可打开的附件。验证弹窗缺失时编号回答、断线后原任务续查、重复取件只补缺失附件、图文 HTML 无法打开时按图位交付，以及超限 MP4 留存。电脑离线或切换工作区时不得以空历史作为重新提交依据。离线用例不代表真机通过。

### 独立远程连接器 metaontic-cloud

部署预检兼容 macOS Bash 3.2，远端变量由远端 Bash 解析。SSH 预检失败时保留退出码并停止同步。此变更不影响 DSH 和 WorkBuddy 桌面连接器。

[单发流程](../apps/mcp-http/MARKET.md)使用独立的 Streamable HTTP 和单 API Key。市场模式新增图片提交、查询、历史、临时链接，默认模式维持三个工具。独立候选包不走 npm，不修改现有专家、DSH 或桌面连接器。Python 本地协议和模拟渠道单独验证。市场模式线上部署、真实付费和宿主验收待完成。

云端助手单独打包只依赖 Python 标准库。市场模式的模型列表仅展示实际支持的 Seedream 5.5 文生图、同账户多图改稿与预览转高清。保留原七个工具及请求格式，增加 image_import、image_transform、image_preview_batch、media_version、media_preferences。市场模式使用账户级 SQLite 保存版本标签、选中状态和偏好，原任务文件继续负责去重。后台续查仅显式启用，密钥不落盘。旧高清记录按 previewTaskId 归组。支持按版本和状态恢复查询，取件保留 url 并增加 downloadUrl，默认基础模式保留原模型目录。只读公网预检检查市场模式、匿名拒绝和接入文档，不能替代授权后的十二工具及参数检查。市场域名新站默认 model-key。已有基础站必须显式选择 --market 迁移或通过 MCP_AUTH_MODE=bearer 保留基础模式。公网就绪检查必须确认市场模式。桌面连接器和专家 ZIP 无需变更。

### 备课助手的对话入口与课时核对

WorkBuddy 和 DSH 共用四项对话入口及错题再练规则，不增加原生页面或工具。现有教育 MCP 整套导出的教师教案增加课堂时间表、逐页提示和文字板书。自动续页引用本活动起始页，不增加总课时。单页改题保留自写备注，师生题单仍分开。无教育导出工具的会话按实际能力交付。真实宿主需分别检查首次问候、直接任务、弹窗回填、附件可见性和投影效果。

## 图片设计师 · 本地排版与验收

DSH 与媒体 stdio MCP 的工具契约 v6 共 32 项，新增 image_design 和 media_project.data.designs。旧连接器仍可缩放、压缩和取件，升级媒体 MCP 后需更新并验证市场连接器才能使用新增工具。旧客户端不应编辑包含 designs 的新项目。未改变教育 MCP 和独立 HTTP 服务。

离线回归覆盖固定版本、品牌主色、差异、透明蒙版、排版、PNG 与 JPEG、权限和越界。实际宿主仍需验证中文字体、可见附件、高清漂移、平台裁切与扫码。系统字体不可用时只保留文字方案和可用的非文字合成。采样指标不代表文字或主体核验通过。

## 文章失败插槽与错误定位

DSH 和 WorkBuddy 共用 article_compose。failedSlots 中每项须在 markdown 出现一次，移除时不要求图片排版位置，支持 images 为空。成功配图仍校验位置。错误提示指出字段或标记行号，不回显输入值。双端真实宿主待实测。
