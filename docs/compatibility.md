# 双端兼容性清单

自动化记录对应 Node 22 下的 `pnpm verify`。真实宿主列同时涵盖 DSH 桌面端与 WorkBuddy 客户端，均无本次版本的宿主验收记录。“开发中”表示仍待完成相应验证。

| 功能名称           | 公共业务实现情况 | DSH 适配情况   | WorkBuddy 适配情况 | 契约测试       | 双端集成测试   | 真实宿主验证 | 已知限制                                                   |
| ------------------ | ---------------- | -------------- | ------------------ | -------------- | -------------- | ------------ | ---------------------------------------------------------- |
| 凭证与连接检查     | 已实现           | 已实现         | 已实现             | 自动化验证通过 | 自动化验证通过 | 开发中       | 请求已拦截，未测试真实令牌。DSH 修改后重新加载插件         |
| 存储读写           | 已实现           | 已实现         | 已实现             | 自动化验证通过 | 开发中         | 开发中       | DSH 插件实例内存缓存，WorkBuddy 使用文件系统               |
| media_health_check | 已实现           | 自动化验证通过 | 自动化验证通过     | 自动化验证通过 | 自动化验证通过 | 开发中       | DSH 注册上下文模拟，MCP 为真实 stdio 子进程                |
| 公共创作规则       | 已实现           | 已实现         | 已实现             | 开发中         | 自动化验证通过 | 开发中       | 检查 AGENT.md、Skill 和 MCP instructions                   |
| 软文写作助手       | 已实现           | 原生预设       | 独立技能           | 模拟注册与释放 | 归档正文比对   | 待实测       | 未调用模型，无需媒体凭证                                   |
| 安装包             | 已实现           | 自动化验证通过 | 自动化验证通过     | 开发中         | 自动化验证通过 | 开发中       | 技能 ZIP 可选择上传，连接器 ZIP 需解压使用，未验证市场安装 |

DSH 中文标题、WorkBuddy 技能和连接器的中文展示名统一为“MetaOntic媒体创作助手”，英文名称及技术标识保持不变。

WorkBuddy 技能包的 SKILL.md 包含项目统一版本、中英文展示名和中英文描述。

WorkBuddy 连接器在 mcp.json 中声明 Node.js 20，供宿主选择启动环境。未预装 Node.js 的设备仍需客户端实测。此声明仅适用于连接器，不影响技能包和 DSH。

## DSH 设置页

DSH 使用独立设置页管理共用或分开的三类密钥、模型偏好、画面、合并、等待、本地工具、统计和界面选项。凭证由宿主 credentials 服务保存，其他偏好写入宿主 JSON 存储。公共健康检查仍读取主密钥；保存后重新加载插件生效。WorkBuddy 保持单凭证。模型选择和高级设置目前仅保存偏好，媒体生成、侧栏助手与统计上报均未接入。设备标识仅用于当前浏览器。版本检查通过宿主请求国内镜像，更新需人工确认。

## 验证依据

- scripts/release/skill.mjs 解压技能 ZIP 并独立调用脚本，检查两种配置状态。Skill 不依赖连接器。

- tests/contracts 检查配置、存储、工具生命周期。tests/compatibility 从两个工厂检查发现、参数、执行、凭证隔离、脱敏及插件注册。
- scripts/release/artifact.mjs 检查精确文件集、清单、资源、跨端内容、归档字节及隔离执行。tests/integration/mcp.mjs 从解压目录运行官方 Client 与 Server，验证初始化、发现、成功及非法参数。
- 公共包不持有平台凭证来源。配置、存储和日志由宿主组装。未配置也可健康检查，ready 仅表示本地配置就绪。

## 本机验收步骤

1. 使用 Node 22 和根清单指定的 pnpm，在根目录运行 `pnpm install --frozen-lockfile` 和 `pnpm verify`。用 `pnpm dev:dsh` 演练隔离调用，`pnpm dev:workbuddy` 生成本机配置并执行协议自测。
2. DSH 使用独立测试 profile。执行 `dsh plugin --profile media-test add "$PWD/releases/dsh/dsh-metaontic-media-$(node -p 'require("./package.json").version').tgz"`，以该 profile 启动 DSH，确认插件启用。已有桌面 profile 可在插件管理器加载验证后的本地 tgz 并重启。检查工具列表并调用 media_health_check，参数为 `{}`。核对 platform 为 dsh、版本与根清单一致，未配置时 configured 为 false，runtimeStatus 为 unconfigured。设置凭证后重新加载并复测。已有 HMR 版本冲突应单独排查，不放宽宿主策略。
3. WorkBuddy 自定义连接器使用 .preview/workbuddy/mcp.json 的绝对路径配置，见[调试说明](platforms/workbuddy-development.md)。连接后核对相同工具，platform 应为 workbuddy。无需请求模型即可用工具调试面板执行。无凭证与有凭证两种情况均检查日志和结果没有密钥。
