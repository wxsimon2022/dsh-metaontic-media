# 鉴权与本地文件

## API Key

只使用 `METAONTIC_API_KEY` 环境变量，固定发送到 `https://ai.bileego.com/v1`。用户可在 [MetaOntic AI](https://ai.bileego.com/sign-up?aff=SuxW) 申请个人 Key。不要在聊天、工具参数、源码或版本库中提供真实 Key。

服务启动时不会联网；无 Key 时 initialize、tools/list 和 `media_health_check` 正常。`media_connection_test` 、`image_generate` 与模型编辑 执行时才检查凭证。健康检查中的 `configured: true` 只表示本地变量非空，不代表鉴权有效。

把 Key 放在客户端用户级安全设置、操作系统凭证存储或客户端启动 MCP 子进程时提供的环境变量中。若客户端配置文件必须存储明文环境值，应使用权限受限且不纳入版本控制的用户级文件，并按客户端文档管理风险。不能假定所有客户端都支持 `${METAONTIC_API_KEY}` 展开。

## 输出目录

可选环境变量 `METAONTIC_OUTPUT_DIR` 指定绝对路径作为输出根目录；未设置时为 `~/.metaontic-media`。图片保存至 `images/`，组装文章使用独立目录。拒绝相对目录和根目录外访问；不把文件写入 npm/npx 安装缓存。工具不读取用户任意路径。

## 数据流

- 健康检查：仅读取本地 Runtime 状态。
- 连接测试：向 MetaOntic AI 模型列表接口发送认证 GET。
- 编辑时只把用户已授权的图片发送到固定服务。image_design、image_inspect 和 mode=resize、compress 在本地完成。
- 生图：向 MetaOntic AI 发送提示词与服务参数，获取图片后写入本地目录。此操作可能计费。
- MCP 内容：成功图像可能作为 MCP image block 返回；本地文件路径也用于工具结构化结果和 article composer。客户端可决定是否渲染 image block。

不使用其他 API 域名。下载模型服务提供的图片产物时，SDK 不携带 API Key 跟随跨域请求。

可选 METAONTIC_DELIVERY_DIR 仅由可信 MCP 启动环境设置为绝对目录；不是 API Key 表单的一部分，不能通过工具参数修改。media_deliver 不接受源路径或目标路径，只交付固定版本。默认根中的交付副本不会覆盖原始素材或其他版本文件。
