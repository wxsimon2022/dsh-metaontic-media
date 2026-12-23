import { test, expect } from 'vitest'
import {
  commonPrompt,
  copywriterPrompt,
  imageCreationPrompt,
  articleIllustrationPrompt,
  articleWritingPrompt,
} from './index.js'
test('公共提示词', () => expect(commonPrompt).toContain('确认创作目标'))

const modelScenarios = [
  {
    intent: '直接生成一张封面，未指定模型',
    rules: ['未指定模型时不传 model', '不要为普通创作额外查询模型或保存偏好'],
  },
  {
    intent: '只写文章或图片提示词',
    rules: ['不询问型号、不调用模型管理工具'],
  },
  {
    intent: '支持哪些图片模型',
    rules: ['调用 media_model_list，传 type=image', '不硬编码候选名单'],
  },
  {
    intent: '我现在用的是什么图片模型',
    rules: ['调用 media_preferences_get', '只查询，不修改'],
  },
  {
    intent: '我的账户能用哪些图片模型',
    rules: ['checkAvailability=true', '可见不代表调用权限已验证'],
  },
  {
    intent: '这次使用另一型号',
    rules: [
      '只在本次实际 image_generate 或 image_edit 调用中传 model',
      '不改变长期偏好',
      '等待需求，不发起生图，不调用 media_preferences_set',
    ],
  },
  {
    intent: '以后默认使用指定型号',
    rules: [
      '仅在明确要求长期保存时调用 media_preferences_set',
      '查询与设置不生图、不修改 API Key',
    ],
  },
  {
    intent: '恢复默认图片模型',
    rules: [
      '传 imageModel 为 null',
      '只有工具确认成功才用返回的 modelName 回复',
    ],
  },
  {
    intent: '切换图片模型或输入歧义别名',
    rules: ['仅本次使用，还是设置为以后默认？', '确认前不写偏好、不生图'],
  },
  {
    intent: '给文章批量配图',
    rules: [
      '沿用本批次首张成功结果的 model',
      '后续每张显式传入同一 model',
      '不因此修改默认偏好',
    ],
  },
  {
    intent: '继续改图或本地压缩',
    rules: ['保持用户选定的素材版本', '纯本地缩放压缩不传模型'],
  },
  {
    intent: '型号不可用、设置工具缺失或调用失败',
    rules: [
      '停止对应模型调用',
      '禁止静默换型、自动重试付费任务',
      '不得虚构候选、设置结果或调用权限',
    ],
  },
]

test.each(modelScenarios)('双端公共模型交互规则：$intent', ({ rules }) => {
  for (const prompt of [
    copywriterPrompt,
    imageCreationPrompt,
    articleIllustrationPrompt,
  ]) {
    for (const rule of rules) expect(prompt).toContain(rule)
    expect(prompt.split('## 图片模型选择')).toHaveLength(2)
  }
  expect(articleWritingPrompt).not.toContain('## 图片模型选择')
})

test('客户端提示词只依赖真实模型工具，不固化具体模型列表', () => {
  for (const prompt of [
    copywriterPrompt,
    imageCreationPrompt,
    articleIllustrationPrompt,
  ]) {
    expect(prompt).not.toMatch(/Seedream|doubao-seedream-/i)
  }
})

const designScenarios = [
  {
    intent: '帮我做民勤羊肉宣传海报（没给比例与风格）',
    rules: [
      '必须主动确认缺少的比例和风格',
      '解释适用场景并标记一个推荐方向',
      '不得直接采用场景默认值发起生图',
      '海报仅在文字影响设计时确认必要标题',
    ],
  },
  {
    intent: '用户已明确 16:9 和写实风格，或委托设计师决定',
    rules: [
      '不重复询问',
      '给出推荐并纳入待确认方案',
      '已提供完整需求也应展示简明方案',
      '只有用户已经确认过同一方案及预览授权时才直接执行',
    ],
  },
  {
    intent: '仅选 3:4 和商业摄影，尚未授权生成',
    rules: [
      '比例和风格的选择回复不是自动授权生成',
      '禁止在方案确认前调用付费生图、付费改图或渠道提交工具',
      '只有用户明确确认设计方案并授权本次预览后',
      '实际工具输入显式使用已确认的 aspectRatio',
    ],
  },
  {
    intent: '确认预览方案、实际查看预览及高清是三个不同阶段',
    rules: [
      '设计方案确认不代替实际预览确认',
      '任何首次生图授权不代替高清授权',
      '再单独确认是否付费生成 2K 高清',
    ],
  },
  {
    intent: '给文章配封面和正文，或者生成一组图片',
    rules: [
      '统一视觉风格、不同用途的比例及数量',
      '一次性确认批量预览方案及费用',
      '不逐张重复问比例和风格',
    ],
  },
  {
    intent: '只改原图衣服颜色、压缩、查看历史或恢复任务',
    rules: [
      '锁定指定底图和已确认的比例、风格及未变更部分',
      '只重新确认变化或有歧义的方向',
      '继续查询已有任务或重交付已有图片',
      '不进入新建图片设计确认流程',
      '不创建新的计费任务',
    ],
  },
  {
    intent: '只要提示词、创意方案或文章',
    rules: [
      '纯文字写作、仅方案或提示词',
      '不调用付费工具',
      '不因设计流程索取生图授权',
    ],
  },
]

test.each(designScenarios)('双端专业视觉设计规则：$intent', ({ rules }) => {
  for (const prompt of [
    copywriterPrompt,
    imageCreationPrompt,
    articleIllustrationPrompt,
  ]) {
    for (const rule of rules) expect(prompt).toContain(rule)
    expect(prompt.split('## 专业视觉设计工作流')).toHaveLength(2)
    expect(prompt).not.toContain('未指定比例时让工具取场景默认值')
    expect(prompt).not.toContain(
      '创作方向明确且费用已获授权就执行，不逐项询问比例',
    )
  }
  expect(articleWritingPrompt).not.toContain('## 专业视觉设计工作流')
})

test('文章一次确认整体配图方案，保留不同槽位的已确认比例', () => {
  expect(articleIllustrationPrompt).toContain(
    '一次性确认整体配图方案及预览数量和可能费用',
  )
  expect(articleIllustrationPrompt).toContain(
    '未确认整体方案及预览授权前不提交任何付费任务',
  )
  expect(articleIllustrationPrompt).toContain(
    '显式传每个插槽已确认的 aspectRatio',
  )
})
