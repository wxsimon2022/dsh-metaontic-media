# WorkBuddy 适配器

[本地开发、表单预览、Skill 安装和 MCP 调试](workbuddy-development.md)

连接器标识为 metaontic-media，适配包为 @metaontic/media-workbuddy。createWorkBuddyApp 只读取 METAONTIC_API_KEY。地址由公共模块固定，配置和连接测试与 DSH 复用。日志发往 stderr。

当前可构建本地运行时和凭证表单，并生成独立开发 ZIP。尚无 stdio MCP Server 或 Skill，不能验证客户端连接、工具发现和完整安装。
