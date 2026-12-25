import { names, registry } from './check.mjs'
import { assertReleaseVersion } from '../build/connector-config.mjs'

// 只读查询官方 registry；dist-tag、版本是否存在与归档摘要分别记录。
export async function registryStatus(
  key,
  version,
  localIntegrity,
  request = fetch,
) {
  const name = names[key]
  assertReleaseVersion(version)
  if (!name || !Object.hasOwn(names, key)) throw Error('未知 npm 发布目标')
  const result = {
    name,
    version,
    latest: null,
    next: null,
    versionStatus: 'unknown',
    integrityStatus: 'unknown',
  }
  try {
    const response = await request(registry + name, {
      headers: { Accept: 'application/vnd.npm.install-v1+json' },
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    if (response.status === 404)
      return { ...result, versionStatus: 'not-published' }
    if (!response.ok) return result
    const metadata = await response.json()
    if (metadata.name !== name || !metadata.versions || !metadata['dist-tags'])
      return result
    const tags = metadata['dist-tags']
    for (const tag of ['latest', 'next']) {
      if (tags[tag] !== undefined) result[tag] = assertReleaseVersion(tags[tag])
    }
    const item = metadata.versions[version]
    if (!item) return { ...result, versionStatus: 'not-published' }
    if (
      item.version !== version ||
      !/^sha512-[A-Za-z0-9+/]{86}==$/.test(item.dist?.integrity ?? '')
    )
      return result
    return {
      ...result,
      versionStatus:
        result.latest === version
          ? 'latest'
          : result.next === version
            ? 'next'
            : 'published',
      integrityStatus: localIntegrity
        ? localIntegrity === item.dist.integrity
          ? 'matches-manifest'
          : 'mismatch'
        : 'no-local-manifest',
    }
  } catch {
    // 网络失败不等于版本未发布，绝不引导重复 publish。
    return { ...result, latest: null, next: null }
  }
}

export function registryStatusAdvice(rows) {
  if (rows.some((row) => row.integrityStatus === 'mismatch'))
    return '当前版本的 npm 摘要与本地清单不同；禁止覆盖或重复发布，先找回原验收归档并核对 Git commit。'
  if (rows.some((row) => row.versionStatus === 'unknown'))
    return 'npm 状态未确认，请恢复网络后重新检查；不要重复发布。'
  if (rows.some((row) => row.versionStatus !== 'latest'))
    return 'npm 正式渠道未全部指向当前项目版本（独立发版可能正常）；先核对目标和发布日志，再用 pnpm release:resume --dry-run 预览续发。'
  return 'npm latest 指向当前项目版本；仍需核验正式归档、实际字节及宿主审核状态。'
}
