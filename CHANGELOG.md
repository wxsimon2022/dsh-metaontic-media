# 更新日志

## v1.0.29

### Fixed 修复

- article_compose 支持在无成功图片时移除 failedSlots 标记，保留其他配图序号。参数错误提示增加字段或行号，图片异常提示补充素材核对与原任务查询方式。

### Added 新增

- 图片设计师支持本地中文排版、品牌模板与系列图片验收。

## v1.0.28

### Changed 变更

- 完善备课助手的错题再练与教案课时编排，保留续页自写备注。
- 媒体 MCP、教育 MCP 和 DSH 改用统一版本标签发布，三包全部验收通过后再更新 latest。

## v1.0.27

### Added 新增

- feat(education): 新增独立 MetaOntic 英语老师及六项小学英语技能 (3583279)
- feat(education): 支持外研专用 Chrome 登录状态检查、复用和可见课时选择 (c1891d2)
- feat(npm): 完善三个发行包的中英文说明、搜索元数据和打包验收 (3d5633d)
- feat(image-designer): 优化系列图授权、多尺寸限重与原版本重交付 (d97c7f1)
- feat(education): 导出可编辑课件与整套备课资料，补齐教育连接器 API Key 授权 (18778b8)
- feat: 支持课堂快照跨进程恢复、可选登录保留与本地 Word 导出 (2be1f66)
- feat: 接入教育 MCP 独立发版和 WorkBuddy 连接器，完善课堂诊断与双端备课引导 (42e487f)
- feat: 为备课助手增加可选外研选课、课堂字幕分段记录和教育 MCP (bd8d2c8)
- feat: 完善三个专家的局部修改、交付核验和备课流程，加快专家独立打包 (0cba8e8)
- feat: 备课助手按需调用 AskUserQuestion 并在缺少弹窗时回退文字选择 (41be1bc)
- feat: 新增双端 MetaOntic备课助手及独立教学验收流程 (4bee010)

### Changed 调整

- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (85df996)
- Merge pull request #48 from wxsimon2022/fix/market-experts-recovery (4f5523c)
- Merge commit '77fc31e' (d125d96)
- chore(release): v1.0.26 (77fc31e)
- init (9ba24ba)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (847e156)
- Merge pull request #47 from wxsimon2022/fix/expert-media-delivery (d857d2a)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (28652f3)
- Merge pull request #46 from wxsimon2022/refactor/package-layout (3f382e0)
- refactor(release): 统一 WorkBuddy 产品目录并支持验收后按目标清理 (e91fe72)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (9cb96c5)
- Merge pull request #45 from wxsimon2022/fix/english-profession (847e629)
- chore(release): v1.0.25 (22c0505)
- chore(release): v1.0.24 (1010006)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (a68f195)
- Merge pull request #44 from wxsimon2022/fix/education-dependency (2fc89b4)
- docs: 兼容性说明冲突段落采用 master 原文 (56838c0)
- 合入 master 的专家命名调整，保留教育连接器声明及兼容性说明 (e24cdc5)
- Merge remote-tracking branch 'origin/master' (c9577a0)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (72d5888)
- Merge pull request #43 from wxsimon2022/feat/english-teacher (f0caac9)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (9783331)
- chore(release): v1.0.23 (01c982b)
- Merge pull request #42 from wxsimon2022/feat/teacher-login (d6e9107)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (fd7e3b6)
- Merge pull request #41 from wxsimon2022/docs/education-connector-copy (8854f83)
- docs(workbuddy): 优化教育连接器的备课场景介绍、示例与授权提示 (8d0522d)
- Merge pull request #40 from wxsimon2022/feat/npm-discovery (8dc559c)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (b7ed284)
- Merge pull request #39 from wxsimon2022/docs/discovery (5b4b413)
- docs: 完善中英文首页、专家检索入口和面向 AI 的文档索引 (cad16d2)
- Merge remote-tracking branch 'origin/master' (a6cbcc7)
- Merge pull request #38 from wxsimon2022/feat/visual-designer-delivery (65e9da7)
- chore(release): v1.0.22 (d8641ac)
- Merge remote-tracking branch 'origin/master' (8418a6b)
- Merge pull request #37 from wxsimon2022/feat/education-deck-kit (2bd2d7e)
- chore(release): v1.0.21 (c899723)
- Merge pull request #36 from wxsimon2022/feat/education-continuity (7ccb223)
- Merge remote-tracking branch 'origin/master' (a70c0bd)
- Merge pull request #35 from wxsimon2022/feat/education-release (08b2191)
- Merge remote-tracking branch 'origin/master' (0e9d61d)
- Merge pull request #34 from wxsimon2022/feat/education-unischool (757b7bb)
- Merge pull request #33 from wxsimon2022/feat/expert-quality-pack (80820dc)
- Merge remote-tracking branch 'origin/master' (815fdb6)
- Merge pull request #32 from wxsimon2022/fix/expert-revised-instructions (1218325)
- Merge pull request #31 from wxsimon2022/feat/lesson-planner-expert (16b1b03)
- init (1e4b333)

### Fixed 修复

- fix(experts): 统一使用市场连接器并完善媒体续作和交付验收 (b6d499a)
- fix(experts): 授权齐备后接续视频和图片任务直至交付 (0a47b97)
- fix(workbuddy): 小学英语专家职业名称改为 MetaOntic小学英语教师 (a5ec247)
- fix(prompts): 统一四个专家的中文名称，去掉品牌与名称间的空格 (62d92c0)
- fix(workbuddy): 两个教学专家声明教育市场连接器并移除自然语言鉴权引导 (6668775)
- fix: 三个专家按最新指令处理过期授权、取消与交付范围 (4825f90)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.26

### Added 新增

- feat(education): 新增独立 MetaOntic 英语老师及六项小学英语技能 (3583279)
- feat(education): 支持外研专用 Chrome 登录状态检查、复用和可见课时选择 (c1891d2)
- feat(npm): 完善三个发行包的中英文说明、搜索元数据和打包验收 (3d5633d)
- feat(image-designer): 优化系列图授权、多尺寸限重与原版本重交付 (d97c7f1)
- feat(education): 导出可编辑课件与整套备课资料，补齐教育连接器 API Key 授权 (18778b8)
- feat: 支持课堂快照跨进程恢复、可选登录保留与本地 Word 导出 (2be1f66)
- feat: 接入教育 MCP 独立发版和 WorkBuddy 连接器，完善课堂诊断与双端备课引导 (42e487f)
- feat: 为备课助手增加可选外研选课、课堂字幕分段记录和教育 MCP (bd8d2c8)
- feat: 完善三个专家的局部修改、交付核验和备课流程，加快专家独立打包 (0cba8e8)
- feat: 备课助手按需调用 AskUserQuestion 并在缺少弹窗时回退文字选择 (41be1bc)
- feat: 新增双端 MetaOntic备课助手及独立教学验收流程 (4bee010)

