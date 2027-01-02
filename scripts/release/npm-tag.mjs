import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { copyExact, seal, sha, validate } from './archive.mjs'
import { moveLatest, tags } from './channels.mjs'
import { dependencies, git, names, registry, remote } from './check.mjs'
import { read, save } from './journal.mjs'
import {
  createManifest,
  readReleaseManifest,
  writeReleaseManifest,
} from './manifest.mjs'
import { projectVersion, releaseDir } from './paths.mjs'
import {
  parallel,
  runCommand,
  packTargets,
  verifyProduct,
  verifyTargets,
} from './pipeline.mjs'
import { verifyRemote } from './registry.mjs'
import {
  assertArtifactIntegrity,
  resolvePublishedArtifact,
} from './release-state.mjs'

const targets = ['mcp', 'education', 'dsh']
const stateFile = join(releaseDir, 'npm-tag.json')
export function checkTag(ref, version) {
  assert.equal(ref, 'refs/tags/npm-v' + version, '标签与根版本不一致')
  return 'npm-v' + version
}

function source() {
  const gitTag = checkTag(process.env.GITHUB_REF, projectVersion)
  const base = git('rev-parse', 'HEAD')
  assert.equal(process.env.GITHUB_EVENT_NAME, 'push')
  assert.equal(base, process.env.GITHUB_SHA)
  assert.equal(git('rev-parse', 'refs/tags/' + gitTag + '^{commit}'), base)
  git('merge-base', '--is-ancestor', base, 'origin/master')
  assert.equal(git('status', '--porcelain'), '', '需要干净的工作区')
  dependencies()
  return {
    gitTag,
    base,
    targetVersion: projectVersion,
    targets,
    changelog: sha('CHANGELOG.md'),
  }
}

export async function buildPackages(state) {
  assert(!existsSync(releaseDir), '标签构建需要独立工作区')
  // 保留本地 education 独立任务的约束，在两组都通过后合并归档。
  const media = ['mcp', 'dsh']
  await packTargets(media)
  await verifyTargets(media)
  await packTargets(['education'])
  await verifyProduct(['education'])
  const doc = readReleaseManifest()
  const { education } = createManifest({ education: true }).artifacts
  assert.equal(education.buildStatus, 'success')
  education.verifyStatus = 'passed'
  doc.artifacts.education = education
  doc.gitTag = state.gitTag
  assert.equal(doc.gitCommit, state.base)
  writeReleaseManifest(doc)
  const checksum = seal(releaseDir, state)
  save(stateFile, { ...state, checksum })
  validate(releaseDir, { ...state, checksum })
}

export async function distribute(version, artifacts, api) {
  const previous = {}
  const pending = []
  // 先检查全部包，防止最后一个包的版本冲突导致前两个包已上传。
  for (const key of targets) {
    const current = await api.tags(names[key])
    previous[key] = current.latest
    for (const channel of ['latest', 'next']) {
      const value = current[channel]
      if (value)
        assert(
          value.localeCompare(version, 'en', { numeric: true }) <= 0,
          key + ' 禁止回退 ' + channel,
        )
    }
    const action = resolvePublishedArtifact({
      expectedIntegrity: artifacts[key].integrity,
      remote: await api.remote(names[key], version),
    })
    if (action === 'publish') {
      // 已有渠道或上传回执时只复验，避免同步延迟引发重复提交。
      if (
        ![current.latest, current.next].includes(version) &&
        !api.submitted?.(key)
      )
        pending.push(key)
    } else
      assert(
        [current.latest, current.next].includes(version),
        '已发布版本不在预期渠道',
      )
  }
  // 每阶段等待所有在途任务结束。任何失败都阻止进入下一阶段。
  await parallel(pending.map((key) => async () => api.submit(key)))
  await parallel(targets.map((key) => async () => api.verify(key)))
  const promotions = []
  for (const key of targets) {
    const current = await api.tags(names[key])
    if (current.latest === version) continue
    assert.equal(current.latest, previous[key], 'latest 已变化')
    assert.equal(current.next, version, 'next 已变化')
    promotions.push(async () =>
      api.promote(key, version, previous[key], 'promote'),
    )
  }
  await parallel(promotions)
}

export function submissionReceipts(dir, state, artifacts) {
  const receipt = (key) => ({
    name: names[key],
    version: state.targetVersion,
    commit: state.base,
    integrity: artifacts[key].integrity,
  })
  return {
    submitted(key) {
      const file = join(dir, key + '.json')
      if (!existsSync(file)) return false
      assert.deepEqual(
        read(file),
        receipt(key),
        '上传回执与封存包不一致 ' + key,
      )
      return true
    },
    record(key) {
      mkdirSync(dir, { recursive: true })
      save(join(dir, key + '.json'), receipt(key))
    },
  }
}

async function publishPackages(state) {
  assert(process.env.ACTIONS_ID_TOKEN_REQUEST_URL, '需要 GitHub OIDC')
  const saved = read(stateFile)
  assert.deepEqual(saved, { ...state, checksum: saved.checksum })
  const { artifacts } = validate(releaseDir, saved)
  const doc = readReleaseManifest()
  const receipts = submissionReceipts(
    join(process.env.RUNNER_TEMP, 'npm-submitted'),
    state,
    artifacts,
  )
  await distribute(projectVersion, artifacts, {
    remote: (name, version) => remote(name, version, { fresh: true }),
    submitted: receipts.submitted,
    tags,
    promote: moveLatest,
    async submit(key) {
      const item = artifacts[key]
      const dir = join('dist', key)
      mkdirSync(dir, { recursive: true })
      const file = join(dir, item.artifactName)
      copyExact(join(releaseDir, item.relativePath), file)
      assertArtifactIntegrity(item, readFileSync(file))
      await runCommand([
        'npm',
        'publish',
        file,
        '--tag',
        'next',
        '--access',
        'public',
        '--ignore-scripts',
        '--provenance',
        '--registry=' + registry,
      ])
      receipts.record(key)
    },
    async verify(key) {
      await verifyRemote(key, releaseDir, saved, true)
      Object.assign(doc.artifacts[key], {
        publishStatus: 'published',
        registryStatus: 'integrity-verified',
      })
      writeReleaseManifest(doc)
    },
  })
  for (const key of targets) doc.artifacts[key].stableVersion = projectVersion
  doc.releaseStatus = 'NPM_VERIFIED'
  writeReleaseManifest(doc)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const state = source()
  const action = process.argv[2]
  if (action === 'build') await buildPackages(state)
  else if (action === 'publish') await publishPackages(state)
  else assert.equal(action, 'check')
}
