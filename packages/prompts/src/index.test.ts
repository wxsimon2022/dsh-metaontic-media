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
