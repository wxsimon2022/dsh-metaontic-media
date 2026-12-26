import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { expertDefinition, products } from '../build/products.mjs'
import {
  expertDependencyKind,
  parsePreflightArgs,
  runExpertPreflight,
} from './expert-preflight.mjs'

// 宿主是凭证与权限的权威来源。本命令不安装连接器、不提交真实媒体任务，
// 不能自动证明宿主操作或市场审核；只接受人工针对相同归档的验收记录。
export function requiredHostChecks(id) {
  const { connectors, workbuddyMcpVersion, capabilities } = expertDefinition(id)
  if (capabilities.includes('teaching')) {
    assert.deepEqual(connectors, ['metaontic-education'])
    return [
      'market-connector-approved',
      'market-connector-connected',
      'secure-key-configured',
      'skipped-recovery-safe',
      'required-tools-exposed',
      'lesson-question-routing',
      'lesson-video-source-verified',
      'student-privacy-protected',
      'lesson-design-aligned',
      'editable-pptx-delivered',
      'unit-knowledge-organized',
      'tiered-homework-and-answers',
      'missing-host-capability-handled',
    ]
  }
  return [
    ...(workbuddyMcpVersion
      ? ['inline-mcp-connected']
      : ['market-connector-approved', 'market-connector-connected']),
    'secure-key-configured',
    'skipped-recovery-safe',
    'required-tools-exposed',
    'preview-plan-and-authorization',
    'wechat-ratio-conflict-clarified',
    'image-preview-visible',
    'history-and-compression-delivered',
    ...(capabilities.includes('article') ? ['article-images-embedded'] : []),
    ...(capabilities.includes('video')
      ? ['video-submitted-and-delivered']
      : []),
  ]
}

export function parseReviewArgs(argv) {
  const args = argv.filter((arg) => arg !== '--')
  const files = args.filter((arg) => arg.startsWith('--evidence='))
  assert.equal(files.length, 1)
  const evidenceFile = files[0].slice('--evidence='.length)
  assert(evidenceFile)
  const parsed = parsePreflightArgs(args.filter((arg) => !files.includes(arg)))
  assert(!parsed.local, '提审检查不接受离线候选')
  return { ...parsed, evidenceFile }
}

function verifiedDependency(preflight) {
  if (preflight.mode !== 'published' || preflight.status !== 'passed')
    return false
  // 依赖种类由已注册产品决定，不能通过修改报告让媒体专家跳过 MCP。
  const definition = products.experts.get(preflight.expertId)
  if (!definition) return false
  if (preflight.connectorId !== definition.connectors[0]) return false
  const expected = expertDependencyKind(definition)
  if (preflight.dependencyKind !== expected) return false
  if (
    definition.capabilities.includes('teaching') &&
    (!preflight.connectorSha512 ||
      !preflight.connectorVersion ||
      !preflight.npmIntegrity ||
      !Array.isArray(preflight.checks) ||
      !['expert-archive', 'dependency', 'npm-package'].every((id) =>
        preflight.checks.some((c) => c?.id === id && c.status === 'passed'),
      ))
  )
    return false
  if (expected === 'host-only')
    return (
      preflight.publishedDependencyVerified === false &&
      Array.isArray(preflight.checks) &&
      ['expert-archive', 'dependency'].every((id) =>
        preflight.checks.some(
          (check) => check?.id === id && check.status === 'passed',
        ),
      )
    )
  return (
    preflight.publishedDependencyVerified === true &&
    !!preflight.declaredMcpVersion &&
    preflight.testedMcpVersion === preflight.declaredMcpVersion
  )
}

function evidenceIdentity(preflight) {
  const archive = {
    expertId: preflight.expertId,
    expertVersion: preflight.expertVersion,
    expertSha512: preflight.expertSha512,
  }
  if (preflight.dependencyKind === 'host-only') return archive
  return {
    ...archive,
    mcpVersion: preflight.declaredMcpVersion,
    npmIntegrity: preflight.npmIntegrity,
    ...(preflight.dependencyKind === 'market'
      ? {
          connectorVersion: preflight.connectorVersion,
          connectorSha512: preflight.connectorSha512,
        }
      : {}),
  }
}

