import assert from 'node:assert/strict'
import { registryStatus, registryStatusAdvice } from './registry-status.mjs'
import { targetType } from './targets.mjs'
import { connectorRevisionsDir, revisionReport } from './revisions.mjs'
import { join } from 'node:path'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { artifactPaths, projectVersion, releaseDir } from './paths.mjs'
import { readReleaseManifest } from './manifest.mjs'
import { patchManifestPath, patchNumbers } from './patches.mjs'

const args = process.argv.slice(2).filter((arg) => arg !== '--')
assert(args.length === 0 || (args.length === 1 && args[0] === '--remote'))
let commit = 'unknown'
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim()
} catch {
  commit = 'unavailable'
}
const manifest = readReleaseManifest()
const artifactKeys = manifest
  ? Object.keys(manifest.artifacts)
  : Object.keys(artifactPaths)
const rows = artifactKeys.map((key) => {
  const item = manifest?.artifacts?.[key]
  const path = item ? join(releaseDir, item.relativePath) : artifactPaths[key]
  return {
    artifact: item?.artifactName ?? path.split('/').at(-1),
    local: existsSync(path)
      ? 'present'
      : item?.buildStatus === 'pending'
        ? 'pending'
        : 'missing',
    verified: item?.verifyStatus ?? 'unknown',
    npm:
      item?.publishStatus ??
      (key === 'education' || key === 'mcp' || key === 'dsh'
        ? 'unknown'
        : 'n/a'),
    registry: item?.registryStatus ?? 'unknown',
    mirror:
      item?.mirrorStatus ??
      (key === 'education' || key === 'mcp' || key === 'dsh'
        ? 'unknown'
        : 'n/a'),
    review:
      item?.reviewStatus ??
      (['connector', 'expert'].includes(targetType(key)) ? 'unknown' : 'n/a'),
    path,
  }
})
const columns = [
  'artifact',
  'local',
  'verified',
  'npm',
  'registry',
  'mirror',
  'review',
  'path',
]
console.log('项目版本：' + projectVersion)
console.log('Git Commit：' + commit)
console.log(
  '发布清单：' +
    (manifest
      ? `${manifest.releaseStatus} (${releaseDir}/release-manifest.json)`
      : '未创建'),
)
console.log(columns.join('\t'))
for (const row of rows)
  console.log(columns.map((column) => row[column]).join('\t'))
console.log(
  '未完成步骤：' +
    (manifest
      ? rows
          .filter((row) => row.local !== 'present' || row.verified !== 'passed')
          .map((row) => row.artifact)
          .join(', ') || '本地包与验证齐全'
      : '尚无当前版本发布清单'),
)
console.log(
  history().some((row) => row.state && !row.state.complete)
    ? '存在待完成任务，请核对目标与步骤后使用 pnpm release:resume --dry-run'
    : '可用 pnpm release:prepare --dry-run 预览下一版',
)

import { history, read } from './journal.mjs'
for (const row of history()) {
  console.log(
    row.version,
    row.dir,
    row.state?.complete ? '已完成' : row.state ? '待续发' : '旧归档或普通构建',
  )
  if (row.state) console.table(row.state.steps)
  for (const name of ['manifest.json', 'release-manifest.json']) {
    const file = row.dir + '/' + name
    if (existsSync(file)) {
      for (const entry of Object.values(read(file).artifacts))
        console.log(
          row.dir + '/' + entry.relativePath,
          entry.sha256 ?? entry.integrity,
        )
      break
    }
  }
}

const legacy = revisionReport(
  releaseDir + '/workbuddy/revisions',
  projectVersion,
)
if (legacy.length) console.table(legacy)
const connectorRoot = 'releases/workbuddy/connector'
if (existsSync(connectorRoot))
  for (const version of readdirSync(connectorRoot).filter((v) =>
    /^(0|[1-9]\d*)\.\d\.(0|[1-9]\d?)$/.test(v),
  )) {
    const revisions = revisionReport(connectorRevisionsDir(version), version)
    if (revisions.length) console.table(revisions)
  }

const patches = patchNumbers(projectVersion)
if (patches.length) {
  console.log('补丁包：')
  for (const number of patches) {
    const patch = 'patch' + number
    const file = patchManifestPath(projectVersion, patch)
    if (!existsSync(file)) {
      console.log(
        `releases/${projectVersion}/${patch}`,
        '缺少 patch-manifest.json',
      )
      continue
    }
    const record = JSON.parse(readFileSync(file, 'utf8'))
    const artifact = record.artifacts?.expert
    console.log(
      `releases/${projectVersion}/${patch}`,
      record.version,
      artifact?.artifactName ?? 'unknown',
      artifact?.sha256 ?? 'unknown',
    )
  }
}

if (args.includes('--remote')) {
  const rows = await Promise.all(
    ['mcp', 'dsh', 'education'].map((key) =>
      registryStatus(
        key,
        projectVersion,
        manifest?.artifacts?.[key]?.integrity,
      ),
    ),
  )
  console.log('官方 npm 实时状态（只读，摘要仅与本地清单比较）：')
  console.table(rows)
  console.log(registryStatusAdvice(rows))
}
