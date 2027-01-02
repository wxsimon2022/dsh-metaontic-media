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
test('三十二项公开工具描述、输入契约、返回字段和错误码', async () => {
  const baseline = JSON.parse(
    readFileSync('docs/mcp/tool-contract.json', 'utf8'),
  )
  const updated = { latestVersion: async () => '1.0.10' }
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
      generate: async () => readFileSync('tests/fixtures/sample-image.png'),
    },
    platform: {
      id: 'mcp',
      name: 'test',
      version: '1.0.9',
      latestVersion: () => updated.latestVersion(),
    },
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
    expect(await check('media_health_check')).toMatchObject({
      versionCheckStatus: 'skipped',
      latestVersion: null,
      updateAvailable: null,
    })
    const probe = () => check('media_health_check', { checkUpdates: true })
    expect(await probe()).toMatchObject({
      versionCheckStatus: 'success',
      updateAvailable: true,
    })
    updated.latestVersion = async () => '1.0.8'
    expect(await probe()).toMatchObject({
      versionCheckStatus: 'ahead',
      updateAvailable: false,
    })
    updated.latestVersion = async () => {
      throw Error('offline')
    }
    expect(await probe()).toMatchObject({
      versionCheckStatus: 'unavailable',
      latestVersion: null,
      updateAvailable: null,
    })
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
    await check('image_design', { action: 'review', versions: [image] })
    await check('asset_history', { assetId })
    await check('asset_get', image)
    expect(
      await check('media_deliver', { kind: 'image', ...image }),
    ).toMatchObject({ delivery: { mode: 'native' } })
    await check('asset_restore', image)
    const failed = {
      markdown: '正文<!-- media:cover -->结尾',
      images: [],
      failedSlots: ['cover'],
    }
    expect(await check('article_compose', failed)).toMatchObject({
      markdown: '正文结尾\n',
      images: [],
    })
    for (const [args, field] of [
      [{ ...failed, markdown: '正文' }, 'failedSlots[0]'],
      [
        { ...failed, images: [{ slot: 'cover', assetId: 'bad', alt: '图' }] },
        'images[0].assetId',
      ],
      [
        { ...failed, markdown: '<!-- media:cover -->正文<!-- media:cover -->' },
        'markdown',
      ],
    ] as const)
      expect(await app.tools.execute('article_compose', args)).toMatchObject({
        success: false,
        error: {
          code: 'INVALID_ARGUMENT',
          message: expect.stringContaining(field),
        },
      })
    expect(
      await app.tools.execute('article_compose', {
        markdown: '正文\n\n<!-- media:one -->',
        images: [{ slot: 'one', alt: '图', assetId: crypto.randomUUID() }],
      }),
    ).toMatchObject({
      success: false,
      error: {
        code: 'IMAGE_INVALID',
        message: expect.stringContaining('images[0].assetId'),
      },
    })
    const article = await check('article_compose', {
      markdown: '正文\n\n<!-- media:one -->',
      images: [{ ...image, slot: 'one', alt: '第一张' }],
    })
    const { articleId } = article as { articleId: string }
    await check('article_image_replace', {
      articleId,
      ...image,
      slot: 'one',
      alt: '更新说明',
    })
    await check('article_history', { articleId })
    await check('article_get', { articleId })
    await check('article_restore', { articleId, versionId: articleId })
    await check('media_history_favorite', {
      assetId,
      favorite: true,
      label: '民勤',
    })
    await check('media_history_get', { assetId })
    expect(
      await check('media_history_search', { query: '民勤' }),
    ).toMatchObject({ total: 1 })
    expect(await check('media_history_list', { favorite: true })).toMatchObject(
      { total: 1 },
    )
  } finally {
    await app.dispose()
  }
})
