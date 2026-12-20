import { test, expect, vi } from 'vitest'
import { HealthCheckService } from './index.js'
import type { LegacyContext } from '@metaontic/media-contracts'
const service = new HealthCheckService()
const context: LegacyContext = {
  commonPrompt: '测试规则',
  platform: 'dsh',
  environment: 'test',
  version: '1',
  config: { read: () => ({ locale: 'sensitive-value' }) },
}
test('只记录检查事件', () => {
  const info = vi.fn()
  const result = service.check({ ...context, logger: { info } })
  expect(result).toEqual({
    success: true,
    data: {
      platform: 'dsh',
      version: '1',
      configured: true,
      logging: true,
      promptReady: true,
    },
  })
  expect(info.mock.calls).toEqual([['健康检查']])
})
test('空配置和缺少日志', () => {
  expect(
    service.check({ ...context, config: { read: () => ({ locale: ' ' }) } }),
  ).toMatchObject({
    success: true,
    data: { configured: false, logging: false },
  })
})
test('读取异常不泄漏原始错误', () => {
  const result = service.check({
    ...context,
    config: {
      read() {
        throw Error('secret')
      },
    },
  })
  expect(result).toMatchObject({
    success: false,
    error: { code: 'CONFIG_READ' },
  })
  expect(JSON.stringify(result)).not.toContain('secret')
})

test('缺少提示词', () =>
  expect(service.check({ ...context, commonPrompt: '' })).toMatchObject({
    data: { promptReady: false },
  }))
