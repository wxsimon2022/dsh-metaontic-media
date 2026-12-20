import { commonPrompt } from '@metaontic/media-prompts'
import type { LegacyContext } from '@metaontic/media-contracts'
import { version } from '../package.json'
export function createTestAdapter(
  config: { locale?: string } = { locale: 'zh-CN' },
): LegacyContext {
  const snapshot = Object.freeze({ ...config })
  return {
    commonPrompt,
    platform: 'workbuddy',
    environment: 'test',
    version,
    config: { read: () => snapshot },
    logger: { info: (message) => console.error('[测试适配器] ' + message) },
  }
}
