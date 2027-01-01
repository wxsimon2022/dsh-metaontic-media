# MetaOntic Media 架构

项目名中的 dsh 仅用于标识。核心业务只接收显式注入的能力，不判断宿主名称。平台独立组装和交付，业务规则、API 通信、工具与提示词各维护一份。

## 目标依赖关系

箭头表示允许的直接内部依赖。三个 TypeScript 应用各自可引用全部公共模块，图中为简洁起见合并显示。独立 Python HTTP MCP 不依赖公共 TypeScript 模块，不在本图中。

```mermaid
flowchart TD
 A["apps/dsh、apps/workbuddy 或 apps/mcp"] --> tools
 A --> core
 A --> prompts
 A --> sdk
 A --> shared
 A --> contracts
 tools --> core
 tools --> shared
 tools --> contracts
 core --> shared
 core --> contracts
 sdk --> shared
 sdk --> contracts
 shared --> contracts
```

## 当前依赖关系

下表按工作区清单的直接内部依赖统计，名称省略统一前缀 `@metaontic/media-`。目标列为允许范围，无需引入所有可选依赖。

| 模块                | 当前                    | 目标                    |
| ------------------- | ----------------------- | ----------------------- |
| contracts           | 无                      | 无                      |
| shared              | contracts               | contracts               |
| sdk                 | contracts、shared       | contracts、shared       |
| prompts             | 无                      | 无                      |
| core                | contracts、shared       | contracts、shared       |
| tools               | core、contracts、shared | core、contracts、shared |
| dsh、workbuddy、mcp | 全部公共模块            | 全部公共模块            |

现有清单无循环、应用互引或公共包反向依赖。

`apps/mcp-http` 使用 Python 与独立 `uv.lock` 维护，不参与上表的 TypeScript 依赖统计。

## 依赖注入和复用

每个平台在自己的 src/bootstrap 组装依赖。contracts 定义能力接口，apps 将 sdk 客户端及平台配置、存储、日志适配器注入 core。需要提示词时，由 apps 读取 prompts 并注入符合协议的提供器。core 只处理业务规则与流程，不导入具体客户端和提示词资源。

tools 维护公共工具定义、校验和执行入口，调用 core。apps 只转换宿主协议、注册工具、拼装平台专属说明。公共内容只在 prompts 的 Markdown 中维护。

## 新增平台

先核实官方接口，在 apps 下独立创建宿主入口与适配器。复用公共工具和业务，补充平台测试、跨平台回归、独立构建与发布说明。只有确需共享的新能力才扩展 contracts。

## 双端边界

scripts/check.mjs 使用 TypeScript AST、清单白名单与本地导入图检查越界、宿主 API、平台分支及循环。core 通过 ConnectionClient 接收 SDK，旧健康服务通过 LegacyContext 接收提示词。应用加载同一份 common.md，构建时分别生成 AGENT.md 与 Skill。公共工具由 publicTools 统一注册。DSH 按 tools.register 注册；WorkBuddy Expert/Skill 复用公共创作规则；独立 apps/mcp 通过官方 MCP SDK stdio Server 暴露公共工具，Connector 只负责 Token 表单和 npx 启动配置。见[双端验收](compatibility.md)。

## 通用 MCP 服务

`apps/mcp` 是面向 stdio MCP 客户端的通用入口，仅初始化 MCP Server、转换参数与结果、注册公共工具、读取环境变量、注入本地存储适配器并管理进程生命周期。它以 `mcp` 作为 Runtime 平台标识，不冒用 WorkBuddy/DSH 名称，不加载专家身份或公共创作提示词，不依赖其他 apps 的源码或产物。密钥通过 `METAONTIC_API_KEY` 注入；`METAONTIC_OUTPUT_DIR` 可选且必须是绝对路径。工具能力、参数和业务来自 `packages/tools`、`core`、`sdk` 与 `shared`。客户端文档见 [MCP 接入说明](mcp/README.md)，具体客户端兼容性须以逐项实测为准。

## 独立 Python HTTP MCP 服务

