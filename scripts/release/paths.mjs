import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import {
  products,
  expertDefinition,
  connectorDefinition,
  defaultExpertId,
  defaultConnectorId,
} from '../build/products.mjs'
import { targetKey } from './targets.mjs'
import { readProject } from '../version/version-utils.mjs'

export const root = resolve(import.meta.dirname, '../..')
export const projectVersion = readProject(root).pkg.version
export const releaseDir = join(root, 'releases', projectVersion)
export const expertArtifactPath = (id = defaultExpertId) =>
  join(
    releaseDir,
    'workbuddy/expert',
    ...(id === defaultExpertId ? [] : [id]),
    expertDefinition(id).packageId + '-' + projectVersion + '.zip',
  )
export const connectorArtifactPath = (id = defaultConnectorId) =>
  join(
    releaseDir,
    'workbuddy/connector',
    ...(id === defaultConnectorId ? [] : [id]),
    connectorDefinition(id).id + '-connector-' + projectVersion + '.zip',
  )
export const connectorCandidatePath = (id = defaultConnectorId) =>
  join(
    root,
    'dist/workbuddy/connector-candidate',
    ...(id === defaultConnectorId ? [] : [id]),
    connectorDefinition(id).id + '-connector-' + projectVersion + '.zip',
  )
export const educationPath = join(
  releaseDir,
  'education',
  'metaontic-education-mcp-' + projectVersion + '.tgz',
)
export const artifactPaths = {
  mcp: join(releaseDir, 'mcp', `metaontic-media-mcp-${projectVersion}.tgz`),
  dsh: join(releaseDir, 'dsh', `dsh-metaontic-media-${projectVersion}.tgz`),
  ...Object.fromEntries(
    [...products.connectors.keys()].map((id) => [
      targetKey('connector', id),
      connectorArtifactPath(id),
    ]),
  ),
  ...Object.fromEntries(
    [...products.experts.keys()].map((id) => [
      targetKey('expert', id),
      expertArtifactPath(id),
    ]),
  ),
}
// 离线候选仅用于本地验收，不进入 releases 归档目录。
export const candidateConnectorPath = connectorCandidatePath()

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
