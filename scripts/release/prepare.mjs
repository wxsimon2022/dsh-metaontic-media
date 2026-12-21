import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  nextVersion,
  readProject,
  updateVersions,
} from '../version/version-utils.mjs'

const args = new Set(process.argv.slice(2))
const dryRun = args.has('--dry-run')
const resume = args.has('--resume')
assert(!dryRun || !resume, '--dry-run 与 --resume 不能同时使用')
const root = process.cwd()
const lock = join(root, 'releases/.release-in-progress.json')
const project = readProject(root).pkg
const current = project.version
const existingState = existsSync(lock)
  ? JSON.parse(readFileSync(lock, 'utf8'))
  : null
const target =
  resume && existingState
    ? existingState.targetVersion
    : (existingState?.targetVersion ?? nextVersion(current))

if (dryRun) {
  console.log(
    JSON.stringify(
      {
        action: 'prepare-only',
        currentVersion: current,
        targetVersion: target,
        resumeAvailable: Boolean(existingState),
        wouldRun: [
          'version:bump once',
          'pnpm verify',
          'write release-manifest.json',
        ],
        npmPublish: false,
        mirrorSync: false,
      },
      null,
      2,
    ),
  )
  process.exit(0)
}

if (resume) {
  assert(existsSync(lock), '没有待恢复的发布任务')
  const state = JSON.parse(readFileSync(lock, 'utf8'))
  if (current === state.fromVersion && state.stage === 'version-pending') {
    updateVersions(true, root)
    assert.equal(readProject(root).pkg.version, state.targetVersion)
    state.stage = 'verification-pending'
    writeFileSync(lock + '.tmp', JSON.stringify(state, null, 2) + '\n')
    renameSync(lock + '.tmp', lock)
  } else
    assert.equal(
      current,
      state.targetVersion,
      '项目版本与恢复任务目标版本不一致',
    )
} else {
  assert(!existsSync(lock), '存在未完成发布任务，请使用 --resume')
  assert.equal(
    execFileSync('node', ['-v'], { encoding: 'utf8' }).trim().split('.')[0],
    'v22',
  )
  assert.equal(
    execFileSync('pnpm', ['-v'], { encoding: 'utf8' }).trim(),
    '10.20.0',
  )
  execFileSync('pnpm', ['version:check'], { stdio: 'inherit' })
  for (const name of ['metaontic-media-mcp', 'dsh-metaontic-media']) {
    const response = await fetch(
      `https://registry.npmjs.org/${encodeURIComponent(name)}/${target}`,
      {
        headers: { accept: 'application/json' },
      },
    )
    assert.equal(
      response.status,
      404,
      `${name}@${target} 已存在或 registry 查询失败，停止版本准备`,
    )
  }
  let gitStatus = 'unavailable'
  try {
    gitStatus =
      execFileSync('git', ['status', '--short'], { encoding: 'utf8' }).trim() ||
      'clean'
  } catch {
    gitStatus = 'unavailable'
  }
  console.log('发布前工作区状态：' + gitStatus)
  const state = {
    fromVersion: current,
    targetVersion: target,
    startedAt: new Date().toISOString(),
    stage: 'version-pending',
    gitStatus,
  }
  mkdirSync(join(root, 'releases'), { recursive: true })
  writeFileSync(lock, JSON.stringify(state, null, 2) + '\n', { flag: 'wx' })
  updateVersions(true, root)
  assert.equal(readProject(root).pkg.version, target)
  state.stage = 'verification-pending'
  const staged = lock + '.tmp'
  writeFileSync(staged, JSON.stringify(state, null, 2) + '\n')
  renameSync(staged, lock)
}

const {
  createManifest,
  manifestPath,
  readReleaseManifest,
  writeReleaseManifest,
} = await import('./manifest.mjs')
const { releaseDir } = await import('./paths.mjs')
const prior = readReleaseManifest()
if (prior?.version === target && prior.releaseStatus === 'PREPARED') {
  console.log('发布版本已准备，无需重复递增：' + target)
  process.exit(0)
}
try {
  execFileSync('pnpm', ['verify'], { stdio: 'inherit' })
  const next = createManifest({ status: 'PREPARED', prior })
  assert(
    Object.values(next.artifacts).every(
      (item) => item.buildStatus === 'success',
    ),
  )
  for (const item of Object.values(next.artifacts)) item.verifyStatus = 'passed'
  writeReleaseManifest(next)
  const state = JSON.parse(readFileSync(lock, 'utf8'))
  state.stage = 'prepared'
  state.manifestPath = manifestPath.slice(root.length + 1)
  writeFileSync(lock + '.tmp', JSON.stringify(state, null, 2) + '\n')
  renameSync(lock + '.tmp', lock)
  console.log('发布准备完成：' + releaseDir)
} catch (error) {
  const manifest = createManifest({
    status: 'PREPARATION_FAILED',
    prior: readReleaseManifest(),
  })
  writeReleaseManifest(manifest)
  throw error
}
