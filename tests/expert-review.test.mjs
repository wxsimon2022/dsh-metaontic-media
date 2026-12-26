import { expect, test } from 'vitest'
import {
  parseReviewArgs,
  evaluateReview,
  requiredHostChecks,
  createEvidenceTemplate,
} from '../scripts/release/expert-review.mjs'

function fixture(id) {
  const preflight = {
    mode: 'published',
    status: 'passed',
    expertId: id,
    connectorId: 'metaontic-ai',
    expertVersion: '1.0.17',
    expertSha512: 'expert-hash',
    dependencyKind: 'market',
    declaredMcpVersion: '1.0.17',
    testedMcpVersion: '1.0.17',
    npmIntegrity: 'sha512-fixture',
    publishedDependencyVerified: true,
    connectorVersion: '2.0.0',
    connectorSha512: 'connector-hash',
    checks: ['expert-archive', 'dependency', 'npm-package'].map((id) => ({
      id,
      status: 'passed',
    })),
  }
  const evidence = {
    source: 'manual-host',
    host: 'workbuddy',
    checkedAt: '2026-12-25T00:00:00Z',
    expertId: id,
    expertVersion: preflight.expertVersion,
    expertSha512: preflight.expertSha512,
    mcpVersion: preflight.declaredMcpVersion,
    npmIntegrity: preflight.npmIntegrity,
    connectorVersion: preflight.connectorVersion,
    connectorSha512: preflight.connectorSha512,
    checks: Object.fromEntries(
      requiredHostChecks(id).map((key) => [
        key,
        { status: 'passed', reference: '模拟单元测试证据条目' },
      ]),
    ),
  }
  return { preflight, evidence }
}

test('提审检查必须指定人工记录且不接受离线模式', () => {
  expect(
    parseReviewArgs(['--id=image-designer', '--evidence=observations.json']),
  ).toMatchObject({
    id: 'image-designer',
    local: false,
    evidenceFile: 'observations.json',
  })
  for (const args of [
    ['--id=image-designer'],
    ['--id=image-designer', '--evidence='],
    ['--id=image-designer', '--evidence=a', '--evidence=b'],
    ['--id=image-designer', '--evidence=a', '--local'],
  ])
    expect(() => parseReviewArgs(args)).toThrow()
})

const teachingReport = {
  expertId: 'lesson-planner',
  connectorId: 'metaontic-education',
  expertVersion: '1.0.17',
  expertSha512: 'teaching-expert-hash',
  status: 'passed',
  mode: 'published',
  dependencyKind: 'market',
  publishedDependencyVerified: true,
  declaredMcpVersion: '1.0.20',
  testedMcpVersion: '1.0.20',
  npmIntegrity: 'sha512-fixture',
  connectorVersion: '1.0.0',
  connectorSha512: 'education-hash',
  checks: ['expert-archive', 'dependency', 'npm-package'].map((id) => ({
    id,
    status: 'passed',
  })),
}

test('备课助手必须按教育连接器、npm 和专家归档验证教学产物', () => {
  const template = createEvidenceTemplate(teachingReport)
  expect(template).toMatchObject({
    mcpVersion: '1.0.20',
    npmIntegrity: 'sha512-fixture',
    connectorSha512: 'education-hash',
  })
  expect(Object.keys(template.checks)).toEqual([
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
  ])
  const evidence = { ...template, checkedAt: '2026-12-25T00:00:00Z' }
  expect(evaluateReview(teachingReport, evidence).reviewReady).toBe(false)
  for (const check of Object.values(evidence.checks))
    Object.assign(check, { status: 'passed', reference: '模拟验收条目' })
  expect(evaluateReview(teachingReport, evidence)).toMatchObject({
    reviewReady: true,
    hostStatus: 'manual-attested',
    marketStatus: 'manual-attested-connector-only',
    realAccountStatus: 'manual-attested',
    publishedDependencyVerified: true,
  })
  for (const key of Object.keys(evidence.checks)) {
    const checks = { ...evidence.checks, [key]: { status: 'skipped' } }
    expect(
      evaluateReview(teachingReport, { ...evidence, checks }),
    ).toMatchObject({
      reviewReady: false,
      checks: [{ code: 'HOST_EVIDENCE_INCOMPLETE', incompleteChecks: [key] }],
    })
  }
  expect(
    evaluateReview(teachingReport, { ...evidence, expertSha512: 'old' })
      .reviewReady,
  ).toBe(false)
  for (const invalid of [
    { ...teachingReport, connectorId: 'metaontic-ai' },
    { ...teachingReport, checks: [] },
    { ...teachingReport, checks: {} },
    { ...teachingReport, expertId: 'unknown-expert' },
    { ...teachingReport, mode: 'local-candidate' },
    { ...teachingReport, status: 'failed' },
    { ...teachingReport, publishedDependencyVerified: false },
    { ...teachingReport, dependencyKind: 'host-only' },
  ]) {
    expect(() => createEvidenceTemplate(invalid)).toThrow()
    expect(evaluateReview(invalid, evidence).reviewReady).toBe(false)
  }
})