### Changed 调整

- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (847e156)
- Merge pull request #47 from wxsimon2022/fix/expert-media-delivery (d857d2a)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (28652f3)
- Merge pull request #46 from wxsimon2022/refactor/package-layout (3f382e0)
- refactor(release): 统一 WorkBuddy 产品目录并支持验收后按目标清理 (e91fe72)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (9cb96c5)
- Merge pull request #45 from wxsimon2022/fix/english-profession (847e629)
- chore(release): v1.0.25 (22c0505)
- chore(release): v1.0.24 (1010006)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (a68f195)
- Merge pull request #44 from wxsimon2022/fix/education-dependency (2fc89b4)
- docs: 兼容性说明冲突段落采用 master 原文 (56838c0)
- 合入 master 的专家命名调整，保留教育连接器声明及兼容性说明 (e24cdc5)
- Merge remote-tracking branch 'origin/master' (c9577a0)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (72d5888)
- Merge pull request #43 from wxsimon2022/feat/english-teacher (f0caac9)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (9783331)
- chore(release): v1.0.23 (01c982b)
- Merge pull request #42 from wxsimon2022/feat/teacher-login (d6e9107)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (fd7e3b6)
- Merge pull request #41 from wxsimon2022/docs/education-connector-copy (8854f83)
- docs(workbuddy): 优化教育连接器的备课场景介绍、示例与授权提示 (8d0522d)
- Merge pull request #40 from wxsimon2022/feat/npm-discovery (8dc559c)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (b7ed284)
- Merge pull request #39 from wxsimon2022/docs/discovery (5b4b413)
- docs: 完善中英文首页、专家检索入口和面向 AI 的文档索引 (cad16d2)
- Merge remote-tracking branch 'origin/master' (a6cbcc7)
- Merge pull request #38 from wxsimon2022/feat/visual-designer-delivery (65e9da7)
- chore(release): v1.0.22 (d8641ac)
- Merge remote-tracking branch 'origin/master' (8418a6b)
- Merge pull request #37 from wxsimon2022/feat/education-deck-kit (2bd2d7e)
- chore(release): v1.0.21 (c899723)
- Merge pull request #36 from wxsimon2022/feat/education-continuity (7ccb223)
- Merge remote-tracking branch 'origin/master' (a70c0bd)
- Merge pull request #35 from wxsimon2022/feat/education-release (08b2191)
- Merge remote-tracking branch 'origin/master' (0e9d61d)
- Merge pull request #34 from wxsimon2022/feat/education-unischool (757b7bb)
- Merge pull request #33 from wxsimon2022/feat/expert-quality-pack (80820dc)
- Merge remote-tracking branch 'origin/master' (815fdb6)
- Merge pull request #32 from wxsimon2022/fix/expert-revised-instructions (1218325)
- Merge pull request #31 from wxsimon2022/feat/lesson-planner-expert (16b1b03)
- init (1e4b333)

### Fixed 修复

- fix(experts): 授权齐备后接续视频和图片任务直至交付 (0a47b97)
- fix(workbuddy): 小学英语专家职业名称改为 MetaOntic小学英语教师 (a5ec247)
- fix(prompts): 统一四个专家的中文名称，去掉品牌与名称间的空格 (62d92c0)
- fix(workbuddy): 两个教学专家声明教育市场连接器并移除自然语言鉴权引导 (6668775)
- fix: 三个专家按最新指令处理过期授权、取消与交付范围 (4825f90)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.25

### Added 新增

- feat(education): 新增独立 MetaOntic 英语老师及六项小学英语技能 (3583279)
- feat(education): 支持外研专用 Chrome 登录状态检查、复用和可见课时选择 (c1891d2)
- feat(npm): 完善三个发行包的中英文说明、搜索元数据和打包验收 (3d5633d)
- feat(image-designer): 优化系列图授权、多尺寸限重与原版本重交付 (d97c7f1)
- feat(education): 导出可编辑课件与整套备课资料，补齐教育连接器 API Key 授权 (18778b8)
- feat: 支持课堂快照跨进程恢复、可选登录保留与本地 Word 导出 (2be1f66)
- feat: 接入教育 MCP 独立发版和 WorkBuddy 连接器，完善课堂诊断与双端备课引导 (42e487f)
- feat: 为备课助手增加可选外研选课、课堂字幕分段记录和教育 MCP (bd8d2c8)
- feat: 完善三个专家的局部修改、交付核验和备课流程，加快专家独立打包 (0cba8e8)
- feat: 备课助手按需调用 AskUserQuestion 并在缺少弹窗时回退文字选择 (41be1bc)
- feat: 新增双端 MetaOntic备课助手及独立教学验收流程 (4bee010)

### Changed 调整

- chore(release): v1.0.24 (1010006)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (a68f195)
- Merge pull request #44 from wxsimon2022/fix/education-dependency (2fc89b4)
- docs: 兼容性说明冲突段落采用 master 原文 (56838c0)
- 合入 master 的专家命名调整，保留教育连接器声明及兼容性说明 (e24cdc5)
- Merge remote-tracking branch 'origin/master' (c9577a0)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (72d5888)
- Merge pull request #43 from wxsimon2022/feat/english-teacher (f0caac9)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (9783331)
- chore(release): v1.0.23 (01c982b)
- Merge pull request #42 from wxsimon2022/feat/teacher-login (d6e9107)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (fd7e3b6)
- Merge pull request #41 from wxsimon2022/docs/education-connector-copy (8854f83)
- docs(workbuddy): 优化教育连接器的备课场景介绍、示例与授权提示 (8d0522d)
- Merge pull request #40 from wxsimon2022/feat/npm-discovery (8dc559c)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (b7ed284)
- Merge pull request #39 from wxsimon2022/docs/discovery (5b4b413)
- docs: 完善中英文首页、专家检索入口和面向 AI 的文档索引 (cad16d2)
- Merge remote-tracking branch 'origin/master' (a6cbcc7)
- Merge pull request #38 from wxsimon2022/feat/visual-designer-delivery (65e9da7)
- chore(release): v1.0.22 (d8641ac)
- Merge remote-tracking branch 'origin/master' (8418a6b)
- Merge pull request #37 from wxsimon2022/feat/education-deck-kit (2bd2d7e)
- chore(release): v1.0.21 (c899723)
- Merge pull request #36 from wxsimon2022/feat/education-continuity (7ccb223)
- Merge remote-tracking branch 'origin/master' (a70c0bd)
- Merge pull request #35 from wxsimon2022/feat/education-release (08b2191)
- Merge remote-tracking branch 'origin/master' (0e9d61d)
- Merge pull request #34 from wxsimon2022/feat/education-unischool (757b7bb)
- Merge pull request #33 from wxsimon2022/feat/expert-quality-pack (80820dc)
- Merge remote-tracking branch 'origin/master' (815fdb6)
- Merge pull request #32 from wxsimon2022/fix/expert-revised-instructions (1218325)
- Merge pull request #31 from wxsimon2022/feat/lesson-planner-expert (16b1b03)
- init (1e4b333)

