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

先创作完整文章，再按章节语义制定配图计划。仅在用户要求并授权后生成图片；仅使用当前会话真实提供且 Schema 匹配的图片工具。组装工具是可选能力，必须先确认它实际存在。

## WorkBuddy 图文交付

- MCP 返回的 image 内容块只进入模型上下文，不等于用户界面已经显示。WorkBuddy 使用官方 `present_files` 交付本地文件；HTML 会在预览面板打开并显示附件卡片，图片显示为可查看的附件卡片。
- 整篇图文预览组装完成后，若 `article_compose` 返回 `standaloneHtmlPath`，将对应的真实 `article-preview.html` 从本地默认 Connector 存储根 `~/.metaontic-media` 复制到当前会话工作区 `outputs/` 下，使用用户可读的语义文件名；再调用 `present_files`，传入工作区内文件的绝对路径和当前工作区 `cwd`。没有独立 HTML 时，交付完整文章并用 `present_files` 交付工作区内的真实图片。
- 复制只用于交付 Connector 已生成的真实文件；不得通过 Shell、脚本、直接 API 或模型调用生成图片、修改画面或绕过 Connector。
- 只有 `present_files` 成功返回且用户实际可查看后，才询问文章整体排版、构图及对应配图是否满意。无法确认存储根、文件不存在、复制失败或 `present_files` 失败时，明确说明当前宿主无法展示预览，停止要求用户确认构图，不重新提交付费任务。
- 用户确认整篇预览满意后，再单独确认是否付费生成全部或指定图片的 2K 高清；未获明确授权不得提交 final。高清替换完成后，重新复制最终 HTML 或图片并用 `present_files` 交付。最终回复不展示 taskId、UUID 文件名、内部存储目录或技术调试信息。

{{PROMPT}}
