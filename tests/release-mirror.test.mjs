import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

test('并行镜像验收保留各产品的独立结果和任务 ID，失败后无须重复提交已存在任务', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'media-mirror-flow-'))
  const path = (p) => join(cwd, p)
  const put = (file, content) => {
    mkdirSync(dirname(path(file)), { recursive: true })
    writeFileSync(path(file), content)
  }
  const version = '1.0.1'
  const dir = 'releases/' + version
  const manifestFile = dir + '/release-manifest.json'
  const manifest = {
    version,
    releaseStatus: 'NPM_VERIFIED',
    artifacts: {},
  }
  try {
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
    put('package.json', JSON.stringify({ version, private: true }))
    mkdirSync(path('node_modules'), { recursive: true })
    for (const dependency of ['prettier', 'js-yaml'])
      symlinkSync(
        resolve('node_modules', dependency),
        path('node_modules/' + dependency),
        'dir',
      )
    for (const [key, name] of [
      ['mcp', 'metaontic-media-mcp'],
      ['dsh', 'dsh-metaontic-media'],
    ]) {
      const artifactName = name + '-' + version + '.tgz'
      const relativePath = key + '/' + artifactName
      const bytes = Buffer.from('fixture:' + key)
      put(dir + '/' + relativePath, bytes)
      const digest = createHash('sha512').update(bytes).digest()
      manifest.artifacts[key] = {
        artifactName,
        relativePath,
        sha512: digest.toString('hex'),
        integrity: 'sha512-' + digest.toString('base64'),
        verifyStatus: 'passed',
        publishStatus: 'published',
        stableVersion: version,
        mirrorTaskId: 'task-' + key,
      }
    }
    put(manifestFile, JSON.stringify(manifest))
    put(
      'mock.mjs',
      `
      import fs from 'node:fs'
      const doc = JSON.parse(fs.readFileSync(${JSON.stringify(manifestFile)}, 'utf8'))
      let release
      const barrier = new Promise(resolve => {release = resolve})
      const seen = new Set()
      globalThis.fetch = async (url, options) => {
        if (options?.method === 'PUT') throw Error('must reuse task ID')
        const u = new URL(url)
        const key = u.pathname.includes('media-mcp') || u.pathname.includes('task-mcp') ? 'mcp' : 'dsh'
        const item = doc.artifacts[key]
        if (u.pathname.includes('/syncs/')) return Response.json({state: 'done'})
        if (u.hostname === 'registry.npmjs.org')
          return Response.json({'dist-tags': {latest: doc.version}})
        if (u.pathname.endsWith('.tgz'))
          return new Response(fs.readFileSync('releases/'+doc.version+'/'+item.relativePath))
        seen.add(key)
        if (seen.size === 2) release()
        await Promise.race([barrier, new Promise((_, reject) => {
          const timer = setTimeout(() => reject(Error('mirror requests were not concurrent')), 1500)
          timer.unref()
        })])
        if (key === 'dsh' && !fs.existsSync('retry')) return new Response(null, {status: 500})
        return Response.json({
          versions: {[doc.version]: {dist: {integrity: item.integrity, tarball: 'https://registry.npmmirror.com/'+item.artifactName}}},
          time: {[doc.version]: '2026-01-01'},
          'dist-tags': {latest: doc.version},
        })
      }
    `,
    )
    const invoke = () =>
      execFileSync(
        process.execPath,
        ['scripts/release/publish.mjs', 'mirror'],
        {
          cwd,
          env: {
            ...process.env,
            NODE_OPTIONS: '--import=' + path('mock.mjs'),
            MEDIA_MIRROR_APPROVED: 'true',
          },
          encoding: 'utf8',
          stdio: 'pipe',
          timeout: 15000,
        },
      )
    const read = () => JSON.parse(readFileSync(path(manifestFile), 'utf8'))
    expect(invoke).toThrow(/镜像仍未全部就绪/)
    expect(read().artifacts.mcp.mirrorStatus).toBe('integrity-verified')
    expect(read().artifacts.dsh.mirrorTaskId).toBe('task-dsh')
    expect(read().releaseStatus).toBe('NPM_VERIFIED')
    expect(existsSync(path('releases/.publish-lock'))).toBe(false)
    put('retry', '1')
    invoke()
    expect(read().releaseStatus).toBe('NPM_AND_MIRRORS_VERIFIED')
    expect(read().artifacts.dsh.mirrorStatus).toBe('integrity-verified')
    expect(read().artifacts.mcp.mirrorTaskId).toBe('task-mcp')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
