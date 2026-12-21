# 双端兼容性清单

自动化记录对应 Node 22 下的 `pnpm verify`。除明确说明的 MCP stdio/npx 协议测试外，当前没有新增真实宿主验收记录。客户端官方配置文档不等于客户端实测。

| 功能名称           | 公共业务实现情况                 | DSH 适配情况         | WorkBuddy 适配情况    | 契约测试                                     | 双端集成测试              | 真实宿主验证 | 已知限制                                                                       |
| ------------------ | -------------------------------- | -------------------- | --------------------- | -------------------------------------------- | ------------------------- | ------------ | ------------------------------------------------------------------------------ |
| 凭证与连接检查     | 已实现                           | 已实现               | 已实现                | 自动化验证通过                               | 自动化验证通过            | 开发中       | 请求已拦截，未测试真实令牌。DSH 修改后重新加载插件                             |
| 存储读写           | 已实现                           | 文件系统适配器       | 文件系统适配器        | 自动化验证通过                               | MCP 子进程落盘通过        | 开发中       | 两端均写入用户目录 `~/.metaontic-media`，文章和图片按文章目录组织              |
| media_health_check | 已实现                           | 自动化验证通过       | 自动化验证通过        | 自动化验证通过                               | 自动化验证通过            | 开发中       | DSH 注册上下文模拟，MCP 为真实 stdio 子进程                                    |
| 公共创作规则       | 已实现                           | 已实现               | 已实现                | 开发中                                       | 自动化验证通过            | 开发中       | 检查 AGENT.md、Skill 和 MCP instructions                                       |
| 软文写作           | 已实现                           | 原生预设             | 合并技能              | 模拟注册与释放                               | 归档正文比对              | 待实测       | 未调用模型，无需媒体凭证                                                       |
| 智能配图           | 共用规划、提示词与排版           | 同一预设             | 同一技能              | 七项提示词覆盖                               | 归档一致性                | 待实测       | 实际生成取决于宿主工具与授权，未执行生图                                       |
| image_generate     | ImageService 与异步 SDK          | 原生工具             | MCP 与两渠道技能 CLI  | 输入、鉴权、异常、存储                       | 三端模拟响应一致          | 待实测       | 未提交付费请求，仅单张                                                         |
| article_compose    | 公共 Composer 和安全存储         | 原生工具             | 当前源码可用          | 占位符、文件存在及相对引用                   | DSH 与本地 MCP 子进程通过 | 待实测       | npm latest 1.0.5 尚未发布该工具；实时 tools/list 无此工具                      |
| 图文创作专家       | 共用写作与配图规则               | 原有预设不变         | 单 Agent 和内嵌技能   | 清单和资源校验                               | 三端正文及脚本比对        | 待实测       | 未上传开放平台，未调用付费模型                                                 |
| MCP npm 启动       | 公共工具与运行时复用             | 不适用               | Connector npx stdio   | 协议调用及环境注入                           | 本地 tgz 子进程通过       | 待实测       | npm 1.0.5 的三个旧工具保持兼容，article_compose 是新增工具；各真实客户端未验证 |
| MCP 描述与工具语义 | 公共 instructions、Schema 和描述 | DSH/MCP 复用工具语义 | Connector/Expert 适配 | tools/list、Schema 描述、初始化 instructions | npx 子进程自动化验证      | 待实测       | 本地 1.0.6 仅已构建，未发布 npm；第三方客户端展示差异待实测                    |
| 安装包             | 已实现                           | 自动化验证通过       | 自动化验证通过        | 自动化验证通过                               | 本地归档与子进程通过      | 开发中       | 交付专家、连接器和技能 ZIP，未验证市场安装                                     |

WorkBuddy Connector 展示名为“MetaOntic AI”，唯一 source 标识为 `metaontic-ai`。MCP npm 包名为 `metaontic-media-mcp`，DSH npm 插件仍为 `dsh-metaontic-media`。

WorkBuddy 技能包的 SKILL.md 包含项目统一版本、中英文展示名和中英文描述。

