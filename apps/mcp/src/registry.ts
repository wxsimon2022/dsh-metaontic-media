let cached: { version: string; until: number } | undefined
export async function latestVersion() {
  if (cached && cached.until > Date.now()) return cached.version
  const response = await fetch(
    'https://registry.npmjs.org/metaontic-media-mcp/latest',
    {
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(3000),
    },
  )
  if (!response.ok) throw Error('Registry 不可用')
  const { name, version } = (await response.json()) as {
    name: string
    version: string
  }
  if (
    name !== 'metaontic-media-mcp' ||
    typeof version !== 'string' ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)
  )
    throw Error('无效正式版本')
  cached = { version, until: Date.now() + 60000 }
  return version
}
