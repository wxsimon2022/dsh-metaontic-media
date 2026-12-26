# MetaOntic Media for WorkBuddy and DeepSeek Harness

[简体中文](README.md) · [Media MCP quickstart](docs/mcp/quickstart.md) · [Education MCP](apps/mcp/education.md) · [Documentation index](llms.txt)

**MetaOntic Media** (`dsh-metaontic-media`) provides four AI assistants for Tencent WorkBuddy and DeepSeek Harness (DSH). Creators can prepare illustrated articles, edit product photos with Seedream and make short videos with Seedance. Teachers can turn authorized classroom transcripts into editable PowerPoint slides, lesson plans and differentiated assignments.

## Which assistant should I use?

| Assistant                                                                     | Example request                                                                                                      | Outputs                                                                                         |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [AI Content Creator](apps/workbuddy/experts/copywriter/README.md)             | Draft a WeChat article about a melon harvest. Show the cover and two illustration concepts before generating images. | Markdown with assets, self-contained HTML with embedded images, or a single MP4 clip            |
| [AI Visual Designer](apps/workbuddy/experts/image-designer/README.md)         | Compare two poster layouts. Keep the packaging and product name intact.                                              | Design options, image previews, optional high-resolution images and resized or compressed files |
| [AI Lesson Planner](apps/workbuddy/experts/lesson-planner/README.md)          | Build a 40-minute English lesson from this transcript. Match the teacher script to the slides.                       | Editable PPTX, DOCX lesson materials, student worksheets and separate answer keys               |
| [Primary English Teacher](apps/workbuddy/experts/metaontic-english/README.md) | Plan a speaking lesson about shopping.                                                                               | Bilingual scripts, slides, lesson plans and tiered worksheets                                   |

## Getting started

- **[WorkBuddy](apps/workbuddy/README.md)** users can search for the Chinese role names AI自媒体创作专家, AI专业视觉设计师, AI教学设计与备课助手 and MetaOntic小学英语教师. Both teaching assistants require the MetaOntic Education marketplace connector in WorkBuddy. The content creator uses the MetaOntic AI connector. The visual designer includes an MCP launch configuration.
- **[DeepSeek Harness](apps/dsh/README.md)** users can choose a preset in the [dsh-metaontic-media plugin](https://www.npmjs.com/package/dsh-metaontic-media).
- **Other MCP clients** can launch [metaontic-media-mcp](https://www.npmjs.com/package/metaontic-media-mcp) over stdio with Node.js 22 and npx. Start with `media_health_check` to check the local service. See the setup guides for [Codex](docs/mcp/clients/codex.md), [Claude Code](docs/mcp/clients/claude-code.md), [Claude Desktop](docs/mcp/clients/claude-desktop.md) and [Cursor](docs/mcp/clients/cursor.md).

## What each MCP server provides

- [Media MCP](apps/mcp/README.md) exposes [26 tools](docs/mcp/tool-contract.json) for image generation and editing, illustrated article assembly, short video generation and asset history. The host model writes the article text.
- [Education MCP](apps/mcp/education.md) exports local PowerPoint and Word files and a lesson ZIP. A classroom analysis report requires evidence from the lesson. Blackboard PNG rendering requires desktop Chrome. Teachers sign in to Unischool separately and authorize caption collection.
- [Python HTTP MCP](apps/mcp-http/README.md) uses FastMCP with Streamable HTTP for health checks, connection testing and model discovery only.

## What needs approval?

Seedream 5.5 is the default image model. Seedream 5.0 Pro is also available in the model catalog. After approval, the image workflow generates a 1K source and a local preview up to 768 pixels on the longest side. The user reviews the composition and separately approves a paid 2K generation. If the preview is missing, retrieve the existing task and present the file again.

Seedance accepts text or a first frame for a single 4–15 second clip at 480p or 720p. Confirm settings and cost before submitting. Retrieve the MP4 from the original asynchronous task.

Model generation and editing may incur charges. Local resizing, compression and version recovery do not call an image model. The WorkBuddy education connector requires a separate API key form. The standalone education server can export files offline. Keep keys out of chats and source control.

These pages describe the source tree. Installed versions, host features and account permissions determine actual availability. Most linked guides are in Chinese.

[Model catalog](packages/shared/src/constants/models.ts) · [Credentials and local files](docs/mcp/authentication.md) · [Troubleshooting](docs/mcp/errors.md) · [Architecture](docs/architecture.md) · [Release guide](docs/release.md)
