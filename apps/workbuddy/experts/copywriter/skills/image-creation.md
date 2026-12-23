---
name: image-creation
author: MetaOntic
version: '{{VERSION}}'
display_name: 图片创作
display_name_en: Image Creation
description_zh: 理解自然语言需求，按场景补全参数，按授权生成、编辑图片或在本地调整尺寸和压缩。
description_en: Plan images, refine image prompts, and generate images only when the user requests it and a suitable tool is available.
description: 图片需求理解、画面描述、视觉风格统一、提示词优化及按授权使用当前图片工具。
---

# 图片创作

只在用户明确要求实际生成或编辑图片且获得必要授权时调用当前会话真实提供的生图工具。先核对工具描述与 Schema，工具可带命名空间前缀；禁止直接 API、Shell、脚本或其他服务绕过。

## WorkBuddy 文件交付

- MCP 返回的 image 内容块只进入模型上下文，不等于用户界面已经显示。WorkBuddy 使用官方 `present_files` 交付本地文件；本地图片会显示为可查看的附件卡片。
- 生成成功后，若当前会话实际提供 `Bash` 和 `present_files`，且为本地默认 Connector 存储配置（默认存储根为 `~/.metaontic-media`，工具返回的 `localPath` 相对该根目录，例如 `images/<versionId>.png`）：用 `Bash` 将 Connector 已生成的真实文件复制到当前会话工作区 `outputs/` 下，使用用户可读的语义文件名和正确扩展名，文件名不得包含 UUID、`..` 或路径分隔符；再调用 `present_files`，传入工作区内文件的绝对路径和当前工作区 `cwd`。
- 复制只用于交付 Connector 已生成的真实图片；不得通过 Shell、脚本、直接 API 或模型调用生成图片、修改画面或绕过 Connector。
- 只有 `present_files` 成功返回且用户实际可查看后，才询问“预览构图、内容是否满意？需要调整哪里？”。无法确认存储根、文件不存在、复制失败或 `present_files` 失败时，明确说明当前宿主无法展示预览，停止要求用户确认构图，不重新提交付费任务。
- 预览未显示时可用 `asset_get` 免费取回一次，仍通过 `present_files` 交付；重复查询已完成任务时重新交付已有图片，不重新计费。
- 用户确认构图满意后，再单独确认是否付费生成 2K；未获明确授权不得提交 final。高清完成后同样复制到工作区并用 `present_files` 交付。最终回复不展示 taskId、UUID 文件名、内部存储目录或技术调试信息。

{{PROMPT}}
