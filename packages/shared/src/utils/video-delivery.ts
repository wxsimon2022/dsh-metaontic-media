import type { DeliveryFile } from '@metaontic/media-contracts'
import { videoProfile } from '../constants/models.js'

// 使用宿主既有独占写入与安全有界读取；只交付固定任务文件，不接收任意路径。
export function localVideoDelivery(
  writeOnce: (path: string, data: Uint8Array) => Promise<boolean>,
  read: (path: string, limit: number) => Promise<Uint8Array | undefined>,
  available: boolean,
  filename: 'video.mp4' | 'media-kit.zip' = 'video.mp4',
) {
  return async (id: string, data: Uint8Array): Promise<DeliveryFile> => {
    if (!available) return { mode: 'unavailable' }
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        id,
      ) ||
      !data.length ||
      data.length > videoProfile.outputBytes
    )
      throw Error('invalid video delivery')
    if (filename !== 'video.mp4' && filename !== 'media-kit.zip')
      throw Error('invalid filename')
    const relativeFile = 'delivery/' + id + '/' + filename
    await writeOnce(relativeFile, data)
    const stored = await read(relativeFile, data.length)
    if (
      !stored ||
      stored.length !== data.length ||
      !Buffer.from(stored).equals(Buffer.from(data))
    )
      throw Error('video delivery conflict')
    return {
      mode: 'default_storage',
      relativeFile,
      filename,
      size: data.length,
    }
  }
}

// 视频任务本身即持久索引；只枚举受控目录下 UUID，不读取成片或任意路径。
export function localVideoTaskIds(
  root: string,
  ops: {
    join(...paths: string[]): string
    realpath(path: string): Promise<string>
    readdir(path: string): Promise<string[]>
  },
) {
  return async () => {
    const dir = ops.join(root, 'video-tasks')
    try {
      if (
        (await ops.realpath(dir)) !==
        ops.join(await ops.realpath(root), 'video-tasks')
      )
        throw Error('invalid video task directory')
      return (await ops.readdir(dir)).filter((id) =>
        /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
          id,
        ),
      )
    } catch (error) {
      if ((error as { code?: string }).code === 'ENOENT') return []
      throw error
    }
  }
}
