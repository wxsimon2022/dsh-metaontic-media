---
name: image-creation
author: MetaOntic
version: '{{VERSION}}'
display_name: 图片创作
display_name_en: Image Creation
description_zh: 专业视觉设计，先确认比例、风格及创作方案，再按授权生成、编辑或本地处理图片。
description_en: Plan images, refine image prompts, and generate images only when the user requests it and a suitable tool is available.
description: 图片需求理解、画面描述、视觉风格统一、提示词优化及按授权使用当前图片工具。
---

# 图片创作

新建图片遵循下方共享技能的普通交互、明确委托执行和受控沙箱规则：宿主实际提供结构化提问工具时，缺项优先用交互式选择让用户从 2–4 个候选中选择并标记推荐；工具不可用时再在回复中展示。先展示专业设计方案，再执行已获授权的预览。先核对工具描述与 Schema，工具可带命名空间前缀；禁止直接 API、Shell 或脚本绕过宿主工具调用模型。MetaOntic AI 不可用时，按共享“缺少图片生成工具时的备用路径”判断是否可使用宿主真实提供且 Schema 可核实的图片生成工具；备用结果须标明实际服务，不冒充 MetaOntic 任务、素材或历史，不静默切换。

## WorkBuddy 文件交付

- MCP 返回的 image 内容块只进入模型上下文，不等于用户界面已显示。必须使用当前会话实际提供的 WorkBuddy `present_files` 展示本地附件，不能以文件名或相对路径代替。
- 图片任务仅在 succeeded 且有 images 后，从结果读取真实 assetId 与 versionId；文章排版后读取文章自身的 assetId 与 versionId。优先调用当前 MetaOntic AI Connector 的 `media_deliver`（kind=image 或 article），只传这三个字段。该工具不收费、不重新生图；返回 delivery.mode、relativeFile、filename、size 仅表示交付文件准备情况，不代表已展示。
- delivery.mode=default_storage 时，只允许从默认存储根 `~/.metaontic-media` 下实际返回的 delivery.relativeFile 复制文件；用当前会话实际提供的 Bash 或能完成相同安全检查的宿主文件工具核实同一文件系统、源文件为普通文件且在该 delivery 目录内、实际大小等于 size。确认当前会话工作区，在其 outputs/ 内使用用户可读名称（正确扩展名、无 UUID、无路径分隔符），确保目录无符号链接、文件不覆盖已有文件，复制后检查文件存在且大小一致。不得猜测源路径或执行来源不明的命令。
- delivery.mode=workspace 时，仅在宿主已明确将可信交付根配置为当前会话工作区的 outputs/ 时，使用其下 relativeFile，检查实际文件存在、大小一致且路径在工作区内；不要自行推测目录、传入文件系统路径给 MCP 或改环境变量。delivery.mode=unavailable 或 native 时不可当成 WorkBuddy 已展示。
- 对已准备好的真实文件调用 present_files，传入工作区内文件的绝对路径与当前工作区 cwd。只有 present_files 成功返回且用户实际可查看后，才询问满意度与后续高清授权。复制只用于文件展示，不生成图片、不调用模型 API、不绕过 Connector；宿主备用图片的本地处理按共享备用路径执行。
- 若旧版 Connector 未暴露 media_deliver，且已确认是本地默认存储，可用 asset_get 免费取回明确版本（文章用 article_get 固定版本）一次；核实真实文件后沿用旧版 localPath 或 standaloneHtmlPath（article-preview.html）交付，不能猜测路径。若新工具失败、文件不存在、缺少必要的文件核验能力或 present_files 不可用、不同文件系统或交付失败，明确说明当前宿主无法展示预览，停止要求用户确认构图；保留已有素材，不重新提交付费任务。重复查询已完成任务时重新交付已有图片，不重新计费。
- 文章优先交付 media_deliver 生成的独立 article-preview.html，真实配图按原文位置嵌入；独立 HTML 无法交付时可免费按固定 slot 的图片 assetId/versionId 逐张交付并保留完整文章，明确说明非整篇预览，不假装已排版展示。
- 预览实际展示、用户确认构图满意后再单独确认是否付费生成 2K；未获明确授权不得提交 final。高清完成后使用同样的文件交付流程。最终回复默认不展示 taskId、UUID 文件名、内部存储目录或技术调试信息。
- 使用宿主备用图片时，不调用 media_deliver、asset_get 或伪造 MetaOntic ID；按共享备用路径通过宿主真实图片附件或文件能力交付，标明实际服务与真实可见状态。备用图片的本地缩放、压缩与尺寸核验只使用宿主真实本地能力，实测宽高与字节后如实报告，不调用模型 API、不读取凭证。

{{PROMPT}}
