import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { nextVersion } from '../version/version-utils.mjs'

export function planPrepare({ currentVersion, pending, resume = false }) {
  if (pending && !resume)
    return { action: 'blocked', targetVersion: pending.targetVersion }
  if (!pending)
    return { action: 'bump-once', targetVersion: nextVersion(currentVersion) }
  if (pending.stage === 'prepared' && currentVersion === pending.targetVersion)
    return { action: 'already-prepared', targetVersion: pending.targetVersion }
  if (
    pending.stage === 'version-pending' &&
    currentVersion === pending.fromVersion
  )
    return {
      action: 'apply-pending-bump',
      targetVersion: pending.targetVersion,
    }
  if (currentVersion === pending.targetVersion)
    return {
      action: 'resume-without-bump',
      targetVersion: pending.targetVersion,
    }
  return { action: 'invalid-state', targetVersion: pending.targetVersion }
}

export function resolvePublishedArtifact({ expectedIntegrity, remote }) {
  if (!remote) return 'publish'
  assert.equal(
    remote.dist?.integrity,
    expectedIntegrity,
    '远程同版本 integrity 与已验收归档不同',
  )
  return 'already-published'
}

export function assertArtifactIntegrity(record, bytes) {
  const digest = createHash('sha512').update(bytes).digest()
  assert.equal(
    digest.toString('hex'),
    record.sha512,
    '安装包 SHA-512 与发布清单不一致',
  )
  assert.equal('sha512-' + digest.toString('base64'), record.integrity)
  return digest
}

export function mirrorMetadataReady({
  document,
  version,
  integrity,
  latestRequired,
}) {
  const entry = document?.versions?.[version]
  return Boolean(
    entry &&
    document.time?.[version] &&
    entry.dist?.integrity === integrity &&
    (!latestRequired || document['dist-tags']?.latest === version),
  )
}
