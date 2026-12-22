# WorkBuddy 专家审核整改

## 专家信息

- 中文名称：MetaOntic自媒体助手
- 英文名称：MetaOntic AI
- 专家 ID：`metaontic-creator`
- 中文简介：专为自媒体创作者打造，支持公众号文章、小红书笔记、产品软文、图片生成与智能配图，让内容创作更轻松。
- 英文简介：An AI content creation assistant for bloggers, social media creators and marketers. Create articles, social media posts, promotional content and illustrated stories with ease.
- 职业：MetaOntic自媒体助手 / AI Media Creator
- 宣传语：一个人，也能拥有自己的创作团队。
- 服务类目建议：深度合成 > AI创作。该服务类目需在 WorkBuddy 开放平台后台人工选择。专家 `plugin.json` 的 `categoryId` 是官方行业分类字段，不代表审核服务类目。

## 实际功能

- 文章、公众号和小红书文案创作
- 文案改写、润色和标题优化
- 图片提示词设计、文章配图规划
- 经用户授权后通过 MetaOntic AI 生成图片

文章创作使用 WorkBuddy 宿主提供的大模型能力。图片生成使用 MetaOntic AI 模型服务，并需要用户配置自己的 API Key。未配置 Key 时，文字创作仍可使用。图片生成可能产生模型服务费用。AI 辅助生成的内容请在发布前审核。

API Key 获取地址：https://ai.bileego.com/sign-up?aff=SuxW。用户在 WorkBuddy Connector 的本地 Token 表单填写，不应通过聊天发送。

## 用户使用流程

1. 在 WorkBuddy 召唤专家并输入文章或图片创作需求。
2. 文字创作无需配置 MetaOntic API Key。
3. 需要实际生图时，在 MetaOntic AI Connector 中填写个人 API Key，并明确请求生成图片。
4. 检查生成结果后再发布或使用。

## 审核测试步骤

1. 选择推荐服务类目「深度合成 > AI创作」。
2. 不连接 Connector，测试文章写作、改写和图片提示词规划。
3. 连接 Connector 后运行 `media_health_check` 检查本地配置状态。
4. 使用 `media_connection_test` 查询 `/v1/models` 验证鉴权，不将其表述为图片生成权限验证。
5. 经用户授权后测试 `image_generate`，确认图片返回、插入及费用提醒。

## 隐私与数据处理

API Key 由 WorkBuddy Token 机制在本机管理，并注入独立 MCP 子进程环境。密钥不放入专家配置、Skill、模型提示词或工具参数。图片生成请求会将用户提供的图片提示词发送至 MetaOntic AI 模型服务。请勿在日志或对话中输出密钥。

## 待人工确认

- WorkBuddy 审核要求提供的深度合成相关资质材料：待平台及服务提供方确认。本文不声明未核实的备案或资质编号。
- 服务类目需在审核后台人工选择，专家公开配置没有该审核类目枚举字段。

## 上次审核反馈

服务类目审核：所选类目与应用类目不符，请重新选择相符类目，至少应包含「深度合成 > AI创作」类目，如需资质，请一并提供。

## 本次整改

- 专家名称调整为 MetaOntic自媒体助手，英文名为 MetaOntic AI，保留 `metaontic-creator` 内部标识。
- 简介、职业、标签和推荐问题聚焦已实现的图文创作能力。
- 明确文章模型来自 WorkBuddy 宿主，图片模型服务来自 MetaOntic AI，并说明个人 API Key、潜在费用和发布前审核。
- 服务类目改由开放平台后台人工选择，不添加未经官方定义的配置字段。