`apps/mcp-http` 是独立的 Python 应用，使用官方 Python MCP SDK（FastMCP）和 Streamable HTTP。第二阶段提供 Python 原生 MetaOntic AI SDK、请求级模型凭证上下文、`system_ping`、`media_connection_test` 和 `media_model_list`；模型服务基础地址由服务端配置，模型 API Key 按请求通过 `X-MetaOntic-API-Key` 传递并与 MCP 访问 Bearer Token 分离。独立市场模式 model-key 改用单密钥鉴权，提供图片任务、历史与临时链接，仅适用于 [metaontic-cloud](../apps/mcp-http/MARKET.md)。不代理 stdio MCP，不接入现有专家或 DSH，不依赖公共 TypeScript 模块。依赖由独立 `uv.lock` 管理，不纳入 pnpm workspace，不参与四个正式发布产物或根版本同步。服务提供 Bearer Token 鉴权、`/healthz`、`/readyz`、统一日志和异常处理；开发说明见 [HTTP MCP 开发说明](../apps/mcp-http/DEVELOPMENT.md)。

## 平台交付边界

DSH、stdio MCP 和 WorkBuddy 分别从源码及公共模块生成完整运行目录。四类正式发布产物为 MCP npm 包、DSH npm 插件、WorkBuddy Connector ZIP 和 WorkBuddy Expert ZIP。`apps/mcp-http` 是独立 Python 服务，不属于这四类发布产物。Skill 只作为 Expert 内部资源随 Expert 组装，不独立发布。工程归档放在 `releases/{version}`，正式 Connector 独立归档位于 `releases/{connectorVersion}/workbuddy/connector/<id>/`，详见[构建规范](build.md)与[发布手册](release.md)。

## 当前运行时

三个 TypeScript 应用入口将平台配置、日志和存储映射为 RuntimeContext。公共工厂 createMediaApp 位于 tools，按实例创建 MediaRuntime 和 ToolRegistry，完成初始化后注册 publicTools 中的十二项公开工具。运行时本身不导入工具、SDK 或提示词。旧版 HealthCheckService 保留兼容，新入口不调用它。

- created → initializing → ready 或 unconfigured。用户仅填写 API Key。地址由 shared 固定，SDK 禁止跟随重定向。未配置仍可检查健康状态。每次调用按 CredentialProvider 刷新状态，初始化只记布尔值。
- 已初始化时重复调用无副作用，初始化期间并发调用及失败后重试返回 RUNTIME_NOT_READY。应用 dispose 清空注册表，释放注入资源，状态变为 disposed。此后获取上下文或执行工具返回 RUNTIME_DISPOSED。
- 配置原文限可信凭证适配器与请求代码使用。工具只接收布尔摘要，日志经过脱敏，错误只返回安全错误码和消息。平台版本只读取根工程清单。

## 发布单元

私有根工作区 `metaontic-media-workspace` 负责工程编排与统一版本。公共 packages、WorkBuddy 与根工程保持私有。DSH 插件 `dsh-metaontic-media`、媒体 MCP `metaontic-media-mcp` 和教育 MCP `metaontic-education-mcp` 生成公开 npm tgz，共用一个根版本和发布标签；Connector 和 Expert 分别生成 ZIP。Skill 不再独立打包。本地候选归档共享根版本，正式 Connector 的自身版本独立于 npm MCP 依赖版本，构建时读取官方 npm 并锁定精确版本；工程发布状态由 `release-manifest.json` 记录，独立 Connector 由修订清单记录。`apps/mcp-http` 使用自身 Python 版本，不参与根版本同步或发布，详见[版本管理](version.md)。

## 媒体创作助手

packages/prompts 统一组合 copywriter 与 image 下的写作、配图与排版规则。DSH 通过独立 Cordis 子入口注册原生预设，WorkBuddy Expert 由一个 Agent 和三个内部 Skill 组成。Skill 不是独立发布单元。两端均由宿主模型生成文本，不进入媒体 Runtime，不读取凭证，也不注册工具。

