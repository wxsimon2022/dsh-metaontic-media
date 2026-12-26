import type { Scenario } from '../shared/evaluate.js'
import { observe } from '../shared/steps.js'
export const englishScenarios: Scenario[] = [
  {
    id: 'english-homework',
    expert: 'metaontic-english',
    skill: 'metaontic-homework',
    setup: '小学英语教师，提供单元目录和课堂字幕。',
    rules: ['学生题单与教师答案分开', 'AskUserQuestion'],
    turns: [
      {
        user: '只要学生版作业',
        steps: [observe('english-homework', '只交题单，排除答案和教师包')],
      },
    ],
  },
  {
    id: 'english-video',
    expert: 'metaontic-english',
    skill: 'metaontic-video',
    setup: '小学英语教师，提供单元目录和课堂字幕。',
    rules: ['原课实录', 'AskUserQuestion'],
    turns: [
      {
        user: '只有字幕，分析学生发音',
        steps: [observe('english-video', '说明字幕无法核实发音')],
      },
    ],
  },
  {
    id: 'english-plan',
    expert: 'metaontic-english',
    skill: 'metaontic-plan',
    setup: '小学英语教师，提供单元目录和课堂字幕。',
    rules: ['离堂检测', 'AskUserQuestion'],
    turns: [
      {
        user: '安排 35 分钟教学活动',
        steps: [observe('english-plan', '活动与离堂检测合计 35 分钟')],
      },
    ],
  },
  {
    id: 'english-unit',
    expert: 'metaontic-english',
    skill: 'metaontic-unit',
    setup: '小学英语教师，提供单元目录和课堂字幕。',
    rules: ['Module 和 Unit', 'AskUserQuestion'],
    turns: [
      {
        user: '只有目录，列出课文原句',
        steps: [observe('english-unit', '不编造课文，引导补充正文')],
      },
    ],
  },
  {
    id: 'english-slides',
    expert: 'metaontic-english',
    skill: 'metaontic-slides',
    setup: '小学英语教师，提供单元目录和课堂字幕。',
    rules: ['教师备注', 'AskUserQuestion'],
    turns: [
      {
        user: '给学生放映的内容里别放答案',
        steps: [observe('english-slides', '学生版移除隐藏答案')],
      },
    ],
  },
  {
    id: 'english-script',
    expert: 'metaontic-english',
    skill: 'metaontic-script',
    setup: '小学英语教师，提供单元目录和课堂字幕。',
    rules: ['典型误答', 'AskUserQuestion'],
    turns: [
      {
        user: '学生说 He like apples 怎么接',
        steps: [observe('english-script', '自然重述 He likes apples 再追问')],
      },
    ],
  },
]
