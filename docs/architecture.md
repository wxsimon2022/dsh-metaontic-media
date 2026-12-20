# MetaOntic Media 架构

项目名中的 dsh 仅用于标识。核心业务只接收显式注入的能力，不判断宿主名称。平台独立组装和交付，业务规则、API 通信、工具与提示词各维护一份。

## 目标依赖关系

箭头表示允许的直接内部依赖。两个应用各自可引用全部公共模块。图中为简洁起见合并显示两个应用。

```mermaid
flowchart TD
 A["apps/dsh 或 apps/workbuddy"] --> tools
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

| 模块           | 当前                    | 目标                    |
| -------------- | ----------------------- | ----------------------- |
| contracts      | 无                      | 无                      |
| shared         | contracts               | contracts               |
| sdk            | shared                  | contracts、shared       |
| prompts        | 无                      | 无                      |
| core           | contracts、shared       | contracts、shared       |
| tools          | core、contracts、shared | core、contracts、shared |
| dsh、workbuddy | 全部公共模块            | 全部公共模块            |

现有清单无循环、应用互引或公共包反向依赖。

## 依赖注入和复用

每个平台在自己的 src/bootstrap 组装依赖。contracts 定义能力接口，apps 将 sdk 客户端及平台配置、存储、日志适配器注入 core。需要提示词时，由 apps 读取 prompts 并注入符合协议的提供器。core 只处理业务规则与流程，不导入具体客户端和提示词资源。

tools 维护公共工具定义、校验和执行入口，调用 core。apps 只转换宿主协议、注册工具、拼装平台专属说明。公共内容只在 prompts 的 Markdown 中维护。

## 新增平台

先核实官方接口，在 apps 下独立创建宿主入口与适配器。复用公共工具和业务，补充平台测试、跨平台回归、独立构建与发布说明。只有确需共享的新能力才扩展 contracts。

## 双端边界

scripts/check.mjs 使用 TypeScript AST、清单白名单与本地导入图检查越界、宿主 API、平台分支及循环。core 通过 ConnectionClient 接收 SDK，旧健康服务通过 LegacyContext 接收提示词。应用加载同一份 common.md，构建时分别生成 AGENT.md 与 Skill。公共工具由 publicTools 统一注册。DSH 按 tools.register 注册，WorkBuddy 技能通过独立 CLI 调用公共工具，连接器通过官方 MCP SDK 的 stdio Server 提供发现和执行。见[双端验收](compatibility.md)。

## 平台交付边界

两个应用分别从源码和所需公共模块生成完整运行目录，再从各自目录生成独立安装包。公共模块由构建过程自动处理，运行时不得引用工作区源码。根目录 dist 与 releases 按平台隔离，现有模块内 dist 不代表完整平台交付物。详见[双端构建规范](build.md)。

## 当前运行时

两个 bootstrap 将平台配置、日志和存储映射为 RuntimeContext。公共工厂 createMediaApp 位于 tools，按实例创建 MediaRuntime 和 ToolRegistry，完成初始化后注册 media_health_check。运行时本身不导入工具、SDK 或提示词。旧版 HealthCheckService 保留兼容，新入口不调用它。

- created → initializing → ready 或 unconfigured。用户仅填写 API Key。地址由 shared 固定，SDK 禁止跟随重定向。未配置仍可检查健康状态。变更配置后创建新实例。
- 已初始化时重复调用无副作用，初始化期间并发调用及失败后重试返回 RUNTIME_NOT_READY。应用 dispose 清空注册表，释放注入资源，状态变为 disposed。此后获取上下文或执行工具返回 RUNTIME_DISPOSED。
- 配置原文限可信初始化代码使用。工具只接收布尔摘要，日志经过脱敏，错误只返回安全错误码和消息。平台版本只读取根工程清单。

## 发布单元

私有根工作区 metaontic-media-workspace 负责工程编排与统一版本。六个公共包保持私有。DSH 源目录保留防误发标志，构建后生成可独立分发的 dsh-metaontic-media 清单。WorkBuddy 清单保持 private，分别输出技能和连接器 ZIP。两端共享统一版本，分别生成独立安装包，详见[版本管理](version.md)。

## 软文写作助手

packages/prompts 统一组合 copywriter 下的七份规则。DSH 通过独立 Cordis 子入口注册原生预设，使用宿主 dsh-persona 的 prefix，卸载时注销。WorkBuddy 在构建时将同一正文写入独立 Skill。两端均由宿主模型生成文本，不进入媒体 Runtime，不读取凭证，也不注册工具。
