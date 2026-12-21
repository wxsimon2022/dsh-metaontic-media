# 双端构建、打包与清理规范

构建与清理命令已接入本地测试入口。已接入 DSH 插件入口和 WorkBuddy stdio，客户端待实测，已支持双端本地打包与 Node.js 验证。打包只生成本地安装包，发布到外部渠道需要另行授权。

## 命令与作用范围

| 命令                   | 目标行为                                                       |
| ---------------------- | -------------------------------------------------------------- |
| `pnpm build`           | 分别构建两端，生成各自的测试入口 index.js                      |
| `pnpm build:dsh`       | 仅构建 DSH 测试入口至 `dist/dsh/`                              |
| `pnpm build:workbuddy` | 仅构建 WorkBuddy 测试入口至 `dist/workbuddy/`                  |
| `pnpm pack:dsh`        | 从 DSH 运行产物打包至 `releases/dsh/`                          |
| `pnpm pack:workbuddy`  | 从 WorkBuddy 运行产物打包至 `releases/workbuddy/`              |
| `pnpm pack:all`        | 分别执行两端打包，生成 DSH 插件和WorkBuddy 技能包与专家包      |
| `pnpm clean`           | 清理两端的运行产物和安装包                                     |
| `pnpm clean:dsh`       | 只清理 `dist/dsh/` 和 `releases/dsh/` 中的生成内容             |
| `pnpm clean:workbuddy` | 只清理 `dist/workbuddy/` 和 `releases/workbuddy/` 中的生成内容 |

## 隔离与可重建性

- 各平台均可单独构建、打包和清理。单端操作不得依赖、写入或清理另一端的运行目录和发布目录。清理保留四个目录及其 .gitkeep。
- 各平台构建脚本归入 `scripts/build/`，按依赖关系自动处理公共模块和资源。完整运行产物必须能从源码重新生成，脱离 workspace 源码路径运行。禁止手工维护 dist 内的业务代码。
- 各平台打包脚本归入 `scripts/release/`，只收录目标平台运行所需文件。排除另一端专属代码、测试代码、测试数据、API Key、用户隐私配置和 .gitkeep。生成内容不提交 Git。
- 后续验收时，分别从干净环境构建、打包并在工作区外检查运行产物。记录另一端文件清单与校验值，执行单端构建、打包、清理后确认另一端未变化。检查解包内容并从源码重建。

## 安装包命名

根目录 package.json 的 version 是唯一来源。按[统一版本规则](version.md)，构建和打包只读版本。全量构建、两个单端构建和两条打包命令都先执行 `pnpm version:check`。合法版本不一致时停止，提示「请执行 pnpm version:sync 同步项目版本。」同步后重新构建再打包。

| 平台               | 规划路径                                                                |
| ------------------ | ----------------------------------------------------------------------- |
| DSH                | `releases/dsh/dsh-metaontic-media-{version}.tgz`                        |
| WorkBuddy 连接器   | `releases/workbuddy/connectors/metaontic-media-connector-{version}.zip` |
| WorkBuddy 专家上传 | `releases/workbuddy/experts/metaontic-media-{version}.zip`              |
| WorkBuddy 技能上传 | `releases/workbuddy/metaontic-media-skill-{version}.zip`                |

DSH 使用 npm tgz。WorkBuddy ZIP 的宿主安装格式待官方确认。生成安装包不代表已发布或已通过宿主安装验证。

## 当前构建流程

在根目录使用 Node.js 22 和 pnpm 10.20.0，先执行 `pnpm install`。每次构建或打包前都必须先在当前终端运行 `nvm use 22`，再确认 `node -v` 为 22.x、`pnpm -v` 为 10.20.0；版本不符时停止操作，不得带着引擎警告继续生成产物。非交互终端应先加载 nvm（例如 `. "$HOME/.nvm/nvm.sh"`），再运行 `nvm use 22`。pnpm 按工作区依赖顺序执行各模块的构建脚本。单端构建只选择目标应用及其依赖。模块优先使用本地 tsup 配置，缺少 tsup 时明确提示并尝试本地 esbuild 与 tsc，仍需可解析的项目依赖。不要全局安装工具。

应用在各自工作区生成单文件，再复制至根目录对应平台。导入时无输出。`pnpm watch:workbuddy` 监听重建，[预览说明](platforms/workbuddy-development.md)。全量构建后运行 `pnpm test:integration` 验证隔离执行。单端清理还移除本端 apps 内的中间产物，全量清理另移除公共包中间产物。

