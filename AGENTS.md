# dsh-metaontic-media 开发约束

## 最高优先级的双端规范

1. 默认同时支持 DSH 和 WorkBuddy，所有公共功能须评估双端影响。
2. 新业务优先在公共模块实现，禁止只给单端实现公共业务或按宿主名称分支。差异通过各自 Adapter 处理。
3. 公共工具仅定义在 packages/tools，新增后必须验证两端注册。平台专属需求须声明适用范围与原因，禁止因某端暂不支持而静默删除或跳过功能。
4. 公共接口、提示词、SDK 修改均须验证两端兼容，提示词还须核验两个归档。不得为兼容新平台破坏现有平台。
5. 每次功能开发须补测试、更新 [兼容性清单](docs/compatibility.md)，完成后运行 `pnpm verify`。禁止跳过或降低检查要求，双端必要检查未通过不得宣称完成。
6. 分开报告业务、适配器、MCP 协议及两端真实宿主结果。严禁把 Mock 验证描述为真实宿主验证。

## 工程约束

产品范围为文章、图片、视频。当前实施[路线图](docs/roadmap.md) P0 及 P1 的最小单段视频能力。视频声音归视频领域，音频仅可作为已验证的视频参考输入。禁止新增独立音乐、音频或语音生成业务、模型、工具、Agent 和 Skill。

1. 开工前阅读[架构](docs/architecture.md)和[开发规范](docs/development.md)，按[目录职责](docs/directory.md)和[命名规范](docs/naming.md)执行。每次只处理明确任务。
2. 先区分公共业务与平台能力。公共业务放 packages，禁止在 apps 重复实现。宿主代码限对应 apps。旧依赖例外不得推广。
3. 优先复用现有模块，避免重复实现和过度设计。未经评估不得改变架构、公共接口或增设一级模块。架构调整同步更新文档。
4. 接入前核实官方接口，禁止猜测第三方 SDK。涉及 DSH 插件开发、打包、发版、镜像同步、安装或升级排查，先阅读并遵守 ~/.codex/skills/dsh-plugin-development/SKILL.md 对应阶段规则及仓库约定。
5. 禁止硬编码敏感配置和未经授权的计费调用。修改公共模块须评估所有平台并保护已有功能。
6. 功能变更补测试。代码修改后执行相关检查、构建和测试，报告失败与未验证项。不得降低检查标准，不得把检查、分析或设计当成功能交付，不得把模拟测试当成真实环境验证。
7. 项目说明用中文，注释重点解释设计原因与复杂逻辑。未经明确要求禁止提交、推送或发布。
8. 构建、打包和清理遵守[双端构建规范](docs/build.md)。单端操作不得影响另一端。禁止手改产物或提交生成内容，仅保留指定 .gitkeep。规划命令不得当作已实现功能。
9. 每次构建或打包前先执行 `nvm use 22`，确认 `node -v` 为 22.x、`pnpm -v` 为 10.20.0。非交互终端先加载 nvm；版本不符时停止。
10. 仅有四类正式发布产物：MCP npm 包、DSH npm 插件、WorkBuddy Connector ZIP 和 WorkBuddy Expert ZIP。公开 npm 包为媒体 MCP（`metaontic-media-mcp`）、教育 MCP（`metaontic-education-mcp`）和 DSH（`dsh-metaontic-media`）；根工程、WorkBuddy 和 `packages/*` 保持私有。Skill 不再独立发布，自媒体 Expert 内原三个图文 Skill 与新增视频 Skill、提示词及其构建验证必须保留。
11. 正式归档位于 `releases/{version}/`，按本次发版目标包含对应产物和 `release-manifest.json`；仅全量任务包含所有已注册产品。普通 clean/build/pack 不删除历史归档。仅允许从 `dist/mcp`、`dist/education` 与 `dist/dsh` 对应 tgz 发布；发布前复核 SHA-512、integrity 和 Git commit。MCP 独立发布只归档 MCP，先发 next，远程精确版本验收后提升 latest。正式 Connector 单独指定自身版本，通过官方 npm 查询 latest 或明确指定已发布的精确 MCP 版本；不查询 next 标签或回退本地包。验证下载包 integrity、隔离 tgz 与精确 npx 协议后才生成 ZIP；新 mcp.json 使用官方 npmRegistry 并锁定精确版本，禁止 @latest、版本范围或 --prefer-online。正式修订包独立归档于 releases/{connectorVersion}/workbuddy/connector/<id>/，不改根版本、历史归档或 npm 标签。统一构建的 Connector 仅为离线候选，不得提审。禁止自动改写历史契约。
12. 正式发版只在明确授权后进行。三个 npm 包默认共用根版本，版本变更合入 master 后由获授权的发布者推送唯一的 `npm-vX.Y.Z` 标签。三包全部通过远程验收后方可并行提升 latest。失败时重跑原工作流，禁止移动标签、重复升版或混用本地发布。提交 PR 不授权打标签或发布。详见[发布手册](docs/release.md)。本地分模块打包按目标执行：`release:prepare --targets=...` 统一升级一次版本，并只构建、打包、验证本次发版模块；`--targets=all` 才处理所有已注册产物；未指定目标拒绝执行。`--dry-run` 不写文件，`--resume` 续用原版本。失败恢复不得重复递增或重复提交已经成功的 npm 发布。npm 镜像同步按 DSH 技能执行并单独核验实际镜像可用性和完整性。
13. 两个媒体专家均通过 `dependencies.connectors` 声明市场连接器 `metaontic-ai`。教育专家使用 `metaontic-education`。专家 ZIP 不包含 MCP 启动配置、凭证表单或密钥。不得在专家对话或文档中指导手动录入凭证。提审前逐个核对已上架连接器的正式 ZIP 和宿主证据。只改专家不重发无关 npm 包。
14. 仅允许发布通过验收的最终 tgz。发布成功、镜像请求成功和真实宿主验证是不同状态，必须分别记录。禁止未经授权真实发布、同步镜像、提交市场审核、递增版本、提交 Git 或创建 tag。
15. 禁止通过删测试、放宽断言或跳过命令完成验收。双端公共能力变更须更新兼容性清单并运行 `pnpm verify`。
16. `apps/mcp-http` 是独立 Python Streamable HTTP MCP 服务，使用官方 FastMCP、独立 `uv.lock` 和 Python 原生 MetaOntic AI SDK，当前提供 `system_ping`、`media_connection_test` 与 `media_model_list`。独立市场模式另提供图片提交、续查、历史和临时链接交付，按 apps/mcp-http/MARKET.md 单独构建 metaontic-cloud 候选 ZIP。不实现文章或视频生成，不代理现有 TypeScript MCP，不接入现有 Expert 或 DSH，不纳入 pnpm workspace，不进入四类正式发布产物；除该目录外禁止新增 Python。

