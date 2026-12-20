import { test, expect } from 'vitest'
import { commonPrompt } from './index.js'
test('公共提示词', () => expect(commonPrompt).toContain('确认创作目标'))
