import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { waitForRegistry } from '../scripts/release/registry.mjs'
import { load } from 'js-yaml'
import { expect, test, vi, afterEach } from 'vitest'
import { names } from '../scripts/release/check.mjs'
import {
  checkTag,
  distribute,
  submissionReceipts,
} from '../scripts/release/npm-tag.mjs'

const version = '2.0.0'
const keys = ['mcp', 'education', 'dsh']
const artifacts = Object.fromEntries(keys.map((k) => [k, { integrity: k }]))
function fixture() {
  const events = []
  const current = Object.fromEntries(
    keys.map((k) => [names[k], { latest: '1.9.99' }]),
  )
  const records = {}
  const api = {
    tags: (name) => current[name],
    remote: (name, v) => {
      expect(v).toBe(version)
      return records[name]
    },
    submit: (key) => {
      events.push('submit ' + key)
      current[names[key]].next = version
      records[names[key]] = { dist: { integrity: key } }
    },
    verify: (key) => events.push('verify ' + key),
    promote: (key, v) => {
      events.push('promote ' + key)
      current[names[key]].latest = v
    },
  }
  return {
    events,
    current,
    records,
    api,
    run: () => distribute(version, artifacts, api),
  }
}

test('兼容性、构建和发布共用 .nvmrc 中的 Node.js 22', () => {
  expect(readFileSync('.nvmrc', 'utf8').trim()).toBe('22')
  for (const [file, jobs] of [
    ['compatibility', ['verify']],
    ['npm-release', ['build', 'publish']],
  ]) {
    const workflow = load(readFileSync(`.github/workflows/${file}.yml`, 'utf8'))
    for (const job of jobs) {
      const setup = workflow.jobs[job].steps.find((step) =>
        step.uses?.startsWith('actions/setup-node@'),
      )
      expect(setup.with['node-version-file']).toBe('.nvmrc')
      expect(setup.with).not.toHaveProperty('node-version')
    }
  }
})

test('只有和根版本对应的 npm 标签才触发三包联发', () => {
  const workflow = load(
    readFileSync('.github/workflows/npm-release.yml', 'utf8'),
  )
  expect(workflow.on).toEqual({ push: { tags: ['npm-v*'] } })
  expect(workflow.jobs.publish.needs).toBe('build')
  expect(workflow.jobs.publish.permissions['id-token']).toBe('write')
  expect(workflow.jobs.release.needs).toBe('publish')
  expect(checkTag('refs/tags/npm-v2.0.0', version)).toBe('npm-v2.0.0')
  for (const ref of [
    'refs/heads/npm-v2.0.0',
    'refs/tags/npm-v2.0.1',
    'refs/tags/mcp-v2.0.0',
    'refs/tags/npm-v2.0.0-beta',
  ])
    expect(() => checkTag(ref, version)).toThrow()
})
test('全部验收后才提升 latest，成功后重跑仅复验', async () => {
  const f = fixture()
  await f.run()
  expect(f.events).toEqual(
    ['submit', 'verify', 'promote'].flatMap((action) =>
      keys.map((key) => action + ' ' + key),
    ),
  )
  f.events.length = 0
  await f.run()
  expect(f.events).toEqual(keys.map((k) => 'verify ' + k))
})
test('同版本摘要冲突或回退在首次上传前停止', async () => {
  const f = fixture()
  f.records[names.dsh] = { dist: { integrity: 'other' } }
  await expect(f.run()).rejects.toThrow(/integrity/)
  f.current[names.dsh].latest = '2.0.1'
  await expect(f.run()).rejects.toThrow(/回退/)
  expect(f.events).toEqual([])
})
test('远程验收失败不提升，部分上传后重跑不重复提交', async () => {
  const f = fixture()
  f.api.submit('mcp')
  f.events.length = 0
  f.api.verify = () => {
    throw Error('probe')
  }
  await expect(f.run()).rejects.toThrow('probe')
  expect(f.events).toEqual(['submit education', 'submit dsh'])
})

test('上传、验收和提升各自并发，前一阶段全部结束才进入下一阶段', async () => {
  const f = fixture()
  const stages = ['submit', 'verify', 'promote']
  const done = { submit: 0, verify: 0, promote: 0 }
  for (const [i, stage] of stages.entries()) {
    const original = f.api[stage]
    let started = 0
    f.api[stage] = async (...args) => {
      if (i) expect(done[stages[i - 1]]).toBe(3)
      started++
      await new Promise((resolve) => setImmediate(resolve))
      expect(started).toBe(3)
      original(...args)
      done[stage]++
    }
  }
  await f.run()
  expect(done.promote).toBe(3)
})

