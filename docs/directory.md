# 目录说明

以下为维护目录，省略依赖缓存、生成产物及既有源码和工程配置文件。空目录使用 .gitkeep 保留。

```text
dsh-metaontic-media/
├── .gitignore
├── AGENTS.md
├── README.md
├── apps/
│   ├── dsh/
│   │   ├── assets/
│   │   ├── src/
│   │   │   ├── adapters/
│   │   │   ├── agents/
│   │   │   ├── bootstrap/
│   │   │   ├── config/
│   │   │   ├── locale/
│   │   │   ├── tools/
│   │   │   └── ui/
│   │   └── tests/
│   ├── mcp/
│   │   └── src/
│   ├── mcp-http/
│   │   ├── src/
│   │   │   └── metaontic_mcp/
│   │   │       ├── auth/
│   │   │       ├── context/
│   │   │       ├── sdk/
│   │   │       └── tools/
│   │   └── tests/
│   └── workbuddy/
│       ├── connectors/
│       │   ├── registry.json
│       │   ├── metaontic-ai/
│       │   └── metaontic-education/
│       ├── experts/<id>/skills/
│       └── src/adapters/
├── dist/
│   ├── dsh/
│   ├── mcp/
│   ├── education/
│   └── workbuddy/
│       ├── connectors/<id>/
│       ├── connector-candidate/<id>/
│       └── experts/<id>/
├── docs/
│   ├── architecture.md
│   ├── build.md
│   ├── development.md
│   ├── directory.md
│   ├── naming.md
│   ├── platforms/
│   │   ├── dsh.md
│   │   └── workbuddy.md
│   └── roadmap.md
├── packages/
│   ├── contracts/
│   │   └── src/
│   │       ├── config/
│   │       ├── logger/
│   │       ├── media/
│   │       ├── platform/
│   │       ├── storage/
│   │       └── tool/
│   ├── core/
│   │   ├── src/
│   │   │   ├── article/
│   │   │   ├── asset/
│   │   │   ├── image/
│   │   │   ├── runtime/
│   │   │   ├── task/
│   │   │   └── video/
│   │   └── tests/
│   ├── prompts/
│   │   ├── experts.json
│   │   ├── common/
│   │   ├── copywriter/
│   │   ├── image/
│   │   ├── src/
│   │   │   └── common.md
│   │   └── video/
│   ├── sdk/
│   │   ├── src/
│   │   │   ├── client/
│   │   │   ├── errors/
│   │   │   ├── image/
│   │   │   ├── model/
│   │   │   └── video/
│   │   └── tests/
│   ├── shared/
│   │   ├── src/
│   │   │   ├── constants/
│   │   │   ├── errors/
│   │   │   └── utils/
│   │   └── tests/
│   └── tools/
│       ├── src/
│       │   ├── article/
│       │   ├── asset/
│       │   ├── image/
│       │   ├── registry/
│       │   └── video/
│       └── tests/
├── releases/{version}/
│   ├── mcp/
│   ├── dsh/
│   ├── education/
│   ├── npm/
│   ├── workbuddy/connector/<id>/
│   ├── workbuddy/expert/<id>/
│   └── release-manifest.json
├── scripts/
│   ├── build/
│   ├── release/
│   └── version/
└── tests/
    ├── fixtures/
    └── integration/
```

## 职责与边界

下表中的约束由子目录继承。各模块 src 放本模块实现或协议，tests 放本模块单测，禁止混放跨模块流程和真实凭证。

