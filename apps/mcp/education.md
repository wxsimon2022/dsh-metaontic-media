# MetaOntic 教育 MCP

备课助手可选的本地 stdio 服务，供 DSH 与 WorkBuddy 在支持自定义 MCP 的环境中使用。支持本地 Word 制作和外研教师平台授权课例整理，独立本地模式无需密钥。基础备课和视频附件工作流不变。

## 本地试用

使用 Node.js 22、pnpm 10.20.0 和本机安装的桌面版 Chrome。仓库根目录执行 pnpm install --frozen-lockfile 和 pnpm pack:education。在单独的本地目录中使用 npm install 加生成的 dist/education 下 tgz 绝对路径安装。不要使用尚未发布的远程包名。安装包只依赖 playwright-core，不包含浏览器。

在宿主自定义 MCP 配置中合并下面的服务项，将参数替换为安装目录中的绝对路径。不要覆盖已有服务。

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

使用测试账号在两端分别核对发现十五个工具、选课、授权、暂停恢复、切换保护、导出与关闭。页面结构、登录和字幕可用性需要实机确认。正式发版独立执行，不随媒体包发布。

## 连接器与诊断

通过 WorkBuddy 连接器管理启用 MetaOntic 教育助手（上架后可用），或使用上面的本地配置，二选一。市场连接器在授权表单中填写 MetaOntic AI API Key，不能在对话中发送。仅在桌面端使用。连接后先检查 education_environment_check，该操作会短暂启动空白 Chrome 窗口。未安装或无法启动时检查桌面环境和安装路径，登录跳转时由教师在专用窗口自行完成。尚未选课、没有播放器、课时切换及参数错误分别返回错误码，不返回浏览器原始异常。

状态含播放百分比、剩余媒体秒数和有效记录数。连续 15 次未读到有效字幕时暂停采样并返回 NO_CAPTIONS，播放器不会自动暂停。请检查字幕轨，必要时提供字幕文件。不要仅依据采样状态判断课堂是否已完整分析。

## 下次继续与本地 Word

- 在个人电脑明确选择保留登录时，education_platform_open 可传 rememberLogin=true。Chrome 专用数据目录为用户主目录下的 MetaOntic/unischool-profile，与日常浏览器隔离。每次复用均需选择该模式。关闭窗口不会清除站点数据。需要清除时先退出站点并关闭专用浏览器，再手动移除该专用目录。共用电脑请使用默认临时窗口。
- 先暂停并导出 JSON，记下文件名与进度。重启后在相同课时手动恢复到该位置，再调用 education_lesson_resume，传 authorized=true、sameLessonConfirmed=true 及文件名去掉 .json 后的 snapshotId。仅读取 MetaOntic/lessons 下程序命名的本地快照。校验网址、时长及进度，不自动跳转。已结束或采样达上限的记录不可续用。未导出部分无法恢复。
- education_document_export 接收 title 与 sections，每节包含 heading 和 body，输出新的可编辑 DOCX，路径同上。可以独立制作教案、课堂分析、逐字稿或作业，无需打开 Chrome。正文为纯文本段落，学生卷和答案须分开传入。不会自动识别或移除误传的答案。手动清理不再需要的文件。

## 本机课件与资料包

- education_slides_export 接收课题 title、年级 grade、学科 subject、目标 goal、可选风格 style 和 slides。每页提供 heading、screen、activity、minutes、notes，可附授权 PNG 数据 URI（illustration，最多 140 万字符）。自动按学段与学科选择风格，或指定简约教学型、精品公开课型、趣味卡通型、国风文化型、科技探索型、学校模板（提供 school 校名，不导入母版）。按估算行宽调整字号与分页，不能替代实际投影检查。
- education_kit_export 另接收 materials，含 board、practice、homework（basic、application、challenge 均为题目和解答列表）与可选 analysis（evidence、findings）。返回独立文件和 ZIP。板书使用单独的离线无头 Chrome。缺少分析或无法生成板书时检查 missing。请只向学生分发检查过的题单。
- education_slide_update 用 deckId、从 1 开始的实际页码 page 和 changes 局部更新，保留总时长，另存新版本。仅支持本工具保留的源数据，不读取用户在 PowerPoint 中的后续修改。源文件 .deck.json 含讲稿、答案及插图，仅在本机保存，按需清理。
- 市场连接器设置 METAONTIC_EDUCATION_AUTH=token 和 METAONTIC_API_KEY。首次工具调用通过 MetaOntic AI 的模型列表接口验证密钥，成功结果在进程内保留五分钟。仅验证密钥，不发送课程内容，不代替外研登录或采集同意。验证失败仍可关闭会话。独立本地配置不启用联网验密。
