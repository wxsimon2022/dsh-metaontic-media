import { expect, test, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConfig } from '@metaontic/media-shared'
import { createMediaApp, paidImageOperation } from '@metaontic/media-tools'
import { storageAdapter as dsh } from '../apps/dsh/src/adapters/storage'
import { storageAdapter as mcp } from '../apps/mcp/src/adapters/storage'
import { storageAdapter as workbuddy } from '../apps/workbuddy/src/adapters/storage-adapter'
import { pixels } from '../packages/core/src/image/resize'
import { imageDesignerPrompt } from '@metaontic/media-prompts'
type Ref = { assetId: string; versionId: string }
type Result = {
  images: (Ref & { path: string; parentVersionId: string })[]
  reports: { palette: unknown[]; changedFraction: number; flags: string[] }[]
  warnings: string[]
}
test.each(['dsh', 'mcp', 'workbuddy'] as const)(
  '%s 排版、蒙版、固定版本复用、品牌验收与系列导出',
  async (id) => {
    const root = await mkdtemp(join(tmpdir(), 'design-'))
    const storage = { mcp, dsh, workbuddy }[id](root)
    const generate = vi.fn(() => readFile('tests/fixtures/sample-image.png'))
    const app = await createMediaApp({
      storage,
      config: createConfig({}),
      platform: { id, name: id, version: 'test' },
      logger: console,
      imageClient: { generate },
    })
    async function call<T = Result>(input: unknown, name = 'image_design') {
      const r = await app.tools.execute(name, input)
      if (!r.success) throw Error(name + ' ' + JSON.stringify(r.error))
      return r.data as T
    }
    const ref = ({ assetId, versionId }: Ref) => ({ assetId, versionId })
    try {
      const base = ref(
        (await call({ prompt: '测试' }, 'image_generate')).images[0],
      )
      const layer = {
        kind: 'rect',
        x: 0,
        y: 0,
        width: 512,
        height: 512,
        color: '#ff0000',
      }
      const layout = { base, layers: [layer] }
      const compose = (options: object) => ({
        action: 'compose',
        layout: { ...layout, ...options },
      })
      expect(paidImageOperation('image_design', compose({}))).toBeUndefined()
      const red = await call(
        compose({
          outputs: [
            { width: 512, height: 512 },
            { width: 256, height: 256, format: 'jpeg' },
          ],
        }),
      )
      expect(red.images.map((im) => im.parentVersionId)).toEqual([
        base.versionId,
        base.versionId,
      ])
      expect(red.images[1]).toMatchObject({
        width: 256,
        height: 256,
        format: 'jpg',
      })
      expect(red.reports[0].palette[0]).toMatchObject({ color: '#FF0000' })
      const source = ref(red.images[0])
      const mask = ref(
        (await call(compose({ outputs: [{ width: 128, height: 64 }] })))
          .images[0],
      )
      const local = await call(
        compose({
          layers: [
            { kind: 'image', source, mask, x: 0, y: 0, width: 128, height: 64 },
          ],
        }),
      )
      const data = pixels((await storage.read(local.images[0].path))!).data
      const original = pixels(
        await readFile('tests/fixtures/sample-image.png'),
      ).data
      expect(data.slice(0, 4)).toEqual(original.slice(0, 4))
      expect([...data.slice(256, 260)]).toEqual([255, 0, 0, 255])
      expect(data.slice(512 * 64 * 4)).toEqual(original.slice(512 * 64 * 4))
      expect(local.warnings.length).toBeGreaterThan(0)
      const {
        profile: { id: profileId },
      } = await call<{ profile: { id: string } }>(
        {
          action: 'save',
          confirmed: true,
          revision: 0,
          data: { name: '咖啡', brand: { name: '咖啡', colors: ['#0000FF'] } },
        },
        'media_profile',
      )
      const review = await call({
        action: 'review',
        versions: [source, source, base],
        profileId,
      })
      expect(review.reports[1].changedFraction).toBe(0)
      expect(review.reports[0].flags.join()).toContain('品牌色')
      expect(review.reports[2].changedFraction).toBeGreaterThan(0)
      const designs = [{ name: '主视觉', layout }]
      const { project } = await call<{ project: { id: string } }>(
        {
          action: 'save',
          profileId,
          confirmed: true,
          revision: 1,
          data: { name: '夏日系列', designs },
        },
        'media_project',
      )
      expect(
        await call(
          { action: 'get', profileId, projectId: project.id },
          'media_project',
        ),
      ).toMatchObject({ project: { designs } })
      const title = {
        kind: 'text',
        text: '新品 168 元\nA & <B>',
        size: 44,
        x: 48,
        y: 120,
        color: '#FFFFFF',
        gradientEnd: '#FFDDAA',
        spacing: 1,
        lineHeight: 60,
        stroke: { width: 1, color: '#220000' },
        shadow: { dx: 4, dy: 4, color: '#330000' },
      }
      const request = compose({ layers: [layer, title] })
      if (await storage.readDesignFont?.('sans')) {
        const text = await call(request)
        const rgb = pixels((await storage.read(text.images[0].path))!).data
        expect(rgb.some((v, i) => i % 4 === 1 && v > 120)).toBe(true)
        expect(text.images[0].parentVersionId).toBe(base.versionId)
      }
      storage.readDesignFont = undefined
      for (const bad of [
        request,
        compose({ layers: [{ ...layer, x: 511 }] }),
        compose({ layers: [{ ...layer, color: 'url(example)' }] }),
        compose({ outputs: [{ width: 64, height: 128, format: 'jpeg' }] }),
        { action: 'review', layout, versions: [base] },
        compose({ base: { localPath: '/tmp/private' } }),
      ]) {
        expect(await app.tools.execute('image_design', bad)).toMatchObject({
          success: false,
        })
      }
      expect(generate).toHaveBeenCalledTimes(1)
    } finally {
      await app.dispose()
      await rm(root, { recursive: true, force: true })
    }
  },
  20000,
)
test('设计路径、提案与可见验收', () => {
  for (const rule of [
    '快速设计',
    '专业设计',
    '自由委托',
    '参考图拆解',
    '品牌色',
    'image_design',
    '逐字核对',
    '高清与预览',
    '系列验收',
    '餐饮',
    '酒店',
  ])
    expect(imageDesignerPrompt).toContain(rule)
})