test.each(['copywriter', 'image-designer'])(
  '伪造宿主依赖类型不能绕过媒体专家的 MCP 与连接器验收：%s',
  (id) => {
    const { evidence, preflight } = fixture(id)
    for (const forged of [
      { ...teachingReport, expertId: id },
      { ...preflight, dependencyKind: 'host-only' },
      {
        ...preflight,
        dependencyKind: 'inline',
      },
    ]) {
      expect(() => createEvidenceTemplate(forged)).toThrow()
      expect(evaluateReview(forged, evidence)).toMatchObject({
        reviewReady: false,
        checks: [{ code: 'PUBLISHED_DEPENDENCY_NOT_VERIFIED' }],
      })
    }
  },
)

test.each(['copywriter', 'image-designer'])(
  '仅精确依赖预检成功和当前 ZIP 人工验收记录允许进入提审检查：%s',
  (id) => {
    const { preflight, evidence } = fixture(id)
    expect(evaluateReview(preflight, evidence)).toMatchObject({
      reviewReady: true,
      hostStatus: 'manual-attested',
      realAccountStatus: 'manual-attested',
    })
    for (const modified of [
      { ...preflight, mode: 'local-candidate' },
      { ...preflight, status: 'failed' },
      { ...preflight, publishedDependencyVerified: false },
      { ...preflight, testedMcpVersion: '1.0.13' },
      { ...preflight, connectorSha512: '' },
      { ...preflight, checks: [] },
    ])
      expect(evaluateReview(modified, evidence)).toMatchObject({
        reviewReady: false,
        checks: [{ code: 'PUBLISHED_DEPENDENCY_NOT_VERIFIED' }],
      })
    for (const modified of [
      { ...evidence, source: 'mock' },
      { ...evidence, host: 'dsh' },
      { ...evidence, expertSha512: 'old-zip' },
      { ...evidence, mcpVersion: '1.0.13' },
      { ...evidence, npmIntegrity: 'sha512-other' },
      { ...evidence, checkedAt: 'not-a-date' },
      { ...evidence, connectorSha512: 'old-connector' },
    ])
      expect(evaluateReview(preflight, modified)).toMatchObject({
        reviewReady: false,
        checks: [{ code: 'HOST_EVIDENCE_ARTIFACT_MISMATCH' }],
      })
    for (const missing of requiredHostChecks(id)) {
      const checks = structuredClone(evidence.checks)
      checks[missing].status = 'skipped'
      expect(evaluateReview(preflight, { ...evidence, checks })).toMatchObject({
        reviewReady: false,
        hostStatus: 'not-tested',
        checks: [
          { code: 'HOST_EVIDENCE_INCOMPLETE', incompleteChecks: [missing] },
        ],
      })
    }
  },
)

test('独立连接器需要上架证据，自媒体需要真实图文与视频，而图片设计师没有视频要求', () => {
  expect(requiredHostChecks('copywriter')).toEqual(
    expect.arrayContaining([
      'market-connector-approved',
      'market-connector-connected',
      'article-images-embedded',
      'video-submitted-and-delivered',
    ]),
  )
  const designer = requiredHostChecks('image-designer')
  expect(designer).toEqual(
    expect.arrayContaining([
      'market-connector-approved',
      'market-connector-connected',
      'secure-key-configured',
      'required-tools-exposed',
      'history-and-compression-delivered',
    ]),
  )
  expect(designer).not.toContain('video-submitted-and-delivered')
  expect(designer).not.toContain('inline-mcp-connected')
})

test.each(['copywriter', 'image-designer'])(
  '正式线上预检可生成待人工填写的验收模板：%s',
  (id) => {
    const { preflight, evidence } = fixture(id)
    const template = createEvidenceTemplate(preflight)
    expect(template).toMatchObject({
      ...evidence,
      checkedAt: '',
      checks: Object.fromEntries(
        requiredHostChecks(id).map((key) => [
          key,
          { status: 'pending', reference: '' },
        ]),
      ),
    })
    expect(evaluateReview(preflight, template).reviewReady).toBe(false)
    expect(
      evaluateReview(preflight, { ...template, checkedAt: evidence.checkedAt }),
    ).toMatchObject({
      reviewReady: false,
      checks: [{ code: 'HOST_EVIDENCE_INCOMPLETE' }],
    })
    for (const invalid of [
      { ...preflight, mode: 'local-candidate' },
      { ...preflight, publishedDependencyVerified: false },
      { ...preflight, npmIntegrity: '' },
      { ...preflight, testedMcpVersion: '1.0.1' },
    ])
      expect(() => createEvidenceTemplate(invalid)).toThrow()
  },
)
