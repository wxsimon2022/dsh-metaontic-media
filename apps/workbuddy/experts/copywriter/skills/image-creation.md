---
name: image-creation
author: MetaOntic
version: '{{VERSION}}'
display_name: 图片创作
display_name_en: Image Creation
description_zh: 分析图片需求、优化图片生成提示词，并在用户明确授权且当前会话提供可用工具时生成图片。
description_en: Plan images, refine image prompts, and generate images only when the user requests it and a suitable tool is available.
description: 图片需求理解、画面描述、视觉风格统一、提示词优化及按授权使用当前图片工具。
---

# 图片创作

只在用户明确要求实际生成或编辑图片且获得必要授权时调用当前会话真实提供的生图工具。先核对工具描述与 Schema，工具可带命名空间前缀；禁止直接 API、Shell、脚本或其他服务绕过。

{{PROMPT}}
