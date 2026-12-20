import { test, expect } from 'vitest'
import { redact, tryRead } from './index.js'
test('隐藏短字符串并隔离异常', () => {
  expect(redact('a')).toBe('[已隐藏]')
  expect(
    tryRead(() => {
      throw Error()
    }),
  ).toBeUndefined()
})
