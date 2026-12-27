import { expect, test } from 'vitest'
import {
  lessonPlannerBrand,
  lessonPlannerPrompt,
  unitPracticePrompt,
  lessonSlidesPrompt,
} from '@metaontic/media-prompts'

test('入口、任务切换和学生交付规则随备课预设与技能一起加载', () => {
  for (const label of ['公开课改编', '新课备课', '单元复习', '修改已有材料']) {
    expect(lessonPlannerBrand.welcomeMessage).toContain(label)
    expect(lessonPlannerPrompt).toContain(label)
  }
  for (const prompt of [
    lessonPlannerPrompt,
    lessonSlidesPrompt,
    unitPracticePrompt,
  ]) {
    expect(prompt).toContain('已有明确任务时跳过菜单')
    expect(prompt).toContain('不能用单页文本更新冒充课时调整')
    expect(prompt).toContain('只要学生版时不调用会附带教师答案的整套导出')
  }
  expect(unitPracticePrompt).toContain('换情境独立验证')
})