## 长期架构约束

- 凭证通过 CredentialProvider 在请求时解析，独立账户缺失时禁止回退。配置按 schemaVersion 迁移，禁止把凭证、绝对存储路径或内部记录发给模型。
- 公开工具共用 tools 的注册表、Schema 与结果转换，变更前后对照 docs/mcp/tool-contract.json。预览须限制数量和总字节，单项失败保留其他素材与警告。
- 模型规格只在 shared/src/constants/models.ts 维护，core 不直接引用 SDK、宿主或 prompts。渠道请求尺寸和实际文件尺寸分别验证。
- 产品、设置、工具契约、图片、文章版本分别管理。配图引用固定到 slot、assetId 和 versionId，失败只补目标插槽。异步视频设计见 docs/architecture.md，未经实现验收不得注册。

## 多产品扩展约束

- 共享专家定义登记在 `packages/prompts/experts.json`，品牌和提示词在 prompts 统一维护；WorkBuddy 专属模板及资源放在 `apps/workbuddy/experts/<id>/`。DSH 根据注册表生成子入口、预设和 Cordis 注册清单。新增专家优先复用同一个 Connector。
- 连接器登记在 `apps/workbuddy/connectors/registry.json`，资源按 ID 分目录。当前仅支持已验证的 MetaOntic AI stdio/npm/API Key 协议；不同传输、认证及权限隔离须另行设计验收，不允许靠专家提示词充当权限控制。
- 新产品用 `expert:<id>`、`connector:<id>` 指定发版目标；旧目标 `expert`、`connector` 永远指既有默认产品。禁止重复标识、未声明依赖或未知工具；完整验收覆盖所有注册产品。禁止移动历史归档或改变公开 ID。
