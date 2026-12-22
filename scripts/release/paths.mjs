import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { readProject } from '../version/version-utils.mjs'

export const root = resolve(import.meta.dirname, '../..')
export const projectVersion = readProject(root).pkg.version
export const releaseDir = join(root, 'releases', projectVersion)
export const artifactPaths = {
  mcp: join(releaseDir, 'mcp', `metaontic-media-mcp-${projectVersion}.tgz`),
  dsh: join(releaseDir, 'dsh', `dsh-metaontic-media-${projectVersion}.tgz`),
  connector: join(
    releaseDir,
    'workbuddy/connector',
    `metaontic-ai-connector-${projectVersion}.zip`,
  ),
  expert: join(
    releaseDir,
    'workbuddy/expert',
    `metaontic-creator-${projectVersion}.zip`,
  ),
}
// 离线候选仅用于本地验收，不进入 releases 归档目录。
export const candidateConnectorPath = join(
  root,
  'dist/workbuddy/connector-candidate',
  `metaontic-ai-connector-${projectVersion}.zip`,
)

export function writeOnce(
  source,
  destination,
  { published = false, sealed = true } = {},
) {
  mkdirSync(resolve(destination, '..'), { recursive: true })
  if (existsSync(destination)) {
    const incoming = readFileSync(source)
    if (readFileSync(destination).equals(incoming)) return

    const manifestPath = join(releaseDir, 'release-manifest.json')
    if (published) throw new Error(`拒绝覆盖已发布归档：${destination}`)
    if (sealed && existsSync(join(releaseDir, 'manifest.json')))
      throw Error('拒绝覆盖已封存归档 ' + destination)
    if (sealed && existsSync(manifestPath)) {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      const record = Object.values(manifest.artifacts ?? {}).find(
        (item) => join(releaseDir, item.relativePath) === destination,
      )
      if (record?.publishStatus === 'published')
        throw new Error(`拒绝覆盖已发布归档：${destination}`)
    }
  }
  const staged = destination + '.tmp-' + process.pid
  copyFileSync(source, staged)
  try {
    renameSync(staged, destination)
  } catch (error) {
    rmSync(staged, { force: true })
    throw error
  }
}
