import { test, expect } from 'vitest'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  symlinkSync,
  existsSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { readProducts } from '../scripts/build/products.mjs'
import { parseTargets } from '../scripts/release/targets.mjs'

test('默认产品 ID 支持显式选择且拒绝别名重复、未知 ID', () => {
  expect(parseTargets('expert:copywriter,connector:metaontic-ai')).toEqual([
    'connector',
    'expert',
  ])
  expect(() => parseTargets('expert,expert:copywriter')).toThrow()
  expect(() => parseTargets('expert:../invalid')).toThrow()
})

test('新增 Expert 和 Connector 独立构建、归档和验收；新增产品不覆盖默认产品', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'product-registry-'))
  const path = (file) => join(cwd, file)
  const put = (file, content) => {
    mkdirSync(dirname(path(file)), { recursive: true })
    writeFileSync(path(file), content)
  }
  const read = (file) => JSON.parse(readFileSync(path(file), 'utf8'))
  const json = (file, value) => put(file, JSON.stringify(value) + '\n')
  const run = (...args) =>
    execFileSync(process.execPath, args, { cwd, encoding: 'utf8' })
  try {
    for (const dir of [
      'scripts',
      'apps/workbuddy/connectors',
      'apps/workbuddy/experts',
      'packages/prompts/src',
      'packages/prompts/copywriter',
      'packages/prompts/image',
      'packages/prompts/video',
      'packages/prompts/teaching',
      'packages/prompts/english',
      'apps/dsh/src/agents',
    ])
      cpSync(dir, path(dir), { recursive: true })
    for (const file of [
      'packages/prompts/experts.json',
      'packages/prompts/src/common.md',
      'docs/mcp/tool-contract.json',
      'package.json',
      'apps/workbuddy/package.json',
      'apps/workbuddy/mobile.md',
      'apps/dsh/package.json',
      'apps/mcp/package.json',
    ])
      put(file, readFileSync(file))
    symlinkSync(resolve('node_modules'), path('node_modules'), 'dir')
    const connectorId = 'fixture-connector'
    const expertId = 'fixture-expert'
    const packageId = 'fixture-creator'
    const connectorsFile = 'apps/workbuddy/connectors/registry.json'
    const expertsFile = 'packages/prompts/experts.json'
    const connectors = read(connectorsFile)
    const education = 'metaontic-education'
    expect(readProducts(cwd).connectors.get(education)).toEqual({
      id: education,
      transport: 'stdio',
      npmPackage: 'metaontic-education-mcp',
    })
    expect(readProducts(cwd).mediaConnectors.has(education)).toBe(false)
    json(
      connectorsFile,
      connectors.filter(({ id }) => id !== education),
    )
    expect(() => readProducts(cwd)).toThrow('缺少教育连接器登记')
    json(connectorsFile, connectors)
    const experts = read(expertsFile)
    const teachers = experts.filter((e) => e.capabilities.includes('teaching'))
    expect(teachers.map((e) => e.id)).toEqual([
      'lesson-planner',
      'metaontic-english',
    ])
    for (const teaching of teachers) {
      for (const [changes, reason] of [
        [{ connectors: [] }, '必须绑定教育连接器'],
        [{ connectors: ['metaontic-ai'] }, '必须绑定教育连接器'],
        [{ workbuddyMcpVersion: '1.0.19' }, '不得内置 MCP'],
        [{ requiredTools: ['image_generate'] }, '不依赖媒体工具'],
        [{ capabilities: ['teaching', 'image'] }, '未知 capabilities'],
      ]) {
        json(
          expertsFile,
          experts.map((e) => (e === teaching ? { ...e, ...changes } : e)),
        )
        expect(() => readProducts(cwd)).toThrow(reason)
      }
    }
    for (const media of experts.filter((e) => !teachers.includes(e))) {
      json(
        expertsFile,
        experts.map((e) => (e === media ? { ...e, connectors: [] } : e)),
      )
      expect(() => readProducts(cwd)).toThrow('无效声明 connectors')
      json(
        expertsFile,
        experts.map((e) =>
          e === media
            ? {
                ...e,
                capabilities: ['teaching'],
                connectors: [],
                requiredTools: [],
                workbuddyMcpVersion: undefined,
                toolGroups: { 'text-only': [] },
              }
            : e,
        ),
      )
      expect(() => readProducts(cwd)).toThrow('保留')
    }
    json(expertsFile, experts)
    cpSync(
      path('apps/workbuddy/connectors/metaontic-ai'),
      path('apps/workbuddy/connectors/' + connectorId),
      { recursive: true },
    )
    const metaFile =
      'apps/workbuddy/connectors/' + connectorId + '/connector-meta.json'
    json(metaFile, { ...read(metaFile), source: connectorId })
    const configFile = 'apps/workbuddy/connectors/' + connectorId + '/mcp.json'
    json(configFile, {
      mcpServers: {
        [connectorId]: read(configFile).mcpServers['metaontic-ai'],
      },
    })
    json(connectorsFile, [...connectors, { ...connectors[0], id: connectorId }])
    const source = 'apps/workbuddy/experts/' + expertId
    cpSync(path('apps/workbuddy/experts/copywriter'), path(source), {
      recursive: true,
    })
    const pluginFile = source + '/.codebuddy-plugin/plugin.json'
    const plugin = read(pluginFile)
    const skill = experts[0].skills[1]
    json(pluginFile, {
      ...plugin,
      name: packageId,
      plugin: packageId,
      agentName: expertId,
      agents: ['./agents/' + expertId + '.md'],
      skills: ['./skills/' + skill.name],
      dependencies: { connectors: [connectorId] },
    })
    const agent = readFileSync(path(source + '/agents/copywriter.md'), 'utf8')
      .replace('name: copywriter', 'name: ' + expertId)
      .replace('  - article-writing\n', '')
      .replace('  - article-illustration\n', '')
      .replace('  - video-creation\n', '')
    put(source + '/agents/' + expertId + '.md', agent)
    const fixture = {
      ...experts[0],
      id: expertId,
      packageId,
      capabilities: ['image'],
      requiredTools: experts[1].requiredTools,
      toolGroups: experts[1].toolGroups,
      connectors: [connectorId],
      skills: [skill],
    }
    json(expertsFile, [...experts, fixture])
    expect(readProducts(cwd).experts.size).toBe(experts.length + 1)
    json(expertsFile, [
      ...experts,
      { ...fixture, requiredTools: ['nonexistent_tool'] },
    ])
    expect(() => readProducts(cwd)).toThrow('未知 requiredTools')
    json(expertsFile, [...experts, { ...fixture, toolGroups: undefined }])
    expect(() => readProducts(cwd)).toThrow('缺少 toolGroups')
    json(expertsFile, [
      ...experts,
      {
        ...fixture,
        toolGroups: { ...fixture.toolGroups, 'text-only': ['image_generate'] },
      },
    ])
    expect(() => readProducts(cwd)).toThrow('纯文字工具组必须为空')
    json(expertsFile, [
      ...experts,
      {
        ...fixture,
        toolGroups: { ...fixture.toolGroups, invalid: ['nonexistent_tool'] },
      },
    ])
    expect(() => readProducts(cwd)).toThrow('未知 toolGroups 工具')
    json(expertsFile, [
      ...experts,
      {
        ...fixture,
        toolGroups: {
          ...fixture.toolGroups,
          'model-list': ['media_preferences_get'],
        },
      },
    ])
    expect(() => readProducts(cwd)).toThrow(
      'toolGroups 与 requiredTools 不一致',
    )
    json(expertsFile, [
      ...experts,
      {
        ...fixture,
        toolGroups: {
          ...fixture.toolGroups,
          'model-list': ['media_model_list', 'media_model_list'],
        },
      },
    ])
    expect(() => readProducts(cwd)).toThrow('无效工具组')
    json(expertsFile, [
      ...experts,
      {
        ...fixture,
        toolGroups: {
          ...fixture.toolGroups,
          'article-layout': ['article_compose'],
        },
      },
    ])
    expect(() => readProducts(cwd)).toThrow('工具组超出文章能力')
    json(expertsFile, [...experts, fixture, fixture])
    expect(() => readProducts(cwd)).toThrow('重复标识')
    json(expertsFile, [...experts, { ...fixture, connectors: ['missing'] }])
    expect(() => readProducts(cwd)).toThrow('未知 connectors')
    json(expertsFile, [...experts, fixture])
    expect(
      run(
        '--input-type=module',
        '-e',
        "import { parseTargets } from './scripts/release/targets.mjs'; console.log(parseTargets('all').join(','))",
      ),
    ).toContain(
      'connector:fixture-connector,expert,expert:image-designer,expert:lesson-planner,expert:metaontic-english,expert:fixture-expert',
    )
    // 在隔离副本构建新注册表的公共提示词及 DSH 通用预设，不读旧 dist。
    run(
      '--input-type=module',
      '-e',
      `import { build } from 'esbuild'; await build({entryPoints:['packages/prompts/src/index.ts'],outfile:'packages/prompts/dist/index.js',bundle:true,format:'esm',platform:'node',loader:{'.md':'text'}}); await build({entryPoints:['apps/dsh/src/agents/preset.ts'],outfile:'preset.mjs',bundle:true,format:'esm',platform:'node',alias:{'@metaontic/media-prompts': './packages/prompts/dist/index.js'}})`,
    )
    const dsh = JSON.parse(
      run(
        '--input-type=module',
        '-e',
        `import {manifest} from './scripts/build/manifest.mjs'; import {createExpertApply} from './preset.mjs'; const rows=[]; let removed=0; const ctx={agentPresets:{async register(preset){rows.push(preset.id); return async()=>{removed++}}},effect(setup){setup()()}}; for (const id of ['copywriter','fixture-expert']) await createExpertApply(id)(ctx); console.log(JSON.stringify({exports:manifest('dsh').exports,files:manifest('dsh').files,rows,removed}))`,
      ),
    )
    expect(dsh.rows).toEqual(['copywriter', expertId])
    expect(dsh.removed).toBe(2)
    expect(dsh.exports['./' + expertId]).toBe('./' + expertId + '.js')
    expect(dsh.files).toContain(expertId + '.js')
    for (const id of ['copywriter', expertId]) {
      run('scripts/build/expert.mjs', '--id=' + id)
      run('scripts/release/expert.mjs', 'pack', '--id=' + id)
      run('scripts/release/expert.mjs', 'verify', '--id=' + id)
    }
    // 即使 dist 仍保留旧编译结果，验收也必须拒绝与新源码不符的归档。
    const rules = 'packages/prompts/image/parameters.md'
    const previous = readFileSync(path(rules), 'utf8')
    put(rules, previous + '\n新增规格核对要求\n')
    expect(() =>
      execFileSync(
        process.execPath,
        ['scripts/release/expert.mjs', 'verify', '--id=' + expertId],
        { cwd, stdio: 'pipe' },
      ),
    ).toThrow(/文件与源码不一致/)
    put(rules, previous)
    run('scripts/release/expert.mjs', 'verify', '--id=' + expertId)
    for (const id of ['metaontic-ai', connectorId]) {
      run('scripts/build/connector.mjs', '--id=' + id)
      run('scripts/release/artifact.mjs', 'pack', 'workbuddy', '--id=' + id)
      run('scripts/release/artifact.mjs', 'verify', 'workbuddy', '--id=' + id)
    }
    const version = read('package.json').version
    expect(
      existsSync(
        path(
          'releases/' +
            version +
            '/workbuddy/expert/copywriter/metaontic-creator-' +
            version +
            '.zip',
        ),
      ),
    ).toBe(true)
    expect(
      existsSync(
        path(
          'releases/' +
            version +
            '/workbuddy/expert/' +
            expertId +
            '/' +
            packageId +
            '-' +
            version +
            '.zip',
        ),
      ),
    ).toBe(true)
    expect(
      existsSync(
        path(
          'dist/workbuddy/connector-candidate/' +
            connectorId +
            '/' +
            connectorId +
            '-connector-' +
            version +
            '-candidate.zip',
        ),
      ),
    ).toBe(true)
    expect(
      read(
        'dist/workbuddy/experts/' + expertId + '/.codebuddy-plugin/plugin.json',
      ).skills,
    ).toHaveLength(1)
    expect(
      read('dist/workbuddy/experts/copywriter/.codebuddy-plugin/plugin.json')
        .skills,
    ).toHaveLength(4)
    run(
      'scripts/release/manifest.mjs',
      '--verified',
      '--targets=expert:' + expertId + ',connector:' + connectorId,
    )
    const release = read('releases/' + version + '/release-manifest.json')
    expect(Object.keys(release.artifacts)).toEqual([
      'connector:' + connectorId,
      'expert:' + expertId,
    ])
    expect(release.artifacts['expert:' + expertId].verifyStatus).toBe('passed')
    expect(release.artifacts['connector:' + connectorId].buildStatus).toBe(
      'pending',
    )
    expect(
      JSON.parse(
        run(
          'scripts/release/repack-connector.mjs',
          '--id',
          connectorId,
          '--version',
          '2.0.1',
          '--dry-run',
        ),
      ).output,
    ).toContain('/connector/' + connectorId + '/')
    run(
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict'
      import {finish} from './scripts/release/finish.mjs'
      const targets = ['expert','expert:fixture-expert']
      await assert.rejects(finish(targets, async ([key]) => {
        if (key === targets[1]) throw Error('second verification failed')
      }), /second verification failed/)
    `,
    )
    for (const id of ['copywriter', expertId])
      expect(existsSync(path('dist/workbuddy/experts/' + id))).toBe(true)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}, 30000)
