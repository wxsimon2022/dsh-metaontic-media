import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from 'vitest'
import {
  assertPatch,
  claimPatchDirectory,
  nextPatch,
  patchArtifactPath,
  patchNumbers,
  patchVersion,
} from '../scripts/release/patches.mjs'

test('补丁目录从 patch1 开始递增，并忽略非法目录', () => {
  const root = mkdtempSync(join(tmpdir(), 'media-patch-'))
  try {
    mkdirSync(join(root, '1.0.9', 'patch1'), { recursive: true })
    mkdirSync(join(root, '1.0.9', 'patch3'), { recursive: true })
    mkdirSync(join(root, '1.0.9', 'patch0'), { recursive: true })
    mkdirSync(join(root, '1.0.9', 'patch01'), { recursive: true })
    expect(patchNumbers('1.0.9', root)).toEqual([1, 3])
    expect(nextPatch('1.0.9', root)).toBe('patch4')
    expect(patchVersion('1.0.9', 'patch4')).toBe('1.0.9-patch4')
    expect(patchArtifactPath('1.0.9', 'patch4', root)).toBe(
      join(
        root,
        '1.0.9',
        'patch4',
        'workbuddy',
        'expert',
        'copywriter',
        'metaontic-creator-1.0.9-patch4.zip',
      ),
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('补丁目录独占创建，已存在时拒绝覆盖', () => {
  const root = mkdtempSync(join(tmpdir(), 'media-patch-claim-'))
  try {
    const dir = claimPatchDirectory('1.0.9', 'patch1', root)
    expect(dir).toBe(join(root, '1.0.9', 'patch1'))
    expect(() => claimPatchDirectory('1.0.9', 'patch1', root)).toThrow()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test.each(['patch0', 'patch01', 'patch', '1.0.9'])(
  '拒绝非法补丁号 %s',
  (patch) => {
    expect(() => assertPatch(patch)).toThrow()
  },
)
