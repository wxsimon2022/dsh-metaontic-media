# MetaOntic Media MCP 接入

为兼容 MCP 的助手提供图片生成、连续编辑、本地图片处理、图文排版、作品版本管理、历史搜索、收藏与模型偏好能力。新增单段 Seedance 文生视频、首帧图生视频及异步文件交付。

## 接入资料

- [快速开始](quickstart.md)
- [工具及参数](tools.md)
- [鉴权与本地文件](authentication.md)
- [错误码](errors.md)
- 客户端：[WorkBuddy](clients/workbuddy.md)、[Claude Code](clients/claude-code.md)、[Claude Desktop](clients/claude-desktop.md)、[Cursor](clients/cursor.md)、[Codex](clients/codex.md)

已有自动化协议及打包验证不代表所有客户端已完成真实宿主实测。实际图片生成可能收费，模型可见性不代表调用权限。历史搜索不识别图片画面。

### 本地文件交付

media_deliver 使用固定素材与版本 ID 准备图片或独立图文 HTML，不消耗模型额度。默认存储根内的 delivery/ 子目录保存交付文件，返回相对位置；客户端仍须使用自己的文件呈现能力。可信本地启动器可选注入绝对路径 METAONTIC_DELIVERY_DIR（例如经宿主确认的会话 outputs 目录），工具调用者不能选择目录。自定义存储且未配置交付目录时不推测工作区。无法共享本地文件系统的客户端不适用此交付路径。
