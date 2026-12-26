import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  articleIllustrationPrompt,
  articleWritingPrompt,
  copywriterBrand,
  copywriterPrompt,
  imageCreationPrompt,
  videoCreationPrompt,
} from '../../packages/prompts/dist/index.js'
import { buildExpert, expertFiles } from '../build/expert.mjs'
import { readProject } from '../version/version-utils.mjs'
import { atomic } from './journal.mjs'
import {
  assertPatch,
  claimPatchDirectory,
  nextPatch,
  patchArtifactName,
  patchArtifactPath,
  patchRelativePath,
  patchDirectory,
  patchChecksumsPath,
  patchManifestPath,
  patchNumbers,
  patchVersion,
  readPatchManifest,
} from './patches.mjs'
import { validateExpert } from './validate-expert.mjs'

const promptResources = {
  articleIllustrationPrompt,
  articleWritingPrompt,
  copywriterBrand,
  copywriterPrompt,
  imageCreationPrompt,
  videoCreationPrompt,
}

function inspectExpert(dir, version) {
  const files = readdirSync(dir, { recursive: true })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => {
      const info = lstatSync(join(dir, path))
      assert(info.isFile() || info.isDirectory(), '禁止链接或特殊文件')
      return info.isFile()
    })
    .sort()
  assert.deepEqual(files, expertFiles)
  validateExpert(
    (file) => readFileSync(join(dir, file)),
    promptResources,
    version,
  )
}

function gitInfo() {
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim()
    const dirty =
      execFileSync('git', ['status', '--porcelain'], {
        encoding: 'utf8',
      }).trim().length > 0
    return { commit, dirty }
  } catch {
    return { commit: null, dirty: null }
  }
}

