# WorkBuddy 本地开发与凭证预览

## 官方支持范围

依据[开放平台 Connector 规范](https://open.workbuddy.cn/docs/connector)、[客户端连接器指南](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Connector)和[技能管理指南](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Skills-Market)核对。

| 问题         | 核对结果                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------- |
| 本地安装     | 客户端支持自定义 MCP，开放平台支持 stdio。未查到直接安装完整本地 Connector 目录的公开步骤。 |
| ZIP 导入     | 本地技能包可上传。未查到客户端直接导入整个 Connector ZIP 的说明。                           |
| 开发者模式   | 所查 Connector 文档未说明专用开发者模式。                                                   |
| 原生表单     | token 认证在用户连接时按 token-schema.json 生成表单。未找到独立本地预览入口。               |
| 注册本地 MCP | 在自定义连接器中配置 stdio 命令与参数。当前仓库没有可启动的 MCP Server。                    |
| 加载 Skill   | 使用技能页的上传技能功能。当前没有 SKILL.md。                                               |
| 修改后重载   | 未查到完整 Connector 的热加载协议。源码重建、浏览器刷新和客户端进程重启分别处理。           |

## 本地构建

使用 Node.js 22、pnpm 10.20.0。在根目录安装依赖后执行以下命令。

- `pnpm build:workbuddy` 构建 WorkBuddy 及其公共依赖。输出在 dist/workbuddy，包含运行时 index.js、私有 package.json、connector-meta.json、token-schema.json 与 icon.svg。版本从根清单生成。
- `pnpm dev:workbuddy` 首次构建并监听应用、公共包、构建脚本和预览模板。轮询间隔 600 毫秒，连续变更合并，构建中有修改会排队再执行。失败后修正文件即可重试。按 Ctrl+C 停止。
- `pnpm pack:workbuddy` 将当前构建目录按白名单归档到 releases/workbuddy。先构建再打包。使用 `pnpm verify:workbuddy` 核对归档、独立加载和健康检查。打包需 zip、unzip。

**当前 ZIP 仅供本地检查。** 官方 MCP 方案要求 mcp.json。因没有服务入口，不生成虚构配置，不能作为完整连接器安装或提交市场。开发预览 HTML 不在归档内。

## 配置表单模拟预览

执行 `pnpm preview:workbuddy`，用浏览器打开终端输出的 file 地址。无需 HTTP 服务或框架。命令每次直接读取 apps/workbuddy/token-schema.json，将转义后的定义写入 .preview/workbuddy/index.html。监听模式也会重新生成该文件，手动刷新浏览器查看变化。

预览支持标题、描述、字段说明、占位、password、text、必填和可选的 HTTPS docUrl、docLabel。当前未提供凭证获取文档地址，未填入虚构链接。只用虚构测试值。提交只做本地校验并清空输入，不验证凭证，不写存储，不调用 API。正式表单只允许一个无默认值的必填密码字段 METAONTIC_API_KEY。实验性 text 字段可单独预览，打包前须恢复单字段。

## MCP 调试与重新加载

1. 运行预览命令查看项目路径、配置和示例。现有 index.js 只导出 createWorkBuddyApp，不能填作 MCP Server。示例内的路径占位符不可执行。
2. 待服务实现后，在客户端进入「专家·技能·连接器 → 连接器 → 自定义连接器」，按客户端提供的配置方式设置 stdio，command 使用 Node 可执行文件，args 使用实际服务入口的绝对路径。示例采用官方 mcpServers 结构，不假设客户端配置文件位置。
3. 正式 token 连接器通过 env 映射 METAONTIC_API_KEY，变量占位符由正式凭证表单解析。自定义 MCP 是否支持同样的插值须按客户端版本确认。不要把真实密钥写入示例或仓库。stdout 仅传协议，日志走 stderr。
4. 代码重建不替换已运行的进程。服务实现后，按客户端可用操作断开并重新连接或重启客户端，检查工具发现和响应再判断是否成功。当前阶段只能验证本地运行时。

## Skill 安装

项目预留 apps/workbuddy/skills/。有真实技能后按官方结构准备 skills/技能名/SKILL.md 和所需资源。客户端进入「技能 → 添加技能 → 上传技能」，选择本地技能包，检查是否已启用。修改后重新打包上传并确认客户端使用新内容。不要上传整个连接器 ZIP 代替技能包。

## 常见问题

- 页面未更新时，核对终端输出的绝对路径，重新执行预览并刷新。JSON 无效时先修复源文件，旧页面可能仍存在。
- 输出目录没有 mcp.json 或工具列表为空时，检查是否有真实服务。当前版本没有，不代表令牌错误。
- 版本不一致时执行 `pnpm version:sync`。构建工具缺失时恢复依赖安装。预览命令本身只使用 Node.js 内置模块。
- 看到 Node.js 核验通过只说明本地文件能加载，不能据此认定 WorkBuddy 已连接。