### Fixed 修复

- fix(prompts): 统一四个专家的中文名称，去掉品牌与名称间的空格 (62d92c0)
- fix(workbuddy): 两个教学专家声明教育市场连接器并移除自然语言鉴权引导 (6668775)
- fix: 三个专家按最新指令处理过期授权、取消与交付范围 (4825f90)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.24

### Added 新增

- feat(education): 新增独立 MetaOntic 英语老师及六项小学英语技能 (3583279)
- feat(education): 支持外研专用 Chrome 登录状态检查、复用和可见课时选择 (c1891d2)
- feat(npm): 完善三个发行包的中英文说明、搜索元数据和打包验收 (3d5633d)
- feat(image-designer): 优化系列图授权、多尺寸限重与原版本重交付 (d97c7f1)
- feat(education): 导出可编辑课件与整套备课资料，补齐教育连接器 API Key 授权 (18778b8)
- feat: 支持课堂快照跨进程恢复、可选登录保留与本地 Word 导出 (2be1f66)
- feat: 接入教育 MCP 独立发版和 WorkBuddy 连接器，完善课堂诊断与双端备课引导 (42e487f)
- feat: 为备课助手增加可选外研选课、课堂字幕分段记录和教育 MCP (bd8d2c8)
- feat: 完善三个专家的局部修改、交付核验和备课流程，加快专家独立打包 (0cba8e8)
- feat: 备课助手按需调用 AskUserQuestion 并在缺少弹窗时回退文字选择 (41be1bc)
- feat: 新增双端 MetaOntic备课助手及独立教学验收流程 (4bee010)

### Changed 调整

- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (a68f195)
- Merge pull request #44 from wxsimon2022/fix/education-dependency (2fc89b4)
- docs: 兼容性说明冲突段落采用 master 原文 (56838c0)
- 合入 master 的专家命名调整，保留教育连接器声明及兼容性说明 (e24cdc5)
- Merge remote-tracking branch 'origin/master' (c9577a0)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (72d5888)
- Merge pull request #43 from wxsimon2022/feat/english-teacher (f0caac9)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (9783331)
- chore(release): v1.0.23 (01c982b)
- Merge pull request #42 from wxsimon2022/feat/teacher-login (d6e9107)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (fd7e3b6)
- Merge pull request #41 from wxsimon2022/docs/education-connector-copy (8854f83)
- docs(workbuddy): 优化教育连接器的备课场景介绍、示例与授权提示 (8d0522d)
- Merge pull request #40 from wxsimon2022/feat/npm-discovery (8dc559c)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (b7ed284)
- Merge pull request #39 from wxsimon2022/docs/discovery (5b4b413)
- docs: 完善中英文首页、专家检索入口和面向 AI 的文档索引 (cad16d2)
- Merge remote-tracking branch 'origin/master' (a6cbcc7)
- Merge pull request #38 from wxsimon2022/feat/visual-designer-delivery (65e9da7)
- chore(release): v1.0.22 (d8641ac)
- Merge remote-tracking branch 'origin/master' (8418a6b)
- Merge pull request #37 from wxsimon2022/feat/education-deck-kit (2bd2d7e)
- chore(release): v1.0.21 (c899723)
- Merge pull request #36 from wxsimon2022/feat/education-continuity (7ccb223)
- Merge remote-tracking branch 'origin/master' (a70c0bd)
- Merge pull request #35 from wxsimon2022/feat/education-release (08b2191)
- Merge remote-tracking branch 'origin/master' (0e9d61d)
- Merge pull request #34 from wxsimon2022/feat/education-unischool (757b7bb)
- Merge pull request #33 from wxsimon2022/feat/expert-quality-pack (80820dc)
- Merge remote-tracking branch 'origin/master' (815fdb6)
- Merge pull request #32 from wxsimon2022/fix/expert-revised-instructions (1218325)
- Merge pull request #31 from wxsimon2022/feat/lesson-planner-expert (16b1b03)
- init (1e4b333)

### Fixed 修复

- fix(prompts): 统一四个专家的中文名称，去掉品牌与名称间的空格 (62d92c0)
- fix(workbuddy): 两个教学专家声明教育市场连接器并移除自然语言鉴权引导 (6668775)
- fix: 三个专家按最新指令处理过期授权、取消与交付范围 (4825f90)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.23

### Added 新增

- feat(npm): 完善三个发行包的中英文说明、搜索元数据和打包验收 (3d5633d)
- feat(image-designer): 优化系列图授权、多尺寸限重与原版本重交付 (d97c7f1)
- feat(education): 导出可编辑课件与整套备课资料，补齐教育连接器 API Key 授权 (18778b8)
- feat: 支持课堂快照跨进程恢复、可选登录保留与本地 Word 导出 (2be1f66)
- feat: 接入教育 MCP 独立发版和 WorkBuddy 连接器，完善课堂诊断与双端备课引导 (42e487f)
- feat: 为备课助手增加可选外研选课、课堂字幕分段记录和教育 MCP (bd8d2c8)
- feat: 完善三个专家的局部修改、交付核验和备课流程，加快专家独立打包 (0cba8e8)
- feat: 备课助手按需调用 AskUserQuestion 并在缺少弹窗时回退文字选择 (41be1bc)
- feat: 新增双端 MetaOntic备课助手及独立教学验收流程 (4bee010)

### Changed 调整

- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (fd7e3b6)
- Merge pull request #41 from wxsimon2022/docs/education-connector-copy (8854f83)
- docs(workbuddy): 优化教育连接器的备课场景介绍、示例与授权提示 (8d0522d)
- Merge pull request #40 from wxsimon2022/feat/npm-discovery (8dc559c)
- Merge branch 'master' of https://github.com/wxsimon2022/dsh-metaontic-media (b7ed284)
- Merge pull request #39 from wxsimon2022/docs/discovery (5b4b413)
- docs: 完善中英文首页、专家检索入口和面向 AI 的文档索引 (cad16d2)
- Merge remote-tracking branch 'origin/master' (a6cbcc7)
- Merge pull request #38 from wxsimon2022/feat/visual-designer-delivery (65e9da7)
- chore(release): v1.0.22 (d8641ac)
- Merge remote-tracking branch 'origin/master' (8418a6b)
- Merge pull request #37 from wxsimon2022/feat/education-deck-kit (2bd2d7e)
- chore(release): v1.0.21 (c899723)
- Merge pull request #36 from wxsimon2022/feat/education-continuity (7ccb223)
- Merge remote-tracking branch 'origin/master' (a70c0bd)
- Merge pull request #35 from wxsimon2022/feat/education-release (08b2191)
- Merge remote-tracking branch 'origin/master' (0e9d61d)
- Merge pull request #34 from wxsimon2022/feat/education-unischool (757b7bb)
- Merge pull request #33 from wxsimon2022/feat/expert-quality-pack (80820dc)
- Merge remote-tracking branch 'origin/master' (815fdb6)
- Merge pull request #32 from wxsimon2022/fix/expert-revised-instructions (1218325)
- Merge pull request #31 from wxsimon2022/feat/lesson-planner-expert (16b1b03)
- init (1e4b333)

