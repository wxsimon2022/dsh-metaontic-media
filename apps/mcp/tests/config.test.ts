import { describe, expect, it } from 'vitest'
import { credentialsFrom } from '@metaontic/media-shared'
import { configAdapter } from '../src/adapters/config.js'

describe('MCP environment configuration', () => {
  it('starts without an API key and reports it as unconfigured', () => {
    const config = configAdapter({})
    expect(config.isConfigured()).toBe(false)
    expect(config.summary()).toEqual({ configured: false })
    expect(config.read().apiKey).toBe('')
  })

  it('defers malformed key handling to the requested tool', async () => {
    const config = configAdapter({ METAONTIC_API_KEY: 'invalid\nkey' })
    expect(config.isConfigured()).toBe(false)
    expect(config.summary()).toEqual({ configured: false })
    expect(config.read().apiKey).toBe('invalid\nkey')
    await expect(
      credentialsFrom(config).resolve('image'),
    ).rejects.toMatchObject({ code: 'INVALID_CONFIG' })
  })
  it.each(['', '  ', '${METAONTIC_API_KEY}', '  ${METAONTIC_API_KEY}  '])(
    'rejects empty or unresolved key %s without contacting the provider',
    async (value) => {
      const config = configAdapter({ METAONTIC_API_KEY: value })
      expect(config.summary()).toEqual({ configured: false })
      expect(config.read().apiKey).toBe('')
      await expect(
        credentialsFrom(config).resolve('image'),
      ).resolves.toBeUndefined()
    },
  )
  it('normalizes pasted keys and reads updated environment values', async () => {
    const env = { METAONTIC_API_KEY: '  test-key  ' }
    const config = configAdapter(env)
    expect(config.read().apiKey).toBe('test-key')
    expect(config.isConfigured()).toBe(true)
    await expect(credentialsFrom(config).resolve('image')).resolves.toBe(
      'test-key',
    )
    env.METAONTIC_API_KEY = ' '
    expect(config.isConfigured()).toBe(false)
  })
})
