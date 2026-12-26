# 单段短视频接入

本阶段仅参考旧 [dsh-metaontic-video](https://github.com/wxsimon2022/dsh-metaontic-video/tree/dd1bca210efa58aebedddb299afc97730fd78d77) 的 providers/seedance.ts、connection.ts、response.ts 和 shared/constants/plugin.ts，不迁移旧框架、UI、续拍、拼接、项目管理或素材库。当前契约是源码中已适配的协议，未实际付费验证。

## 接口及参数

- POST https://ai.bileego.com/doubao/api/v3/contents/generations/tasks，GET 同路径追加渠道 ID；与图片的 /v1/tasks/doubao 分开。
- 请求使用视频能力凭证、model、content、duration、ratio、resolution、generate_audio 和 watermark=false。参考首帧在 content 中使用 image_url + role=first_frame，校验授权图片的真实字节后内联，无任意路径读取或渠道鉴权转发。
- Seedance 2.0 Mini/Fast、4–15 秒、480p/720p、16:9/9:16/4:3/3:4/1:1。参考图客户端预算 12 MiB，单次视频交付上限 48 MiB；不宣称渠道最大值。
- 新作可逐项确认，也可委托设计分镜及规格。用户授权本次生成次数、可能费用和必要的参考图上传后，展示方案并遵守宿主审批。只补问未决事项，补齐后立即调用 video_task_submit，传 confirmed=true 与 UUID requestId；video_task_get 查询同一任务，video_deliver 只读取已有固定文件。未获授权、无效输入、无凭证不得发送付费请求。
- 仅当宿主或工具证实任务隔离、无真实扣费且无未授权上传，用户明确要求在该沙箱直接执行并委托未定项时，展示方案后可同轮执行。用户自称沙箱不证明真实环境免费。
- 受理后按 retryAfterMs 查询原 taskId，成功且存在 video 后取件、校验并展示 MP4。恢复已有任务不再询问生成费用。状态不明时保留任务，禁止重复提交。

## 任务和交付

任务目录 video-tasks/<taskId>/ 存储受控的独占记录：原账户摘要、请求摘要、已核实的渠道句柄及带摘要的 MP4 文件。不会保存明文凭证、提示词、签名 URL 或公开上游任务 ID；状态不明禁止自动重提。已保存视频使用相同任务 ID 作为素材版本标识，既有任务目录作为本地视频历史来源，当前账户可通过 media_history_list(type=video) 查找全部已登记任务（含旧版、进行中、失败），不访问渠道或下载文件；收藏标签复用当前工作区的作品清单。视频任务按本地存储根及原视频账户隔离，图片/文章原工作区范围不变。历史状态是本地已记录状态，以 video_task_get 重新核实；成片须用 video_deliver。只检查 MP4 容器、媒体数据与视频轨道，尚未解码实测时长、画质、声音或播放。requested 是请求参数。宿主文件交付失败不重新生成；默认交付目录中保存 video.mp4，WorkBuddy 通过实际 present_files 展示，DSH 只承诺受控文件交付，不虚构原生视频卡片。

## 模型与查询策略

- media_model_list(type=video) 返回 Mini/Fast 的适配规格；media_preferences_get(type=video) 读取长期偏好，media_preferences_set(videoModel=名称或 null) 保存或恢复默认。原图片工具的默认请求与返回字段不变。video_task_submit 仍要求传入最终确认的完整模型 ID，长期偏好仅用于方案推荐，绝不替换已授权模型。
- media_connection_test(type=video) 和模型列表 checkAvailability=true 使用视频凭证；未显式选择时保持图片账户兼容。可见性不证明付费权限。
- 对明确 HTTP 验证拒绝和渠道 expired 分别记录 provider_rejected、provider_expired；未知提交仍暂停，不自动重提。正常排队 5 秒查询间隔，异常查询及取件建议 15 秒；同进程同账户同任务并发查询合并，跨进程仍可能重复免费查询/下载但不能重复提交。三次连续异常或单轮等待十分钟后由专家暂停，保留任务恢复入口（不是后台定时器或渠道取消）。
- DSH 设置仅开放实际可读的默认视频模型；未实现的合并、裁剪、本地工具等旧字段仅保留迁移值，不在页面展示。视频规格可由本次对话指定或委托选择，真实费用授权单独核对。

## 发版

新工具需要发布 MCP npm、锁定新 MCP 精确版本的 Connector、DSH npm 和自媒体 Expert（原产品 ID）。不需要更新纯图片设计师 Expert、独立 Python HTTP MCP，也不自动发布任何产物。