### Fixed 修复

- fix: 三个专家按最新指令处理过期授权、取消与交付范围 (4825f90)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.22

### Added 新增

- feat(education): 导出可编辑课件与整套备课资料，补齐教育连接器 API Key 授权 (18778b8)
- feat: 支持课堂快照跨进程恢复、可选登录保留与本地 Word 导出 (2be1f66)
- feat: 接入教育 MCP 独立发版和 WorkBuddy 连接器，完善课堂诊断与双端备课引导 (42e487f)
- feat: 为备课助手增加可选外研选课、课堂字幕分段记录和教育 MCP (bd8d2c8)
- feat: 完善三个专家的局部修改、交付核验和备课流程，加快专家独立打包 (0cba8e8)
- feat: 备课助手按需调用 AskUserQuestion 并在缺少弹窗时回退文字选择 (41be1bc)
- feat: 新增双端 MetaOntic备课助手及独立教学验收流程 (4bee010)

### Changed 调整

- Merge remote-tracking branch 'origin/master' (8418a6b)
- Merge pull request #37 from wxsimon2022/feat/education-deck-kit (2bd2d7e)
- chore(release): v1.0.21 (c899723)
- Merge pull request #36 from wxsimon2022/feat/education-continuity (7ccb223)
- Merge remote-tracking branch 'origin/master' (a70c0bd)
- Merge pull request #35 from wxsimon2022/feat/education-release (08b2191)
- Merge remote-tracking branch 'origin/master' (0e9d61d)
- Merge pull request #34 from wxsimon2022/feat/education-unischool (757b7bb)
- Merge pull request #33 from wxsimon2022/feat/expert-quality-pack (80820dc)
- Merge remote-tracking branch 'origin/master' (815fdb6)
- Merge pull request #32 from wxsimon2022/fix/expert-revised-instructions (1218325)
- Merge pull request #31 from wxsimon2022/feat/lesson-planner-expert (16b1b03)
- init (1e4b333)

### Fixed 修复

- fix: 三个专家按最新指令处理过期授权、取消与交付范围 (4825f90)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.21

### Added 新增

- feat: 接入教育 MCP 独立发版和 WorkBuddy 连接器，完善课堂诊断与双端备课引导 (42e487f)
- feat: 为备课助手增加可选外研选课、课堂字幕分段记录和教育 MCP (bd8d2c8)
- feat: 完善三个专家的局部修改、交付核验和备课流程，加快专家独立打包 (0cba8e8)
- feat: 备课助手按需调用 AskUserQuestion 并在缺少弹窗时回退文字选择 (41be1bc)
- feat: 新增双端 MetaOntic备课助手及独立教学验收流程 (4bee010)

### Changed 调整

- Merge remote-tracking branch 'origin/master' (a70c0bd)
- Merge pull request #35 from wxsimon2022/feat/education-release (08b2191)
- Merge remote-tracking branch 'origin/master' (0e9d61d)
- Merge pull request #34 from wxsimon2022/feat/education-unischool (757b7bb)
- Merge pull request #33 from wxsimon2022/feat/expert-quality-pack (80820dc)
- Merge remote-tracking branch 'origin/master' (815fdb6)
- Merge pull request #32 from wxsimon2022/fix/expert-revised-instructions (1218325)
- Merge pull request #31 from wxsimon2022/feat/lesson-planner-expert (16b1b03)
- init (1e4b333)

### Fixed 修复

- fix: 三个专家按最新指令处理过期授权、取消与交付范围 (4825f90)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.20

### Added 新增

- feat: unify WorkBuddy expert MCP release preflight (afc7bd3)
- feat: 图片设计师生图前集中确认创作规格 (8dce8fd)
- feat: 统一视频模型偏好与跨会话任务恢复 (f4b9208)

### Changed 调整

- Merge pull request #30 from wxsimon2022/fix/connector-approved-stability (dd09a7e)
- Merge pull request #29 from wxsimon2022/fix/workbuddy-published-connector (9bef0ae)
- merge: 合并 WorkBuddy 审核检查并保留交互式确认 (a51f31b)
- init (7390e8e)
- Merge pull request #28 from wxsimon2022/fix/workbuddy-expert-review-guard (d6d5768)
- chore(release): v1.0.19 (07d7034)
- test: align copywriter illustration prompt assertion (799ff10)
- chore(release): v1.0.18 (905acdb)
- init (7ea874f)
- docs(release): include expert preflight in v1.0.17 (ed38884)
- Merge remote-tracking branch 'origin/master' (ef68f94)
- chore(release): v1.0.17 (b99ba6a)
- Merge pull request #27 from wxsimon2022/feat/expert-mcp-preflight (564f12f)
- Merge master release 1.0.16 without changing the release version (944c31e)
- Merge remote-tracking branch 'origin/master' (2971f9c)
- init (07ed988)
- Merge pull request #26 from wxsimon2022/test/expert-scenario-evaluation (d8dc5f9)
- test(experts): add shared scenario evaluation and host trace review (d80cb3e)
- Merge pull request #25 from wxsimon2022/refactor/expert-creative-workflows (4dba711)
- refactor(experts): unify creative workflows and intent-based capability contracts (a39f247)
- Merge pull request #24 from wxsimon2022/feat/image-designer-spec-confirmation (7e6856e)
- init (e9c0056)
- init (fc8c467)
- init (05389b3)
- Merge remote-tracking branch 'origin/master' (6bacdb3)
- Merge pull request #23 from wxsimon2022/fix/image-designer-inline-mcp (35d3357)
- Merge branch 'master' of github.com:wxsimon2022/dsh-metaontic-media (8ad98c4)
- Merge pull request #22 from wxsimon2022/feat/video-model-task-recovery (4b261e4)

### Fixed 修复

- fix: 完善连接器审核后的凭证、任务与发布验收 (a790962)
- fix: resolve compatible published WorkBuddy MCP and pin npm registry (3b5dbf9)
- fix: harden WorkBuddy expert review and release checks (d654856)
- fix(experts): prefer interactive confirmation and clarify connector copy (c746e1a)
- fix(experts): allow authorized host image fallback (dab3b24)
- fix: 图片设计师内置精确版本 MCP 并验证独立启动 (80531b9)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.19

### Added 新增

