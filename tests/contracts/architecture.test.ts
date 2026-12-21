import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  createMediaApp,
  describeTools,
  toolContractVersion,
} from '@metaontic/media-tools'
import { createConfig, errorCodes } from '@metaontic/media-shared'
import { memoryStorage } from '../../apps/dsh/src/adapters/storage-adapter'
test('九项公开工具的描述、输入契约和错误码与整改前一致', async () => {
  const baseline = JSON.parse(
    readFileSync('docs/mcp/tool-contract.json', 'utf8'),
  )
  const app = await createMediaApp({
    config: createConfig({}),
    storage: memoryStorage(),
    platform: { id: 'mcp', name: 'test', version: 'test' },
    logger: console,
  })
  try {
    expect(toolContractVersion).toBe(baseline.schemaVersion)
    expect(describeTools(app.tools)).toEqual(baseline.tools)
    expect(errorCodes).toEqual(baseline.errorCodes)
    for (const name of ['media_health_check', 'media_connection_test']) {
      const result = await app.tools.execute(name, {})
      expect(result.success).toBe(true)
      if (result.success)
        expect(Object.keys(result.data as object)).toEqual(
          expect.arrayContaining(baseline.requiredResults[name].split(' ')),
        )
    }
  } finally {
    await app.dispose()
  }
})
