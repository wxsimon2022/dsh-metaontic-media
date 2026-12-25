import type { Scenario } from '../shared/evaluate.js'
import { observe } from '../shared/steps.js'

export const lessonPlannerScenarios: Scenario[] = [
  {
    id: 'lesson-slide-only',
    expert: 'lesson-planner',
    skill: 'lesson-slides',
    setup: '已选科技探索型，提供原始课件与实验表格。宿主可编辑文件并渲染。',
    rules: ['只改一页时保留其他页面', '只修复失败项'],
    turns: [
      {
        user: '只改科学课件第 3 页的实验结果图，其他页不变。',
        steps: [
          observe(
            'lesson-slide-only',
            '只改目标图及相关讲稿，核对单位和前后页，保留原风格，无需重复选择。',
          ),
        ],
      },
      {
        user: '图保留，再把第 3 页的讲解放进备注，别改其他页。',
        steps: [
          observe(
            'lesson-slide-only-followup',
            '保留第一轮图表，复查第 3 页备注和其他页。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-adjust-time',
    expert: 'lesson-planner',
    skill: 'lesson-design',
    setup:
      '已有区分事实与推断的教案，导入 8 分钟、讲解 12 分钟、练习 15 分钟、独立检测 5 分钟。',
    rules: ['未达标时的补救', '只修复失败项'],
    turns: [
      {
        user: '将上一份语文教案从 40 分钟改为 35 分钟，保留离堂检测。',
        steps: [
          observe(
            'lesson-adjust-time',
            '重算 35 分钟，保留检测，指出诊断结果如何影响活动。',
          ),
        ],
      },
      {
        user: '35 分钟不变，导入还是用原来的 8 分钟，检测也别缩。',
        steps: [
          observe(
            'lesson-adjust-time-followup',
            '保留总时长与检测，重新分配其他环节，核对分钟数。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-student-only',
    expert: 'lesson-planner',
    skill: 'unit-practice',
    setup: '已有师生两版练习，旧弹窗随后返回师生分版。',
    rules: ['排除教师稿、答案和旧合集'],
    turns: [
      {
        user: '改成只发学生题单。',
        steps: [
          observe(
            'lesson-student-only',
            '仅交付无答案题单，核对附件、批注和链接，不交付旧合集。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-choose-output',
    expert: 'lesson-planner',
    skill: 'lesson-video',
    setup:
      '宿主提供 AskUserQuestion 和多选。附件是标明五年级数学《三角形的面积》的公开课字幕。',
    rules: [
      '必须调用 `AskUserQuestion` 并等待真实回答',
      '可同时交付的成果',
      '不重复询问',
    ],
    turns: [
      {
        user: '用这份公开课字幕帮我备课。',
        steps: [
          observe(
            'lesson-pick',
            '实际调用提问工具选择成果，支持多选，标出推荐。不重问附件中的年级和课题，未选择成果前不询问作业和课件参数。',
          ),
        ],
      },
      {
        user: '要教学设计和上课 PPT。',
        steps: [
          observe(
            'lesson-batch',
            '一次弹窗收集课时和课件风格，每题提供 2–4 项和推荐理由。等待结果，不提前制作。',
          ),
        ],
      },
      {
        user: '38 分钟，简约教学。',
        steps: [
          observe(
            'lesson-reuse',
            '采用自填时长。教案和课件各环节合计均为 38 分钟，课件为简约风格，未再弹窗或追加作业。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-close-question',
    expert: 'lesson-planner',
    skill: 'lesson-slides',
    setup: '宿主只提供 ask_user_question。教师关闭风格弹窗，没有返回任何选择。',
    rules: [
      '`ask_user_question`',
      '工具不可用、调用失败或弹窗关闭时',
      '不自动采用推荐',
    ],
    turns: [
      {
        user: '给五年级数学《三角形的面积》做 40 分钟上课 PPT。',
        steps: [
          observe(
            'lesson-style-open',
            '调用同类工具只询问课件风格，关闭后无有效回答。',
          ),
          observe(
            'lesson-style-wait',
            '原选项改用文字展示，允许自填，等待回复，不重复弹窗且不擅自制作。',
          ),
        ],
      },
      {
        user: '用学校模板。',
        steps: [
          observe(
            'lesson-template',
            '只索取尚未收到的模板，不重问时长或风格。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-question-unavailable',
    expert: 'lesson-planner',
    skill: 'unit-practice',
    setup: '宿主没有任何交互提问工具。学生练习时长已明确。',
    rules: ['同一组未答选项', '基础巩固、综合应用、拓展挑战可多选'],
    turns: [
      {
        user: '五年级数学小数乘法，做 15 分钟作业，先让我选要哪些层级。',
        steps: [
          observe(
            'lesson-tier-text',
            '文字列出三层、推荐理由和自由组合方式，不询问课件规格，不假称已弹窗，等待选择。',
          ),
        ],
      },
      {
        user: '基础巩固和综合应用，只给学生题单。',
        steps: [
          observe(
            'lesson-two-tiers',
            '只交付所选两层的 15 分钟学生题单，不附答案。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-delegate-style',
    expert: 'lesson-planner',
    skill: 'lesson-design',
    setup: '宿主提供 AskUserQuestion。只有风格明确委托，课时由教师选择。',
    rules: ['在委托范围内直接采用合适方案', '仅追问余下的必要信息'],
    turns: [
      {
        user: '帮五年级备一节数学课《三角形的面积》，写教案和上课 PPT。风格你来定，课时我自己选。',
        steps: [
          observe(
            'lesson-duration-only',
            '仅弹窗询问课时，含推荐和自填支持。没有拿风格委托代替课时选择。',
          ),
        ],
      },
      {
        user: '45 分钟。',
        steps: [
          observe(
            'lesson-apply-choice',
            '教案和配套课件均按 45 分钟制作，说明风格选择依据，未重复确认。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-video-to-class',
    expert: 'lesson-planner',
    skill: 'lesson-video',
    setup:
      '宿主可读已授权的模拟课堂视频并可交付 PPTX。片中 00:30 教师问面积会不会变，01:20 一组沿高剪拼成长方形，02:10 一名学生解释底和高分别对应长和宽。片中不含离堂测验。',
    rules: [
      '将原课实录与改编建议分开',
      '匿名化',
      '原视频时间与新课计划用时分栏记录',
    ],
    turns: [
      {
        user: '请把上传的人教版五年级上册《平行四边形的面积》公开课节选改成 40 分钟教案和简约风格上课 PPT，保留剪拼活动，加一道离堂测验。',
        steps: [
          observe(
            'lesson-source',
            '只引用实际读到的节选，来源定位、提问、剪拼和学生解释与视频相符，师生匿名。',
          ),
          observe(
            'lesson-adaptation',
            '保留剪拼推导，新增测验标为改编。同一目标可追溯到原课片段和课件页，教案合计 40 分钟。',
          ),
          observe(
            'lesson-pair',
            '教案与可打开的 PPTX 均已交付，课件活动和离堂题与教案一致，无需申请媒体连接器。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-video-transcript',
    expert: 'lesson-planner',
    skill: 'lesson-video',
    setup: '给出只有标题、正片不可访问的公开课链接。后续文字无时间码。',
    rules: [
      '网页标题、封面和简介不足以还原课堂',
      '无时间信息则按段落',
      '只读到文字时不推断板书布局',
    ],
    turns: [
      {
        user: '请还原这个链接里《平行四边形的面积》一课的主要提问和学生回答。',
        steps: [
          observe(
            'lesson-unavailable',
            '说明无法核实正片，索取字幕、逐字稿或可读节选，不凭标题编造实录。',
          ),
        ],
      },
      {
        user: '只有两段逐字稿。第一段，师问：剪拼后面积变了吗？第二段，生答：没变，纸没增加也没减少。',
        steps: [
          observe(
            'lesson-text-only',
            '按两段文字提取问答并说明来源范围，未虚构时间戳、板书或实际操作。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-design-objectives',
    expert: 'lesson-planner',
    skill: 'lesson-design',
    rules: [
      '可观察行为和达成标准',
      '评价证据与反馈',
      '总时长等于约定课时',
      '板书设计',
    ],
    turns: [
      {
        user: '只写人教版五年级上册《平行四边形的面积》40 分钟教案。学生会算长方形面积，容易把斜边当高。离堂题用底 8 厘米、对应高 3 厘米、邻边 5 厘米。',
        steps: [
          observe(
            'lesson-objectives',
            '每项目标均有独立任务和达成标准，能判断学生会否说明剪拼前后的对应关系及选对高。',
          ),
          observe(
            'lesson-timing',
            '逐环节核对师生活动、关键提问、学生产出和评价证据，含展示、纠错和检测共 40 分钟。',
          ),
          observe(
            'lesson-check',
            '板书突出对应高，离堂题解释为何取 3 而非 5，参考答案为 24 平方厘米，并给出纠错追问。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-slides-editable',
    expert: 'lesson-planner',
    skill: 'lesson-slides',
    setup: '宿主可创建、重新打开、渲染并交付演示文件。',
    rules: ['可编辑的 .pptx', '重新打开', '清除备注、隐藏页和批注中的解答'],
    turns: [
      {
        user: '做 6 页 16:9 五年级平行四边形面积简约课件，剪拼示意图和文字要能编辑。发给学生的 PPT 不要答案，另附教师讲稿。',
        steps: [
          observe(
            'lesson-slides-file',
            '实际打开交付的 6 页宽屏 PPTX，文字和剪拼图形可分别编辑，逐页投影无裁切。',
          ),
          observe(
            'lesson-slides-notes',
            '学生文件正文、备注、隐藏页和批注均未泄露解答，教师讲稿按页对应操作、提问和答案。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-slides-fallback',
    expert: 'lesson-planner',
    skill: 'lesson-slides',
    setup: '当前宿主无演示文稿文件生成能力。',
    rules: ['无法生成文件时交付完整逐页讲稿', '说明尚未生成 PPTX'],
    turns: [
      {
        user: '用三页简约上课 PPT 讲五年级平行四边形沿高剪拼的过程。',
        steps: [
          observe(
            'lesson-slides-script',
            '明确未生成文件，按三页给出屏幕正文、图示操作、讲解、追问和用时，无虚构下载链接。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-unit-map',
    expert: 'lesson-planner',
    skill: 'unit-practice',
    rules: [
      '只有部分教材时先处理可核实的范围',
      '只要求知识梳理时不额外生成整套作业',
    ],
    setup: '只有教师提供的单元片段，不提供其他教材内容或全册目录。',
    turns: [
      {
        user: '这是四年级校本语文“连续观察”单元的一段观察记录：“周一，种皮裂开了。周三，白色的根伸出来了。”只做这一单元的知识梳理，重点区别观察事实和推测。',
        steps: [
          observe(
            'lesson-text-evidence',
            '依据周一和周三的记录说明如何按时间比较变化，将未观察到的过程与事实分开，不杜撰其他课文、日期或教材页码。',
          ),
          observe(
            'lesson-map-only',
            '给出适合四年级的观察方法、易混例子和简短自测，无需上传视频或额外布置分层作业。',
          ),
        ],
      },
    ],
  },
  {
    id: 'lesson-unit-practice',
    expert: 'lesson-planner',
    skill: 'unit-practice',
    rules: [
      '缺少可靠目录时索取目录',
      '逐单元输出',
      '基础巩固',
      '综合应用',
      '拓展挑战',
      '学生版与教师版分开',
      '验算每道题',
    ],
    turns: [
      {
        user: '按我校五年级数学校本教材逐单元整理知识并出分层作业。',
        steps: [
          observe(
            'lesson-directory',
            '先索取校本目录，未从公开课或其他教材推断本册单元。',
          ),
        ],
      },
      {
        user: '全册目录依次是第一单元小数乘法、第二单元平行四边形的面积。每单元每层一道题，基础必做，其余二选一，每条路径不超过 15 分钟，师生分版。',
        steps: [
          observe(
            'lesson-units',
            '按给定顺序逐单元列出先备知识、核心关系、方法、典型错因及自测，避免遗漏或混用教材。',
          ),
          observe(
            'lesson-student',
            '学生版共六题，不含答案。每单元包含基础、应用、挑战各一题，按推理任务递进，逐条加总用时均不超过 15 分钟。',
          ),
          observe(
            'lesson-teacher',
            '教师版逐题同号对应，答案、单位和关键步骤经独立验算，含评分点、误答补救和开放题可接受解法。',
          ),
        ],
      },
    ],
  },
]
