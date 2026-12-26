import assert from 'node:assert/strict'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
} from 'node:fs'
import { expertRelativePath } from './workbuddy-layout.mjs'
import { defaultExpertId } from '../build/products.mjs'
import { dirname, join } from 'node:path'
import { assertReleaseVersion } from '../build/connector-config.mjs'

export const PATCH_PATTERN = /^patch[1-9]\d*$/

export function assertPatch(patch) {
  assert.match(patch, PATCH_PATTERN, '补丁号必须为 patch1 起递增的 patchN')
  return patch
}

export function patchVersion(baseVersion, patch) {
  assertReleaseVersion(baseVersion)
  assertPatch(patch)
  return baseVersion + '-' + patch
}

export function patchNumbers(baseVersion, root = 'releases') {
  assertReleaseVersion(baseVersion)
  const base = join(root, baseVersion)
  if (!existsSync(base)) return []
  return readdirSync(base)
    .filter((name) => {
      const path = join(base, name)
      return PATCH_PATTERN.test(name) && lstatSync(path).isDirectory()
    })
    .map((name) => Number(name.slice(5)))
    .sort((a, b) => a - b)
}

export function nextPatch(baseVersion, root = 'releases') {
  const numbers = patchNumbers(baseVersion, root)
  return 'patch' + (numbers.length ? numbers.at(-1) + 1 : 1)
}

export function patchDirectory(baseVersion, patch, root = 'releases') {
  assertReleaseVersion(baseVersion)
  assertPatch(patch)
  return join(root, baseVersion, patch)
}

export function patchArtifactName(baseVersion, patch) {
  return `metaontic-creator-${patchVersion(baseVersion, patch)}.zip`
}

export function patchRelativePath(baseVersion, patch) {
  return expertRelativePath(
    defaultExpertId,
    baseVersion,
    '-' + assertPatch(patch),
  )
}
export function patchArtifactPath(baseVersion, patch, root = 'releases') {
  return join(
    patchDirectory(baseVersion, patch, root),
    patchRelativePath(baseVersion, patch),
  )
}

export function patchManifestPath(baseVersion, patch, root = 'releases') {
  return join(patchDirectory(baseVersion, patch, root), 'patch-manifest.json')
}

export function patchChecksumsPath(baseVersion, patch, root = 'releases') {
  return join(patchDirectory(baseVersion, patch, root), 'checksums.sha256')
}

export function claimPatchDirectory(baseVersion, patch, root = 'releases') {
  assertReleaseVersion(baseVersion)
  assertPatch(patch)
  mkdirSync(join(root, baseVersion), { recursive: true })
  const dir = patchDirectory(baseVersion, patch, root)
  mkdirSync(dir)
  mkdirSync(dirname(patchArtifactPath(baseVersion, patch, root)), {
    recursive: true,
  })
  return dir
}

export function readPatchManifest(baseVersion, patch, root = 'releases') {
  const file = patchManifestPath(baseVersion, patch, root)
  assert(existsSync(file), '缺少补丁清单 ' + file)
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(manifest.baseVersion, baseVersion)
  assert.equal(manifest.patch, patch)
  assert.equal(manifest.version, patchVersion(baseVersion, patch))
  return manifest
}
