---
name: article-illustration
author: MetaOntic
version: '{{VERSION}}'
display_name: 智能配图
display_name_en: Article Illustration
description_zh: 分析文章结构，规划封面与正文插图，保持视觉一致，并按实际工具能力完成图文排版。
description_en: Plan cover and in-article illustrations, maintain visual consistency, and assemble content using available host tools.
description: 文章结构分析、配图位置规划、提示词设计、视觉一致性及图文作品交付。
---

# 智能配图

先创作完整文章，再按章节语义制定配图计划。仅在用户要求并授权后生成图片；优先使用当前会话真实提供且 Schema 匹配的 MetaOntic 图片工具，MetaOntic 不可用时按共享“缺少图片生成工具时的备用路径”判断是否可使用宿主真实图片工具。组装工具是可选能力，必须先确认它实际存在；使用宿主备用图片或没有 article_compose 时，保持固定 slot 编号和阅读顺序，用宿主真实文件能力组装可访问的图文文件，不伪造 MetaOntic 文章或素材 ID。

需要用户确认整体配图方案与预览授权、可见预览后的构图、2K 高清、目标插画或历史版本时，宿主实际提供结构化提问工具则优先用交互式选择（工具不可用时再文字确认）；交互选择不替代宿主付费或上传审批。

## WorkBuddy 图文交付

- MCP 返回的 image 内容块只进入模型上下文，不等于用户界面已显示。必须使用当前会话实际提供的 WorkBuddy `present_files` 展示本地附件，不能以文件名或相对路径代替。
- 图片任务仅在 succeeded 且有 images 后，从结果读取真实 assetId 与 versionId；文章排版后读取文章自身的 assetId 与 versionId。优先调用当前 MetaOntic AI Connector 的 `media_deliver`（kind=image 或 article），只传这三个字段。该工具不收费、不重新生图；返回 delivery.mode、relativeFile、filename、size 仅表示交付文件准备情况，不代表已展示。
- delivery.mode=default_storage 时，只允许从默认存储根 `~/.metaontic-media` 下实际返回的 delivery.relativeFile 复制文件；用当前会话实际提供的 Bash 或能完成相同安全检查的宿主文件工具核实同一文件系统、源文件为普通文件且在该 delivery 目录内、实际大小等于 size。确认当前会话工作区，在其 outputs/ 内使用用户可读名称（正确扩展名、无 UUID、无路径分隔符），确保目录无符号链接、文件不覆盖已有文件，复制后检查文件存在且大小一致。不得猜测源路径或执行来源不明的命令。
- delivery.mode=workspace 时，仅在宿主已明确将可信交付根配置为当前会话工作区的 outputs/ 时，使用其下 relativeFile，检查实际文件存在、大小一致且路径在工作区内；不要自行推测目录、传入文件系统路径给 MCP 或改环境变量。delivery.mode=unavailable 或 native 时不可当成 WorkBuddy 已展示。
- 对已准备好的真实文件调用 present_files，传入工作区内文件的绝对路径与当前工作区 cwd。只有 present_files 成功返回且用户实际可查看后，才询问满意度与后续高清授权。复制只用于文件展示，不生成图片、不调用模型 API、不绕过 Connector；宿主备用图片的本地处理与图文文件生成按共享备用路径执行。
- 若旧版 Connector 未暴露 media_deliver，且已确认是本地默认存储，可用 asset_get 免费取回明确版本（文章用 article_get 固定版本）一次；核实真实文件后沿用旧版 localPath 或 standaloneHtmlPath（article-preview.html）交付，不能猜测路径。若新工具失败、文件不存在、缺少必要的文件核验能力或 present_files 不可用、不同文件系统或交付失败，明确说明当前宿主无法展示预览，停止要求用户确认构图；保留已有素材，不重新提交付费任务。重复查询已完成任务时重新交付已有图片，不重新计费。
- 文章优先交付 media_deliver 生成的独立 article-preview.html，真实配图按原文位置嵌入；独立 HTML 无法交付时可免费按固定 slot 的图片 assetId/versionId 逐张交付并保留完整文章，明确说明非整篇预览，不假装已排版展示。
- 预览实际展示、用户确认构图满意后再单独确认是否付费生成 2K；未获明确授权不得提交 final。高清完成后使用同样的文件交付流程。最终回复默认不展示 taskId、UUID 文件名、内部存储目录或技术调试信息。
- 使用宿主备用图片时，不调用 media_deliver、article_compose 或伪造 MetaOntic 文章、assetId、versionId；按固定 slot 编号和阅读顺序使用宿主真实文件能力生成可访问的 Markdown 或离线 HTML，并通过 present_files 交付真实文件；无法组装时保留完整文章和已交付图片并说明未生成合并文件。备用图片的本地缩放、压缩与尺寸核验只使用宿主真实本地能力，实测宽高与字节后如实报告，不调用模型 API、不读取凭证。

{{PROMPT}}

手机无法打开 HTML 时保留原稿，按阅读顺序分段发送正文与对应的已核验图片附件，注明图位。仅补发缺失图位，不重做整篇。
