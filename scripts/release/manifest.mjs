import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  educationPath,
  artifactPaths,
  projectVersion,
  releaseDir,
} from './paths.mjs'
import { parseTargets, targetType } from './targets.mjs'

export const manifestPath = join(releaseDir, 'release-manifest.json')
const sha512 = (file) =>
  createHash('sha512').update(readFileSync(file)).digest()

export function readReleaseManifest() {
  return existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, 'utf8'))
    : null
}

export function writeReleaseManifest(manifest) {
  mkdirSync(releaseDir, { recursive: true })
  const staged = manifestPath + '.tmp-' + process.pid
  writeFileSync(staged, JSON.stringify(manifest, null, 2) + '\n', {
    flag: 'wx',
  })
  renameSync(staged, manifestPath)
  const canonical = join(releaseDir, 'manifest.json')
  if (existsSync(canonical)) {
    const doc = JSON.parse(readFileSync(canonical, 'utf8'))
    for (const [k, r] of Object.entries(doc.artifacts)) {
      const source = manifest.artifacts[k]
      if (source.sha512 !== r.sha512) throw Error('封存摘要不允许变更')
      for (const field of [
        'publishStatus',
        'registryStatus',
        'mirrorStatus',
        'reviewStatus',
        'stableVersion',
        'promotedAt',
      ])
        r[field] = source[field]
    }
    doc.releaseStatus = manifest.releaseStatus
    writeFileSync(staged, JSON.stringify(doc, null, 2) + '\n', { flag: 'wx' })
    renameSync(staged, canonical)
  }
}

export function createManifest({
  status = 'PACKED',
  prior = null,
  education = false,
} = {}) {
  const artifacts = Object.fromEntries(
    Object.entries(
      education ? { education: educationPath } : artifactPaths,
    ).map(([key, path]) => {
      const exists = existsSync(path)
      const relativePath = path.slice(releaseDir.length + 1)
      const record = prior?.artifacts?.[key]
      const type = targetType(key)
      const workbuddy = type === 'connector' || type === 'expert'
      if (!exists) {
        // 正式 Connector 只能在 npm 发布后由 release:connector 生成，准备阶段先占位。
        const pendingConnector = type === 'connector'
        return [
          key,
          {
            artifactName: path.split('/').at(-1),
            artifactType: type,
            relativePath,
            fileSize: 0,
            sha512: null,
            integrity: null,
            buildStatus: pendingConnector ? 'pending' : 'missing',
            verifyStatus: pendingConnector ? 'pending' : 'not-run',
            publishStatus: 'not-published',
            registryStatus: 'not-checked',
            mirrorStatus: 'not-requested',
            reviewStatus: workbuddy ? 'not-submitted' : 'not-applicable',
            errorMessage: null,
          },
        ]
      }
      const digest = sha512(path)
      return [
        key,
        {
          artifactName: path.split('/').at(-1),
          artifactType: type,
          relativePath,
          fileSize: statSync(path).size,
          sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
          sha512: digest.toString('hex'),
          integrity: 'sha512-' + digest.toString('base64'),
          buildStatus: 'success',
          verifyStatus:
            record?.sha512 === digest.toString('hex')
              ? record.verifyStatus
              : 'not-run',
          publishStatus:
            record?.sha512 === digest.toString('hex')
              ? record.publishStatus
              : 'not-published',
          registryStatus:
            record?.sha512 === digest.toString('hex')
              ? record.registryStatus
              : 'not-checked',
          mirrorStatus:
            record?.sha512 === digest.toString('hex')
              ? record.mirrorStatus
              : 'not-requested',
          reviewStatus:
            record?.sha512 === digest.toString('hex')
              ? record.reviewStatus
              : workbuddy
                ? 'not-submitted'
                : 'not-applicable',
          errorMessage: null,
        },
      ]
    }),
  )
  const now = new Date().toISOString()
  return {
    version: projectVersion,
    projectVersion,
    // 正式 Connector 与 MCP 同版本锁定，发布后由 release:connector 补齐摘要。
    mcpDependencyVersion: Object.keys(artifacts).some(
      (key) => targetType(key) === 'connector',
    )
      ? projectVersion
      : null,
    gitCommit: prior?.gitCommit ?? currentCommit(),
    gitDirty: workingTreeDirty(),
    createdAt: prior?.createdAt ?? now,
    updatedAt: now,
    releaseStatus: status,
    artifacts,
  }
}

function currentCommit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim()
  } catch {
    return null
  }
}

function workingTreeDirty() {
  try {
    return (
      execFileSync('git', ['status', '--porcelain'], {
        encoding: 'utf8',
      }).trim().length > 0
    )
  } catch {
    return null
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prior = readReleaseManifest()
  if (
    existsSync(join(releaseDir, 'manifest.json')) ||
    Object.values(prior?.artifacts ?? {}).some(
      (item) => item.publishStatus === 'published',
    )
  )
    throw Error('历史发布清单已封存，禁止重写')
  const verified = process.argv.includes('--verified')
  const status = verified
    ? prior?.releaseStatus === 'PREPARED'
      ? 'PREPARED'
      : 'VERIFIED'
    : 'PACKED'
  const targetArg = process.argv.find((a) => a.startsWith('--targets='))
  const targets = targetArg ? parseTargets(targetArg.slice(10)) : undefined
  const manifest = createManifest({
    status,
    prior,
    education: targets?.includes('education'),
  })
  if (targets) {
    manifest.artifacts = Object.fromEntries(
      targets.map((k) => [k, manifest.artifacts[k]]),
    )
    if (!targets.some((key) => targetType(key) === 'connector'))
      manifest.mcpDependencyVersion = null
  }
  if (verified)
    for (const artifact of Object.values(manifest.artifacts))
      if (artifact.buildStatus === 'success') artifact.verifyStatus = 'passed'
  writeReleaseManifest(manifest)
  console.log(manifestPath)
}
