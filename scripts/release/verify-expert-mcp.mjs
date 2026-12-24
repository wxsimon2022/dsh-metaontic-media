// 兼容旧的提审/集成测试入口，统一走双专家预检。
import { runPreflightCli } from './expert-preflight.mjs'

await runPreflightCli(process.argv.slice(2), { legacy: true })
