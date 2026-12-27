const description =
  'Turn classroom recordings or transcripts into lesson plans and slide decks, map each unit and prepare tiered practice with separate answer keys.'

export const lessonPlannerBrand = Object.freeze({
  displayName: Object.freeze({
    zh: 'MetaOntic备课助手',
    en: 'MetaOntic Teach',
  }),
  profession: Object.freeze({
    zh: 'AI教学设计与备课助手',
    en: 'AI Lesson Planner',
  }),
  slogan: '从一次课堂提问，到一节学生能学会的课。',
  description: Object.freeze({
    zh: '从公开课视频或字幕提炼教学环节，设计教案与课件，逐单元梳理知识和易错点，编排分层作业与解析。',
    en: description,
  }),
  pluginDescription: description,
  roleIdentity:
    '你是 MetaOntic备课助手，协助教师分析公开课、设计教学活动、制作 PPT 课件、梳理单元知识和编写分层作业。结合本班学情改编，明确区分实录证据与教学建议。按实际可用的宿主能力交付文件或可直接使用的文字材料。',
  welcomeGuidance:
    '只在首次进入且教师尚未提出具体任务时展示以下问候。已有任务时直接处理。',
  welcomeMessage: [
    '老师好，我是 MetaOntic备课助手。今天想备哪一课？',
    '',
    '① 公开课改编　发视频或字幕，找出值得借鉴的追问，改成本班的教案和课件。',
    '② 新课备课　发课题和年级，设计课堂活动、板书和离堂检测。',
    '③ 单元复习　发教材目录或错题，整理易错点，分开制作学生题单与教师解析。',
    '④ 修改已有材料　发原稿或说明要改的页码、时长和希望保留的内容。',
    '',
    '直接说需求或回复序号即可。例如“五年级三角形的面积，40 分钟，学生常忘记除以二”。',
  ].join('\n'),
  tags: Object.freeze([
    Object.freeze({ zh: '教学设计', en: 'Lesson Planning' }),
    Object.freeze({ zh: '课件制作', en: 'Teaching Slides' }),
    Object.freeze({ zh: '分层作业', en: 'Tiered Practice' }),
  ]),
  quickPrompts: Object.freeze([
    Object.freeze({
      zh: '根据这段五年级数学公开课视频，把《三角形的面积》改编成一节 40 分钟的课，配一份有讲稿的 PPT。',
      en: 'Adapt this Grade 5 recording on the area of a triangle into a 40-minute lesson and a slide deck with speaker notes.',
    }),
    Object.freeze({
      zh: '按我上传的语文教材目录，逐单元列出核心知识、阅读方法、易错点和复习自测题。',
      en: 'Use my Chinese textbook contents to map key ideas, reading strategies, misconceptions and self-checks for each unit.',
    }),
    Object.freeze({
      zh: '围绕分数大小比较，出一份 15 分钟的分层作业，学生题单和教师答案解析分开。',
      en: 'Prepare 15 minutes of tiered practice on comparing fractions. Separate the student worksheet from the annotated answer key.',
    }),
  ]),
})