- feat: unify WorkBuddy expert MCP release preflight (afc7bd3)
- feat: 图片设计师生图前集中确认创作规格 (8dce8fd)
- feat: 统一视频模型偏好与跨会话任务恢复 (f4b9208)

### Changed 调整

- test: align copywriter illustration prompt assertion (799ff10)
- chore(release): v1.0.18 (905acdb)
- init (7ea874f)
- docs(release): include expert preflight in v1.0.17 (ed38884)
- Merge remote-tracking branch 'origin/master' (ef68f94)
- chore(release): v1.0.17 (b99ba6a)
- Merge pull request #27 from wxsimon2022/feat/expert-mcp-preflight (564f12f)
- Merge master release 1.0.16 without changing the release version (944c31e)
- Merge remote-tracking branch 'origin/master' (2971f9c)
- init (07ed988)
- Merge pull request #26 from wxsimon2022/test/expert-scenario-evaluation (d8dc5f9)
- test(experts): add shared scenario evaluation and host trace review (d80cb3e)
- Merge pull request #25 from wxsimon2022/refactor/expert-creative-workflows (4dba711)
- refactor(experts): unify creative workflows and intent-based capability contracts (a39f247)
- Merge pull request #24 from wxsimon2022/feat/image-designer-spec-confirmation (7e6856e)
- init (e9c0056)
- init (fc8c467)
- init (05389b3)
- Merge remote-tracking branch 'origin/master' (6bacdb3)
- Merge pull request #23 from wxsimon2022/fix/image-designer-inline-mcp (35d3357)
- Merge branch 'master' of github.com:wxsimon2022/dsh-metaontic-media (8ad98c4)
- Merge pull request #22 from wxsimon2022/feat/video-model-task-recovery (4b261e4)

### Fixed 修复

- fix(experts): prefer interactive confirmation and clarify connector copy (c746e1a)
- fix(experts): allow authorized host image fallback (dab3b24)
- fix: 图片设计师内置精确版本 MCP 并验证独立启动 (80531b9)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.18

### Added 新增

- feat: unify WorkBuddy expert MCP release preflight (afc7bd3)
- feat: 图片设计师生图前集中确认创作规格 (8dce8fd)
- feat: 统一视频模型偏好与跨会话任务恢复 (f4b9208)

### Changed 调整

- init (7ea874f)
- docs(release): include expert preflight in v1.0.17 (ed38884)
- Merge remote-tracking branch 'origin/master' (ef68f94)
- chore(release): v1.0.17 (b99ba6a)
- Merge pull request #27 from wxsimon2022/feat/expert-mcp-preflight (564f12f)
- Merge master release 1.0.16 without changing the release version (944c31e)
- Merge remote-tracking branch 'origin/master' (2971f9c)
- init (07ed988)
- Merge pull request #26 from wxsimon2022/test/expert-scenario-evaluation (d8dc5f9)
- test(experts): add shared scenario evaluation and host trace review (d80cb3e)
- Merge pull request #25 from wxsimon2022/refactor/expert-creative-workflows (4dba711)
- refactor(experts): unify creative workflows and intent-based capability contracts (a39f247)
- Merge pull request #24 from wxsimon2022/feat/image-designer-spec-confirmation (7e6856e)
- init (e9c0056)
- init (fc8c467)
- init (05389b3)
- Merge remote-tracking branch 'origin/master' (6bacdb3)
- Merge pull request #23 from wxsimon2022/fix/image-designer-inline-mcp (35d3357)
- Merge branch 'master' of github.com:wxsimon2022/dsh-metaontic-media (8ad98c4)
- Merge pull request #22 from wxsimon2022/feat/video-model-task-recovery (4b261e4)

### Fixed 修复

- fix(experts): prefer interactive confirmation and clarify connector copy (c746e1a)
- fix(experts): allow authorized host image fallback (dab3b24)
- fix: 图片设计师内置精确版本 MCP 并验证独立启动 (80531b9)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.17

### Added 新增

- feat: unify WorkBuddy expert MCP release preflight (afc7bd3)
- feat: 图片设计师生图前集中确认创作规格 (8dce8fd)
- feat: 统一视频模型偏好与跨会话任务恢复 (f4b9208)

### Changed 调整

- Merge remote-tracking branch 'origin/master' (ef68f94)
- Merge pull request #27 from wxsimon2022/feat/expert-mcp-preflight (564f12f)
- Merge master release 1.0.16 without changing the release version (944c31e)
- Merge remote-tracking branch 'origin/master' (2971f9c)
- init (07ed988)
- Merge pull request #26 from wxsimon2022/test/expert-scenario-evaluation (d8dc5f9)
- test(experts): add shared scenario evaluation and host trace review (d80cb3e)
- Merge pull request #25 from wxsimon2022/refactor/expert-creative-workflows (4dba711)
- refactor(experts): unify creative workflows and intent-based capability contracts (a39f247)
- Merge pull request #24 from wxsimon2022/feat/image-designer-spec-confirmation (7e6856e)
- init (e9c0056)
- init (fc8c467)
- init (05389b3)
- Merge remote-tracking branch 'origin/master' (6bacdb3)
- Merge pull request #23 from wxsimon2022/fix/image-designer-inline-mcp (35d3357)
- Merge branch 'master' of github.com:wxsimon2022/dsh-metaontic-media (8ad98c4)
- Merge pull request #22 from wxsimon2022/feat/video-model-task-recovery (4b261e4)

### Fixed 修复

- fix(experts): allow authorized host image fallback (dab3b24)
- fix: 图片设计师内置精确版本 MCP 并验证独立启动 (80531b9)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.16

### Added 新增

- feat: 图片设计师生图前集中确认创作规格 (8dce8fd)
- feat: 统一视频模型偏好与跨会话任务恢复 (f4b9208)

### Changed 调整

- Merge pull request #25 from wxsimon2022/refactor/expert-creative-workflows (4dba711)
- refactor(experts): unify creative workflows and intent-based capability contracts (a39f247)
- Merge pull request #24 from wxsimon2022/feat/image-designer-spec-confirmation (7e6856e)
- init (e9c0056)
- init (fc8c467)
- init (05389b3)
- Merge remote-tracking branch 'origin/master' (6bacdb3)
- Merge pull request #23 from wxsimon2022/fix/image-designer-inline-mcp (35d3357)
- Merge branch 'master' of github.com:wxsimon2022/dsh-metaontic-media (8ad98c4)
- Merge pull request #22 from wxsimon2022/feat/video-model-task-recovery (4b261e4)

### Fixed 修复

- fix: 图片设计师内置精确版本 MCP 并验证独立启动 (80531b9)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.15

### Added 新增

- feat: 完善 MetaOntic AI 连接器视频能力展示与验收 (5193a1d)
- feat: integrate Seedance single-clip video tasks into media assistant (26ffd5c)
- feat(experts): add MetaOntic image designer to DSH and WorkBuddy (393a25e)

