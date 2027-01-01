# Monorepo 统一版本管理

根目录 package.json 的 version 是唯一版本来源。apps 和 packages 各一级模块的 package.json 仅保留同步副本，禁止分别维护。DSH 插件、MCP npm 包、WorkBuddy Expert 和本地 Connector 候选可以独立构建及打包，共用项目开发版本。正式 Connector 单独指定自身版本，与 npm MCP 依赖版本无相等要求。Skill 仅作为 Expert 内部资源。运行时从根清单导入版本，构建时将其内联。本地候选四个归档文件名与 `releases/{version}/release-manifest.json` 使用同一根版本。

## 进位规则

采用与 npm 三段式数字版本格式兼容的 X.Y.Z，进位含义由项目定义。X 为非负整数，使用 BigInt 计算，不设人为上限。Y 为 0 至 9，Z 为 0 至 99。禁止前导零、空白、预发布及构建后缀。实际 npm 发布仍受其工具版本范围限制。

每次 Z 加一。逢 100 清零并向 Y 进一，Y 逢 10 清零并向 X 进一。因此 1.0.99 变为 1.1.0，1.9.99 变为 2.0.0，9.9.99 变为 10.0.0。

## 根目录命令

| 命令                 | 行为                                        |
| -------------------- | ------------------------------------------- |
| `pnpm version:show`  | 只读显示根版本                              |
| `pnpm version:next`  | 只读预览下一版本                            |
| `pnpm version:check` | 校验根和全部模块，异常时以非零状态退出      |
| `pnpm version:sync`  | 用根版本修复合法但不同步的模块，不递增      |
| `pnpm version:bump`  | 本地 release:prepare 的兼容入口，需指定目标 |

三个 npm 包通过 `npm-vX.Y.Z` 标签共用同一根版本，操作见[发布手册](release.md)。本地分模块发版使用 `pnpm release:prepare --targets=...`，仅在明确准备正式版本时执行。该命令一次升级版本，并只构建、打包、验证本次目标模块；`--targets=all` 才处理四个归档。`pnpm release:prepare --targets=expert --dry-run` 只预览，不改版本；未指定 `--targets` 时拒绝执行；`--resume` 使用待恢复记录中的原目标版本和模块，不重复升级。

默认 patch。minor 清零 Z 并递增 Y，major 递增 X 并清零 Y、Z。指定版本必须合法且严格高于当前值。用 pnpm version:next minor 或 pnpm release:prepare --targets=all --version 2.0.0 --dry-run 预览。详见[发版与恢复](release.md)。

## 何时递增版本

**不发版不递增。** 开发、测试、清理、构建、打包和验证均沿用当前版本。仅要求打包时，不执行 `pnpm version:bump`。

获准联发三个 npm 包时，先用 `pnpm version:next` 预览下一版。若尚未升版，只更新根 `package.json` 的 version 一次，执行 `pnpm version:sync` 和 `pnpm version:check`，连同更新日志提交版本 PR。合入 master 后，获授权的发布者从该版本提交推送一个 `npm-vX.Y.Z` 标签。CI 校验三个包的版本，重跑沿用原标签、提交和版本。

本地分模块发版由 `pnpm release:prepare --targets=...` 负责一次升版。该命令与标签联发分开使用，禁止在标签联发前额外执行 `pnpm version:bump`。

禁止使用 `npm version patch`，禁止在构建、打包或发布脚本中隐式升级。版本递增不自动提交、打标签或发布。

## 补丁包（不递增基础版本）

不递增基础版本号时，在当前版本目录下发布补丁包：

- 根 `package.json` 和所有模块继续使用基础版本 `X.Y.Z`，不执行版本递增，不改 npm 版本、基础归档或历史发布清单。
- 补丁目录为 `releases/{version}/patchN/`，从 `patch1` 开始单调递增；已存在的 `patchN` 永不覆盖或复用。
- 补丁版本标签为 semver 预发布格式 `{version}-patchN`（例如 `1.0.9-patch1`），用于补丁包的 `plugin.json`、Skill frontmatter、ZIP 文件名和 `patch-manifest.json`，不作为 npm 或根版本。
- 每个补丁目录包含对应产物、`patch-manifest.json` 和 `checksums.sha256`；基础版本的 `release-manifest.json`、`manifest.json` 与历史归档保持不变。
- WorkBuddy Expert 补丁使用 `pnpm patch:workbuddy:expert` 生成下一个 `patchN`，使用 `pnpm verify:workbuddy:expert:patch` 校验全部补丁包。命令只做本地打包和验证，不发布 npm，也不提交市场审核。
- WorkBuddy 平台要求上传版本严格大于当前最新版本，`{version}-patchN` 属于低于基础版本的预发布标签，不能作为 WorkBuddy 正式上传版本；正式更新仍需递增基础版本（例如 `1.0.10`）。`-patchN` 仅保留为仓库内补丁归档规范。

## 写入安全

scripts/version/version-utils.mjs 统一处理计算、校验和写入。发现非法版本、缺失字段、文件异常时先排查原始清单，不用同步覆盖损坏数据。写入前为每个变化目标在同目录暂存内容及备份，复核原始内容，再逐个原子替换。捕获替换错误后逆序回滚，回滚失败保留备份并提示路径。多文件替换无法保证断电或进程被强制终止时整体原子性，此时先检查备份并执行只读校验。

版本升级与故障测试仅在临时工作区执行。

## Connector 独立版本

正式包执行 `pnpm release:connector --version 2.0.1`。这里的 2.0.1 是 Connector 自身版本示例，仍遵守上述进位规则；不修改工程或其他模块版本。MCP 依赖默认查询 npm 官方 latest 的实际精确版本，不追踪 next 标签。必要时使用 `--mcp-version X.Y.Z` 指定已发布版本，必须通过 integrity 和协议验收。两者分别记录在修订清单中。每次成功打包生成新的 rN，保留之前版本及修订。市场需要新版本时自行递增 Connector 自身版本，不因 MCP 发布自动改版本。
