import { hostname } from 'node:os'
import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  symlinkSync,
  mkdtempSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { nextVersion } from '../scripts/version/version-utils.mjs'
import { draft } from '../scripts/release/git.mjs'
import { executeSteps, newState } from '../scripts/release/journal.mjs'
import { resolvePublishedArtifact } from '../scripts/release/release-state.mjs'

test.each([
  ['1.0.98', 'patch', '1.0.99'],
  ['1.9.98', 'minor', '2.0.0'],
  ['1.2.3', 'major', '2.0.0'],
  ['1.2.3', '3.1.4', '3.1.4'],
])('版本选择 %s %s', (v, b, r) => expect(nextVersion(v, b)).toBe(r))
test.each(['1.0.1', '1.0.0', '1.10.1', '1.0.100', 'latest'])(
  '拒绝回退、重复和非法目标 %s',
  (b) => expect(() => nextVersion('1.0.1', b)).toThrow(),
)
test('仅使用 Git 摘要生成六类草稿', () => {
  const log = draft(
    'feat: new\nfix: repair\nremove: gone\nfeat!: incompatible',
    '1.0.1',
  )
  expect(log.match(/^### /gm)).toHaveLength(6)
  expect(log).toMatch(/Breaking Changes 不兼容变更\s+- feat!:/)
  expect(log).toContain('fix: repair')
})
test('恢复跳过成功步骤，拒绝远端摘要冲突', async () => {
  const state = newState('1.0.2', '1.0.1', 'abc', 'version')
  state.steps.check = 'success'
  state.steps.version = 'running'
  await executeSteps(state, { version: () => 'skipped' }, () => {})
  expect(state.steps.version).toBe('skipped')
  expect(() =>
    resolvePublishedArtifact({
      expectedIntegrity: 'abc',
      remote: { dist: { integrity: 'xyz' } },
    }),
  ).toThrow(/integrity/)
})
test.each(['full', 'mcp', 'dsh', 'npm', 'expert', 'education'])(
  '隔离仓库模拟准备、MCP 成功后 DSH 中断、远程冲突、续发与标签 %s',
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'media-release-flow-'))
    const path = (file) => join(cwd, file)
    const put = (name, content) =>
      writeFileSync(path(name), content, { mode: 0o755 })
    const read = (name) => readFileSync(path(name), 'utf8')
    const env = {
      HOME: cwd,
      PATH: path('bin') + ':' + process.env.PATH,
      GIT_CONFIG_NOSYSTEM: '1',
      NODE_OPTIONS: '--import=' + path('mock.mjs'),
    }
    const call = (cmd, ...args) =>
      execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: 'pipe' })
    const cli = (...args) =>
      call(process.execPath, 'scripts/release/release.mjs', ...args)
    try {
      for (const dir of ['apps', 'packages', 'bin', 'node_modules/.pnpm'])
        mkdirSync(path(dir), { recursive: true })
      for (const lib of ['prettier', 'js-yaml'])
        symlinkSync(
          resolve('node_modules', lib),
          path('node_modules/' + lib),
          'dir',
        )
      cpSync('scripts', path('scripts'), { recursive: true })
      for (const file of [
        'packages/prompts/experts.json',
        'docs/mcp/tool-contract.json',
      ]) {
        mkdirSync(dirname(path(file)), { recursive: true })
        cpSync(file, path(file))
      }
      cpSync('apps/workbuddy/connectors', path('apps/workbuddy/connectors'), {
        recursive: true,
      })
      put('package.json', '{"version":"1.0.98","private":true}')
      put('CHANGELOG.md', '# 更新日志\n')
      for (const module of ['apps/workbuddy', 'packages/prompts'])
        put(module + '/package.json', '{"version":"1.0.98","private":true}')
      put(
        'pnpm-lock.yaml',
        'importers: { .: {}, apps/workbuddy: {}, packages/prompts: {} }',
      )
      put('node_modules/.pnpm/lock.yaml', read('pnpm-lock.yaml'))
      put('.gitignore', 'node_modules/\ndist/\nreleases/\n')
      put(
        'mock.mjs',
        `import fs from 'node:fs'
 import {createHash} from 'node:crypto'
 globalThis.fetch=async url=>{
 const [,name,version]=new URL(url).pathname.split('/')
 const file='releases/'+name+'.tgz'
 if(!fs.existsSync(file))return new Response(null,{status:404})
 const bytes=fs.readFileSync(file)
 if(version==='archive')return new Response(bytes)
 return Response.json({name,version,dist:{tarball:'https://registry.npmjs.org/'+name+'/archive',integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64')}})
 }`,
      )
      put(
        'bin/npm',
        `#!/bin/sh
set -eu
case "$1" in
 whoami) echo tester ;;
 owner) echo "tester <tester@example.org>" ;;
 view) cat "releases/$2.tags" ;;
 dist-tag)
   test "$2" = add && test "$4" = latest
   name=$(echo "$3" | cut -d@ -f1)
   v=$(echo "$3" | cut -d@ -f2)
   echo "{\\"latest\\":\\"$v\\",\\"next\\":\\"1.0.99\\"}" > "releases/$name.tags" ;;
 publish)
   case "$2" in
    dist/education/*) name=metaontic-education-mcp ;;
    dist/mcp/*) name=metaontic-media-mcp ;;
    dist/dsh/*) name=dsh-metaontic-media; if [ ! -f releases/resume ]; then exit 1; fi ;;
    *) exit 2 ;;
   esac
   test "$3" = --tag
   test "$4" = next
   if [ -f releases/fail-next ]; then exit 1; fi
   echo '{"next":"1.0.99","latest":"1.0.98"}' > "releases/$name.tags"
   cp "$2" "releases/$name.tgz"
   echo "$name" >> releases/calls ;;
 *) exit 3 ;;
esac`,
      )
      put(
        'bin/pnpm',
        `#!/bin/sh
set -eu
case "$1" in
 -v) echo 10.20.0 ;;
 verify:source) echo tests >> releases/calls ;;
 pack:workbuddy:connector:local)
 echo "$1" >> releases/calls
 node mock-build.mjs "$1" ;;
 pack:workbuddy:expert)
 echo "$1" >> releases/calls
 node mock-build.mjs "$1" ;;
 pack:education|pack:mcp|pack:dsh|pack:all|pack:targets)
 echo build >> releases/calls
 node mock-build.mjs "$1" "\${2:-}" ;;
 verify:workbuddy:connector|verify:workbuddy:expert|verify:education|verify:mcp|verify:dsh) echo "$1" >> releases/calls ;;
 verify:artifacts) node scripts/release/manifest.mjs --verified ;;
 verify:targets)
 echo "$1 $2" >> releases/calls
 if [ -f releases/fail-verify ]; then echo 'mock verification failed' >&2; exit 1; fi
 node scripts/release/manifest.mjs --verified "$2" ;;
 *) exit 4 ;;
esac`,
      )
      put(
        'mock-build.mjs',
        `import {artifactPaths,educationPath} from './scripts/release/paths.mjs'
 import {execFileSync} from 'node:child_process'
 import {mkdirSync} from 'node:fs'
 import {dirname} from 'node:path'
 for(const [key,file] of Object.entries(process.argv[2]==="pack:education"?{education:educationPath}:artifactPaths)){
 const action=process.argv[2]
 const selected=action==='pack:all'||action==='pack:'+key||
 (action==='pack:targets'&&process.argv[3].slice('--targets='.length).split(',').includes(key))||
 (key==='expert'&&action==='pack:workbuddy:expert')||
 (key==='connector'&&action==='pack:workbuddy:connector:local')
 if(!selected)continue
 mkdirSync(dirname(file),{recursive:true})
 if(file.endsWith('.zip'))execFileSync('zip',['-q',file,'package.json'])
 else execFileSync('tar',['-czf',file,'package.json'])
 }`,
      )
      mkdirSync(path('tests/integration'), { recursive: true })
      put(
        'tests/integration/mcp-npx.mjs',
        `import {appendFileSync} from 'node:fs'
 if(process.argv[3]!=='1.0.99')throw Error()
 appendFileSync('releases/calls','npx\\n')`,
      )
      if (target === 'education') {
        put(
          'scripts/release/education.mjs',
          `import {appendFileSync} from 'node:fs'
       export function probeNpx(version){
         if(version!=='1.0.99')throw Error('unexpected version')
         appendFileSync('releases/calls','education-probe\\n')
       }`,
        )
      }
      call('git', 'init', '-q', '-b', 'main')
      call('git', 'config', 'user.name', 'Test')
      call('git', 'config', 'user.email', 'test@example.org')
      call('git', 'add', '.')
      call('git', 'commit', '-qm', 'feat: fixture')
      const dir = 'releases/1.0.99/'
      expect(JSON.parse(cli('all', '--dry-run')).targetVersion).toBe('1.0.99')
      expect(existsSync(path(dir))).toBe(false)
      expect(
        cli('check', '--offline', '--preflight-only', '--targets=expert'),
      ).toContain('尚未完成源码测试和构建')
      expect(existsSync(path(dir))).toBe(false)
      if (target === 'education') {
        mkdirSync(path('releases'), { recursive: true })
        put('releases/metaontic-education-mcp.tags', '{"latest":"1.0.98"}')
        cli('prepare', '--targets=education')
        const manifest = JSON.parse(read(dir + 'manifest.json'))
        expect(Object.keys(manifest.artifacts)).toEqual(['education'])
        expect(() => cli('mcp')).toThrow()
        expect(() => cli('education')).toThrow(/核准/)
        env.EDUCATION_APPROVED_SHA512 = manifest.artifacts.education.sha512
        cli('resume')
        expect(JSON.parse(read(dir + 'release-status.json')).complete).toBe(
          true,
        )
        expect(
          JSON.parse(read('releases/metaontic-education-mcp.tags')).latest,
        ).toBe('1.0.99')
        expect(read('releases/calls')).toContain('education-probe')
        expect(read('releases/calls')).not.toContain('metaontic-media-mcp')
        return
      }
      if (target === 'expert') {
        expect(
          JSON.parse(cli('prepare', '--dry-run', '--targets=expert')),
        ).toMatchObject({
          targets: ['expert'],
          artifactTargets: ['expert'],
          packCommands: ['pack:workbuddy:expert'],
          verifyCommands: ['verify:workbuddy:expert'],
        })
        expect(() => cli('prepare')).toThrow(/--targets/)
        cli('prepare', '--targets=expert')
        const manifest = JSON.parse(read(dir + 'manifest.json'))
        expect(Object.keys(manifest.artifacts)).toEqual(['expert'])
        expect(manifest.mcpDependencyVersion).toBeNull()
        expect(read('releases/calls').trim().split('\n')).toEqual([
          'tests',
          'pack:workbuddy:expert',
          'verify:workbuddy:expert',
        ])
        expect(existsSync(path(dir + 'workbuddy/expert'))).toBe(true)
        expect(existsSync(path(dir + 'workbuddy/connector'))).toBe(false)
        expect(existsSync(path(dir + 'mcp'))).toBe(false)
        expect(existsSync(path(dir + 'dsh'))).toBe(false)
        expect(JSON.parse(read(dir + 'release-status.json')).targets).toEqual([
          'expert',
        ])
        expect(JSON.parse(read(dir + 'release-status.json')).complete).toBe(
          true,
        )
        expect(JSON.parse(read(dir + 'release-status.json')).steps.commit).toBe(
          'skipped',
        )
        expect(
          JSON.parse(cli('prepare', '--dry-run', '--targets=expert')),
        ).toMatchObject({ resumeAvailable: false, targetVersion: '1.1.0' })
        call(process.execPath, 'scripts/release/verify.mjs')
        return
      }
      if (target !== 'full') {
        const keys = target === 'npm' ? ['mcp', 'dsh'] : [target]
        expect(JSON.parse(cli(target, '--dry-run')).targets).toEqual(keys)
        mkdirSync(path('releases'), { recursive: true })
        put('releases/resume', 'ok')
        if (target === 'npm') {
          put('releases/fail-verify', 'yes')
          expect(() => cli(target)).toThrow()
          const interrupted = JSON.parse(read(dir + 'release-status.json'))
          expect(interrupted.steps.build).toBe('success')
          expect(interrupted.steps.verify).toBe('failed')
          expect(existsSync(path(dir + 'manifest.json'))).toBe(false)
          rmSync(path('releases/fail-verify'))
          expect(() => cli('resume')).toThrow(/核准/)
          expect(
            read('releases/calls')
              .trim()
              .split('\n')
              .filter((line) => line === 'build'),
          ).toHaveLength(1)
        } else {
          expect(() => cli(target)).toThrow(/核准/)
        }
        const manifest = JSON.parse(read(dir + 'manifest.json'))
        expect(Object.keys(manifest.artifacts)).toEqual(keys)
        expect(manifest.mcpDependencyVersion).toBeNull()
        if (keys.includes('mcp'))
          expect(() =>
            call(process.execPath, 'scripts/release/delivery.mjs'),
          ).toThrow(/尚未完成/)
        env.MEDIA_MCP_APPROVED_SHA512 = manifest.artifacts.mcp?.sha512
        env.MEDIA_APPROVED_SHA512 = manifest.artifacts.dsh?.sha512
        if (target === 'mcp') {
          put(
            'releases/metaontic-media-mcp.tags',
            JSON.stringify({ latest: '1.0.98' }),
          )
          put('releases/fail-next', 'yes')
          expect(() => cli('resume')).toThrow(/npm publish/)
          expect(
            JSON.parse(read('releases/metaontic-media-mcp.tags')).latest,
          ).toBe('1.0.98')
          rmSync(path('releases/fail-next'))
        }
        cli('resume')
        const state = JSON.parse(read(dir + 'release-status.json'))
        expect(state.complete).toBe(true)
        expect(existsSync(path(dir + 'workbuddy'))).toBe(false)
        if (keys.includes('mcp')) {
          expect(read('releases/calls')).not.toContain(
            'verify:workbuddy:connector',
          )
          expect(() =>
            call(process.execPath, 'scripts/release/delivery.mjs'),
          ).toThrow(/尚未完成正式 Connector 验收/)
        }
        for (const k of keys) {
          const name =
            k === 'mcp' ? 'metaontic-media-mcp' : 'dsh-metaontic-media'
          expect(JSON.parse(read('releases/' + name + '.tags')).latest).toBe(
            '1.0.99',
          )
          expect(
            read('releases/calls')
              .split('\n')
              .filter((x) => x === name),
          ).toHaveLength(1)
          put('releases/' + name + '.tags', JSON.stringify({ latest: '1.1.0' }))
          env.MEDIA_ROLLBACK_APPROVED_SHA512 = manifest.artifacts[k].sha512
          call(
            process.execPath,
            'scripts/release/channels.mjs',
            k,
            '--version',
            '1.0.99',
            '--dry-run',
          )
          expect(JSON.parse(read('releases/' + name + '.tags')).latest).toBe(
            '1.1.0',
          )
          call(
            process.execPath,
            'scripts/release/channels.mjs',
            k,
            '--version',
            '1.0.99',
            '--data-compatible',
          )
          expect(JSON.parse(read('releases/' + name + '.tags')).latest).toBe(
            '1.0.99',
          )
        }
        return
      }
      cli('prepare', '--targets=all')
      const m = JSON.parse(read(dir + 'manifest.json'))
      env.MEDIA_MCP_APPROVED_SHA512 = m.artifacts.mcp.sha512
      env.MEDIA_APPROVED_SHA512 = m.artifacts.dsh.sha512
      expect(() => cli('prepare')).toThrow(/未完成/)
      expect(() => cli('npm')).toThrow(/npm publish/)
      expect(JSON.parse(read(dir + 'release-status.json')).steps.dsh).toBe(
        'failed',
      )
      const bytes = readFileSync(path('releases/metaontic-media-mcp.tgz'))
      put('releases/metaontic-media-mcp.tgz', 'changed')
      expect(() => cli('resume')).toThrow(/integrity/)
      put('releases/metaontic-media-mcp.tgz', bytes)
      const file = dir + m.artifacts.mcp.relativePath
      put(file, Buffer.alloc(bytes.length, 42))
      expect(() => cli('resume')).toThrow(/SHA256/)
      put(file, bytes)
      const lock = 'releases/.publish-lock'
      mkdirSync(path(lock))
      const owner = {
        token: crypto.randomUUID(),
        host: hostname(),
        pid: process.pid,
      }
      put(lock + '/owner.json', JSON.stringify(owner))
      expect(() => cli('resume')).toThrow(/已有发布进程/)
      put(lock + '/owner.json', JSON.stringify({ ...owner, pid: 2147483647 }))
      put('releases/resume', 'ok')
      cli('resume')
      expect(existsSync(path(lock))).toBe(false)
      cli('tag')
      const completed = JSON.parse(read(dir + 'release-status.json'))
      completed.complete = false
      completed.steps.tag = 'running'
      completed.steps.handoff = 'pending'
      put(dir + 'release-status.json', JSON.stringify(completed))
      cli('resume')
      expect(read('releases/calls').trim().split('\n')).toEqual([
        'tests',
        'build',
        'metaontic-media-mcp',
        'npx',
        'dsh-metaontic-media',
      ])
      expect(JSON.parse(read(dir + 'release-status.json')).complete).toBe(true)
      expect(call('git', 'rev-list', '--count', 'HEAD').trim()).toBe('2')
      expect(call('git', 'tag').trim()).toBe('v1.0.99')
      expect(JSON.parse(read('package.json')).version).toBe('1.0.99')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  },
  30000,
)