// 仅从通过正式预检的实际归档生成模板，所有真实宿主项目仍待人工验收。
export function createEvidenceTemplate(preflight) {
  assert(verifiedDependency(preflight), 'PUBLISHED_DEPENDENCY_NOT_VERIFIED')
  const identity = evidenceIdentity(preflight)
  assert(
    Object.values(identity).every(
      (value) => typeof value === 'string' && value,
    ),
    'HOST_EVIDENCE_ARTIFACT_MISMATCH',
  )
  return {
    source: 'manual-host',
    host: 'workbuddy',
    checkedAt: '',
    ...identity,
    checks: Object.fromEntries(
      requiredHostChecks(preflight.expertId).map((id) => [
        id,
        { status: 'pending', reference: '' },
      ]),
    ),
  }
}

export function evaluateReview(preflight, evidence) {
  const result = {
    status: 'failed',
    reviewReady: false,
    expertId: preflight.expertId,
    expertVersion: preflight.expertVersion,
    publishedDependencyVerified: preflight.publishedDependencyVerified === true,
    hostStatus: 'not-tested',
    marketStatus: 'not-tested',
    realAccountStatus: 'not-tested',
    checks: [],
  }
  const fail = (code, ids) => {
    result.checks.push({
      id: 'host-review',
      status: 'failed',
      code,
      ...(ids ? { incompleteChecks: ids } : {}),
    })
    return result
  }
  if (!verifiedDependency(preflight))
    return fail('PUBLISHED_DEPENDENCY_NOT_VERIFIED')
  const required = requiredHostChecks(preflight.expertId)
  const expected = evidenceIdentity(preflight)
  if (
    !evidence ||
    evidence.source !== 'manual-host' ||
    evidence.host !== 'workbuddy' ||
    typeof evidence.checkedAt !== 'string' ||
    !Number.isFinite(Date.parse(evidence.checkedAt)) ||
    Object.entries(expected).some(
      ([k, v]) => typeof v !== 'string' || !v || evidence[k] !== v,
    )
  )
    return fail('HOST_EVIDENCE_ARTIFACT_MISMATCH')
  if (
    !evidence.checks ||
    typeof evidence.checks !== 'object' ||
    Array.isArray(evidence.checks)
  )
    return fail('HOST_EVIDENCE_INCOMPLETE', required)
  const incomplete = required.filter((id) => {
    const check = Object.hasOwn(evidence.checks, id) && evidence.checks[id]
    return (
      check?.status !== 'passed' ||
      typeof check.reference !== 'string' ||
      !check.reference.trim()
    )
  })
  if (incomplete.length) return fail('HOST_EVIDENCE_INCOMPLETE', incomplete)
  // 仅核对人工记录的身份、归档和必需项目；不把自填记录当成实验室/市场认证。
  result.status = 'passed'
  result.reviewReady = true
  result.hostStatus = 'manual-attested'
  if (preflight.dependencyKind === 'host-only') {
    result.marketStatus = 'not-required-for-host-only'
    result.realAccountStatus = 'not-applicable'
  } else {
    result.marketStatus =
      preflight.dependencyKind === 'market'
        ? 'manual-attested-connector-only'
        : 'not-required-for-inline'
    result.realAccountStatus = 'manual-attested'
  }
  result.checks.push({
    id: 'host-review',
    status: 'passed',
    source: 'manual-host',
    checked: required,
  })
  return result
}

async function main(argv) {
  let result
  if (argv.includes('--template')) {
    try {
      assert.equal(argv.filter((arg) => arg === '--template').length, 1)
      const options = parsePreflightArgs(
        argv.filter((arg) => arg !== '--template'),
      )
      assert(!options.local, '验收模板不接受离线候选')
      const preflight = await runExpertPreflight(options)
      console.log(JSON.stringify(createEvidenceTemplate(preflight), null, 2))
    } catch {
      // 不输出包含路径、凭证或半成品的假证据。
      console.error('无法生成验收模板：正式依赖预检失败或参数无效')
      process.exitCode = 1
    }
    return
  }
  try {
    const { evidenceFile, ...options } = parseReviewArgs(argv)
    const evidence = JSON.parse(readFileSync(evidenceFile, 'utf8'))
    const preflight = await runExpertPreflight(options)
    result = { ...evaluateReview(preflight, evidence), preflight }
  } catch {
    result = {
      status: 'failed',
      reviewReady: false,
      hostStatus: 'not-tested',
      checks: [
        {
          id: 'arguments-or-evidence',
          status: 'failed',
          code: 'INVALID_REVIEW_ARGUMENTS_OR_EVIDENCE',
        },
      ],
    }
  }
  console.log(JSON.stringify(result, null, 2))
  if (!result.reviewReady) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.argv.slice(2))
