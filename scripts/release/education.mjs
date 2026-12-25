import { checkNpmPage } from './npm-page.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { educationPath, projectVersion, writeOnce } from './paths.mjs'
import {
  assertReleaseVersion,
  officialNpmRegistry,
} from '../build/connector-config.mjs'
import { scan } from './archive.mjs'

const require = createRequire(
  new URL('../../apps/mcp/package.json', import.meta.url),
)
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')
export const educationName = 'metaontic-education-mcp'
const expected =
  'environment_check login_status login_open login_wait login_clear lesson_select platform_open course_search course_detail lesson_list lesson_view lesson_analyze lesson_status lesson_resume lesson_export document_export slides_export kit_export slide_update platform_close'
    .split(' ')
    .map((x) => 'education_' + x)
    .sort()

async function probe(cwd, command, args, version, connector = false) {
  const client = new Client({ name: 'education-check', version: '1.0.0' })
  const transport = new StdioClientTransport({
    command,
    args,
    cwd,
    env: {
      HOME: cwd,
      USERPROFILE: cwd,
      METAONTIC_EDUCATION_AUTH: connector ? 'token' : '',
      METAONTIC_API_KEY: '',
      npm_config_registry: officialNpmRegistry,
      npm_config_ignore_scripts: 'true',
      npm_config_cache: join(cwd, 'cache'),
    },
  })
  try {
    await client.connect(transport, { timeout: 60000 })
    assert.equal(client.getServerVersion().name, educationName)
    assert.equal(client.getServerVersion().version, version)
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map((tool) => tool.name).sort(), expected)
    if (connector) {
      const blocked = await client.callTool({
        name: 'education_environment_check',
        arguments: {},
      })
      assert.equal(blocked.isError, true)
      assert.equal(JSON.parse(blocked.content[0].text).code, 'KEY_REQUIRED')
      return
    }
    const status = await client.callTool({
      name: 'education_login_status',
      arguments: {},
    })
    assert.equal(JSON.parse(status.content[0].text).state, 'closed')
    const denied = await client.callTool({
      name: 'education_login_clear',
      arguments: {},
    })
    assert.equal(JSON.parse(denied.content[0].text).code, 'INVALID_INPUT')
    const slides = await client.callTool({
      name: 'education_slides_export',
      arguments: {
        title: '备课验收',
        grade: '三年级',
        subject: '英语',
        goal: '能问好',
        slides: [
          {
            heading: '热身',
            screen: 'Hello!',
            notes: '教师示范',
            activity: '同桌问好',
            minutes: 3,
          },
        ],
      },
    })
    assert(!slides.isError, slides.content[0].text)
    const output = JSON.parse(slides.content[0].text)
    assert.equal(output.pages, 1)
    assert.equal(
      readFileSync(output.files['授课课件.pptx']).readUInt32BE(),
      0x504b0304,
    )
    const result = await client.callTool({
      name: 'education_lesson_analyze',
      arguments: {},
    })
    assert.equal(result.isError, true)
    assert.equal(JSON.parse(result.content[0].text).code, 'INVALID_INPUT')
  } finally {
    await client.close()
  }
}

export async function probeNpx(version) {
  const temp = mkdtempSync(join(tmpdir(), 'education-npx-'))
  try {
    await probe(
      temp,
      'npx',
      ['-y', educationName + '@' + assertReleaseVersion(version)],
      version,
    )
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

export async function verifyEducation(file, version, local = true) {
  const temp = mkdtempSync(join(tmpdir(), 'education-check-'))
  try {
    scan(file)
    const files = ['README.md', 'index.js', 'package.json']
    assert.deepEqual(
      execFileSync('tar', ['-tzf', file], { encoding: 'utf8' })
        .trim()
        .split('\n')
        .sort(),
      files.map((x) => 'package/' + x),
    )
    for (const name of files) {
      const bytes = execFileSync('tar', ['-xOzf', file, 'package/' + name], {
        maxBuffer: 10000000,
      })
      if (local)
        assert(
          bytes.equals(readFileSync(join('dist/education', name))),
          name + ' 与当前构建不符',
        )
      writeFileSync(join(temp, name), bytes)
    }
    const pkg = JSON.parse(readFileSync(join(temp, 'package.json'), 'utf8'))
    assert.equal(pkg.name, educationName)
    if (local) checkNpmPage(pkg, readFileSync(join(temp, 'README.md'), 'utf8'))
    assert.equal(pkg.version, version)
    assert.deepEqual(pkg.bin, { [educationName]: './index.js' })
    assert(!pkg.scripts)
    assert.deepEqual(pkg.dependencies, {
      'playwright-core': require('playwright-core/package.json').version,
    })
    mkdirSync(join(temp, 'node_modules'))
    symlinkSync(
      resolve('apps/mcp/node_modules/playwright-core'),
      join(temp, 'node_modules/playwright-core'),
      'junction',
    )
    await probe(temp, process.execPath, ['index.js'], version)
    await probe(temp, process.execPath, ['index.js'], version, true)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const action = process.argv[2]
  assert(['pack', 'verify'].includes(action))
  const file = join(
    'dist/education',
    educationName + '-' + projectVersion + '.tgz',
  )
  if (action === 'pack') {
    execFileSync('npm', [
      'pack',
      './dist/education',
      '--ignore-scripts',
      '--pack-destination',
      'dist/education',
    ])
    await verifyEducation(file, projectVersion)
    writeOnce(file, educationPath)
  } else {
    await verifyEducation(educationPath, projectVersion)
    assert(readFileSync(educationPath).equals(readFileSync(file)))
  }
  console.log(action, educationPath)
}