### Changed 调整

- Merge branch 'master' of github.com:wxsimon2022/dsh-metaontic-media (01de3a7)
- Merge pull request #21 from wxsimon2022/feat/connector-video-capabilities (c174eb5)
- Merge remote-tracking branch 'origin/master' (c4e4cfa)
- Merge pull request #20 from wxsimon2022/fix/image-designer-review-compliance (4380d9d)
- Merge pull request #19 from wxsimon2022/feat/seedance-video-integration (b2dc499)
- chore(release): v1.0.14 (3dfcf87)
- Merge pull request #18 from wxsimon2022/feat/image-designer-expert (59dc3df)
- init (daf432f)
- Merge pull request #17 from wxsimon2022/refactor/multi-expert-connector (aa77df4)
- refactor: 支持多专家和多连接器独立构建及发版 (4239475)
- Merge pull request #16 from wxsimon2022/perf/release-pipeline (3c16d56)
- perf(release): streamline target builds, verification and CI (41857eb)
- init (17e0086)
- init (f79f1b4)
- init (86f64bf)

### Fixed 修复

- fix: limit invitation-link remediation to expert conversations (7230dc4)
- fix: clarify image designer authorization and connector recovery for expert review (add0c73)
- fix(release): isolate combined target dry-run tests (8a792fa)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.14

### Added 新增

- feat(experts): add MetaOntic image designer to DSH and WorkBuddy (393a25e)

### Changed 调整

- Merge pull request #18 from wxsimon2022/feat/image-designer-expert (59dc3df)
- init (daf432f)
- Merge pull request #17 from wxsimon2022/refactor/multi-expert-connector (aa77df4)
- refactor: 支持多专家和多连接器独立构建及发版 (4239475)
- Merge pull request #16 from wxsimon2022/perf/release-pipeline (3c16d56)
- perf(release): streamline target builds, verification and CI (41857eb)
- init (17e0086)
- init (f79f1b4)
- init (86f64bf)

### Fixed 修复

- fix(release): isolate combined target dry-run tests (8a792fa)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.13

### Added 新增

- feat(expert): refresh creator branding, conversation prompts and white avatar (0bd4c3d)
- feat(creation): require professional visual design consultation before image generation (0c81b05)

### Changed 调整

- Merge pull request #15 from wxsimon2022/feat/expert-brand-refresh (9302177)
- init (251b957)
- Merge remote-tracking branch 'origin/master' (1ac3667)
- init (11d40e5)
- Merge pull request #14 from wxsimon2022/feat/professional-visual-design (de9ac92)
- chore(release): v1.0.12 (0751c6b)
- Merge remote-tracking branch 'origin/master' (d478ef9)
- Merge pull request #13 from wxsimon2022/fix/image-task-recovery (9f8595c)
- test(image): allow packed cross-process recovery test startup budget (9590053)

### Fixed 修复

- fix(image): recover asynchronous image tasks without duplicate submissions (d11f2b1)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.12

### Added 新增

### Changed 调整

- Merge remote-tracking branch 'origin/master' (d478ef9)
- Merge pull request #13 from wxsimon2022/fix/image-task-recovery (9f8595c)
- test(image): allow packed cross-process recovery test startup budget (9590053)

### Fixed 修复

- fix(image): recover asynchronous image tasks without duplicate submissions (d11f2b1)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.11

### Added 新增

### Changed 调整

- Merge pull request #12 from wxsimon2022/fix/workbuddy-local-media-delivery (d92f1d2)
- init (35ef83f)
- init (6440712)
- init (ed6da2d)
- init (01b529e)
- init (a9d1901)
- init (f07f566)
- init (fac33c5)
- Merge pull request #11 from wxsimon2022/fix/workbuddy-image-preview (3e72c4c)
- init (a7bfe82)
- init (3868c30)
- init (b18445a)
- init (8b74148)
- init (a3c3251)
- init (713d266)
- init (3936f7a)
- init (15fa66a)
- init (4834386)
- init (71aab6f)
- init (61893c1)

### Fixed 修复

- fix: deliver pinned media versions through local MCP (fd5f4c2)
- fix: deliver WorkBuddy image previews via workspace files (fb108bb)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.9

### Added 新增

- feat: 完整图文预览与独立 HTML 交付 (1ce3be4)
- feat: 图片异步取件与预览确认后高清创作 (65edb74)
- feat: 优化生图比例校正与原生清晰度验收 (f0ccb0d)
- feat: 完善双端创作助手图片模型交互与连接器更新指引 (8b6ca06)
- feat: add workspace history, favorites, editable asset references, account visibility and article styling (d9d99ff)
- feat: default to Seedream 5.5 for generation and edits; keep explicit model selection (9a07db2)
- feat: reuse saved illustrations, recover originals and manage article versions across hosts (7f148b2)

### Changed 调整

