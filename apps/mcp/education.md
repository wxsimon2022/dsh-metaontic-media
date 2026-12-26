# MetaOntic Education MCP · 教学设计、PPTX 课件与分层作业

`metaontic-education-mcp` 是备课用的本地 stdio MCP 服务。教师可以让宿主助手整理教材和授权字幕，再导出可编辑的 PowerPoint 课件、Word 教案与配套练习。也可以在本机 Chrome 中查找外研教师平台课例，采集已授权的可见字幕。

[GitHub 项目](https://github.com/wxsimon2022/dsh-metaontic-media) · [备课助手](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/apps/workbuddy/experts/lesson-planner/README.md) · [教育工具定义](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/packages/tools/src/education/tools.ts) · [问题反馈](https://github.com/wxsimon2022/dsh-metaontic-media/issues)

## 可以交付哪些文件？

> 根据这节三年级英语公开课的字幕，设计一堂 40 分钟的课。把教师讲稿对应到课件页码，作业分三层，答案单独给我。

| 目标           | 工具                        | 结果                           |
| -------------- | --------------------------- | ------------------------------ |
| 导出教案或题单 | `education_document_export` | 可编辑 DOCX                    |
| 制作课件       | `education_slides_export`   | 带教师备注的 PPTX              |
| 只改一页       | `education_slide_update`    | 基于本地课件编号另存新版本     |
| 整套备课       | `education_kit_export`      | 独立文件与 ZIP，缺件时列出原因 |

**需要 API Key 或 Chrome 吗？** 独立本地模式制作 Word 和 PPTX 无需密钥或浏览器。WorkBuddy 教育连接器在表单中单独验证 API Key。板书 PNG 和外研平台访问需要本机 Chrome。实录分析报告还需提供已核实的课堂证据和分析。

## 如何接入？

使用 Node.js 22。先用 `npm view metaontic-education-mcp version` 确认目标包可用。若已有可用版本，核对后将下方 `X.Y.Z` 替换为精确版本，合并到支持 stdio 的客户端配置中。

```json
{
  "mcpServers": {
    "metaontic-education": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "metaontic-education-mcp@X.Y.Z"]
    }
  }
}
```

## 从源码本地试用

也可用 pnpm 10.20.0 在仓库根目录执行 `pnpm install --frozen-lockfile` 和 `pnpm pack:education`。在单独目录用 `npm install` 安装 dist/education 下的 tgz。安装包只依赖 playwright-core，不包含浏览器。

选择本地安装时，改用下面的配置，将参数替换为安装目录中的绝对路径。不要覆盖已有服务。

```json
{
  "mcpServers": {
    "metaontic-education": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/node_modules/metaontic-education-mcp/index.js"]
    }
  }
}
```

## 教师操作

1. 例如“在外研小学英语当前页找 Hello 课例，选好后帮我整理课堂提问”。自行登录专用 Chrome，切换到课程页，选择课时。仅支持首页、小学英语分类、数字编号课程及课时链接，当前页最多返回 80 项。动态按钮和其他页面请手动操作。
2. 只授权有权处理的课程。手动播放后启动采样。播放器暂停后采样停止，继续播放原课并请求恢复。同一会话可在原播放器直接续用。切换、刷新或关闭前先导出。每次最多 14400 个采样点。
3. 采样只读正在显示的 HTML 字幕轨，不读取隐藏字幕、下载视频或转写音频。截图需另行明确同意。约每秒采样一次，可能遗漏短句。按分钟聚合并提示疑问句、活动关键词，教学含义由备课助手结合原文核对。跳播、缺字幕、未播放区间以估计范围标注。没有可读字幕时补充授权文字材料。
4. 导出首页会在用户主目录 MetaOntic/lessons 新建 JSON 快照。后续分页取自会话，建议暂停后读取。字幕和截图可能包含个人信息，工具结果会交给宿主处理。请事先取得授权并按需删除本地文件。关闭会话不会删除已导出文件。

## 验收

使用测试账号在两端分别核对发现二十个工具、选课、授权、暂停恢复、切换保护、导出与关闭。页面结构、登录和字幕可用性需要实机确认。正式发版独立执行，不随媒体包发布。

## 连接器与诊断

通过 WorkBuddy 连接器管理启用 MetaOntic 教育助手（上架后可用），或使用上面的本地配置，二选一。市场连接器在授权表单中填写 MetaOntic AI API Key，不能在对话中发送。仅在桌面端使用。连接后先检查 education_environment_check，该操作会短暂启动空白 Chrome 窗口。未安装或无法启动时检查桌面环境和安装路径，登录跳转时由教师在专用窗口自行完成。尚未选课、没有播放器、课时切换及参数错误分别返回错误码，不返回浏览器原始异常。

状态含播放百分比、剩余媒体秒数和有效记录数。连续 15 次未读到有效字幕时暂停采样并返回 NO_CAPTIONS，播放器不会自动暂停。请检查字幕轨，必要时提供字幕文件。不要仅依据采样状态判断课堂是否已完整分析。

## 下次继续与本地 Word

- 在个人电脑明确选择保留登录时，education_platform_open 可传 rememberLogin=true。Chrome 专用数据目录为用户主目录下的 MetaOntic/unischool-profile，与日常浏览器隔离。每次复用均需选择该模式。关闭窗口不会清除站点数据。需要清除时先导出记录并关闭专用浏览器，明确确认后用 education_login_clear 清除专用配置的全部 Cookie 和外研教师站点数据，不删除课件或注销远端账号。共用电脑请使用默认临时窗口。
- 先暂停并导出 JSON，记下文件名与进度。重启后在相同课时手动恢复到该位置，再调用 education_lesson_resume，传 authorized=true、sameLessonConfirmed=true 及文件名去掉 .json 后的 snapshotId。仅读取 MetaOntic/lessons 下程序命名的本地快照。校验网址、时长及进度，不自动跳转。已结束或采样达上限的记录不可续用。未导出部分无法恢复。
- education_document_export 接收 title 与 sections，每节包含 heading 和 body，输出新的可编辑 DOCX，路径同上。可以独立制作教案、课堂分析、逐字稿或作业，无需打开 Chrome。正文为纯文本段落，学生卷和答案须分开传入。不会自动识别或移除误传的答案。手动清理不再需要的文件。

## 本机课件与资料包

- education_slides_export 接收课题 title、年级 grade、学科 subject、目标 goal、可选风格 style 和 slides。每页提供 heading、screen、activity、minutes、notes，可附授权 PNG 数据 URI（illustration，最多 140 万字符）。自动按学段与学科选择风格，或指定简约教学型、精品公开课型、趣味卡通型、国风文化型、科技探索型、学校模板（提供 school 校名，不导入母版）。按估算行宽调整字号与分页，不能替代实际投影检查。
- education_kit_export 另接收 materials，含 board、practice、homework（basic、application、challenge 均为题目和解答列表）与可选 analysis（evidence、findings）。返回独立文件和 ZIP。板书使用单独的离线无头 Chrome。缺少分析或无法生成板书时检查 missing。请只向学生分发检查过的题单。
- education_slide_update 用 deckId、从 1 开始的实际页码 page 和 changes 局部更新，保留总时长，另存新版本。仅支持本工具保留的源数据，不读取用户在 PowerPoint 中的后续修改。源文件 .deck.json 含讲稿、答案及插图，仅在本机保存，按需清理。
- 市场连接器设置 METAONTIC_EDUCATION_AUTH=token 和 METAONTIC_API_KEY。首次工具调用通过 MetaOntic AI 的模型列表接口验证密钥，成功结果在进程内保留五分钟。仅验证密钥，不发送课程内容，不代替外研登录或采集同意。验证失败仍可关闭会话。独立本地配置不启用联网验密。

## English

`metaontic-education-mcp` is a local Model Context Protocol server for lesson planning and differentiated instruction. Run the Node.js 22 stdio server with a verified package version or a locally built archive. The host supplies lesson content. The server exports editable PPTX slides with speaker notes, DOCX worksheets, separate teacher answers and a ZIP bundle.

Standalone document export works offline. Chrome is required for blackboard PNG rendering and authorized Unischool caption sampling. The WorkBuddy connector uses a separate API key form. It does not sign teachers into Unischool or grant access to restricted courses.

### 在浏览器中选课

1. education_login_status 检查窗口，不启动浏览器。closed 时用 education_login_open 打开专用窗口，个人设备保留需同时传 rememberLogin=true 和 personalDeviceConfirmed=true。已有窗口直接继续。
2. login_required 或 reauth_required 时手动登录，education_login_wait 最多等待 15 秒。signed_in 只表示页面显示退出入口。unknown 或超时请手动核对，不能据此推断授权。
3. education_course_search 在当前页筛选课程，用 education_platform_open 沿用登录模式打开所选课程。education_lesson_list 列出课时，education_lesson_select 只打开当前页可见课时，也可手动选择。教师自行播放，字幕采样和截图需另行授权。
