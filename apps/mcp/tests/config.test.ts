import { describe, expect, it } from 'vitest'
import { configAdapter } from '../src/adapters/config.js'

describe('MCP environment configuration', () => {
  it('starts without an API key and reports it as unconfigured', () => {
    const config = configAdapter({})
    expect(config.isConfigured()).toBe(false)
    expect(config.summary()).toEqual({ configured: false })
    expect(config.read().apiKey).toBe('')
  })

  it('defers malformed key handling to the requested tool', () => {
    const config = configAdapter({ METAONTIC_API_KEY: 'invalid\nkey' })
    expect(config.isConfigured()).toBe(true)
    expect(config.read().apiKey).toBe('invalid\nkey')
  })
})
