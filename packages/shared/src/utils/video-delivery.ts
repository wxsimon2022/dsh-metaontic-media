import type { DeliveryFile } from '@metaontic/media-contracts'
import { videoProfile } from '../constants/models.js'

// 使用宿主既有独占写入与安全有界读取；只交付固定任务文件，不接收任意路径。
export function localVideoDelivery(
  writeOnce: (path: string, data: Uint8Array) => Promise<boolean>,
  read: (path: string, limit: number) => Promise<Uint8Array | undefined>,
  available: boolean,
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
    const filename = 'video.mp4'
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
