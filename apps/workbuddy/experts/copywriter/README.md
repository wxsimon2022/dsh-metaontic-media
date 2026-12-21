# MetaOntic自媒体助手

**一个人，也能拥有自己的创作团队。**

MetaOntic自媒体助手是一名 AI自媒体创作专家，面向自媒体创作者、内容运营人员、个人博主及企业营销人员，帮助用户从选题构思到图文创作轻松完成内容交付。

WorkBuddy Expert：`metaontic-creator`。这是一个独立的创作型专家，职责是理解用户需求、选择专业技能、完成文章和图片创作规划，并在当前会话提供合适工具时使用它们。

## 专家技能

- `article-writing`：公众号文章、产品推广、小红书文案、改写润色和标题优化。
- `image-creation`：图片创意理解、提示词优化和按用户授权实际生图。
- `article-illustration`：文章结构分析、封面和正文配图规划、图文排版及交付。

三个技能从 `packages/prompts/` 组装公共规则；专家包不携带 MCP Server、媒体 SDK、HTTP Client、图片生成 CLI 或密钥。现有独立 WorkBuddy Skill 仍由原构建流程单独发布，其兼容代码未随专家包移除。

## 工具和连接器

MetaOntic AI Connector 独立构建和发布。专家通过官方 `dependencies.connectors` 声明强制依赖 `metaontic-ai`。WorkBuddy 会在召唤专家前引导用户连接该 Connector；官方字段没有可选依赖形式，因此这也意味着未完成连接时用户可能无法进入该专家。进入对话后，纯文章写作、改写、润色和图片提示词不额外调用连接测试，不消耗图片模型额度。图片工具仍须在当前会话实际可见，专家核对服务归属、描述和 Schema 后才可调用。

当前 npm 公布的 `metaontic-media-mcp@1.0.5` 实测工具为 `media_health_check`、`media_connection_test` 和 `image_generate`，其中没有 `article_compose`。专家按实际工具 Schema 识别工具，绝不假设文章组装工具一定存在。工具缺失时，保留文章与图片结果，并只用宿主真实支持的文件能力；若没有可用文件能力，则明确说明未生成合并文件。

用户只要求写作、改写、润色或图片提示词时，不检查 API Key、不要求连接器、不主动宣传服务。用户要求实际图片但当前会话没有生图工具时，提示连接 MetaOntic AI Connector，并提供 https://ai.bileego.com/sign-up?aff=SuxW；不在聊天索取密钥。

## 构建

使用 `pnpm build:workbuddy:expert`、`pnpm pack:workbuddy:expert` 和 `pnpm verify:workbuddy:expert`。Expert ZIP 独立于 Connector 和独立 Skill ZIP。包结构由构建脚本从源文件重新组装。
