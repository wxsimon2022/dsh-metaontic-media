import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  createMediaApp,
  presentResult,
  describeTools,
  toolContractVersion,
} from '@metaontic/media-tools'
import { createConfig, errorCodes } from '@metaontic/media-shared'
import { memoryStorage } from '../../apps/dsh/src/adapters/storage-adapter'
test('十二项公开工具描述、输入契约、返回字段和错误码', async () => {
  const baseline = JSON.parse(
    readFileSync('docs/mcp/tool-contract.json', 'utf8'),
  )
  const app = await createMediaApp({
    preferences: {
      async readImageModel() {
        return null
      },
      async setImageModel() {},
    },
    config: createConfig({}),
    storage: memoryStorage(),
    imageClient: {
      generate: async () =>
        readFileSync('apps/workbuddy/experts/copywriter/assets/expert.png'),
    },
    platform: { id: 'mcp', name: 'test', version: 'test' },
    logger: console,
  })
  try {
    expect(toolContractVersion).toBe(baseline.schemaVersion)
    expect(describeTools(app.tools)).toEqual(baseline.tools)
    expect(errorCodes).toEqual(baseline.errorCodes)
    async function check(name: string, args: unknown = {}) {
      const { output } = await presentResult(
        await app.tools.execute(name, args),
      )
      if (!output.success) throw Error(name + output.error.code)
      expect(Object.keys(output.data as object)).toEqual(
        expect.arrayContaining(baseline.requiredResults[name].split(' ')),
      )
      return output.data
    }
    await check('media_model_list')
    await check('media_preferences_get')
    await check('media_preferences_set', { imageModel: null })
    await check('media_health_check')
    expect(baseline.connectionStatuses).toContain(
      ((await check('media_connection_test')) as { code: string }).code,
    )
    const generated = (await check('image_generate', { prompt: '照片' })) as {
      images: { assetId: string; versionId: string }[]
    }
    const { assetId, versionId } = generated.images[0]
    const image = { assetId, versionId }
    await check('image_edit', { images: [image], prompt: '换背景' })
    await check('image_inspect', { image })
    await check('asset_history', { assetId })
    await check('asset_get', image)
    await check('asset_restore', image)
    await check('article_compose', {
      markdown: '正文\n\n<!-- media:one -->',
      images: [{ ...image, slot: 'one', alt: '第一张' }],
    })
  } finally {
    await app.dispose()
  }
})
