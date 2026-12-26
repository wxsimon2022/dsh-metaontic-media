import text from './common.md'
export const commonPrompt: string = text.trim()
export { copywriterBrand } from './copywriter-brand.js'
export { imageDesignerBrand } from './image-designer-brand.js'
export { lessonPlannerBrand } from './lesson-planner-brand.js'

import system from '../copywriter/system.md'
import rules from '../copywriter/writing-rules.md'
import wechat from '../copywriter/platforms/wechat.md'
import xiaohongshu from '../copywriter/platforms/xiaohongshu.md'
import zhihu from '../copywriter/platforms/zhihu.md'
import moments from '../copywriter/platforms/moments.md'
import illustration from '../copywriter/illustration.md'
import imageParameters from '../image/parameters.md'
import imageRules from '../image/prompt-rules.md'
import consistency from '../image/visual-consistency.md'
import designer from '../image/designer.md'
import layout from '../copywriter/layout.md'
import quality from '../copywriter/quality-check.md'
import video from '../video/creation.md'
import teaching from '../teaching/system.md'
import lessonVideo from '../teaching/lesson-video.md'
import lessonDesign from '../teaching/lesson-design.md'
import lessonSlides from '../teaching/lesson-slides.md'
import unitPractice from '../teaching/unit-practice.md'

import delivery from './delivery.md'
const check = delivery.trim()
export const videoCreationPrompt = [video.trim(), check].join('\n\n')

// 独立加载的技能自带备课原则，完整预设只注入一次。
const teachingPrompt = (...parts: string[]) =>
  [teaching, ...parts, check].map((part) => part.trim()).join('\n\n')
export const lessonVideoPrompt = teachingPrompt(lessonVideo)
export const lessonDesignPrompt = teachingPrompt(lessonDesign)
export const lessonSlidesPrompt = teachingPrompt(lessonSlides)
export const unitPracticePrompt = teachingPrompt(unitPractice)
export const lessonPlannerPrompt = teachingPrompt(
  lessonVideo,
  lessonDesign,
  lessonSlides,
  unitPractice,
)

export const articleWritingPrompt = [
  system,
  rules,
  '## 仅采用目标平台对应的写法',
  wechat,
  xiaohongshu,
  zhihu,
  moments,
  quality,
  check,
]
  .map((part) => part.trim())
  .join('\n\n')

export const imageCreationPrompt = [
  imageParameters,
  imageRules,
  consistency,
  check,
]
  .map((part) => part.trim())
  .join('\n\n')

export const imageDesignerPrompt = [designer.trim(), imageCreationPrompt].join(
  '\n\n',
)

export const articleIllustrationPrompt = [
  imageParameters,
  illustration,
  layout,
  check,
]
  .map((part) => part.trim())
  .join('\n\n')

export const copywriterPrompt = [
  system,
  rules,
  '## 仅采用目标平台对应的写法',
  wechat,
  xiaohongshu,
  zhihu,
  moments,
  imageParameters,
  illustration,
  imageRules,
  consistency,
  layout,
  quality,
  video,
  check,
]
  .map((part) => part.trim())
  .join('\n\n')

// 注册表只保存跨端角色、提示词资源与能力声明；不导入宿主实现。
import definitions from '../experts.json'
import { copywriterBrand } from './copywriter-brand.js'
import { imageDesignerBrand } from './image-designer-brand.js'
import { lessonPlannerBrand } from './lesson-planner-brand.js'
export const expertDefinitions = definitions
import { englishBrand } from './english-brand.js'
export { englishBrand }
import englishSystem from '../english/system.md'
import englishHomework from '../english/homework.md'
import englishPlan from '../english/plan.md'
import englishScript from '../english/script.md'
import englishSlides from '../english/slides.md'
import englishUnit from '../english/unit.md'
import englishVideo from '../english/video.md'

const englishTeaching = (...parts: string[]) =>
  [englishSystem, ...parts, check].map((part) => part.trim()).join('\n\n')
export const englishHomeworkPrompt = englishTeaching(englishHomework)
export const englishPlanPrompt = englishTeaching(englishPlan)
export const englishScriptPrompt = englishTeaching(englishScript)
export const englishSlidesPrompt = englishTeaching(englishSlides)
export const englishUnitPrompt = englishTeaching(englishUnit)
export const englishVideoPrompt = englishTeaching(englishVideo, lessonVideo)
// 旧版自定义直连仅供 DSH 预设，WorkBuddy 技能只引用声明的教育连接器。
const legacyEnglish =
  '仅当教师选择原版直连且明确授权发送脱敏文本及计费时，使用 metaontic_generate。仅传 task 和 source，不传凭证、路径或二进制。按任务选择 homework、plan、script、slides、unit 或 video，同时需要教案与课件只调用一次 lesson。检查 paths 指向的实际文件。缺少工具、出错或返回 choose_model 时停止，不自动重试计费或切换服务。'
export const englishPrompt = englishTeaching(
  legacyEnglish,
  englishHomework,
  englishPlan,
  englishScript,
  englishSlides,
  englishUnit,
  englishVideo,
  lessonVideo,
)
const resources = {
  englishBrand,
  englishPrompt,
  englishHomeworkPrompt,
  englishPlanPrompt,
  englishScriptPrompt,
  englishSlidesPrompt,
  englishUnitPrompt,
  englishVideoPrompt,
  copywriterBrand,
  copywriterPrompt,
  imageDesignerBrand,
  imageDesignerPrompt,
  lessonPlannerBrand,
  lessonPlannerPrompt,
  lessonVideoPrompt,
  lessonDesignPrompt,
  lessonSlidesPrompt,
  unitPracticePrompt,
  articleWritingPrompt,
  imageCreationPrompt,
  articleIllustrationPrompt,
  videoCreationPrompt,
}
export function getExpertProfile(id: string) {
  const definition = expertDefinitions.find((entry) => entry.id === id)
  if (!definition) throw Error('未知专家: ' + id)
  const brand = resources[definition.brand as keyof typeof resources]
  const prompt = resources[definition.prompt as keyof typeof resources]
  if (typeof brand !== 'object' || !brand || typeof prompt !== 'string')
    throw Error('专家提示词或品牌未注册: ' + id)
  return { definition, brand, prompt }
}
