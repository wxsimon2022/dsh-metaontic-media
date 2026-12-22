import { toolContractVersion } from './schema/describe.js'
import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'
export const healthCheck = Object.freeze({
  name: 'media_health_check',
  description:
    '检查 MetaOntic Media MCP 当前运行平台、服务版本、Runtime 状态及本地 METAONTIC_API_KEY 是否已配置。适用于查看本地运行状态；不发起模型请求、不验证密钥有效性或账户余额，也不产生模型服务费用。仅用户主动检查更新时设 checkUpdates=true。返回 platform、version、status、runtimeStatus 和 configured。',
  inputSchema: z
    .object({
      checkUpdates: z.boolean().optional().describe('查询 npm 正式版本'),
    })
    .strict(),
  async execute(_input, { platform, status, config, toolCount, storage }) {
    const probe = '.health-' + crypto.randomUUID()
    let storageAvailable = false
    try {
      await storage.write(probe, Uint8Array.of(1))
      try {
        storageAvailable = (await storage.read(probe))?.[0] === 1
      } finally {
        await storage.remove(probe)
      }
    } catch {
      storageAvailable = false
    }
    let latestVersion: string | null = null
    let updateAvailable: boolean | null = null
    let versionCheckStatus = _input.checkUpdates ? 'unavailable' : 'skipped'
    if (_input.checkUpdates && platform.latestVersion) {
      try {
        const value = await platform.latestVersion()
        const current = platform.version.split('.').map(BigInt)
        const delta =
          value
            .split('.')
            .map((v, i) => BigInt(v) - current[i]!)
            .find((n) => n !== 0n) ?? 0n
        latestVersion = value
        updateAvailable = delta > 0n
        versionCheckStatus = delta < 0n ? 'ahead' : 'success'
      } catch {
        /* 远端不可用时保留本地诊断 */
      }
    }
    return {
      packageName:
        platform.packageName ?? 'metaontic-media-mcp',
      latestVersion,
      updateAvailable,
      versionCheckStatus,
      platform: platform.id,
      toolCount,
      toolContractVersion,
      storageAvailable,
      version: platform.version,
      status,
      runtimeStatus: status,
      configured: config.configured,
    }
  },
} satisfies ToolDefinition<{ checkUpdates?: boolean }>)