## 本地打包与核验

每次打包前清理目标目录中同一产品的历史生成包，再写入当前统一版本的唯一包。DSH 仅清理 `releases/dsh/` 根目录下匹配 `dsh-metaontic-media-*.tgz` 的生成包，保留 `releases/dsh/published/` 下已发布存档。WorkBuddy Expert 仅清理 `releases/workbuddy/experts/` 下 `metaontic-media-*.zip`，Connector 仅清理 `releases/workbuddy/connectors/` 下 `metaontic-media-connector-*.zip`，独立技能仅清理 `releases/workbuddy/` 下 `metaontic-media-skill-*.zip`，SkillHub 仅清理 `releases/skillhub/` 下 `metaontic-media-*.zip`。不得清理其他产品、其他平台或已发布存档。

构建从平台清单生成 dist 下的 package.json，入口为 index.js。公共包和普通运行时依赖随引用内联，Markdown 和 SVG 按文本处理，JSON 按数据处理。DSH 另含客户端设置组件和 Cordis patch。WorkBuddy 另含元信息、凭证表单和图标，不含模拟网页。连接器含 mcp.mjs、mcp.json，验证时启动官方 MCP Client。技能包独立使用 SKILL.md、scripts/index.mjs、references 和 assets，解压后直接验证脚本。

- `pnpm pack:dsh` 在 dist/dsh 内先执行 npm pack --dry-run，再执行 npm pack。运行 `pnpm verify:dsh` 比对归档和构建目录，在临时目录离线安装 tgz，按包名导入，检查健康状态和释放行为。
- `pnpm pack:workbuddy` 生成合并技能 ZIP 和专家 ZIP，`pnpm verify:workbuddy` 检查清单、解压和入口。WorkBuddy 永不发布 npm。打包环境需具备 npm、tar、zip 和 unzip。
- `pnpm publish:dsh` 为真实发布入口，仅限明确授权后使用。先完成真实宿主接入、版本与许可复核，记录 Git 提交及成品 SHA-512。命令重新核验临时副本，要求 MEDIA_APPROVED_SHA512 与本次核准的完整十六进制摘要一致，只发布同一已验证 tgz。禁止从根工程或 apps 直接发布。
- 正式发布后区分 npm 接受、官方公开、镜像就绪及宿主验收。按 DSH 技能核验官方成品，再触发国内镜像同步，记录任务 ID，核对完整清单的版本、时间、完整性及适用的 latest 标签，并复核镜像 tgz 的 SHA-512。结果不明时先回读，不重复发布。

## 图文创作专家

依次运行 `pnpm build:workbuddy:expert`、`pnpm pack:workbuddy:expert`、`pnpm verify:workbuddy:expert`。从 dist/workbuddy/experts/copywriter 生成专家 ZIP。单独构建专家时在其内部独立组装技能，不清理独立技能或连接器。打包和验证会从源码重建参考文件，逐项核对归档。默认 WorkBuddy 命令也包含专家。只生成本地包，不提交审核。

## 合并技能

DSH 保留 copywriter 预设标识。WorkBuddy 通过 `pnpm build:workbuddy`、`pnpm pack:workbuddy` 和 `pnpm verify:workbuddy` 交付一个媒体创作助手，原 copywriter 命令作为兼容别名。随后使用 `pnpm pack:skillhub` 生成 releases/skillhub/metaontic-media-{version}.zip，仅转换渠道元数据。正文和脚本一致，纯写作无需 Node.js。

## WorkBuddy 分目标操作

| 目标   | 构建                             | 打包                            | 验证                              |
| ------ | -------------------------------- | ------------------------------- | --------------------------------- |
| 技能   | `pnpm build:workbuddy:skill`     | `pnpm pack:workbuddy:skill`     | `pnpm verify:workbuddy:skill`     |
| 连接器 | `pnpm build:workbuddy:connector` | `pnpm pack:workbuddy:connector` | `pnpm verify:workbuddy:connector` |

技能模板在 apps/workbuddy/skill，构建时插入公共创作规则。连接器清单在 apps/workbuddy/connector。连接器由显式专项命令或全量验证构建到 `.preview/workbuddy/dist/connector`，归档输出至 `releases/workbuddy/connectors/`。
