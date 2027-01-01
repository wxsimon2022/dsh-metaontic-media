# 开发规范

## 技术与设计

现有 TypeScript 应用使用 TypeScript strict、ESM 和 pnpm workspace。异步操作统一使用 async/await，优先显式类型。禁止无理由使用 any 或 @ts-ignore。引入大型依赖前评估成本、兼容性和替代方案。

仓库采用 TypeScript + Python 混合架构。`apps/mcp-http` 是独立 Python Streamable HTTP MCP 服务，使用 Python 3.12-3.13、官方 FastMCP 和独立 `uv` 依赖管理，不纳入 pnpm workspace。除 `apps/mcp-http` 外禁止新增 Python；该服务提供 Python 原生模型 SDK、请求级模型凭证、探活、连接测试和模型列表查询，独立市场模式支持图片任务，不实现文章或视频生成，不代理现有 TypeScript MCP 的工具，仅对接独立 WorkBuddy 远程连接器，不接入现有专家或 DSH。

遵循单一职责和依赖倒置。优先组合和显式注入，谨慎继承。保持高内聚低耦合，避免过度封装、无实际用途的接口和基类。禁止用全局可变状态保存用户配置。新增平台须回归已有平台。

## 文件和模块

按[目录说明](directory.md)划分领域，一个文件只承担一个明确职责，及时拆分职责混杂的大文件。禁止随意新增顶层目录或使用 utils2、common-new、temp。类型跟随所属业务，真正跨模块共享的类型才进入 contracts。

