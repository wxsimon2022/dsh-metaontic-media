import { fileURLToPath } from 'node:url'

// TypeScript 通过根 tsconfig 检查源码；集成测试必须加载本次构建的产物。
export default {
  resolve: {
    alias: {
      '@metaontic/media-prompts': fileURLToPath(
        new URL('../../packages/prompts/dist/index.js', import.meta.url),
      ),
    },
  },
  test: { include: ['tests/integration/*.test.ts'] },
}
