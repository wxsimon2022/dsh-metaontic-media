# 多专家与多连接器开发

当前注册 MCP、DSH、MetaOntic AI 连接器，以及 MetaOntic自媒体助手、MetaOntic图片设计师、MetaOntic备课助手和 MetaOntic 英语老师四个专家。此机制扩展产品数量，不扩展发布类型，不引入业务重复实现或 HTTP 服务依赖。

## 新增专家

两个媒体专家共用同一 MetaOntic AI npm MCP 和图片创作规则。自媒体助手引用市场连接器；图片设计师内置 .mcp.json，使用同一精确 npm 启动协议，不重复声明市场依赖。自媒体助手负责文章和图文，图片设计师专注视觉创意、图片生成和编辑，分别拥有独立品牌、头像、提示词及打包目标。

1. 在 `packages/prompts/experts.json` 增加唯一 kebab-case ID、市场 packageId、分类、品牌与提示词资源名、能力、公共工具名称、按意图分类的 toolGroups、连接器 ID 和技能声明。保持已有 ID 不变。
2. 在 prompts 中维护角色、品牌、领域提示词；从公共入口导出并加入专家提示词资源映射。使用已实现的公共工具，不把新工具假设为可用。
3. 在 `apps/workbuddy/experts/<id>/` 增加官方插件清单、`agents/<id>.md`、声明的 `skills/<skill>.md` 模板、README、`assets/expert.png`。模板沿用品牌占位符和技能正文占位符。技能列表、依赖 ID 与注册表必须一致。DSH 自动生成对应 npm 子入口与 Cordis 注册项；不额外实现业务。
4. 校验品牌、工具、技能、ZIP 内容、DSH 预设注册与双端体验。WorkBuddy 市场名称等元数据继续遵循既有审核约束。实际宿主支持须实测。

## 教育专家

`lesson-planner` 与 `metaontic-english` 使用 teaching 能力。注册表的 connectors 与 WorkBuddy 清单的 dependencies.connectors 均为 `["metaontic-education"]`，对应教育连接器的 source。平台在进入对话前处理连接，专家不内置 MCP，不用自然语言引导鉴权。教育连接器使用独立发版流程，不进入媒体连接器构建目标。课堂采样与截图仍需分别取得教师同意。

## 新增连接器

在 `apps/workbuddy/connectors/registry.json` 登记 ID，在同名目录维护四个原始资源文件。MCP Server 名称必须等于注册 ID。当前仅允许已验证的 stdio/npx MetaOntic Media MCP、Node 22、单一无默认值的 API Key 表单、精确版本锁定协议。不同供应商、HTTP、其他鉴权或工具访问控制不在本阶段，须增加明确适配与验收。

每个媒体专家依赖一个 MCP 服务定义。注册表中的可选 `workbuddyMcpVersion` 表示专家内置 MCP，必须是精确版本（独立于专家版本）；构建从对应 Connector 生成启动配置及 x-workbuddy Token 表单，禁止同时声明市场连接器。默认产品仍使用原先的外部依赖。正式提审前须确认锁定版本在 npm 可下载、所需工具可发现、真实宿主支持内置 stdio 和安全 env 注入。能力声明不是安全授权或工具过滤，权限仍由宿主和服务端执行。

## 构建与打包

```bash
pnpm build:expert --id=copywriter
pnpm pack:expert --id=copywriter
pnpm verify:expert --id=copywriter
pnpm build:connector --id=metaontic-ai
pnpm pack:connector --id=metaontic-ai
pnpm verify:connector --id=metaontic-ai
pnpm release:prepare --targets=expert:copywriter --dry-run
pnpm release:prepare --targets=expert:image-designer --dry-run
pnpm release:connector --id metaontic-ai --version 1.0.14 --dry-run
```

新产品注册后，将命令中的 ID 替换为对应 ID。Connector 本地 pack 只产生候选，不能提交市场；正式命令需明确授权，读取官方 npm 精确版本并验证下载摘要及 MCP 协议。未注册 ID、重复 ID、未知工具或依赖立即失败。原有无参数单项命令默认操作已有产品，`--targets=all` 才处理所有注册项。组合目标复用共享编译。正式发布恢复使用任务记录的产品集合。

默认产品保留既有 `dist/workbuddy/expert`、`dist/workbuddy/connector` 和归档路径，新增产品使用 `dist/workbuddy/experts/<id>`、`dist/workbuddy/connectors/<id>` 以及 `releases/{version}/workbuddy/expert/<id>/`、`releases/{version}/workbuddy/connector/<id>/`。候选 Connector 单独位于 `dist/workbuddy/connector-candidate/<id>/`。历史修订和自媒体 Expert 的 patchN 命令保留原有兼容逻辑；其他专家使用按 ID 的正常归档命令。

## 验收

完整 `pnpm verify` 保留全部原有源码、双端契约、构建和集成检查；临时多产品测试验证不同 ID 的 ZIP、目录、依赖和清单隔离，不代表真实宿主安装或新的市场产品已审核。

### 按意图声明工具

每个专家的 toolGroups 描述独立操作所需的公共工具，text-only 为空；同一工具可以属于多个组。requiredTools 必须等于所有组的去重并集，作为完整产品的本地/锁定 MCP 契约验收清单。运行时只发现当前操作实际需要的工具，不要求整组或所有工具同时可用。纯文字创作不连接媒体服务，缺少无关工具不阻塞可独立完成的部分。图片设计师不声明 article 或 video 工具；自媒体助手覆盖图文组装、历史、图片与视频工具。此声明不改变 MCP 暴露内容，也不是访问控制。