async function buildArchive(baseVersion, patch) {
  const version = patchVersion(baseVersion, patch)
  const temp = mkdtempSync(join(tmpdir(), 'media-patch-'))
  try {
    const dist = join(temp, 'dist')
    const archive = join(temp, patchArtifactName(baseVersion, patch))
    await buildExpert(dist, { version })
    inspectExpert(dist, version)
    execFileSync('zip', ['-Xq', archive, ...expertFiles], { cwd: dist })
    const names = execFileSync('unzip', ['-Z1', archive], {
      encoding: 'utf8',
    })
      .trimEnd()
      .split('\n')
      .sort()
    assert.deepEqual(names, expertFiles)
    const unpacked = join(temp, 'unpacked')
    execFileSync('unzip', ['-q', archive, '-d', unpacked])
    inspectExpert(unpacked, version)
    return { version, bytes: readFileSync(archive) }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

function writePatch(baseVersion, patch, dir, bytes, root) {
  const version = patchVersion(baseVersion, patch)
  const artifactName = patchArtifactName(baseVersion, patch)
  const relativePath = patchRelativePath(baseVersion, patch)
  const artifactFile = join(dir, relativePath)
  writeFileSync(artifactFile, bytes, { flag: 'wx' })
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const sha512 = createHash('sha512').update(bytes).digest('hex')
  const git = gitInfo()
  const manifest = {
    baseVersion,
    patch,
    version,
    gitCommit: git.commit,
    gitDirty: git.dirty,
    createdAt: new Date().toISOString(),
    artifacts: {
      expert: {
        artifactName,
        artifactType: 'expert',
        relativePath,
        fileSize: bytes.length,
        sha256,
        sha512,
        integrity: 'sha512-' + Buffer.from(sha512, 'hex').toString('base64'),
        buildStatus: 'success',
        verifyStatus: 'passed',
        publishStatus: 'not-published',
        reviewStatus: 'not-submitted',
        errorMessage: null,
      },
    },
  }
  atomic(
    patchManifestPath(baseVersion, patch, root),
    JSON.stringify(manifest, null, 2) + '\n',
  )
  atomic(
    patchChecksumsPath(baseVersion, patch, root),
    `${sha256}  ${relativePath}\n`,
  )
  return { artifactFile, manifest }
}

function verifyOne(baseVersion, patch, root) {
  const version = patchVersion(baseVersion, patch)
  const manifest = readPatchManifest(baseVersion, patch, root)
  const expected = manifest.artifacts?.expert
  assert(expected, '补丁清单缺少 expert 产物')
  const artifactName = patchArtifactName(baseVersion, patch)
  const relativePath = expected.relativePath
  assert.equal(expected.artifactName, artifactName)
  assert(
    [
      patchRelativePath(baseVersion, patch),
      'workbuddy/expert/' + artifactName,
    ].includes(relativePath),
  )
  const file = join(patchDirectory(baseVersion, patch, root), relativePath)
  assert(existsSync(file), '缺少补丁产物 ' + file)
  const bytes = readFileSync(file)
  assert.equal(bytes.length, expected.fileSize)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const sha512 = createHash('sha512').update(bytes).digest('hex')
  assert.equal(sha256, expected.sha256)
  assert.equal(sha512, expected.sha512)
  assert.equal(
    expected.integrity,
    'sha512-' + Buffer.from(sha512, 'hex').toString('base64'),
  )
  assert.equal(
    readFileSync(patchChecksumsPath(baseVersion, patch, root), 'utf8'),
    `${sha256}  ${relativePath}\n`,
  )
  const temp = mkdtempSync(join(tmpdir(), 'media-patch-verify-'))
  try {
    const unpacked = join(temp, 'unpacked')
    execFileSync('unzip', ['-q', file, '-d', unpacked])
    inspectExpert(unpacked, version)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
  return { patch, version, file, sha512 }
}

export async function runPatch(
  args = process.argv.slice(2),
  root = 'releases',
) {
  const options = args.filter((arg) => arg !== '--')
  const action = options.shift()
  assert(
    ['pack', 'verify'].includes(action),
    '用法 patch.mjs pack|verify [--dry-run] [--patch patchN]',
  )
  const dry = options.includes('--dry-run')
  let requestedPatch
  for (let index = 0; index < options.length; index++) {
    if (options[index] === '--dry-run') continue
    if (options[index] === '--patch') {
      requestedPatch = options[++index]
      continue
    }
    throw Error('未知参数 ' + options[index])
  }
  if (requestedPatch) assertPatch(requestedPatch)
  const baseVersion = readProject().pkg.version

  if (action === 'pack') {
    const patch = requestedPatch ?? nextPatch(baseVersion, root)
    const version = patchVersion(baseVersion, patch)
    const output = patchArtifactPath(baseVersion, patch, root)
    const manifest = patchManifestPath(baseVersion, patch, root)
    const checksums = patchChecksumsPath(baseVersion, patch, root)
    if (dry) {
      console.log(
        JSON.stringify(
          {
            action: 'patch-pack',
            baseVersion,
            patch,
            version,
            output,
            manifest,
            checksums,
            npmPublish: false,
          },
          null,
          2,
        ),
      )
      return
    }

    let claimedPatch = patch
    let dir
    if (requestedPatch) {
      dir = claimPatchDirectory(baseVersion, requestedPatch, root)
    } else {
      for (;;) {
        try {
          dir = claimPatchDirectory(baseVersion, claimedPatch, root)
          break
        } catch (error) {
          if (error.code !== 'EEXIST') throw error
          claimedPatch = 'patch' + (Number(claimedPatch.slice(5)) + 1)
        }
      }
    }
    try {
      const built = await buildArchive(baseVersion, claimedPatch)
      const result = writePatch(
        baseVersion,
        claimedPatch,
        dir,
        built.bytes,
        root,
      )
      console.log(
        result.artifactFile,
        'SHA-512',
        result.manifest.artifacts.expert.sha512,
      )
    } catch (error) {
      rmSync(dir, { recursive: true, force: true })
      throw error
    }
    return
  }

  const patches = requestedPatch
    ? [requestedPatch]
    : patchNumbers(baseVersion, root).map((number) => 'patch' + number)
  assert(patches.length, '当前版本没有补丁包')
  for (const patch of patches) {
    const row = verifyOne(baseVersion, patch, root)
    console.log(
      `${row.patch}: ${row.file} sha512-${Buffer.from(row.sha512, 'hex').toString('base64')}`,
    )
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await runPatch()
