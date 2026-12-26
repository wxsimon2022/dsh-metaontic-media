import { expect, test } from 'vitest'
import { join } from 'node:path'
import {
  expertOutput,
  connectorOutput,
  products,
} from '../scripts/build/products.mjs'
import {
  root,
  projectVersion,
  releaseDir,
  expertArtifactPath,
  connectorCandidatePath,
} from '../scripts/release/paths.mjs'
import {
  connectorDirectory,
  connectorFile,
} from '../scripts/release/workbuddy-layout.mjs'

test('专家命令别名和显式产品 ID 共用唯一目录', () => {
  expect(expertArtifactPath()).toBe(expertArtifactPath('copywriter'))
  expect(connectorOutput()).toBe(
    join(root, 'dist/workbuddy/connectors/metaontic-ai'),
  )
  for (const { id, packageId } of products.experts.values()) {
    expect(expertOutput(id)).toBe(join(root, 'dist/workbuddy/experts', id))
    expect(expertArtifactPath(id)).toBe(
      join(
        releaseDir,
        'workbuddy/expert',
        id,
        packageId + '-' + projectVersion + '.zip',
      ),
    )
  }
})
test.each(['metaontic-ai', 'metaontic-education'])(
  '连接器 %s 候选隔离且正式版本独立',
  (id) => {
    expect(connectorCandidatePath(id)).toBe(
      join(
        root,
        'dist/workbuddy/connector-candidate',
        id,
        id + '-connector-' + projectVersion + '-candidate.zip',
      ),
    )
    expect(connectorDirectory('releases', '2.0.1', id)).toBe(
      join('releases', '2.0.1/workbuddy/connector', id),
    )
    expect(connectorFile(id, '2.0.1')).toBe(id + '-connector-2.0.1.zip')
    expect(() => connectorDirectory('releases', '../x', id)).toThrow()
    expect(() => connectorCandidatePath('../' + id)).toThrow()
  },
)

import { finishTargets } from '../scripts/release/finish.mjs'
test('归档清理仅接受明确且可独立归档的目标', () => {
  expect(
    finishTargets(['--targets=expert:copywriter,expert:metaontic-english']),
  ).toEqual(['expert', 'expert:metaontic-english'])
  expect(finishTargets(['--targets=education'])).toEqual(['education'])
  for (const args of [
    [],
    ['--targets=all'],
    ['--targets=connector'],
    ['--targets=expert:../other'],
    ['--targets=expert', '--targets=dsh'],
  ])
    expect(() => finishTargets(args)).toThrow()
})