| 目录                                                         | 允许内容                                                                                                    | 禁止内容                                                                           |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| apps、dsh、workbuddy                                         | 独立宿主实现                                                                                                | 公共业务或其他平台实现                                                             |
| apps/mcp-http                                                | 独立 Python Streamable HTTP MCP 服务、uv 依赖、请求级模型凭证、模型 SDK、健康检查、探活、连接测试与模型列表 | 代理现有 TypeScript MCP、图片/文章/视频生成、WorkBuddy/DSH 集成或进入 npm 发布流程 |
| 两端 src/bootstrap、adapters、config                         | 分别管理启动与生命周期、能力映射、配置与凭证读取                                                            | 业务编排、持久化明文密钥                                                           |
| 两端 src/tools、assets                                       | 宿主工具注册、静态资源                                                                                      | 公共工具执行、用户素材                                                             |
| dsh/src/agents、ui、locale                                   | Agent 注册、界面、本地化文本                                                                                | 公共创作规则                                                                       |
| workbuddy/connectors、experts                                | Connector 元数据与 Expert Agent、内部 Skill                                                                 | MCP 业务实现、独立 Skill 发布                                                      |
| packages                                                     | 跨平台公共模块                                                                                              | 宿主 API                                                                           |
| core/src/runtime                                             | 实例生命周期、环境检查和资源释放                                                                            | 直接依赖 tools、sdk、prompts 或宿主 API                                            |
| core/src/article、image、video                               | 文章、图片业务与未来视频编排                                                                                | HTTP、UI、环境变量、平台配置或宿主分支                                             |
| core/src/asset、task                                         | 素材管理、任务状态与流程                                                                                    | 宿主文件操作和网络请求                                                             |
| sdk/src/client、errors                                       | HTTP、鉴权、超时、重试和 API 错误转换                                                                       | 保存凭证、用户交互、提示词和创作流程                                               |
| sdk/src/image、video、model                                  | 各媒体与模型接口的上游类型和请求响应转换                                                                    | 业务规则                                                                           |
| tools/src/article、image、video、asset                       | 各领域工具名、描述、输入 Schema、输出、校验和调用 core 的入口                                               | DSH 或 MCP SDK、直接请求上游                                                       |
| tools/src/registry                                           | 公共工具注册表                                                                                              | 宿主注册                                                                           |
| prompts/common、copywriter、image、video                     | 公共角色、规范及分领域 Markdown 提示词与示例                                                                | 平台特有调用说明、密钥、业务逻辑                                                   |
| prompts/src                                                  | 保留既有提示词入口与资源                                                                                    | 新增平台逻辑或重复资源                                                             |
| contracts/src/platform、config、storage、logger、tool、media | 分别定义平台能力、配置、存储、日志、工具与媒体协议                                                          | 业务实现和单模块私有类型                                                           |
| shared/src/constants、errors、utils                          | 通用常量、基础异常、脱敏等通用函数                                                                          | 媒体业务或无法归类的代码                                                           |
| dist/mcp、dist/dsh、dist/workbuddy                           | MCP、DSH、Connector、Expert 独立运行产物                                                                    | 手写业务代码、安装包、另一端文件                                                   |
| releases/{version}                                           | 按产品归档及 release-manifest.json                                                                          | 源码、测试数据、用户凭证                                                           |
| scripts/version                                              | 统一版本预览、校验、同步和显式升级                                                                          | 平台独立升级、提交、打标签或发布                                                   |
| scripts/build、scripts/release                               | 分别存放各平台构建与资源处理脚本、发布打包脚本，遵循[构建规范](build.md)                                    | 运行时业务和发布密钥                                                               |
| tests/integration、fixtures                                  | 跨模块验证、公共脱敏数据                                                                                    | 真实用户数据、模块单测                                                             |
| docs、docs/platforms                                         | 架构与规范、各宿主接入说明                                                                                  | 实现代码和未经验证的支持声明                                                       |

## 新功能放在哪里

先判断是否只有具体宿主才需要。若是，放对应 apps。否则按责任拆分，业务决策进入 core，通信进入 sdk，工具协议的具体执行进入 tools，提示词正文进入 prompts。仅跨模块协议进入 contracts，只有与领域无关且可复用的基础能力进入 shared。

软文与图文排版规则位于 packages/prompts/copywriter，通用图像提示词和组图一致性规则位于 packages/prompts/image。apps/dsh/src/agents/preset.ts 复用注册逻辑，由专家注册表生成入口；apps/workbuddy/experts/copywriter 维护 Expert Agent 和三个内部 Skill。Skill 不单独发布。

文生图协议位于 packages/contracts/src/media/image.ts。packages/core/src/image 管理参数、比例、文件元数据与存储，packages/sdk/src/image 管理异步任务和取件，packages/tools/src/image 提供唯一公共工具。WorkBuddy Expert 通过 Connector 提供的 MCP 工具执行，不在 Skill 中重复实现 HTTP 或 API Key 读取。

apps/workbuddy/experts/copywriter 维护专家元数据、Agent 模板、头像源文件和使用说明。scripts/build/expert.mjs 负责组装，scripts/release/expert.mjs 与 validate-expert.mjs 负责打包和校验。

视频原生声音及参考音频归属 video 目录。文章使用独立的 article 契约与 copywriter 提示词。

`apps/mcp-http` 仅维护独立 Python HTTP MCP 基础能力，不承载现有媒体业务；除该目录外禁止新增 Python。
