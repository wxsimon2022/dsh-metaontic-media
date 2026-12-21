import { release } from './release.mjs'
await release('prepare', process.argv.slice(2))
