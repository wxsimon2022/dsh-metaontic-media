import { test, expectTypeOf } from 'vitest'
import type { RuntimeContext, PlatformId } from './index.js'
test('平台类型', () =>
  expectTypeOf<RuntimeContext['platform']['id']>().toEqualTypeOf<PlatformId>())
