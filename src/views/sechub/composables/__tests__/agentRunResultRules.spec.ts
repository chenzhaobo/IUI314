/* eslint-disable test/no-import-node-test -- 仓库无 vitest 配置，单测只用 Node 内置 test runner */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  accountRoleMeta,
  buildChecklistGroups,
  checklistShortLabel,
  checklistStatusMeta,
  overallRunStatus,
  summarizeAgentRun,
} from '../agentRunResultRules.ts'

test('overallRunStatus: running / failed / completed + audit verdicts', () => {
  assert.equal(overallRunStatus({ status: 'running', final_audit_status: 'none' }).label, '执行中')
  assert.equal(overallRunStatus({ status: 'running', final_audit_status: 'running' }).label, '审计中')
  assert.equal(overallRunStatus({ status: 'failed', failed_reason: '令牌失效' }).detail, '令牌失效')
  assert.equal(
    overallRunStatus({ status: 'completed', final_audit_status: 'passed' }, { round: 2, verdict: 'passed' }).label,
    '审计通过',
  )
  assert.equal(
    overallRunStatus({ status: 'completed', final_audit_status: 'needs_fix' }, { round: 1, verdict: 'needs_fix' }).color,
    'orange',
  )
  assert.equal(
    overallRunStatus({ status: 'completed', final_audit_status: 'failed' }, { round: 1, verdict: 'rejected' }).label,
    '审计驳回',
  )
})

test('summarizeAgentRun: checklist / results / findings / gaps', () => {
  const metrics = summarizeAgentRun({
    dispatch: {
      status: 'completed',
      candidate_total: 2,
      case_cnt: 5,
      approved_cnt: 4,
      final_audit_status: 'passed',
    } as never,
    checklist: {
      run_id: 'r1',
      apis: [
        { api_path: '/a', summary: { pass: 1, na: 0, review: 0, fail: 0, total: 1, legacy_uncovered: 0 }, items: [] },
      ],
      summary: { pass: 3, na: 2, review: 1, fail: 1, total: 7, covered: 6, uncovered: 1, legacy_uncovered: 0 },
    },
    results: [
      { result_id: '1', case_id: 'c1', verdict: 'FAIL', review_verdict: 'true_positive' },
      { result_id: '2', case_id: 'c2', verdict: 'PASS', review_verdict: 'confirmed_safe' },
    ] as never,
    findings: [
      { id: 'f1', status: 'open' },
      { id: 'f2', status: 'resolved' },
    ] as never,
    coverageGaps: [{ api_path: '/a', risk: 'authz', level: 'high' }] as never,
    candidates: [
      { api_path: '/a', app_number: 'app1' },
      { api_path: '/b', app_number: 'app1' },
    ] as never,
  })
  assert.equal(metrics.apiTotal, 2)
  assert.equal(metrics.appCount, 1)
  assert.equal(metrics.checklistFail, 1)
  assert.equal(metrics.resultPass, 1)
  assert.equal(metrics.resultFail, 1)
  assert.equal(metrics.truePositive, 1)
  assert.equal(metrics.openFindings, 1)
  assert.equal(metrics.coverageGaps, 1)
})

test('buildChecklistGroups preserves order and groups items', () => {
  const { items, groups } = buildChecklistGroups([
    {
      api_path: '/a',
      summary: { pass: 0, na: 0, review: 0, fail: 0, total: 0, legacy_uncovered: 0 },
      items: [
        { key: 'vertical', label: '纵向越权', group: '安全测试项' },
        { key: 'hardcoded', label: '硬编码', group: '白盒扫描项' },
      ] as never,
    },
    {
      api_path: '/b',
      summary: { pass: 0, na: 0, review: 0, fail: 0, total: 0, legacy_uncovered: 0 },
      items: [
        { key: 'vertical', label: '纵向越权', group: '安全测试项' },
        { key: 'injection', label: '注入（SQL、XSS、XXE等）', group: '白盒扫描项' },
      ] as never,
    },
  ])
  assert.deepEqual(items.map(item => item.key), ['vertical', 'hardcoded', 'injection'])
  assert.deepEqual(groups.map(group => group.label), ['安全测试项', '白盒扫描项'])
  assert.equal(groups[1].items.length, 2)
  assert.equal(checklistShortLabel('vertical', '纵向越权'), '纵向越权')
  assert.equal(checklistShortLabel('unknown', '一个很长很长的检查项名称'), '一个很长很长…')
  assert.equal(checklistStatusMeta('fail').short, '✕')
  assert.equal(accountRoleMeta('LIM').purpose, '横向（水平）越权')
})