test('并行上传失败仍等其他包完成，重跑只补失败包', async () => {
  const f = fixture()
  const submit = f.api.submit
  f.api.submit = async (key) => {
    if (key === 'education') throw Error('upload failed')
    await new Promise((resolve) => setImmediate(resolve))
    submit(key)
  }
  await expect(f.run()).rejects.toThrow('upload failed')
  expect(f.events).toEqual(['submit mcp', 'submit dsh'])
  f.events.length = 0
  f.api.submit = submit
  await f.run()
  expect(f.events.filter((x) => x.startsWith('submit'))).toEqual([
    'submit education',
  ])
})

test('任一渠道改变时三个包都不提升', async () => {
  const f = fixture()
  f.api.verify = () => {
    f.current[names.dsh].next = '2.0.1'
  }
  await expect(f.run()).rejects.toThrow(/next/)
  expect(f.events.some((x) => x.startsWith('promote'))).toBe(false)
})

afterEach(() => vi.unstubAllGlobals())

function registryFixture() {
  const body = 'sealed'
  const local = {
    integrity: 'test-integrity',
    sha512: createHash('sha512').update(body).digest('hex'),
  }
  const tarball = 'https://registry.npmjs.org/test/-/test-2.0.0.tgz'
  const metadata = () =>
    Response.json({
      name: 'test',
      version,
      dist: { tarball, integrity: local.integrity },
    })
  let time = 0
  const delays = []
  const clock = {
    now: () => time,
    sleep: async (ms) => {
      delays.push(ms)
      time += ms
    },
  }
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  return {
    fetch,
    delays,
    clock,
    metadata,
    tarball,
    body,
    run: () => waitForRegistry('test', version, local, clock),
  }
}

test('版本记录延迟 248 秒，标准 tgz 地址缓存 404 五分钟，仍能通过验收', async () => {
  const f = registryFixture()
  f.fetch.mockImplementation(async (url) => {
    if (String(url) === f.tarball)
      return f.clock.now() < 300000
        ? new Response(null, { status: 404 })
        : new Response(f.body)
    expect(new URL(url).searchParams.has('check')).toBe(true)
    return f.clock.now() < 248000
      ? new Response(null, { status: 404 })
      : f.metadata()
  })
  await f.run()
  expect(f.delays.slice(0, 5)).toEqual([5000, 10000, 20000, 40000, 60000])
  expect(f.clock.now()).toBe(315000)
})
test('持续 404 最多等 15 分钟，重试间隔不超过一分钟', async () => {
  const f = registryFixture()
  f.fetch.mockImplementation(async () => new Response(null, { status: 404 }))
  await expect(f.run()).rejects.toThrow('15 分钟')
  expect(f.clock.now()).toBe(900000)
  expect(Math.max(...f.delays)).toBe(60000)
})
test('权限错误和下载摘要错误立即停止', async () => {
  const f = registryFixture()
  f.fetch.mockResolvedValueOnce(new Response(null, { status: 403 }))
  await expect(f.run()).rejects.toThrow(/403/)
  f.fetch
    .mockResolvedValueOnce(f.metadata())
    .mockResolvedValueOnce(new Response('different'))
  await expect(f.run()).rejects.toThrow(/tgz/)
  expect(f.delays).toEqual([])
})
test('重跑时上传回执或已生效的 next 阻止重复发布，仍执行远程验收', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'npm-receipts-'))
  try {
    const state = { base: 'commit', targetVersion: version }
    submissionReceipts(dir, state, artifacts).record('mcp')
    const f = fixture()
    f.api.submitted = submissionReceipts(dir, state, artifacts).submitted
    f.current[names.education].next = version
    f.api.verify = (key) => {
      f.events.push('verify ' + key)
      f.current[names[key]].next = version
    }
    await f.run()
    expect(f.events.filter((x) => x.startsWith('submit'))).toEqual([
      'submit dsh',
    ])
    expect(f.events.filter((x) => x.startsWith('verify'))).toHaveLength(3)
    expect(() =>
      submissionReceipts(dir, { ...state, base: 'other' }, artifacts).submitted(
        'mcp',
      ),
    ).toThrow(/回执/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