严格遵循[目标依赖表](architecture.md#当前依赖关系)。内部依赖使用 `workspace:*` 和公开入口。禁止循环、跨包源码引用、应用互引、公共包依赖应用或宿主 API。同一业务只实现一次。

## Python HTTP MCP

`apps/mcp-http` 维护独立的 Python HTTP MCP 能力，当前提供 `system_ping`、`media_connection_test` 和 `media_model_list`，并实现基于 `httpx.AsyncClient` 的 Python 原生 MetaOntic AI SDK 与请求级模型凭证上下文。它使用官方 Python MCP SDK（FastMCP）和 Streamable HTTP，不实现旧版 SSE Transport，独立市场模式支持图片任务，不实现文章或视频生成，不引入数据库、Redis、消息队列或跨语言进程通信。

- 依赖由 `apps/mcp-http/uv.lock` 锁定；变更依赖执行 `uv lock`，并以 `uv sync --locked` 安装。
- 配置、Bearer Token 鉴权、请求级模型凭证、模型 SDK、`/healthz`、`/readyz`、日志、异常处理和工具实现均位于该目录，不引用现有 TypeScript 源码。
- 模型服务地址仅由服务端 `MCP_MODEL_BASE_URL` 配置，默认 `https://ai.bileego.com/v1`；市场模式以 Authorization Bearer 校验用户密钥，默认模式的模型 API Key 按请求通过 `X-MetaOntic-API-Key` 提供，禁止全局共享或写入日志、异常和明文文件。
- 测试须覆盖 SDK 生命周期、请求头、错误分类、有限重试、脱敏、并发凭证隔离、配置约束、鉴权拒绝、健康检查、异常响应、工具契约兼容，以及使用官方 MCP Python 客户端对真实 uvicorn 子进程完成 initialize、tools/list、tools/call。
- 检查命令为 `uv run --locked pytest -v`、`uv run --locked ruff check .` 和 `uv run --locked ruff format --check .`。
- 该目录不进入 `pnpm build`、`pnpm pack:all` 或四类正式发布产物，不递增根版本，不参与 npm 发布与镜像同步。

## 安全

API Key 由平台配置适配器提供，SDK 不保存凭证。禁止硬编码、提交用户配置或打包凭证。提示词、工具参数和日志不得暴露密钥。未经授权不得调用计费模型。非幂等请求禁止无条件自动重试。

## 异常和日志

统一错误类型和错误码，区分平台、业务与 API 异常。保留必要的脱敏上下文，对用户给出简明可理解的处理建议。禁止吞掉异常和空 catch。

统一通过 Logger 记录 debug、info、warn、error，写入前脱敏。核心业务禁用 console。MCP stdio 模式下 stdout 仅传协议消息，普通日志走 stderr 或独立日志通道。

## 测试

公共业务新增单元测试，适配器按宿主独立测试，跨模块调用补集成测试。覆盖成功、异常、配置隔离和脱敏。默认禁止真实付费请求。模拟测试与真实环境测试分别报告，禁止删除断言或降低检查标准。变更后检查类型、依赖边界和受影响平台的独立构建。

Python HTTP MCP 的 pytest 与 Ruff 结果和 TypeScript 的 `pnpm verify` 结果分别报告；本地真实 HTTP 协议测试不等同于 DSH、WorkBuddy 或公网部署验收。

## 构建与交付

按[双端构建规范](build.md)划分脚本和输出目录。实现后须验证单端操作不改变另一端文件、产物可从源码重建、安装包无测试内容或敏感配置。只提交四个输出目录的 .gitkeep，不提交生成内容。

`apps/mcp-http` 支持独立安装、启动、测试和构建，但不纳入现有 npm 发布流程，也不改变现有四类正式发布产物。

## 版本与打包

遵守[版本规范](version.md)。不发版不递增版本号，日常打包沿用当前版本，每次正式发版仅递增一次。采用 npm 兼容的三段式数字格式和自定义固定进位，禁止在源码、测试期望或打包脚本中重复维护版本。只从根 package.json 读取版本，模块清单通过脚本同步。升级测试只写临时清单。变更打包逻辑须分别核对归档文件、清单、独立加载和 SHA-512，区分 Node.js 与真实宿主结果。

## 双端验收

每项公共变更同步维护[兼容性清单](compatibility.md)。工具仅加入 packages/tools 的 publicTools，使用严格 Zod 对象校验并从同一对象生成 JSON Schema。两端自动发现，协议专属能力单独标明宿主和原因，禁止按平台过滤公共清单。新增参数要补有效输入、缺失必填、非法输入、错误码和输出断言。公共配置只接收 apiKey，地址由 shared 固定为 https://ai.bileego.com/v1。

执行 `pnpm install --frozen-lockfile` 后运行 `pnpm verify`。类型、ESLint、AST 边界、单测、契约、适配器兼容、单端构建打包、归档隔离、MCP 子进程、集成和格式检查任一失败均阻止验收。双端兼容性 CI 不发布或改版本。独立的 npm 标签工作流按根版本发布三个包。新增或变更公共接口、提示词和 SDK 都必须通过完整验证。

## 扩展媒体领域

- 当前维护 P0 图文功能及 P1 最小单段视频能力。视频按需增加 contracts 类型、Core 服务、SDK 客户端、公共工具和提示词。沿用公共鉴权和适配器，工具输入只暴露已验证的能力。按媒体类型分别配置输入输出类型、比例、分辨率、参考预算与异步支持。
- 视频计划由 VideoGenerateTool 根据有效输入选择文生或参考生成，VideoService 校验用途与组合，VideoClient 映射渠道协议，VideoQueryTool 读取任务。firstFrame、lastFrame、images、videos、audioReferences 复用 MediaReference，校验素材类型、权限和顺序。duration、generateAudio 仅属视频，hasAudio 表示视频真实声音轨道状态。480p、720p、1080p 是候选档位，需核实渠道时长范围、首尾帧、视频及音频参考和原生音频能力。
- 当前注册 video_task_submit、video_task_get、video_deliver；取消、续拍、拼接、多参考仍为后续范围。实现并验证后才注册，同步补充领域提示词、协议快照、双端注册和归档测试。禁止把未来字段加到图片 Schema。

## 工具与渠道变更验收

- 在 contracts 定义数据，在 core 通过接口注入客户端，在 tools 定义唯一 Zod 输入和公开描述。加入 registry/public-tools 后用 describeTools 检查转换，比较 [十二项契约基线](mcp/tool-contract.json) 中的名称、说明、必填项、默认值、返回字段及错误码。严禁直接刷新快照掩盖不兼容。DSH 与 MCP 只处理传输和展示。
- 模型以 shared/src/constants/models.ts 为准。区分适配器限制、渠道证据和账户实测。新增型号先核实接口，再补参数映射、拒绝不支持参数、Mock 报文和输出文件回读测试。基础地址由 shared 提供。连接测试和请求走同一个凭证选择器，不得在初始化时保存明文。
- 设置迁移按 schemaVersion 逐字段校验，存储单元版本单独管理。新增字段须补缺省值、旧数据、非法值、未来版本保护测试。产品发布版本、设置版本、工具契约版本、图片版本和文章版本分别演进。
- Node 22 与 pnpm 10.20.0 下执行 pnpm verify 及 pnpm test:release。已有同版本正式归档时使用隔离副本。检查本地 tgz 的 stdio 握手、工具发现与调用，核对两个 ZIP 的绑定、四个内置技能和 latest 启动参数。标签联发和本地发布的范围见[发布手册](release.md)。

多 Expert / Connector 的注册、独立打包及产品 ID 选择详见 [多产品扩展](products.md)。旧命令和历史产物路径保持兼容；新增产品使用独立目录。

### 专家场景回归

新增专家或修改提示词时，更新 [专家专项评测](../tests/experts/README.md) 的用户场景、对应技能规则、可用工具/授权、关联字段与可核实观察标准；同时补充独立模拟记录和负例。运行 `pnpm test:experts`，并执行完整 `pnpm verify`。不得把手写模拟轨迹或提示词文本检查视为真实宿主执行或审核结果。
