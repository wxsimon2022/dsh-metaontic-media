import { readFileSync } from 'node:fs'
import { load } from 'js-yaml'
import { expect, test } from 'vitest'
import { names } from '../scripts/release/check.mjs'
import { checkTag, distribute } from '../scripts/release/npm-tag.mjs'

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
