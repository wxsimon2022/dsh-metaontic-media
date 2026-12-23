# 单段短视频接入

本阶段仅参考旧 [dsh-metaontic-video](https://github.com/wxsimon2022/dsh-metaontic-video/tree/dd1bca210efa58aebedddb299afc97730fd78d77) 的 providers/seedance.ts、connection.ts、response.ts 和 shared/constants/plugin.ts，不迁移旧框架、UI、续拍、拼接、项目管理或素材库。当前契约是源码中已适配的协议，未实际付费验证。

## 接口及参数

- POST https://ai.bileego.com/doubao/api/v3/contents/generations/tasks，GET 同路径追加渠道 ID；与图片的 /v1/tasks/doubao 分开。
- 请求使用视频能力凭证、model、content、duration、ratio、resolution、generate_audio 和 watermark=false。参考首帧在 content 中使用 image_url + role=first_frame，校验授权图片的真实字节后内联，无任意路径读取或渠道鉴权转发。
- Seedance 2.0 Mini/Fast、4–15 秒、480p/720p、16:9/9:16/4:3/3:4/1:1。参考图客户端预算 12 MiB，单次视频交付上限 48 MiB；不宣称渠道最大值。
- video_task_submit 必须由用户批准方案、费用和参考图上传，confirmed=true 与 UUID requestId；video_task_get 查询同一任务，video_deliver 只读取已有固定文件。未确认、无效输入、无凭证不得发送付费请求。

## 任务和交付

任务目录 video-tasks/<taskId>/ 存储受控的独占记录：原账户摘要、请求摘要、已核实的渠道句柄及带摘要的 MP4 文件。不会保存明文凭证、提示词、签名 URL 或公开上游任务 ID；状态不明禁止自动重提。已保存视频使用相同任务 ID 作为素材版本标识，当前不加入图片/文章历史索引。只检查 MP4 容器、媒体数据与视频轨道，尚未解码实测时长、画质、声音或播放。requested 是请求参数。宿主文件交付失败不重新生成；默认交付目录中保存 video.mp4，WorkBuddy 通过实际 present_files 展示，DSH 只承诺受控文件交付，不虚构原生视频卡片。

## 发版

新工具需要发布 MCP npm、锁定新 MCP 精确版本的 Connector、DSH npm 和自媒体 Expert（原产品 ID）。不需要更新纯图片设计师 Expert、独立 Python HTTP MCP，也不自动发布任何产物。