- Merge pull request #10 from wxsimon2022/feat/image-generation-output-quality (cf3aa6f)
- Merge remote-tracking branch 'origin/master' (50817bf)
- 增加专家 (15278b6)
- 增加专家 (c1a4f4e)
- Merge pull request #9 from wxsimon2022/feat/expert-image-model-selection (08ca016)
- 增加专家 (0f0d176)
- 增加专家 (dddd9d6)
- Merge remote-tracking branch 'origin/master' (8b46a06)
- 增加专家 (9fa468f)
- 增加专家 (6e817ff)
- Merge pull request #8 from wxsimon2022/fix/connector-npm-version-resolution (8cd0015)
- Merge pull request #7 from wxsimon2022/fix/workbuddy-expert-branding (add5d0f)
- Merge pull request #6 from wxsimon2022/fix/workbuddy-expert-branding (06c99af)
- Merge pull request #5 from wxsimon2022/docs/capability-readmes (8d79b25)
- docs: simplify capability lists to satisfy Markdown formatting (d3f5a0b)
- docs: describe current capabilities across all modules (0233945)
- Merge pull request #4 from wxsimon2022/feat/workspace-history-and-creation (876a072)
- Merge pull request #3 from wxsimon2022/fix/article-reuse-history-recovery (99a29a0)
- test: extend tool contract with four article operations and assert result fields (49bbfd5)
- Merge pull request #2 from wxsimon2022/fix/article-and-connector-integrity (be492ac)
- test: compare saved image bytes natively across all seven aspect ratios (14e4403)
- test: assert unmet image requirements in cross-host integration checks (f1dd835)
- 增加专家 (67036ed)
- 增加专家 (062a070)
- 增加专家 (51a4e4f)
- chore(release): v1.0.7 (678cd18)
- 修复密钥保存前验证 (2f7fe8a)
- 增加专家 (e5b84bf)
- 增加专家 (267e012)
- 增加专家 (ba8abc7)
- 增加专家 (9838faa)
- 增加专家 (52a488a)
- 增加专家 (66ef6c5)
- 增加专家 (f68a9ec)
- 增加专家 (0d6f649)
- 增加专家 (3fc9b82)
- 增加专家 (e11d129)
- 增加专家 (1f7d216)
- 增加专家 (0b1416d)
- 增加专家 (71ac3ce)
- 增加专家 (ec68dc8)
- 增加专家 (0891342)
- 增加专家 (2f832e1)
- 增加专家 (6ee2c42)
- 增加专家 (f4d8d89)
- 增加专家 (e2e4eb5)
- 增加专家 (a81a0f1)
- 增加专家 (80ee20c)
- 增加专家 (7a98497)
- 增加专家 (0c31655)
- 增加专家 (98d19c9)
- 增加专家 (6e00172)
- 增加专家 (4d99577)
- 增加专家 (b948ab6)
- 增加专家 (ec070f8)
- 增加专家 (4625346)
- 增加专家 (27683e0)
- 增加专家 (53b34e6)
- 增加专家 (6356954)
- 增加专家 (7bdffac)
- 增加专家 (6942e1c)
- 增加专家 (07959fb)
- 增加专家 (a2322ee)
- 增加专家 (0fb249b)
- 增加专家 (7b31ed2)
- 增加专家 (adddf3c)
- 增加专家 (dfba7c4)
- 增加专家 (970f7f1)
- 增加专家 (76e5be7)
- 增加专家 (7fc82d7)
- 增加专家 (a73e5ae)
- 增加专家 (444d5d1)
- 增加专家 (64dfdb1)
- 增加专家 (1002db3)
- 增加专家 (56000eb)
- 增加专家 (ee84eae)
- 增加专家 (56f705e)
- 增加专家 (604cbdb)
- 增加专家 (b58dc5a)
- 增加专家 (513ec0d)
- 增加专家 (1198642)
- 增加专家 (8b4d621)
- 增加专家 (d733e26)
- 增加专家 (583ce92)
- 增加专家 (70fa948)
- 增加专家 (0e6db45)
- 增加专家 (c98769d)
- 增加专家 (9195e81)
- 增加专家 (b406ce2)
- 增加专家 (97e5eb5)
- 增加专家 (330b53e)
- 增加专家 (07a6d88)
- 增加专家 (e10cf1a)
- 增加专家 (1a2cbcc)
- 增加专家 (e162fda)
- 增加专家 (3f54ca5)
- 增加专家 (42dbfe9)
- 增加专家 (2c96222)
- 增加专家 (39c54b5)
- 增加专家 (0b19622)
- 增加专家 (92b5e28)
- 增加专家 (caf4fd1)
- 增加专家 (29949e1)
- 增加专家 (7f1a7be)
- 新增双端软文写作助手并将统一版本升至 1.0.3 (67a196e)
- 更新logo (76f5482)
- 更新logo (4dfd66a)
- 更新logo (ceea07a)
- 更新logo (c1530c7)
- 发布 1.0.2，完善 DSH 模型设置、凭证验证和版本管理 (c7163fa)
- up (40f8c9c)
- 发布 1.0.1，统一双端健康检查并独立打包 WorkBuddy 技能和连接器 (2a2fefe)
- up (3f00996)
- Delete .idea directory (e14fa91)
- up (e281d7a)

### Fixed 修复

- fix(release): resolve published MCP version for independent connector delivery (2c7ace7)
- fix: align connector metadata release checks (888fe10)
- fix: restore expert profession branding (40238aa)
- fix: synchronize shared expert branding and connector capability descriptions (a9a5893)
- fix: unify WorkBuddy expert branding and capability descriptions (ef9807c)
- fix: narrow image-only search fields and stabilize ISO time filter schema (420b056)
- fix: preserve article consistency and verify versioned Connector deliveries (0ad3690)
- fix(ci): assert exact MCP launch arguments from project version and format repack script (b3ffd1c)
- fix(release): verify and seal Connector alongside MCP, restore delivery and fix clean CI prompt resolution (477e1c6)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.8

### Added 新增

- feat: add workspace history, favorites, editable asset references, account visibility and article styling (d9d99ff)
- feat: default to Seedream 5.5 for generation and edits; keep explicit model selection (9a07db2)
- feat: reuse saved illustrations, recover originals and manage article versions across hosts (7f148b2)

### Changed 调整

- Merge remote-tracking branch 'origin/master' (8b46a06)
- 增加专家 (9fa468f)
- 增加专家 (6e817ff)
- Merge pull request #8 from wxsimon2022/fix/connector-npm-version-resolution (8cd0015)
- Merge pull request #7 from wxsimon2022/fix/workbuddy-expert-branding (add5d0f)
- Merge pull request #6 from wxsimon2022/fix/workbuddy-expert-branding (06c99af)
- Merge pull request #5 from wxsimon2022/docs/capability-readmes (8d79b25)
- docs: simplify capability lists to satisfy Markdown formatting (d3f5a0b)
- docs: describe current capabilities across all modules (0233945)
- Merge pull request #4 from wxsimon2022/feat/workspace-history-and-creation (876a072)
- Merge pull request #3 from wxsimon2022/fix/article-reuse-history-recovery (99a29a0)
- test: extend tool contract with four article operations and assert result fields (49bbfd5)
- Merge pull request #2 from wxsimon2022/fix/article-and-connector-integrity (be492ac)
- test: compare saved image bytes natively across all seven aspect ratios (14e4403)
- test: assert unmet image requirements in cross-host integration checks (f1dd835)
- 增加专家 (67036ed)
- 增加专家 (062a070)
- 增加专家 (51a4e4f)
- chore(release): v1.0.7 (678cd18)
- 修复密钥保存前验证 (2f7fe8a)
- 增加专家 (e5b84bf)
- 增加专家 (267e012)
- 增加专家 (ba8abc7)
- 增加专家 (9838faa)
- 增加专家 (52a488a)
- 增加专家 (66ef6c5)
- 增加专家 (f68a9ec)
- 增加专家 (0d6f649)
- 增加专家 (3fc9b82)
- 增加专家 (e11d129)
- 增加专家 (1f7d216)
- 增加专家 (0b1416d)
- 增加专家 (71ac3ce)
- 增加专家 (ec68dc8)
- 增加专家 (0891342)
- 增加专家 (2f832e1)
- 增加专家 (6ee2c42)
- 增加专家 (f4d8d89)
- 增加专家 (e2e4eb5)
- 增加专家 (a81a0f1)
- 增加专家 (80ee20c)
- 增加专家 (7a98497)
- 增加专家 (0c31655)
- 增加专家 (98d19c9)
- 增加专家 (6e00172)
- 增加专家 (4d99577)
- 增加专家 (b948ab6)
- 增加专家 (ec070f8)
- 增加专家 (4625346)
- 增加专家 (27683e0)
- 增加专家 (53b34e6)
- 增加专家 (6356954)
- 增加专家 (7bdffac)
- 增加专家 (6942e1c)
- 增加专家 (07959fb)
- 增加专家 (a2322ee)
- 增加专家 (0fb249b)
- 增加专家 (7b31ed2)
- 增加专家 (adddf3c)
- 增加专家 (dfba7c4)
- 增加专家 (970f7f1)
- 增加专家 (76e5be7)
- 增加专家 (7fc82d7)
- 增加专家 (a73e5ae)
- 增加专家 (444d5d1)
- 增加专家 (64dfdb1)
- 增加专家 (1002db3)
- 增加专家 (56000eb)
- 增加专家 (ee84eae)
- 增加专家 (56f705e)
- 增加专家 (604cbdb)
- 增加专家 (b58dc5a)
- 增加专家 (513ec0d)
- 增加专家 (1198642)
- 增加专家 (8b4d621)
- 增加专家 (d733e26)
- 增加专家 (583ce92)
- 增加专家 (70fa948)
- 增加专家 (0e6db45)
- 增加专家 (c98769d)
- 增加专家 (9195e81)
- 增加专家 (b406ce2)
- 增加专家 (97e5eb5)
- 增加专家 (330b53e)
- 增加专家 (07a6d88)
- 增加专家 (e10cf1a)
- 增加专家 (1a2cbcc)
- 增加专家 (e162fda)
- 增加专家 (3f54ca5)
- 增加专家 (42dbfe9)
- 增加专家 (2c96222)
- 增加专家 (39c54b5)
- 增加专家 (0b19622)
- 增加专家 (92b5e28)
- 增加专家 (caf4fd1)
- 增加专家 (29949e1)
- 增加专家 (7f1a7be)
- 新增双端软文写作助手并将统一版本升至 1.0.3 (67a196e)
- 更新logo (76f5482)
- 更新logo (4dfd66a)
- 更新logo (ceea07a)
- 更新logo (c1530c7)
- 发布 1.0.2，完善 DSH 模型设置、凭证验证和版本管理 (c7163fa)
- up (40f8c9c)
- 发布 1.0.1，统一双端健康检查并独立打包 WorkBuddy 技能和连接器 (2a2fefe)
- up (3f00996)
- Delete .idea directory (e14fa91)
- up (e281d7a)

