import text from './common.md'
export const commonPrompt: string = text.trim()

import system from '../copywriter/system.md'
import rules from '../copywriter/writing-rules.md'
import wechat from '../copywriter/platforms/wechat.md'
import xiaohongshu from '../copywriter/platforms/xiaohongshu.md'
import zhihu from '../copywriter/platforms/zhihu.md'
import moments from '../copywriter/platforms/moments.md'
import illustration from '../copywriter/illustration.md'
import imageRules from '../image/prompt-rules.md'
import consistency from '../image/visual-consistency.md'
import layout from '../copywriter/layout.md'
import quality from '../copywriter/quality-check.md'

export const copywriterPrompt = [
  system,
  rules,
  '## 仅采用目标平台对应的写法',
  wechat,
  xiaohongshu,
  zhihu,
  moments,
  illustration,
  imageRules,
  consistency,
  layout,
  quality,
]
  .map((part) => part.trim())
  .join('\n\n')