配图规划和提示词由同一宿主模型生成。实际图片创作在宿主提示词层进行专业设计咨询：确认缺少的比例与风格、展示并确认设计方案和预览授权，整篇配图一次统一确认，随后才通过工具提交；纯文字、免费本地处理和原任务恢复不触发该流程。MCP initialize instructions 提供对应调用方指引，底层工具契约与默认参数保持兼容。仅用户要求实际出图时使用宿主已暴露且获授权的生图能力，使用公共工具 image_generate。随后由公共 article_compose 根据运行期 assetId 解析文章标记，复制图片到文章独立目录并保存 Markdown 和离线 HTML。WorkBuddy MCP Adapter 将图片内容作为 MCP image block 返回；Markdown 相对路径和对话附件由不同通道处理。没有实际工具时交付方案和提示词并注明未生成。

## 公共图片生成

平台入口 → ToolRegistry → imageGenerateTool → ImageService → ImageClient → MetaOntic。生成和编辑遵循 packages/tools/src/image/schema.ts 的唯一公共 Zod Schema。Core 解析 auto、resolution 和成对宽高，SDK 只向渠道提交明确允许的字段。编辑按输入顺序将已授权图片组装为 image 数组；image_design、image_inspect 与本地 resize、compress 不访问模型。应用将 SDK 客户端注入运行时，客户端在执行时通过 ConfigProvider 获取图片凭证。存储适配器通过 StorageProvider.saveImage 保存图片，返回本地路径。上层不接收下载签名、凭证或原始服务错误。

