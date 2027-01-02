import type { ToolDefinition, ToolResult } from '@metaontic/media-contracts'
import type { MediaRuntime } from '@metaontic/media-core'
import { MediaError, toMediaError } from '@metaontic/media-shared'
import type { ImageAsset } from '@metaontic/media-contracts'

async function requestDigest(input: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(input),
  )
  return Array.from(new Uint8Array(digest)).join('-')
}
export class ToolRegistry {
  #tools = new Map<string, ToolDefinition>()
  #pending = new Set<string>()
  #unknown = new Set<string>()
  #articles = new Map<
    string,
    import('@metaontic/media-contracts').ArticleComposeInput
  >()
  #images = new Map<string, ImageAsset>()
  constructor(private readonly runtime: MediaRuntime) {}
  register<I, O>(tool: ToolDefinition<I, O>) {
    if (this.has(tool.name)) throw new MediaError('TOOL_ALREADY_REGISTERED')
    this.#tools.set(tool.name, tool)
  }
  get(name: string) {
    return this.#tools.get(name)
  }
  has(name: string) {
    return this.#tools.has(name)
  }
  list() {
    return [...this.#tools.values()]
  }
  unregister(name: string) {
    return this.#tools.delete(name)
  }
  clear() {
    this.#tools.clear()
    this.#images.clear()
    this.#articles.clear()
    this.#pending.clear()
    this.#unknown.clear()
  }
  async execute(name: string, input: unknown = {}): Promise<ToolResult> {
    let fingerprint: string | undefined
    try {
      const {
        platform,
        storage,
        logger,
        imageClient,
        videoClient,
        client,
        preferences,
      } = this.runtime.getContext()
      const video =
        name.startsWith('video_') ||
        (['media_model_list', 'media_connection_test'].includes(name) &&
          (input as { type?: unknown } | null)?.type === 'video')
      const secret = await this.runtime.credential(video ? 'video' : 'image')
      // 历史工具跨图片与视频，防止独立视频密钥被当成收藏标签或返回文本。
      const studio = [
        'image_design',
        'media_profile',
        'media_project',
        'media_export',
        'media_plan',
        'media_compare',
      ].includes(name)
      const other =
        studio || name.startsWith('media_history_')
          ? await this.runtime.credential('video').catch(() => undefined)
          : undefined
      const secrets = [
        ...new Set([secret, other].filter((key): key is string => !!key)),
      ]
      const status = this.runtime.getStatus()
      if (status !== 'ready' && status !== 'unconfigured')
        throw new MediaError('RUNTIME_NOT_READY')
      const tool = this.get(name)
      if (!tool) throw new MediaError('TOOL_NOT_FOUND')
      const parsed = tool.inputSchema.safeParse(input)
      if (!parsed.success) {
        if (name === 'article_compose') {
          const path = parsed.error?.issues[0]?.path ?? []
          const field = path
            .map((key) =>
              typeof key === 'number'
                ? '[' + key + ']'
                : typeof key === 'string' &&
                    /^(markdown|images|failedSlots|assetId|versionId|alt|slot)$/.test(
                      key,
                    )
                  ? '.' + key
                  : '',
            )
            .join('')
            .slice(1)
          const hint = field.endsWith('Id')
            ? '请提供工作空间中的有效 UUID'
            : field.endsWith('alt')
              ? '请输入 1–240 字符的替代文本'
              : field === 'markdown'
                ? '请输入 1–100000 字符的正文'
                : field === 'images' || field === 'failedSlots'
                  ? '应为最多 10 项的数组，images 必填且可为空'
                  : field.endsWith('slot') || field.startsWith('failedSlots[')
                    ? '使用 1–64 位小写字母、数字或连字符，首位不能为连字符'
                    : '请核对字段及类型，图片项需要 slot、assetId 和 alt'
          return {
            success: false,
            error: {
              code: 'INVALID_ARGUMENT',
              message: (field || 'article_compose') + '：' + hint,
            },
          }
        }
        throw new MediaError('INVALID_ARGUMENT')
      }
      const legacyPreview =
        name === 'image_task_submit' &&
        parsed.data &&
        typeof parsed.data === 'object' &&
        'stage' in parsed.data &&
        parsed.data.stage === 'preview' &&
        !('requestId' in parsed.data && parsed.data.requestId)
      if (name === 'image_generate' || name === 'image_edit' || legacyPreview) {
        const key = JSON.stringify([name, parsed.data])
        if (this.#pending.has(key)) throw new MediaError('IMAGE_BUSY')
        this.#pending.add(key)
        fingerprint = key
        if (this.#unknown.size && this.#unknown.has(await requestDigest(key)))
          throw new MediaError('IMAGE_BUSY')
      }
      if (
        secrets.length &&
        (studio ||
          name === 'video_task_submit' ||
          name === 'media_history_favorite' ||
          name === 'article_compose' ||
          name === 'article_image_replace' ||
          name === 'image_edit' ||
          name === 'image_generate' ||
          name === 'image_task_submit') &&
        secrets.some((key) => JSON.stringify(parsed.data).includes(key))
      )
        throw new MediaError('INVALID_ARGUMENT')
      const data = await tool.execute(parsed.data, {
        imageClient,
        videoClient,
        preferences,
        platform,
        logger,
        storage,
        status,
        toolCount: this.#tools.size,
        articles: this.#articles,
        assets: this.#images,
        resolveImage: (assetId) => this.#images.get(assetId),
        config: { configured: !!secret },
        testConnection: client
          ? (capability) =>
              this.runtime.testConnection(
                capability ?? (video ? 'video' : 'image'),
              )
          : undefined,
      })
      if (
        legacyPreview &&
        fingerprint &&
        data &&
        typeof data === 'object' &&
        'status' in data &&
        data.status === 'unknown'
      )
        this.#unknown.add(await requestDigest(fingerprint))
      this.runtime.getContext()
      const json = JSON.stringify(data)
      if (!json) throw new MediaError('TOOL_EXECUTION_FAILED')
      const safeData: unknown = JSON.parse(json, (key, value: unknown) => {
        if (
          secrets.some(
            (secret) =>
              key.includes(secret) ||
              (typeof value === 'string' && value.includes(secret)),
          )
        )
          throw new MediaError('TOOL_EXECUTION_FAILED')
        return value
      })
      return { success: true, data: safeData }
    } catch (error) {
      if (
        fingerprint &&
        error instanceof MediaError &&
        ['IMAGE_TIMEOUT', 'IMAGE_UNKNOWN', 'IMAGE_SAVE_FAILED'].includes(
          error.code,
        )
      )
        this.#unknown.add(await requestDigest(fingerprint))
      const failure = toMediaError(error, 'TOOL_EXECUTION_FAILED').toJSON()
      if (
        name === 'article_compose' &&
        (failure.code === 'INVALID_ARGUMENT' ||
          failure.code === 'IMAGE_INVALID')
      ) {
        const d = error instanceof MediaError ? error.details : undefined
        if (typeof d?.imageIndex === 'number')
          failure.message =
            'images[' +
            d.imageIndex +
            '].assetId 或 versionId 对应的图片不可用，请用 asset_get 核对工作空间中的素材版本和文件。'
        else if (d?.slotConflict)
          failure.message =
            'images 的 slot 和素材版本不能重复，failedSlots 不能重复或与 images 的 slot 重叠。'
        else if (typeof d?.failedIndex === 'number')
          failure.message =
            'failedSlots[' +
            d.failedIndex +
            '] 在 markdown 中缺少对应的 <!-- media:slot --> 标记。'
        else if (d?.duplicateLine)
          failure.message =
            'markdown 第' + d.duplicateLine + '行的图片标记重复。'
        else if (d?.markerLine || d?.coverLine)
          failure.message =
            'markdown 第' +
            (d.markerLine || d.coverLine) +
            '行的图片标记须独占一行，上下留空行，放在正文段落后，cover 放在首行一级标题后。'
        else if (failure.code === 'INVALID_ARGUMENT')
          failure.message =
            '请核对 markdown 中的 <!-- media:slot --> 与 images[].slot、failedSlots 是否一一对应。失败标记保留在输入中，images 可为 []。'
      }
      if (
        failure.code === 'MODEL_UNKNOWN' &&
        (name === 'image_generate' || name === 'image_edit')
      )
        return {
          success: false,
          error: { ...failure, code: 'INVALID_ARGUMENT' },
        }
      if (
        failure.code === 'INVALID_ARGUMENT' &&
        (name === 'image_generate' || name === 'image_edit') &&
        input &&
        typeof input === 'object'
      ) {
        if ('count' in input && input.count !== 1)
          failure.message = 'count 必须是整数 1，当前渠道不支持单次生成多张。'
        else if ('width' in input || 'height' in input)
          failure.message =
            '请核对参数。width、height 必须成对提供 1–4096 的整数，与 size 和明确比例保持一致。'
        else if ('resolution' in input)
          failure.message =
            '请核对参数。resolution 只支持 auto、1K、2K，且不能与 quality 冲突。'
      }
      return { success: false, error: failure }
    } finally {
      if (fingerprint) this.#pending.delete(fingerprint)
    }
  }
}
