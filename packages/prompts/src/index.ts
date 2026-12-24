import text from './common.md'
export const commonPrompt: string = text.trim()
export { copywriterBrand } from './copywriter-brand.js'
export { imageDesignerBrand } from './image-designer-brand.js'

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
export const videoCreationPrompt = video.trim()

export const articleWritingPrompt = [
  system,
  rules,
  '## 仅采用目标平台对应的写法',
  wechat,
  xiaohongshu,
  zhihu,
  moments,
  quality,
]
  .map((part) => part.trim())
  .join('\n\n')

export const imageCreationPrompt = [imageParameters, imageRules, consistency]
  .map((part) => part.trim())
  .join('\n\n')

export const imageDesignerPrompt = [designer.trim(), imageCreationPrompt].join(
  '\n\n',
)

export const articleIllustrationPrompt = [imageParameters, illustration, layout]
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
]
  .map((part) => part.trim())
  .join('\n\n')

// 注册表只保存跨端角色、提示词资源与能力声明；不导入宿主实现。
import definitions from '../experts.json'
import { copywriterBrand } from './copywriter-brand.js'
import { imageDesignerBrand } from './image-designer-brand.js'
export const expertDefinitions = definitions
const resources = {
  copywriterBrand,
  copywriterPrompt,
  imageDesignerBrand,
  imageDesignerPrompt,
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