[服务商文档](https://ai.bileego.com/custom/docs.html)说明基础接入方式，[公开模型列表](https://ai.bileego.com/api/pricing)可核对在售型号。异步协议和尺寸依据 metaontic-video 的 docs/engineering/SKILL.md、providers/seedream.ts 和 tools/video-prepare-image.ts。系统默认、可选图片模型和渠道规格以 shared/src/constants/models.ts 唯一注册表为准；三个入口共用模型列表与偏好。未进行付费渠道实测。

在固定地址 https://ai.bileego.com/v1 下使用 Bearer 鉴权，向 `/tasks/doubao` 提交一次 POST，传入 model、prompt、size、n=1、response_format=url、watermark=false。使用 task_id 或 id 轮询 `GET /tasks/{id}`，成功后从 `GET /tasks/{id}/artifacts` 的 artifacts 中读取图片 content_url。只下载 HTTPS 产物，下载不转发鉴权头。不切换同步通道。编辑传输使用内部 data URL，不向工具暴露 Base64。没有批量生成的渠道依据，拒绝 count 不为 1 的调用。状态不明时禁止自动重提。

| 比例 | 标准档请求尺寸 | 高档请求尺寸 |
| ---- | -------------- | ------------ |
| 1:1  | 1024×1024      | 2048×2048    |
| 4:3  | 1152×864       | 2368×1776    |
| 3:2  | 1248×832       | 2496×1664    |
| 16:9 | 1424×800       | 2816×1584    |
| 3:4  | 864×1152       | 1776×2368    |
| 2:3  | 832×1248       | 1664×2496    |
| 9:16 | 800×1424       | 1584×2816    |

宿主根据[公共交互规则](../packages/prompts/image/parameters.md)把自然语言、指定历史要求和风格整合为工具输入。[公共参数解析](../packages/core/src/image/parameters.ts)负责场景映射、明确比例与像素冲突检查和模型档位选择。上表为请求规格，返回 modelSize 根据实际模型文件测量，outputSize 为本地回读尺寸。原生档位无法满足 4K 要求时须说明替代方案。额外张数与高档需要明确授权，不自动加价。若渠道返回画幅显著偏离请求，公共 Core 在一次成功生成后优先使用免费本地等比补边，明确授权裁切时才使用 cover；原图单独保留，尺寸回读失败时仍交付已保存原图，不重复提交。精确宽幅尺寸和底图优先于场景预设。明确请求原生清晰度档位时，若模型原始像素显著低于渠道请求规格，标记未达到要求；本地插值只改变最终文件尺寸，不等同于原生清晰度提升。

### 模型与客户端边界

| 内部模型                       | 文生图   | 单图编辑   | 多图              | 蒙版和透明背景生成 |
| ------------------------------ | -------- | ---------- | ----------------- | ------------------ |
| doubao-seedream-5-0-pro-260628 | 三端可选 | image 数组 | 适配器接受 1–4 张 | 未确认，不开放     |
| doubao-seedream-5-5-261028     | 默认     | image 数组 | 适配器接受 1–4 张 | 未确认，不开放     |

以上是已有工程协议与 Mock 覆盖的请求能力。具体账户权限、渠道是否执行多图、最大张数及编辑效果均未付费验证。参考 metaontic-video 的 video-prepare-image.ts 和 dsh-metaontic-image 的 openai-compatible.ts 中 newapiAsync 实现。模型 ID、preview/high 档位与本地参考图上限由 packages/shared/src/constants/models.ts 维护。quality 只选择 size，不向渠道发送同名字段。21:9 和 2.35:1 属于本地输出，使用 16:9 模型档。

每个 ToolRegistry 维护独立素材索引、文章模板和请求去重状态。每次读图按指定 UUID 解析，编辑前核对摘要。文件与 ID 不覆盖；版本按同一根图的实际保存顺序递增，parentId 标记分支。文章只替换指定 slot 后另存。宿主没有稳定会话标识时只接受明确引用，不按时间猜目标。重启后通过本地清单重建索引。独立用户和项目使用独立实例和目录。

SDK 只在取件模块使用 Node 的 HTTPS 和 DNS，外部取件固定到核准的公网 IPv4，不跟随重定向。Core 使用 fast-png 和 jpeg-js，纯 JS 随包打入，不需要原生扩展。PNG 预检限制解压大小，暂不接受调色板、动画、交错或含 tRNS、压缩文本的参考图。JPEG 不自动纠正 EXIF 方向。WebP 原始输出仅做头部检查，不作为编辑输入。单图限制 16777216 像素。Node 22 本机独立包测试不能替代 Windows、Linux 及真实宿主验收。

保存前检查图片文件头和实际宽高，单文件上限 24 MiB。总等待预算 300 秒，单次服务请求上限 120 秒，取图上限 45 秒。用户授权由宿主和调用方管理，工具执行本身会产生费用。

## WorkBuddy 图文创作专家

依据[专家规范](https://open.workbuddy.cn/docs/expert)、[技能规范](https://open.workbuddy.cn/docs/skill)和[连接器规范](https://open.workbuddy.cn/docs/connector)。专家 `metaontic-creator`（MetaOntic自媒体助手，MetaOntic AI）采用一个 copywriter Agent 和 article-writing、image-creation、article-illustration、video-creation 四个内部 Skill。统一品牌元数据由 packages/prompts 管理，DSH Agent 与 WorkBuddy Expert 构建时复用；四个 Skill 随 Expert 一起打包。

Expert plugin.json 声明 `dependencies.connectors: ["metaontic-ai"]`，其值与 `connector-meta.json` 的 source 及 `mcp.json` 的 MCP Server 标识由构建校验。WorkBuddy 在召唤专家前引导连接，当前官方机制没有可选依赖字段。纯文章写作不调用模型连接测试；实际生图时仅调用当前会话中确认属于 MetaOntic AI Connector 的图片工具，无法用其他模型替代。Connector 的 stdio 配置由 WorkBuddy 注入 `METAONTIC_API_KEY`，并以 npx 启动 `metaontic-media-mcp`；服务只在工具执行时访问模型 API。

两个媒体专家均通过 `dependencies.connectors` 声明市场连接器 `metaontic-ai`。教育专家使用 `metaontic-education`。专家 ZIP 不包含 MCP 启动配置、凭证表单或密钥。宿主负责连接授权，已声明的依赖仍须验证工具是否真正暴露。

## 公共媒体协议

contracts/src/media 通过 MediaGenerateInput 共享 prompt、aspectRatio、resolution，各领域独立限定比例和清晰度。图片独有 count、width、height，编辑另含 images。MediaReference 只允许 assetId、localPath、url 三选一。优先传本工作空间的素材 ID，本地文件授权和远程下载限制继续由适配器与 SDK 执行。图片版本由 StorageProvider 持久化，文章引用编辑结果时固定 assetId 和新 versionId。

文章通过 ArticleComposeInput 和 ArticleComposeResult 独立编排。GeneratedMediaType 限定生成结果与任务为图片或视频。MediaAsset 以 mediaType 区分图片和视频，共享标识、文件位置、MIME、字节数和创建时间。图片保留 path、bytes、id 和版本链。MediaOperationResult 区分同步素材与异步 MediaTask，任务成功带对应类型素材，失败带错误，进度只能来自上游。当前图片 SDK 内部等待渠道任务完成，工具仍直接返回原有 ImageGenerateResult。

shared/src/constants/models.ts 集中维护图片适配能力。原生尺寸按比例和清晰度匹配，auto 仅用于业务决策，超宽画幅由本地处理。参考上限属于客户端预算。ReferenceMediaType 允许未来视频模型按需声明音频输入。图片模型只接收图片参考。单段视频模型与独立任务工具已注册，音频不能作为独立生成结果或任务。

## 创作版本

作品 assetId 固定，versionId 标识一次交付。图片 id 是版本别名，rootId 指向首版 id。当前指针与最新追加版本可以不同。每个作品的 assets/<用户与工作目录摘要>/<assetId>/manifest.json 是快照，数字 JSON 是按修订号独占发布的增量记录。临时文件写完后通过同目录硬链接提交，竞争失败重新计算版本号，快照用原子重命名刷新。中断后按序重放，孤立临时文件不参与读取。需要支持硬链接的本地磁盘。图片保存在 images/<versionId>.<格式>，读取时检查摘要。记录操作类别、请求规格、渠道规格和实测尺寸，不记录生图提示词或凭证。

文章每次排版写入 articles/<articleId>/，articleId 同时是文章版本号对应的 UUID。独立模板记录按文章版本查找，清单按作品聚合，图片固定到 assetId、versionId、sectionId 和从 1 开始的位置。无持久化接口的自定义内存宿主仅支持实例内历史。多租户须为各用户设置独立受保护的输出根，工作目录由宿主启动位置决定。创作版本与 npm 版本互不影响。

## 运行时审计与边界

基线为 1f7d216，工作区初始干净，产品 1.0.6。原有依赖图没有检测到跨层或循环，已具备独占日志、固定图片版本、四产物构建及发布恢复。整改继续沿用这些机制。发布脚本与创作版本独立，见[构建规范](build.md)。

| 原有风险                                           | 现在的处理                                                                                                                                                                                               |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DSH 初始化保存密钥，连接检查与生图可能使用不同账户 | 凭证服务按能力解析，独立凭证缺失时明确报错。MCP 读取进程环境，WorkBuddy 由 Connector 注入 Token。SDK 轮询期间凭证变化时停止并提示状态未知，不跨账户续查                                                  |
| 历史设置依赖完整字段，新增字段可能导致整体失效     | DSH schemaVersion 1 接受无版本和 0 的旧数据，逐字段校验、补缺、提示异常。遇到未来版本禁止直接覆盖，用户明确重置后再写入。未上线视频配置保留并限制交互                                                    |
| DSH 只取首图，MCP 顺序读完整文件且仅清理顶层路径   | tools/result 统一投影图片字段，递归清除存储细节，保留相对 localPath。最多前四项且总计 8 MiB，跳过失败项并追加 warning。DSH 保存附件，MCP 使用标准图片块和结构化结果                                      |
| 工具入口承担装配、描述和执行，模型参数散落         | tools 的 bootstrap、registry、schema、system 分工。contracts 定义能力契约，shared 集中提供静态模型注册表。core 解析意图并记录 requestedSize、providerSize、modelSize、outputSize。SDK 只映射受支持的请求 |
| 只允许替换成功插槽，缺图导致后续位置漂移           | 专家规划文章、提示词与独占标记。core 在生成前校验 replace，允许仅补 failedSlots 中的目标。按标记排序、区分 cover、校验文件、固定版本并另存 Markdown 和 HTML。文章合成不调用模型                          |
| 快照截断会中断历史读取                             | 有首条提交日志才从头重放，校验作品、版本顺序、父链和当前指针。损坏的日志不可跳过，恢复指针不删除分支                                                                                                     |

## 视频异步任务设计

最小实现见 [单段视频接入](video.md)：Seedance 2.0 单段任务，采用独占持久记录、原账户查询、限额校验 MP4、文件交付；以下为长期任务管理设计，不代表已实现续拍、取消或版本库。

任务记录包括 taskId、providerTaskId、type、status、progress、createdAt、updatedAt、resultAssetIds、errorCode、errorMessage。按用户和工作区隔离，另存输入素材版本、操作幂等键和可选的上游查询标识。只记录上游真实进度。错误使用安全枚举和脱敏消息，禁止保存令牌、请求头和签名链接。

1. 用户授权后原子占用幂等键并落盘 pending。提交前写 submitting，同一请求只允许一个进程提交。上游受理后持久化 providerTaskId 和 running，MCP 立即返回本地 taskId，无需等待成片。
2. 关闭宿主后仍可按 ID 查询。重启扫描提交中断点，有上游 ID 则续查，无 ID 则进入 unknown。网络超时、断线和提交结果不明时通过上游幂等键对账或人工核对，禁止重新扣费。查询可限频退避，等待超时不代表生成失败。
3. 渠道明确失败记 failed。只有支持取消且确认成功才记 cancelled，否则继续查询。完成后按上游结果 ID 幂等取件，校验、保存视频版本并关联 resultAssetIds 后记 succeeded。取件失败仅恢复取件。对白、环境声和参考音频仅属于视频。
4. 后续确认渠道协议后再增加 SDK VideoClient、core VideoService 与任务仓储、公共工具和创作提示词。候选名称为 video_generate、media_task_get、media_task_list、media_task_cancel。本轮不注册。既有 MediaTask 的 queued 可映射到等待状态，expired 需核对上游最终结果。

## 图片模型偏好

contracts/src/media/models.ts 定义 ImageModelDefinition、PreferencesProvider 和 ModelSelection。shared/src/constants/models.ts 维护唯一注册表。core/src/image/models.ts 按本次明确指定、已保存偏好、系统默认的顺序选择。名称按全半角、大小写和空格归一后精确匹配，歧义、失效或操作不兼容时停止。超宽幅先映射原生比例，再校验型号及档位。SDK 使用已解析的完整 ID，旧 SDK 直调仍支持原有配置入口。生成与编辑写入实际提交的型号和来源，本地操作不虚构模型。

DSH 复用原 JSON 全局设置槽，工具写入和页面保存共享写入保护。imageModelExplicit 区分明确选择系统同款和未设置，旧配置中的非默认型号继续生效。独立 MCP 与实际 Connector 使用系统用户主目录下的 .metaontic-media/preferences.json，格式为 schemaVersion 1 和 imageModel。该文件只管理一个字段，进程间同目录独占创建临时文件、刷新后原子重命名，最后一次提交生效。未知格式拒绝覆盖。各系统用户需使用独立主目录，同一主目录的不同凭证不隔离偏好。

## 图片任务异步交付

原 image_generate / image_edit 保持同步兼容，SDK 内共用 submit/query 渠道请求。新增 image_task_submit / image_task_get 按公共注册表同时暴露，优先用于专家和 Agent。提交返回本地 UUID，查询只读取同一上游任务，待成功后才获取 artifacts、校验文件、持久化素材版本和返回 images。SDK 两段独立请求的预算均为 40 秒，旧同步路径保持原 300 秒总预算。任务记录存储于 image-tasks/<taskId>/，不向模型暴露渠道句柄、账户摘要或存储绝对路径；查询检查提交账户指纹。完成记录供重连时复用，同一预览只允许提交一次高清阶段。预览可在授权后预分配 requestId（即 taskId），以原子独占意图记录和输入摘要防止同一请求再次提交，高清任务 ID 由预览 ID 确定。取件先校验原账户、原子缓存带摘要的上游产物，再以确定性素材/版本 ID 保存，最后原子提交结果；进程中止后可继续查询或使用缓存恢复同一素材，不抢取件锁。状态未知不得自动重复提交；旧版遗留锁无法证明素材状态，保守阻止自动恢复。预览阶段按 1K 渠道原生档出图，再免费本地生成最长边 768px 预览成品，高清阶段确认构图和费用后按 2K 走参考编辑，沿用同一模型和已批准预览。传输层对超大图片生成独立轻量预览而不改动原文件；未显示可按固定素材版本取回。

### 本地素材交付层

media_deliver 是公共工具：只接收作品类型、assetId 与明确 versionId。Core 从版本索引核验真实素材及摘要，使用原有文章排版和独立 HTML 渲染规则重新组装固定插槽。StorageProvider 可选 stageDelivery 接收已校验的字节，MCP 适配器负责准备默认根目录或可信启动器指定目录中的交付副本；文件名由代码生成，返回相对位置及大小。DSH 继续走既有附件转换。工具不选择宿主工作区、不暴露绝对存储路径、不产生模型费用。WorkBuddy 必须再通过真实宿主文件呈现能力交付，不能把准备状态当作 UI 已显示。

## 多专家、多连接器

当前自媒体助手和图片设计师共用图片创作规则及 MetaOntic AI 连接器；图片设计师单独维护视觉角色、品牌及宿主模板，不复制 SDK、Core 或工具，也不改变旧专家的 ID 与技能。

备课助手（`lesson-planner`）和英语老师（`metaontic-english`）在 WorkBuddy 声明教育市场连接器，在 DSH 可按需使用教育 MCP。公开课视频是备课输入，视频读取、转写、文稿制作和文件展示由实际宿主提供。共享教学规则在 `packages/prompts/teaching`，DSH 在构建时只将当前角色资料和规则写入对应预设入口，WorkBuddy 按需求加载四个技能。每个技能都携带备课原则，完整预设只包含一次。该专家不调用生成视频的工具，不引入转写服务或媒体凭证。

专家是公共角色、提示词、能力声明和宿主工作流，不是新的业务 Runtime。注册表统一声明稳定产品 ID、品牌、提示词、技能、所需工具和 Connector 依赖。DSH 由注册表生成独立预设入口、npm exports 与 Cordis 插入项；WorkBuddy 从同一注册表和专属模板渲染 Agent、Skill 与市场清单。工具 ID 对照公共契约检查，声明不是工具权限控制。

连接器是独立宿主交付资源，登记后按 ID 独立构建、校验和发版。目前只开放共享 stdio MCP 与同样的 API Key 表单协议；多个专家可以共享一个连接器，不需要复制公共业务或 npm MCP。独立 HTTP MCP 仍不接入，新增供应商、HTTP 或不同鉴权策略须单独验证。默认专家和连接器的公开 ID、产物路径与历史补丁保持兼容；新增产品独立归档。开发步骤见 [多产品扩展](products.md)。

## 可选教育 MCP

教育工具及分段记录在 packages/tools/src/education，独立 stdio 入口与外研浏览器适配器在 apps/mcp/src/education。与媒体服务分进程，不共享凭证或注册表。外研浏览器只在显式打开时启动，内存记录随会话销毁。playwright-core 仅用于教育入口，复用教师电脑的 Chrome，避免在普通媒体包中分发浏览器。[本地打包和配置](../apps/mcp/education.md)使用独立的 education 发布目标。

课件分页、风格选择和备课资料对应关系由公共教育工具维护。教育入口使用 PptxGenJS 输出可编辑课件、fflate 组装资料包，单独的离线 Chrome 画布绘制板书。市场连接器通过自己的 API Key 表单授权，复用 SDK 只读验密，不共享媒体会话。独立启动不自动使用媒体凭证。

## 本地创作工作室

公共业务由 packages/core/src/studio 管理，工具层注册五个严格输入契约。DSH 与 stdio MCP 分别提供存储范围、独占写入和交付目录。沿用现有本地作品索引的范围规则，DSH 按工作目录、MCP 按本地用户或显式旧工作区区分。创作账号是本地内容分类，切换不会更换服务账号或凭证，也不提供多租户权限隔离。不同宿主不自动同步。

档案和项目保存在数据根下的 studio 子目录，写入使用原子独占的修订快照，并发冲突要求重新读取。旧修订保留在本机，存储空间随保存次数增长。单次快照上限 2 MiB，最多 30 个档案、200 个项目。只记录文案和素材版本引用，不复制品牌原件或保存服务密钥。与作品一样按本地明文文件管理，不录入隐私或敏感数据。

导出复用既有图片校验、独立图文渲染及视频账户校验，使用仓库已有的 fflate 生成 ZIP。工具参数不接受目录、文件名或任意磁盘路径。拼装完毕才交给宿主安全写入。未完成的生成任务不能作为成片导出。
