import { afterEach, expect, test, vi } from 'vitest'
import { createDshApp } from 'dsh-metaontic-media'
import { createWorkBuddyApp } from '@metaontic/media-workbuddy'
import { storageAdapter } from '../apps/mcp/src/adapters/storage'
import { resize } from '../packages/core/src/image/resize'
import { createImageClient } from '@metaontic/media-sdk'
import { createConfig } from '@metaontic/media-shared'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { ImageGenerateResult } from '@metaontic/media-contracts'

type ContentBlock = {
  type: string
  data?: string
  mimeType?: string
  attachment?: unknown
}

const fixture = readFileSync('tests/fixtures/sample-image.png')
const base = 'https://ai.bileego.com/v1/tasks/'
const content = 'https://ai.bileego.com/image'
afterEach(() => vi.unstubAllGlobals())

test.each(['dsh', 'workbuddy'] as const)(
  '%s 异步提交、重启取件、预览与高清两次授权、重复查询不重复计费',
  async (platform) => {
    const root = await mkdtemp(join(tmpdir(), 'metaontic-task-'))
    const key = randomUUID()
    const wide = platform === 'workbuddy'
    const native = wide
      ? { width: 1424, height: 800 }
      : { width: 1024, height: 1024 }
    const hdNative = wide
      ? { width: 2816, height: 1584 }
      : { width: 2048, height: 2048 }
    const previewBytes = resize(fixture, native.width, native.height, 'contain')
    const finalBytes = resize(
      fixture,
      hdNative.width,
      hdNative.height,
      'contain',
    )
    const requests: Array<Record<string, unknown>> = []
    const state = new Map<string, number>()
    const fetchMock = vi.fn(async (url: string, options: RequestInit) => {
      if (url === base + 'doubao') {
        const body = JSON.parse(String(options.body))
        requests.push(body)
        const id = 'provider-' + requests.length
        state.set(id, 0)
        return Response.json({ task_id: id })
      }
      if (url.startsWith(base) && !url.endsWith('/artifacts')) {
        const id = url.slice(base.length)
        const count = (state.get(id) ?? 0) + 1
        state.set(id, count)
        return Response.json({ status: count === 1 ? 'running' : 'completed' })
      }
      if (url.startsWith(base) && url.endsWith('/artifacts'))
        return Response.json({
          artifacts: [
            {
              type: 'image',
              content_url: content + '/' + url.split('/').at(-2),
            },
          ],
        })
      if (url === content + '/provider-1')
        return new Response(new Uint8Array(previewBytes))
      if (url === content + '/provider-2')
        return new Response(new Uint8Array(finalBytes))
      throw Error('unexpected request')
    })
    // Provider downloads use a same-origin HTTPS URL; no raw credentials in artifact URLs.
    vi.stubGlobal('fetch', fetchMock)
    const preferences = {
      readImageModel: async () => null,
      setImageModel: async () => {},
    }
    const attachments = vi.fn(async ({ name }: { name: string }) => ({
      attachmentId: name,
    }))
    async function build() {
      const storage = storageAdapter(root)
      if (platform === 'dsh') {
        const app = await createDshApp({
          storage,
          logger: console,
          readConfig: () => ({ apiKey: key }),
          attachments: { saveImage: attachments },
        })
        return {
          dispose: app.dispose,
          call: async (name: string, args: unknown) => {
            const tool = app.adapter.list().find((x) => x.name === name)!
            const value = await tool.execute(args)
            const rendered = tool.output.render(args, value)
            return {
              value,
              types: rendered.map((x) => x.type),
              content: Array.from(rendered) as ContentBlock[],
            }
          },
        }
      }
      const app = await createWorkBuddyApp({
        env: { METAONTIC_API_KEY: key },
        storage,
        preferences,
      })
      return {
        dispose: app.dispose,
        call: async (name: string, args: unknown) => {
          const r = await app.adapter.call(name, args)
          return {
            value: r.structuredContent,
            types: r.content.map((x) => x.type),
            content: Array.from(r.content) as ContentBlock[],
          }
        },
      }
    }
    let app = await build()
    async function call<T>(name: string, args: unknown) {
      const { value, types, content } = await app.call(name, args)
      expect(value.success).toBe(true)
      if (!value.success) throw Error(value.error.code)
      expect(JSON.stringify(value)).not.toMatch(/provider-|account|Bearer/)
      expect(JSON.stringify(value)).not.toContain(key)
      return { data: value.data as T, types, content }
    }
    type Task = {
      taskId: string
      stage: string
      status: string
    } & ImageGenerateResult
    const submit = 'image_task_submit',
      get = 'image_task_get'
    const prompt = '只存在对话中的创作描述'
    try {
      const queued = await call<Task>(submit, {
        stage: 'preview',
        input: { prompt, resolution: '2K', aspectRatio: wide ? '21:9' : '1:1' },
      })
      const taskId = queued.data.taskId
      expect(queued.data.status).toBe('running')
      expect(queued.types).toEqual(['text'])
      expect(requests).toHaveLength(1)
      expect(requests[0].size).toBe(native.width + 'x' + native.height)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const stored = await readFile(
        join(root, 'image-tasks', taskId, 'submission.json'),
        'utf8',
      )
      expect(stored).not.toContain(prompt)
      expect(stored).not.toContain(key)
      expect((await call<Task>(get, { taskId })).data.status).toBe('running')
      await app.dispose()
      app = await build()
      const preview = await call<Task>(get, { taskId })
      expect(preview.data).toMatchObject({
        stage: 'preview',
        status: 'succeeded',
        modelSize: native.width + 'x' + native.height,
        outputSize: wide ? '768x329' : '768x768',
        images: [{ width: 768, height: wide ? 329 : 768 }],
        original: native,
      })
      expect(preview.types).toEqual(['text', 'image'])
      const previewBlock = preview.content.find((item) => item.type === 'image')
      if (!previewBlock) throw Error('异步任务未返回图片内容块')
      if (platform === 'workbuddy') {
        expect(previewBlock.mimeType).toBe('image/png')
        const bytes = Buffer.from(previewBlock.data ?? '', 'base64')
        expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
        expect(bytes.readUInt32BE(16)).toBe(768)
        expect(bytes.readUInt32BE(20)).toBe(wide ? 329 : 768)
        expect(
          bytes.equals(
            await readFile(join(root, preview.data.images[0].localPath)),
          ),
        ).toBe(true)
      } else {
        expect(previewBlock.attachment).toEqual({
          attachmentId: preview.data.images[0].versionId,
        })
      }
      expect(requests).toHaveLength(1)
      const getCalls = fetchMock.mock.calls.length
      const repeated = await call<Task>(get, { taskId })
      expect(repeated.data.images[0].versionId).toBe(
        preview.data.images[0].versionId,
      )
      const repeatedBlock = repeated.content.find(
        (item) => item.type === 'image',
      )
      if (!repeatedBlock) throw Error('重复查询未重新交付图片内容块')
      if (platform === 'workbuddy')
        expect(
          Buffer.from(repeatedBlock.data ?? '', 'base64').equals(
            Buffer.from(previewBlock.data ?? '', 'base64'),
          ),
        ).toBe(true)
      expect(fetchMock).toHaveBeenCalledTimes(getCalls)
      const final = {
        stage: 'final',
        previewTaskId: taskId,
        input: { prompt, aspectRatio: 'auto' },
        compositionConfirmed: true,
        highResolutionConfirmed: true,
      }
      for (const missing of [
        'compositionConfirmed',
        'highResolutionConfirmed',
      ]) {
        expect(
          (await app.call(submit, { ...final, [missing]: false })).value,
        ).toMatchObject({ success: false, error: { code: 'INVALID_ARGUMENT' } })
      }
      expect(requests).toHaveLength(1)
      const [high, concurrent] = await Promise.all([
        call<Task>(submit, final),
        call<Task>(submit, final),
      ])
      expect(high.data.status).toBe('running')
      expect(concurrent.data.taskId).toBe(high.data.taskId)
      expect(requests).toHaveLength(2)
      expect(requests[1]).toMatchObject({
        size: hdNative.width + 'x' + hdNative.height,
        model: requests[0].model,
        image: [expect.stringMatching(/^data:image\/png;base64,/)],
      })
      expect((await call<Task>(submit, final)).data.taskId).toBe(
        high.data.taskId,
      )
      // 即使已有高清任务，也不能用改变后的画面或尺寸获取上次结果。
      for (const input of [
        { ...final.input, prompt: '修改构图' },
        { ...final.input, aspectRatio: wide ? '1:1' : '16:9' },
        { ...final.input, width: 1000, height: 1000 },
      ]) {
        expect(
          (await app.call(submit, { ...final, input })).value,
        ).toMatchObject({
          success: false,
          error: { code: 'INVALID_ARGUMENT' },
        })
      }
      expect(requests).toHaveLength(2)
      expect(
        (await call<Task>(get, { taskId: high.data.taskId })).data.status,
      ).toBe('running')
      const hd = await call<Task>(get, { taskId: high.data.taskId })
      expect(hd.data).toMatchObject({
        stage: 'final',
        status: 'succeeded',
        modelSize: hdNative.width + 'x' + hdNative.height,
        outputSize: wide ? '2520x1080' : '2048x2048',
        images: [
          {
            assetId: preview.data.images[0].assetId,
            parentVersionId: preview.data.images[0].versionId,
          },
        ],
      })
      expect(hd.types).toEqual(['text', 'image'])
      const hdBlock = hd.content.find((item) => item.type === 'image')
      if (!hdBlock) throw Error('高清任务未返回图片内容块')
      if (platform === 'workbuddy') {
        expect(hdBlock.mimeType).toBe('image/png')
        const bytes = Buffer.from(hdBlock.data ?? '', 'base64')
        expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
        const [width, height] = (wide ? '2520x1080' : '2048x2048')
          .split('x')
          .map(Number)
        expect(bytes.readUInt32BE(16)).toBe(width)
        expect(bytes.readUInt32BE(20)).toBe(height)
        expect(
          bytes.equals(await readFile(join(root, hd.data.images[0].localPath))),
        ).toBe(true)
      } else {
        expect(hdBlock.attachment).toEqual({
          attachmentId: hd.data.images[0].versionId,
        })
      }
      expect(JSON.stringify(hd.data)).not.toContain('data:image')
      expect(requests).toHaveLength(2)
      // 升级前已存在的 reservation 只含任务 ID，使用 started 中的摘要恢复。
      const reservationFile = join(root, 'image-tasks', taskId, 'final.json')
      const reservation = JSON.parse(await readFile(reservationFile, 'utf8'))
      delete reservation.fingerprint
      await writeFile(reservationFile, JSON.stringify(reservation))
      expect(
        (
          await app.call(submit, {
            ...final,
            input: { ...final.input, prompt: '旧记录不可用于新画面' },
          })
        ).value,
      ).toMatchObject({ success: false, error: { code: 'INVALID_ARGUMENT' } })
      expect((await call<Task>(submit, final)).data.taskId).toBe(
        high.data.taskId,
      )
      expect(requests).toHaveLength(2)
    } finally {
      await app.dispose()
      await rm(root, { recursive: true, force: true })
    }
  },
  30000,
)

test('渠道任务绑定原提交账户，换密钥后不能继续检索旧任务', async () => {
  let key = randomUUID()
  const client = createImageClient(async () => ({
    config: createConfig({ apiKey: key }),
  }))
  const fetchMock = vi.fn(async () =>
    Response.json({ task_id: 'provider-private' }),
  )
  vi.stubGlobal('fetch', fetchMock)
  const handle = await client.submit!({
    prompt: '图片',
    size: '1024x1024',
    count: 1,
  })
  key = randomUUID()
  await expect(client.query!(handle)).rejects.toMatchObject({
    code: 'IMAGE_UNKNOWN',
  })
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