WorkBuddy 当前交付一个合并技能、一个图文创作专家和独立连接器。连接器的 MCP Server 由 npx 从 npm 包启动。公共 `apps/mcp` 不加载专家/Skill 提示词，不依赖 WorkBuddy/DSH SDK，支持可选绝对路径 `METAONTIC_OUTPUT_DIR`。`docs/mcp/clients/` 提供 WorkBuddy、Claude Code、Claude Desktop、Cursor 和 Codex 的官方格式示例并逐一标记真实客户端未验证。npm latest 1.0.5 目前只提供健康检查、连接测试和图片生成；`article_compose` 只在未发布源码中可用。

WorkBuddy 专家通过官方 `dependencies.connectors` 强制绑定 Connector source `metaontic-ai`。依赖连接在召唤专家前引导，官方未提供可选依赖模式，因此未完成连接时可能无法进入专家。进入会话后，纯文字请求不运行连接测试或消耗图片额度；实际生图仍须确认当前会话工具属于 MetaOntic AI Connector 并核对 Schema。真实 WorkBuddy 客户端联调待测；npm latest 1.0.5 当前 tools/list 不含 `article_compose`，本地 1.0.6 包尚未发布。

## DSH 设置页

DSH 使用独立设置页管理共用或分开的三类密钥、模型偏好、画面、合并、等待、本地工具、统计和界面选项。凭证由宿主 credentials 服务保存，其他偏好写入宿主 JSON 存储。公共健康检查仍读取主密钥；保存后重新加载插件生效。WorkBuddy 保持单凭证。图片生成按调用读取图片模型和密钥设置。其他模型和高级设置仅保存偏好，侧栏助手与统计上报未接入。设备标识仅用于当前浏览器。版本检查通过宿主请求国内镜像，更新需人工确认。

## 验证依据

- tests/image.test.ts 验证七种比例、失败处理与凭证。tests/integration/image.test.ts 在临时目录解包并运行 DSH 插件、MCP stdio 和两渠道技能 CLI，通过测试进程拦截网络，校验落盘内容和结构化结果。

- scripts/release/skill.mjs 解压技能 ZIP 并独立调用脚本，检查两种配置状态。Skill 不依赖连接器。

- tests/contracts 检查配置、存储、工具生命周期。tests/compatibility 从两个工厂检查发现、参数、执行、凭证隔离、脱敏及插件注册。
- scripts/release/artifact.mjs 检查精确 Connector 文件集、配置、资源和归档字节。tests/integration/mcp-npx.mjs 使用本地 tgz 经 npx 启动独立子进程，官方 Client 验证初始化、发现、调用和关闭。
- 公共包不持有平台凭证来源。配置、存储和日志由宿主组装。未配置也可健康检查，ready 仅表示本地配置就绪。MCP npm 正式发布须在 registry 核对版本和 integrity；Connector 审核包必须引用已发布、可下载且通过本地 npx 启动验证的 MCP 版本。

## 本机验收步骤

1. 使用 Node 22 和根清单指定的 pnpm，在根目录运行 `pnpm install --frozen-lockfile` 和 `pnpm verify`。用 `pnpm dev:dsh` 演练隔离调用，`pnpm dev:workbuddy` 生成本机配置并执行协议自测。
2. DSH 使用独立测试 profile。执行 `dsh plugin --profile media-test add "$PWD/releases/dsh/dsh-metaontic-media-$(node -p 'require("./package.json").version').tgz"`，以该 profile 启动 DSH，确认插件启用。已有桌面 profile 可在插件管理器加载验证后的本地 tgz 并重启。检查工具列表并调用 media_health_check，参数为 `{}`。核对 platform 为 dsh、版本与根清单一致，未配置时 configured 为 false，runtimeStatus 为 unconfigured。设置凭证后重新加载并复测。已有 HMR 版本冲突应单独排查，不放宽宿主策略。
3. WorkBuddy 自定义连接器使用 .preview/workbuddy/mcp.json 的绝对路径配置，见[调试说明](platforms/workbuddy-development.md)。连接后核对相同工具，platform 应为 workbuddy。无需请求模型即可用工具调试面板执行。无凭证与有凭证两种情况均检查日志和结果没有密钥。

专家展示名按开放平台上传反馈限制为最多 15 个字符。中英文均在打包时检查，清单和 Agent 名称须一致。
