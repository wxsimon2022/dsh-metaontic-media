import { test, expect } from 'vitest'
import { createTestAdapter as dsh } from '../apps/dsh/src/adapter.js'
import { createTestAdapter as buddy } from '../apps/workbuddy/src/adapter.js'
import { HealthCheckService } from '@metaontic/media-core'
test('同一服务交替读取两个独立上下文', () => {
  const service = new HealthCheckService()
  const config = { locale: 'zh' }
  const a = dsh(config),
    b = buddy({})
  config.locale = ''
  for (const context of [a, b, a]) {
    expect(service.check(context)).toMatchObject({
      success: true,
      data: {
        platform: context === a ? 'dsh' : 'workbuddy',
        configured: context === a,
        logging: true,
      },
    })
  }
})
