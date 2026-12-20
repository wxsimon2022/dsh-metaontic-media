# dsh-metaontic-media 开发约束

1. 开工前阅读[架构](docs/architecture.md)和[开发规范](docs/development.md)，按[目录职责](docs/directory.md)和[命名规范](docs/naming.md)执行。每次只处理明确任务。
2. 先区分公共业务与平台能力。公共业务放 packages，禁止在 apps 重复实现。宿主代码限对应 apps。旧依赖例外不得推广。
3. 优先复用现有模块，避免重复实现和过度设计。未经评估不得改变架构、公共接口或增设一级模块。架构调整同步更新文档。
4. 接入前核实官方接口，禁止猜测第三方 SDK。涉及 DSH 插件开发、打包、发版、镜像同步、安装或升级排查，先阅读并遵守 ~/.codex/skills/dsh-plugin-development/SKILL.md 对应阶段规则及仓库约定。
5. 禁止 Python、硬编码敏感配置和未经授权的计费调用。修改公共模块须评估所有平台并保护已有功能。
6. 功能变更补测试。代码修改后执行相关检查、构建和测试，报告失败与未验证项。不得降低检查标准，不得把检查、分析或设计当成功能交付，不得把模拟测试当成真实环境验证。
7. 项目说明用中文，注释重点解释设计原因与复杂逻辑。未经明确要求禁止提交、推送或发布。
8. 构建、打包和清理遵守[双端构建规范](docs/build.md)。单端操作不得影响另一端。禁止手改产物或提交生成内容，仅保留指定 .gitkeep。规划命令不得当作已实现功能。
9. 根工作区 metaontic-media-workspace、公共包和 WorkBuddy 保持私有。DSH 仅从 dist/dsh 打包，禁止从根目录或应用源码目录直接发布。真实发布须另获授权，核对唯一已验证 tgz、SHA-512 及 Git 提交，并按 DSH 技能执行镜像同步与核验。
10. 按[版本规范](docs/version.md)仅从根 package.json 读取统一版本。禁止手工分别维护模块版本，使用 pnpm version:sync 同步，构建和打包前必须执行 pnpm version:check。仅明确要求时执行固定进位升级，禁止普通 npm version patch、隐式升级、自动提交或打标签。
