import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import { MediaError } from '@metaontic/media-shared'

// 只向解析时核准的公网 IPv4 建连，TLS 仍校验证书中的原域名。禁用连接复用和跳转。
export function publicAddress(ip: string) {
  const [a, b, c] = ip.split('.').map(Number)
  return (
    /^\d+\.\d+\.\d+\.\d+$/.test(ip) &&
    ip.split('.').every((part) => Number(part) <= 255) &&
    ip !== '168.63.129.16' &&
    a > 0 &&
    a < 224 &&
    a !== 10 &&
    a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && [0, 88, 168].includes(b)) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113)
  )
}
export async function downloadArtifact(
  url: URL,
  signal: AbortSignal,
  limit: number,
) {
  const { address } = await lookup(url.hostname, { family: 4 })
  if (!publicAddress(address)) throw new MediaError('IMAGE_INVALID')
  return new Promise<Uint8Array>((resolve, reject) => {
    const request = get(
      url,
      {
        signal,
        agent: false,
        family: 4,
        lookup: (_host, _options, done) => done(null, address, 4),
      },
      (response) => {
        if (
          response.statusCode !== 200 ||
          Number(response.headers['content-length']) > limit
        ) {
          response.destroy()
          reject(new MediaError('IMAGE_INVALID'))
          return
        }
        let total = 0
        const chunks: Buffer[] = []
        response.on('error', reject)
        response.on('data', (chunk: Buffer) => {
          total += chunk.length
          if (total > limit) {
            response.destroy(new MediaError('IMAGE_INVALID'))
            return
          }
          chunks.push(chunk)
        })
        response.on('end', () => resolve(Buffer.concat(chunks, total)))
      },
    )
    request.on('error', reject)
  })
}