### Fixed 修复

- fix(release): resolve published MCP version for independent connector delivery (2c7ace7)
- fix: align connector metadata release checks (888fe10)
- fix: restore expert profession branding (40238aa)
- fix: synchronize shared expert branding and connector capability descriptions (a9a5893)
- fix: unify WorkBuddy expert branding and capability descriptions (ef9807c)
- fix: narrow image-only search fields and stabilize ISO time filter schema (420b056)
- fix: preserve article consistency and verify versioned Connector deliveries (0ad3690)
- fix(ci): assert exact MCP launch arguments from project version and format repack script (b3ffd1c)
- fix(release): verify and seal Connector alongside MCP, restore delivery and fix clean CI prompt resolution (477e1c6)

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

## v1.0.7

### Added 新增

### Changed 调整

- 修复密钥保存前验证 (2f7fe8a)
- 增加专家 (e5b84bf)
- 增加专家 (267e012)
- 增加专家 (ba8abc7)
- 增加专家 (9838faa)
- 增加专家 (52a488a)
- 增加专家 (66ef6c5)
- 增加专家 (f68a9ec)
- 增加专家 (0d6f649)
- 增加专家 (3fc9b82)
- 增加专家 (e11d129)
- 增加专家 (1f7d216)
- 增加专家 (0b1416d)
- 增加专家 (71ac3ce)
- 增加专家 (ec68dc8)
- 增加专家 (0891342)
- 增加专家 (2f832e1)
- 增加专家 (6ee2c42)
- 增加专家 (f4d8d89)
- 增加专家 (e2e4eb5)
- 增加专家 (a81a0f1)
- 增加专家 (80ee20c)
- 增加专家 (7a98497)
- 增加专家 (0c31655)
- 增加专家 (98d19c9)
- 增加专家 (6e00172)
- 增加专家 (4d99577)
- 增加专家 (b948ab6)
- 增加专家 (ec070f8)
- 增加专家 (4625346)
- 增加专家 (27683e0)
- 增加专家 (53b34e6)
- 增加专家 (6356954)
- 增加专家 (7bdffac)
- 增加专家 (6942e1c)
- 增加专家 (07959fb)
- 增加专家 (a2322ee)
- 增加专家 (0fb249b)
- 增加专家 (7b31ed2)
- 增加专家 (adddf3c)
- 增加专家 (dfba7c4)
- 增加专家 (970f7f1)
- 增加专家 (76e5be7)
- 增加专家 (7fc82d7)
- 增加专家 (a73e5ae)
- 增加专家 (444d5d1)
- 增加专家 (64dfdb1)
- 增加专家 (1002db3)
- 增加专家 (56000eb)
- 增加专家 (ee84eae)
- 增加专家 (56f705e)
- 增加专家 (604cbdb)
- 增加专家 (b58dc5a)
- 增加专家 (513ec0d)
- 增加专家 (1198642)
- 增加专家 (8b4d621)
- 增加专家 (d733e26)
- 增加专家 (583ce92)
- 增加专家 (70fa948)
- 增加专家 (0e6db45)
- 增加专家 (c98769d)
- 增加专家 (9195e81)
- 增加专家 (b406ce2)
- 增加专家 (97e5eb5)
- 增加专家 (330b53e)
- 增加专家 (07a6d88)
- 增加专家 (e10cf1a)
- 增加专家 (1a2cbcc)
- 增加专家 (e162fda)
- 增加专家 (3f54ca5)
- 增加专家 (42dbfe9)
- 增加专家 (2c96222)
- 增加专家 (39c54b5)
- 增加专家 (0b19622)
- 增加专家 (92b5e28)
- 增加专家 (caf4fd1)
- 增加专家 (29949e1)
- 增加专家 (7f1a7be)
- 新增双端软文写作助手并将统一版本升至 1.0.3 (67a196e)
- 更新logo (76f5482)
- 更新logo (4dfd66a)
- 更新logo (ceea07a)
- 更新logo (c1530c7)
- 发布 1.0.2，完善 DSH 模型设置、凭证验证和版本管理 (c7163fa)
- up (40f8c9c)
- 发布 1.0.1，统一双端健康检查并独立打包 WorkBuddy 技能和连接器 (2a2fefe)
- up (3f00996)
- Delete .idea directory (e14fa91)
- up (e281d7a)

### Fixed 修复

### Deprecated 废弃

### Removed 移除

### Breaking Changes 不兼容变更

正式准备版本时根据提交生成草稿。发布前核对实际变更与兼容性说明。
