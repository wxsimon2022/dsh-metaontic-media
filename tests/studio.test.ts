import { expect, test } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { createConfig } from '@metaontic/media-shared'
import { createMediaApp } from '@metaontic/media-tools'
import { storageAdapter as mcp } from '../apps/mcp/src/adapters/storage'
import { storageAdapter as dsh } from '../apps/dsh/src/adapters/storage'
import {
  imageDesignerPrompt,
  articleWritingPrompt,
} from '@metaontic/media-prompts'
const { unzipSync } = createRequire(
  new URL('../packages/core/package.json', import.meta.url),
)('fflate') as { unzipSync: (data: Uint8Array) => Record<string, Uint8Array> }
const fixture = async (root: string, host: 'mcp' | 'dsh') =>
  createMediaApp({
    config: createConfig({}),
    storage: host === 'mcp' ? mcp(root, undefined, root) : dsh(root),
    platform: { id: host, name: 'studio', version: 'test' },
    logger: console,
    imageClient: {
      generate: () => readFile('tests/fixtures/sample-image.png'),
    },
  })
test.each(['mcp', 'dsh'] as const)(
  '%s 本地工作室重启、账号分隔、品牌、排期和实际 ZIP',
  async (host) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-'))
    let app = await fixture(root, host)
    const call = async <T>(name: string, input: unknown) => {
      const r = await app.tools.execute(name, input)
      if (!r.success) throw Error(name + ':' + r.error.code)
      return r.data as T
    }
    type Ref = { assetId: string; versionId: string }
    try {
      const image = async () => {
        const { images } = await call<{ images: Ref[] }>('image_generate', {
          prompt: '测试图片',
        })
        const { assetId, versionId } = images[0]
        return { assetId, versionId }
      }
      const a = await image(),
        b = await image()
      const save = {
        action: 'save',
        confirmed: true,
        revision: 0,
        data: {
          name: '民勤',
          voice: '写实',
          platforms: ['wechat', 'douyin'],
          brand: {
            name: '瓜园',
            references: [{ role: 'logo', label: '标志', ...a }],
          },
        },
      }
      const { profile } = await call<{ profile: { id: string } }>(
        'media_profile',
        save,
      )
      const profileId = profile.id
      expect(await app.tools.execute('media_profile', save)).toMatchObject({
        success: false,
        error: { code: 'STUDIO_CONFLICT' },
      })
      const { profile: other } = await call<{ profile: { id: string } }>(
        'media_profile',
        {
          action: 'save',
          data: { name: '另一个账号' },
          revision: 1,
          confirmed: true,
        },
      )
      const { calendar, estimate, duplicates } = await call<{
        calendar: unknown[]
        estimate: { amount: number }
        duplicates: string[]
      }>('media_plan', {
        start: '2028-02-28',
        days: 2,
        topics: ['瓜园', '瓜 园！', '采收'],
        profileId,
        usage: { previews: 2, finals: 1, videoSeconds: 5 },
        rates: { currency: 'CNY', preview: 0.1, final: 0.5, videoSecond: 1 },
      })
      expect(calendar).toHaveLength(4)
      expect(calendar[2]).toMatchObject({ date: '2028-02-29' })
      expect(estimate.amount).toBe(5.7)
      expect(duplicates).toEqual(['瓜 园！'])
      const article = await call<Ref>('article_compose', {
        markdown: '瓜园\n\n<!-- media:one -->',
        images: [{ slot: 'one', alt: '封面', ...a }],
      })
      const { project } = await call<{ project: { id: string } }>(
        'media_project',
        {
          action: 'save',
          revision: 2,
          confirmed: true,
          profileId,
          data: {
            name: '夏日',
            favorite: true,
            calendar,
            items: [
              {
                platform: 'wechat',
                content: {
                  kind: 'article',
                  assetId: article.assetId,
                  versionId: article.versionId,
                },
              },
              { platform: 'rednote', content: { kind: 'image', ...a } },
              {
                platform: 'douyin',
                content: { kind: 'text', text: '瓜园口播' },
              },
            ],
          },
        },
      )
      await app.dispose()
      app = await fixture(root, host)
      expect(await call('media_profile', { action: 'get' })).toMatchObject({
        profile: { id: profileId, brand: save.data.brand },
      })
      expect(
        await call('media_profile', {
          action: 'activate',
          profileId: other.id,
          confirmed: true,
          revision: 3,
        }),
      ).toMatchObject({ active: other.id })
      expect(
        await call('media_project', { action: 'list', profileId: other.id }),
      ).toMatchObject({ projects: [] })
      expect(
        await app.tools.execute('media_project', {
          action: 'get',
          profileId: other.id,
          projectId: project.id,
        }),
      ).toMatchObject({ success: false })
      expect(
        await call('media_project', {
          action: 'list',
          query: '采收',
          favoritesOnly: true,
          profileId,
        }),
      ).toMatchObject({ projects: [{ id: project.id }] })
      expect(
        await call('media_plan', {
          start: '2028-03-01',
          days: 1,
          topics: ['采收'],
          profileId,
        }),
      ).toMatchObject({ calendar: [], duplicates: ['采收'], estimate: null })
      expect(await call('media_compare', { versions: [b, a] })).toMatchObject({
        comparison: [{ versionId: b.versionId }, { versionId: a.versionId }],
      })
      const request = {
        profileId,
        projectId: project.id,
        confirmed: true,
        revision: 4,
      }
      const { delivery } = await call<{
        delivery: { relativeFile: string; size: number }
      }>('media_export', request)
      const zip = await readFile(join(root, delivery.relativeFile))
      expect(zip.length).toBe(delivery.size)
      const unpacked = unzipSync(zip)
      expect(Buffer.from(unpacked['rednote/02-image.png'])).toEqual(
        await readFile('tests/fixtures/sample-image.png'),
      )
      expect(
        new TextDecoder().decode(unpacked['wechat/01-article.html']),
      ).toContain('data:image/')
      expect(new TextDecoder().decode(unpacked['douyin/03-text.md'])).toBe(
        '瓜园口播',
      )
      expect(
        JSON.parse(new TextDecoder().decode(unpacked['calendar.json'])),
      ).toEqual(calendar)
      expect(
        await app.tools.execute('media_export', { ...request, revision: 3 }),
      ).toMatchObject({ success: false, error: { code: 'STUDIO_CONFLICT' } })
    } finally {
      await app.dispose()
      await rm(root, { recursive: true, force: true })
    }
  },
)
test('拒绝越界输入、未授权写入及伪造文件，竞争提交只接受一份', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-lock-'))
  const app = await fixture(root, 'mcp')
  try {
    for (const data of [
      { name: 'a', password: 'no' },
      { name: 'a', voice: 'Bearer abcdefghijklmnop' },
    ])
      expect(
        await app.tools.execute('media_profile', {
          action: 'save',
          confirmed: true,
          revision: 0,
          data,
        }),
      ).toMatchObject({ success: false })
    expect(
      await app.tools.execute('media_profile', {
        action: 'save',
        revision: 0,
        data: { name: 'a' },
      }),
    ).toMatchObject({ success: false })
    for (const platform of ['../tmp', 'wechat'])
      expect(
        await app.tools.execute('media_export', {
          confirmed: true,
          items: [
            {
              platform,
              content: { kind: 'text', text: '正文', path: '/tmp/example' },
            },
          ],
        }),
      ).toMatchObject({ success: false })
    const usage = { previews: 2, finals: 0, videoSeconds: 0 }
    expect(
      await app.tools.execute('media_plan', {
        usage,
        rates: { currency: 'CNY', preview: 0.2 },
      }),
    ).toMatchObject({ success: true, data: { estimate: { amount: 0.4 } } })
    expect(
      await app.tools.execute('media_plan', {
        usage,
        rates: { currency: 'CNY', final: 2 },
      }),
    ).toMatchObject({ success: true, data: { estimate: null } })
    const both = await Promise.all(
      ['A', 'B'].map((name) =>
        app.tools.execute('media_profile', {
          action: 'save',
          confirmed: true,
          revision: 0,
          data: { name },
        }),
      ),
    )
    expect(both.filter((x) => x.success)).toHaveLength(1)
  } finally {
    await app.dispose()
    await rm(root, { recursive: true, force: true })
  }
})
test('模板、审稿与拆解进入共享专家提示词', () => {
  const templates = imageDesignerPrompt
    .split('## 提案和模板库')[1]
    .split('### 局部精修')[0]
  expect(
    templates
      .split('\n')
      .filter((row) => row.startsWith('| '))
      .slice(2),
  ).toHaveLength(12)
  for (const term of [
    '内容拆解',
    '主编标准',
    'media_plan',
    'media_profile',
    'media_export',
  ])
    expect(articleWritingPrompt).toContain(term)
})
