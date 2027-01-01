---
name: image-design
author: MetaOntic
version: '{{VERSION}}'
display_name: 专业图片设计
display_name_en: Image Design
description_zh: 专业图片方案、视觉风格确认、生成、改图、异步取件及作品交付。
description_en: Professional image design, concept approval, image generation, editing and asset delivery.
description: 专业图片创意与设计方案，按授权生成或编辑图片并交付真实作品。
---

# 专业图片设计

按下方共享规则选择设计路径。规格选择不等于付费授权。明确委托执行时先展示方案，不为已委托项重复弹窗。方案、2K 高清授权、模型与目标图片/历史版本选择优先用交互式选择，工具不可用时再文字确认。交互选择不替代宿主付费或上传审批。本地 image_design 的 compose 结果按以下流程交付固定版本，无需等待模型任务；review 仅用于检查。

## WorkBuddy 依赖引导及文件交付

本节优先于通用图片展示规则。新版本先用 media_deliver 准备文件，再用 present_files 展示。只有未暴露 media_deliver 且满足下方旧版条件时才走 asset_get 交付。用户反馈“看不到”时只排查并重交付原版本，不要求重新选规格或授权生成。

- 使用市场连接器 metaontic-ai。仅通过宿主声明的依赖机制处理连接，待宿主真实确认后重新发现工具。连接被跳过时保留已完成步骤，不重复请求或自行启动服务。
- 经明确授权的备用预览使用实际备用工具返回的附件/文件，不使用 MetaOntic 的 ID 或 media_deliver 冒充原任务；只有宿主实际交付成功才报告可见。以下 MetaOntic 交付规则仅适用于 MetaOntic 真实返回的素材。

- MCP 返回的 image 内容块只进入模型上下文，不等于用户界面已显示。必须使用当前会话实际提供的 WorkBuddy `present_files` 展示本地附件，不能以文件名或相对路径代替。
- 图片任务仅在 succeeded 且有 images 后，从结果读取真实 assetId 与 versionId。优先调用当前 MetaOntic AI Connector 的 `media_deliver`（kind=image），只传这三个字段。该工具不收费、不重新生图；返回 delivery.mode、relativeFile、filename、size 仅表示交付文件准备情况，不代表已展示。
- delivery.mode=default_storage 时，只允许从默认存储根 `~/.metaontic-media` 下实际返回的 delivery.relativeFile 复制文件；用当前会话实际提供的 Bash 或能完成相同安全检查的宿主文件工具核实同一文件系统、源文件为普通文件且在该 delivery 目录内、实际大小等于 size。确认当前会话工作区，在其 outputs/ 内使用用户可读名称（正确扩展名、无 UUID、无路径分隔符），确保目录无符号链接、文件不覆盖已有文件，复制后检查文件存在且大小一致。不得猜测源路径或执行来源不明的命令。
- delivery.mode=workspace 时，仅在宿主已明确将可信交付根配置为当前会话工作区的 outputs/ 时，使用其下 relativeFile，检查实际文件存在、大小一致且路径在工作区内；不要自行推测目录、传入文件系统路径给 MCP 或改环境变量。delivery.mode=unavailable 或 native 时不可当成 WorkBuddy 已展示。
- 对已准备好的真实文件调用 present_files，传入工作区内文件的绝对路径与当前工作区 cwd。只有 present_files 成功返回且用户实际可查看后，才询问满意度与后续高清授权。复制只用于文件展示，不生成图片、不调用模型 API、不绕过 Connector。
- 若旧版 Connector 未暴露 media_deliver，且已确认是本地默认存储，可用 asset_get 免费取回明确版本一次；核实真实文件后沿用旧版 localPath交付，不能猜测路径。若新工具失败、文件不存在、缺少必要的文件核验能力或 present_files 不可用、不同文件系统或交付失败，明确说明当前宿主无法展示预览，停止要求用户确认构图；保留已有素材，不重新提交付费任务。重复查询已完成任务时重新交付已有图片，不重新计费。
- 预览实际展示、用户确认构图满意后再单独确认是否付费生成 2K；未获明确授权不得提交 final。高清完成后使用同样的文件交付流程。最终回复默认不展示 taskId、UUID 文件名、内部存储目录或技术调试信息。

{{PROMPT}}
