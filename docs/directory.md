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
│   └── workbuddy/
│       ├── assets/
│       ├── skill/
│       ├── connector/
│       ├── src/
│       │   ├── adapters/
│       │   ├── bootstrap/
│       │   ├── config/
│       │   ├── mcp/
│       │   └── tools/
│       └── tests/
├── dist/
│   ├── dsh/
│   └── workbuddy/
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
│   │   │   ├── asset/
│   │   │   ├── audio/
│   │   │   ├── image/
│   │   │   ├── runtime/
│   │   │   ├── task/
│   │   │   └── video/
│   │   └── tests/
│   ├── prompts/
│   │   ├── audio/
│   │   ├── common/
│   │   ├── image/
│   │   ├── src/
│   │   │   └── common.md
│   │   └── video/
│   ├── sdk/
│   │   ├── src/
│   │   │   ├── audio/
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
│       │   ├── asset/
│       │   ├── audio/
│       │   ├── image/
│       │   ├── registry/
│       │   └── video/
│       └── tests/
├── releases/
│   ├── dsh/
│   └── workbuddy/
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

| 目录                                                         | 允许内容                                                                 | 禁止内容                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------ | --------------------------------------- |
| apps、dsh、workbuddy                                         | 独立宿主实现                                                             | 公共业务或其他平台实现                  |
| 两端 src/bootstrap、adapters、config                         | 分别管理启动与生命周期、能力映射、配置与凭证读取                         | 业务编排、持久化明文密钥                |
| 两端 src/tools、assets                                       | 宿主工具注册、静态资源                                                   | 公共工具执行、用户素材                  |
| dsh/src/agents、ui、locale                                   | Agent 注册、界面、本地化文本                                             | 公共创作规则                            |
| workbuddy/src/mcp、src/cli、skill、connector                 | 连接器协议入口与消息转换、Skill 定义                                     | 公共提示词副本、模型调用                |
| packages                                                     | 跨平台公共模块                                                           | 宿主 API                                |
| core/src/runtime                                             | 实例生命周期、环境检查和资源释放                                         | 直接依赖 tools、sdk、prompts 或宿主 API |
| core/src/image、video、audio                                 | 图片生成编辑、视频和音频生成的规则与编排                                 | HTTP、UI、环境变量、平台配置或宿主分支  |
| core/src/asset、task                                         | 素材管理、任务状态与流程                                                 | 宿主文件操作和网络请求                  |
| sdk/src/client、errors                                       | HTTP、鉴权、超时、重试和 API 错误转换                                    | 保存凭证、用户交互、提示词和创作流程    |
| sdk/src/image、video、audio、model                           | 各媒体与模型接口的上游类型和请求响应转换                                 | 业务规则                                |
| tools/src/image、video、audio、asset                         | 各领域工具名、描述、输入 Schema、输出、校验和调用 core 的入口            | DSH 或 MCP SDK、直接请求上游            |
| tools/src/registry                                           | 公共工具注册表                                                           | 宿主注册                                |
| prompts/common、image、video、audio                          | 公共角色、规范及分领域 Markdown 提示词与示例                             | 平台特有调用说明、密钥、业务逻辑        |
| prompts/src                                                  | 保留既有提示词入口与资源                                                 | 新增平台逻辑或重复资源                  |
| contracts/src/platform、config、storage、logger、tool、media | 分别定义平台能力、配置、存储、日志、工具与媒体协议                       | 业务实现和单模块私有类型                |
| shared/src/constants、errors、utils                          | 通用常量、基础异常、脱敏等通用函数                                       | 媒体业务或无法归类的代码                |
| dist/dsh、dist/workbuddy                                     | 分别存放 DSH 插件、WorkBuddy 技能与连接器的独立运行产物                  | 手写业务代码、安装包、另一端文件        |
| releases/dsh、releases/workbuddy                             | 分别存放 DSH、WorkBuddy 的最终安装包                                     | 源码、测试数据、另一端安装包            |
| scripts/version                                              | 统一版本预览、校验、同步和显式升级                                       | 平台独立升级、提交、打标签或发布        |
| scripts/build、scripts/release                               | 分别存放各平台构建与资源处理脚本、发布打包脚本，遵循[构建规范](build.md) | 运行时业务和发布密钥                    |
| tests/integration、fixtures                                  | 跨模块验证、公共脱敏数据                                                 | 真实用户数据、模块单测                  |
| docs、docs/platforms                                         | 架构与规范、各宿主接入说明                                               | 实现代码和未经验证的支持声明            |

## 新功能放在哪里

先判断是否只有具体宿主才需要。若是，放对应 apps。否则按责任拆分，业务决策进入 core，通信进入 sdk，工具协议的具体执行进入 tools，提示词正文进入 prompts。仅跨模块协议进入 contracts，只有与领域无关且可复用的基础能力进入 shared。

软文与图文排版规则位于 packages/prompts/copywriter，通用图像提示词和组图一致性规则位于 packages/prompts/image。apps/dsh/src/agents/copywriter.ts 仅注册预设，apps/workbuddy/skill/SKILL.md 维护合并技能的上传元数据、健康检查和正文插槽。

文生图协议位于 packages/contracts/src/media/image.ts。packages/core/src/image 管理参数、比例、文件元数据与存储，packages/sdk/src/image 管理异步任务和取件，packages/tools/src/image 提供唯一公共工具。WorkBuddy 与 SkillHub 共用 apps/workbuddy/src/cli/image-generate.ts 和 apps/workbuddy/skills/image-cli.md。

apps/workbuddy/experts/copywriter 维护专家元数据、Agent 模板、头像源文件和使用说明。scripts/build/expert.mjs 负责组装，scripts/release/expert.mjs 与 validate-expert.mjs 负责打包和校验。
