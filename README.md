# MetaOntic Media

**MetaOntic 媒体创作助手**（项目名 `dsh-metaontic-media`）是面向普通用户的跨平台 AI 多媒体创作工具。首批规划支持 DSH 和腾讯 WorkBuddy，后续可增加其他 Agent 宿主。

项目采用 TypeScript / JavaScript、ESM 和 pnpm workspace。公共业务在本地运行，第三方 API 通信由 SDK 统一管理，无需独立业务后端。平台分别组装依赖、构建和发布。

## 工程结构

- `apps/` — DSH 和 WorkBuddy 入口及宿主适配。
- `packages/` — 核心业务、API 客户端、公共工具、提示词、协议和基础工具。
- `scripts/` — 构建、资源处理和发布。
- `dist/<平台>/` — 各平台完整运行产物。
- `releases/<平台>/` — 各平台最终安装包。
- `tests/` — 集成测试和公共测试数据。
- `docs/` — 架构、规范和接入规划。

## 当前状态

已支持两个本地健康检查入口的独立构建与清理，真实平台接入均待验证。共享运行时和工具注册表已接入两端，唯一内置工具为 media_health_check。使用 `pnpm dev:workbuddy` 监听重建，`pnpm preview:workbuddy` 生成[离线模拟表单](docs/platforms/workbuddy-development.md)。现有锁文件不完整，标准构建待验收。当前依赖与目标的差异见[待重构事项](docs/architecture.md#待重构事项)。

## 文档索引

[开发约束](AGENTS.md) · [架构](docs/architecture.md) · [目录](docs/directory.md) · [开发规范](docs/development.md) · [命名](docs/naming.md) · [DSH](docs/platforms/dsh.md) · [WorkBuddy](docs/platforms/workbuddy.md) · [双端构建与打包规范](docs/build.md) · [路线图](docs/roadmap.md)

## 版本与交付

仓库 dsh-metaontic-media 的根工作区为私有的 metaontic-media-workspace。使用 Node.js 22（.nvmrc）和 pnpm 10.20.0。根 package.json 的 version 统一决定两端运行时与发布版本，两端仍独立交付。用 `pnpm version:show` 查看、`pnpm version:next` 预览、`pnpm version:check` 检查。用 `pnpm version:sync` 同步，只有明确升级时才运行 `pnpm version:bump`。详见[固定进位与写入安全](docs/version.md)。

- DSH 本地流程为 `pnpm build:dsh` → `pnpm pack:dsh` → `pnpm verify:dsh`，生成独立 npm tgz。
- WorkBuddy 本地流程为 `pnpm build:workbuddy` → `pnpm pack:workbuddy` → `pnpm verify:workbuddy`，生成开发 ZIP，缺少 MCP Server，暂不可安装。

上述验证在 Node.js 隔离目录执行。两个平台的真实注册和安装仍待验证。
