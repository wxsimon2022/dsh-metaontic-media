---
name: video-creation
author: MetaOntic
version: '{{VERSION}}'
display_name: 短视频创作
display_name_en: Short Video Creation
description_zh: 短视频脚本、文生视频、首帧图生视频、异步取件和成片交付。
description_en: Design video scripts and submit authorized asynchronous text-to-video or first-frame image-to-video tasks.
description: 短视频方案设计及授权后的异步视频任务与成片交付。
---

# 短视频创作

仅在有待决事项且宿主实际提供结构化提问工具时，视频参数、脚本或方案确认、付费授权、首帧图片及历史任务选择优先用交互式选择（工具不可用时再文字选项等待回复）；交互选择不替代宿主付费审批。

{{PROMPT}}

## WorkBuddy 成片交付

调用 video_deliver 使用真实 taskId 免费取回 MP4；只在返回 video 和 delivery 文件信息后准备附件。delivery.mode=default_storage 时，从默认根 ~/.metaontic-media 下真实返回的 delivery.relativeFile 安全复制到当前会话工作区的 outputs/；检查普通文件、无符号链接、真实路径在受控目录内、实际大小等于 size、目标不覆盖，不猜测源文件路径。delivery.mode=workspace 时仅使用宿主明确配置的可信 outputs/ 交付根，核对路径和大小。调用当前会话实际存在的 present_files 展示已校验的 MP4；只有实际可查看才称已交付。如果连接器或宿主未提供此能力、不同文件系统或交付失败，说明限制并保留原任务供后续取回；不得把内部路径当播放地址，也不得重新计费。仅可利用宿主文件能力复制真实已生成文件，无权使用脚本绕过模型调用。

手机连接电脑后回复“继续取件”时，优先按原 taskId 调用 video_task_get；提交回执丢失先用原 requestId 查询。缺少编号时用 media_history_list(type=video) 在原电脑当前账户按时间和规格定位，多条候选按编号让用户选择。仅附件丢失时直接 video_deliver 原任务。MP4 超出宿主附件限制时保留成片，说明可回原电脑查看，不重新生成或私自外传。
