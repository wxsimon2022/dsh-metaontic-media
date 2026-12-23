import assert from 'node:assert/strict'
import { productId, defaultExpertId, defaultConnectorId } from './products.mjs'
import {
  buildTargets,
  packTargets,
  verifyProduct,
} from '../release/pipeline.mjs'
const [action, type, ...args] = process.argv.slice(2)
assert(['build', 'pack', 'verify'].includes(action))
assert(['expert', 'connector'].includes(type))
const id = productId(args, type)
const key =
  id === (type === 'expert' ? defaultExpertId : defaultConnectorId)
    ? type
    : type + ':' + id
await { build: buildTargets, pack: packTargets, verify: verifyProduct }[action](
  [key],
)
