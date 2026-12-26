import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  mkdirSync,
  copyFileSync,
  constants,
} from 'node:fs'
import {
  assertReleaseVersion,
  assertTokenPresentation,
  officialNpmRegistry,
} from '../build/connector-config.mjs'
import {
  resolvePublishedMcp,
  downloadPublishedMcp,
} from './connector-registry.mjs'
import { educationName, probeNpx, verifyEducation } from './education.mjs'
import { projectVersion, educationPath } from './paths.mjs'
import { scan } from './archive.mjs'
import { locked } from './journal.mjs'

import { educationConnectorId as id } from '../build/products.mjs'
import {
  connectorDirectory,
  connectorFile,
  candidatePath,
} from './workbuddy-layout.mjs'
export function connectorFiles(version, mcpVersion) {
  const dir = join('apps/workbuddy/connectors', id)
  const meta = JSON.parse(
    readFileSync(join(dir, 'connector-meta.json'), 'utf8'),
  )
  assert.equal(meta.source, id)
  assert.equal(meta.auth_mode, 'token')
  const token = readFileSync(join(dir, 'token-schema.json'))
  assertTokenPresentation(JSON.parse(token))
  meta.version = assertReleaseVersion(version)
  const server = {
    type: 'stdio',
    command: 'npx',
    args: ['-y', educationName + '@' + assertReleaseVersion(mcpVersion)],
    env: {
      METAONTIC_EDUCATION_AUTH: 'token',
      METAONTIC_API_KEY: '${METAONTIC_API_KEY}',
    },
    timeout: 60000,
    runtime: { type: 'node', version: '22' },
    npmRegistry: officialNpmRegistry,
  }
  return {
    'connector-meta.json': Buffer.from(JSON.stringify(meta, null, 2)),
    'mcp.json': Buffer.from(
      JSON.stringify({ mcpServers: { [id]: server } }, null, 2),
    ),
    'token-schema.json': token,
    'icon.svg': readFileSync(join(dir, 'icon.svg')),
  }
}
export function verifyZip(file, files) {
  assert.deepEqual(
    execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' })
      .trim()
      .split('\n')
      .sort(),
    Object.keys(files).sort(),
  )
  for (const [key, value] of Object.entries(files))
    assert(
      execFileSync('unzip', ['-p', file, key]).equals(value),
      key + ' 不匹配',
    )
  scan(file)
}
async function build(args) {
  const candidate = args.length === 1 && args[0] === '--candidate'
  assert(
    candidate || (args.length === 2 && args[0] === '--version'),
    '正式包请指定 --version X.Y.Z',
  )
  const version = candidate ? projectVersion : assertReleaseVersion(args[1])
  const temp = mkdtempSync(join(tmpdir(), 'education-zip-'))
  try {
    let mcpVersion = projectVersion
    if (candidate) await verifyEducation(educationPath, mcpVersion)
    else {
      const record = await resolvePublishedMcp(undefined, fetch, educationName)
      mcpVersion = record.version
      const file = join(temp, 'published.tgz')
      writeFileSync(file, await downloadPublishedMcp(record))
      await verifyEducation(file, mcpVersion, false)
      await probeNpx(mcpVersion)
    }
    const files = connectorFiles(version, mcpVersion)
    for (const [name, bytes] of Object.entries(files))
      writeFileSync(join(temp, name), bytes)
    const zip = join(temp, 'connector.zip')
    execFileSync('zip', ['-X', '-q', zip, ...Object.keys(files)], { cwd: temp })
    verifyZip(zip, files)
    const out = candidate
      ? candidatePath(process.cwd(), version, id)
      : join(
          connectorDirectory(resolve('releases'), version, id),
          connectorFile(id, version),
        )
    if (!candidate)
      assert(
        !existsSync(
          resolve(
            'releases/workbuddy/connector',
            id,
            version,
            id + '-' + version + '.zip',
          ),
        ),
        '旧版教育连接器已存在，请递增版本',
      )
    mkdirSync(dirname(out), { recursive: true })
    copyFileSync(zip, out, candidate ? 0 : constants.COPYFILE_EXCL)
    verifyZip(out, files)
    console.log(
      candidate ? '仅供本地验收' : '正式连接器',
      out,
      'MCP',
      mcpVersion,
    )
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await locked(false, () =>
    build(process.argv.slice(2).filter((a) => a !== '--')),
  )
