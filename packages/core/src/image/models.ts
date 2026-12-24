import type {
  ImageModelDefinition,
  ModelSelection,
  PreferencesProvider,
  ImageRatio,
  ImageResolution,
} from '@metaontic/media-contracts'
import {
  imageRegistry,
  videoRegistry,
  defaultModels,
  MediaError,
} from '@metaontic/media-shared'

const normalize = (s: string) =>
  s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
export function findImageModel(name: string, registry = imageRegistry) {
  if (typeof name !== 'string') throw new MediaError('MODEL_UNKNOWN')
  const key = normalize(name)
  const matches = registry.filter((m) =>
    [m.id, m.displayName, ...m.aliases].some((a) => normalize(a) === key),
  )
  if (matches.length > 1) throw new MediaError('MODEL_AMBIGUOUS')
  if (!matches[0]?.enabled) throw new MediaError('MODEL_UNKNOWN')
  return matches[0]
}
export function checkImageOperation(entry: ImageModelDefinition, refs: number) {
  const cap = entry.capabilities
  if (
    !entry.enabled ||
    !entry.operations.includes(refs ? 'edit' : 'generate') ||
    !(refs ? cap.imageToImage : cap.textToImage) ||
    refs > cap.maxReferences ||
    (refs > 1 && !cap.multiImage)
  )
    throw new MediaError('IMAGE_UNSUPPORTED')
}
export function checkImageSize(
  entry: ImageModelDefinition,
  ratio: ImageRatio,
  resolution: ImageResolution,
  size: string,
) {
  const c = entry.capabilities
  if (
    !c.supportedAspectRatios.includes(ratio) ||
    !c.supportedResolutions.includes(resolution) ||
    !c.supportedSizes.includes(size)
  )
    throw new MediaError('IMAGE_UNSUPPORTED')
}
async function read(provider?: PreferencesProvider) {
  try {
    return provider ? await provider.readImageModel() : null
  } catch {
    throw new MediaError('PREFERENCES_READ_FAILED')
  }
}
function selection(
  entry: ImageModelDefinition,
  modelSource: ModelSelection['modelSource'],
): ModelSelection {
  return { model: entry.id, modelName: entry.displayName, modelSource }
}
export async function resolveImageModel(
  provider?: PreferencesProvider,
  explicit?: string,
) {
  const saved = explicit === undefined ? await read(provider) : null
  const entry = findImageModel(explicit ?? saved ?? defaultModels.image)
  return {
    entry,
    selected: selection(
      entry,
      explicit !== undefined ? 'explicit' : saved === null ? 'system' : 'user',
    ),
  }
}
function describe(saved: string | null) {
  const entry = findImageModel(saved ?? defaultModels.image)
  return {
    ...selection(entry, saved === null ? 'system' : 'user'),
    imageModel: entry.id,
    systemDefault: defaultModels.image,
    userDefault: saved === null ? null : entry.id,
    effectiveModel: entry.id,
  }
}
export async function modelPreferences(provider?: PreferencesProvider) {
  return describe(await read(provider))
}
export async function setModelPreference(
  provider: PreferencesProvider | undefined,
  name: string | null,
) {
  const id = name === null ? null : findImageModel(name).id
  if (!provider) throw new MediaError('PREFERENCES_WRITE_FAILED')
  try {
    if ((await read(provider)) !== id) await provider.setImageModel(id)
  } catch {
    throw new MediaError('PREFERENCES_WRITE_FAILED')
  }
  return describe(id)
}
export async function listModels(
  provider: PreferencesProvider | undefined,
  type?: string,
  operation?: string,
) {
  if (type === 'video') {
    const saved = await readVideo(provider)
    const userDefault =
      videoRegistry.find((m) => m.id === saved && m.enabled)?.id ?? null
    return {
      systemDefault: defaultModels.video,
      userDefault,
      ...(saved !== null && !userDefault
        ? { warning: '已保存的视频模型失效，请重新选择或重置。' }
        : {}),
      models: videoRegistry
        .filter((m) => !operation || m.operations.includes(operation))
        .map((m) => ({ ...m, accountVisibility: 'unverified' })),
    }
  }
  const saved = await read(provider)
  // 失效的偏好也要允许用户查看候选项，禁止回显配置中的任意字符串。
  const userDefault =
    imageRegistry.find((m) => m.id === saved && m.enabled)?.id ?? null
  return {
    systemDefault: defaultModels.image,
    userDefault,
    ...(saved !== null && !userDefault
      ? { warning: '已保存的图片模型失效，请重新选择或重置。' }
      : {}),
    models: imageRegistry
      .filter(
        (m) =>
          (!type || m.type === type) &&
          (!operation || m.operations.includes(operation)),
      )
      .map((m) => ({ ...m, accountVisibility: 'unverified' })),
  }
}

async function readVideo(provider?: PreferencesProvider) {
  try {
    return (await provider?.readVideoModel?.()) ?? null
  } catch {
    throw new MediaError('PREFERENCES_READ_FAILED')
  }
}
function findVideoModel(name: string) {
  const key = normalize(name)
  const matches = videoRegistry.filter((m) =>
    [m.id, m.displayName, ...m.aliases].some((a) => normalize(a) === key),
  )
  if (matches.length > 1) throw new MediaError('MODEL_AMBIGUOUS')
  if (!matches[0]?.enabled) throw new MediaError('MODEL_UNKNOWN')
  return matches[0]
}
export async function videoModelPreferences(provider?: PreferencesProvider) {
  const saved = await readVideo(provider)
  const entry = findVideoModel(saved ?? defaultModels.video)
  return {
    model: entry.id,
    modelName: entry.displayName,
    modelSource: saved === null ? 'system' : 'user',
    videoModel: entry.id,
    systemDefault: defaultModels.video,
    userDefault: saved === null ? null : entry.id,
    effectiveModel: entry.id,
  }
}
export async function setVideoModelPreference(
  provider: PreferencesProvider | undefined,
  name: string | null,
) {
  const id = name === null ? null : findVideoModel(name).id
  if (!provider?.readVideoModel || !provider.setVideoModel)
    throw new MediaError('PREFERENCES_WRITE_FAILED')
  try {
    if ((await readVideo(provider)) !== id) await provider.setVideoModel(id)
  } catch {
    throw new MediaError('PREFERENCES_WRITE_FAILED')
  }
  return videoModelPreferences(provider)
}
