/* eslint-disable test/no-import-node-test -- 仓库无 vitest 配置，单测只用 Node 内置 test runner */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bugSourceLabel,
  bugTypeLabel,
  LINGJI_COLUMNS,
  lingjiHeader,
  lingjiRow,
  lingjiSheet,
  priorityLabel,
  validateLingjiDefaults,
} from '../lingjiExport.ts'

const DEFAULTS = { tf_parentus: 'US-1001', origin_workspace_id: 'WS-9' }

const ROW = {
  defect_title: '[API静态扫描] POST /kapi/demo 存在安全风险',
  assignee_names: '张三',
  description: '原始描述',
  remark: '备注',
  module_path: '',
  defect_type: 'security',
  is_security: '1',
  priority: 'high',
  defect_source: 'api_agent_trial',
  iteration_phase: 'SIT',
  release_window_code: 'RW-1',
  aging_days: 3,
  modify_method: '加权限校验',
  test_points: '越权',
  related_stories: 'US-1',
  raw_json: { env_name: 'dev环境', api_path: '/kapi/demo' },
  latest_report_md: '# AI 缺陷报告\n证据齐全',
}

test('表头两行 23 列，行1为契约字段标识且顺序固定', () => {
  const header = lingjiHeader()
  assert.equal(header.length, 2)
  assert.equal(header[0].length, 23)
  assert.equal(header[1].length, 23)
  assert.deepEqual(header[0], LINGJI_COLUMNS.map(c => c.id))
  assert.equal(header[0][0], 'gf_name')
  assert.equal(header[0][15], 'tf_parentus')
  assert.equal(header[0][22], 'origin_workspace_id')
})

test('lingjiRow 输出 23 列且关键映射正确', () => {
  const cells = lingjiRow(ROW, DEFAULTS)
  assert.equal(cells.length, 23)
  const byId = Object.fromEntries(LINGJI_COLUMNS.map((c, i) => [c.id, cells[i]]))
  assert.equal(byId.gf_name, ROW.defect_title)
  assert.equal(byId.assignee_id, '张三')
  // 描述优先取最新 AI 报告 md
  assert.equal(byId.gf_description, '# AI 缺陷报告\n证据齐全')
  assert.equal(byId.tf_dataenv, 'dev环境')
  // module_path 空 → 回退 raw_json.api_path
  assert.equal(byId.tf_module, '/kapi/demo')
  assert.equal(byId.tf_bugtype, '安全漏洞')
  assert.equal(byId.tf_discoverystage, 'SIT主干测试')
  assert.equal(byId.gf_priority, '高（P0）')
  assert.equal(byId.tf_bugsource, '接口自动化')
  assert.equal(byId.tf_testitem, '安全与隐私')
  assert.equal(byId.tf_parentus, 'US-1001')
  assert.equal(byId.origin_workspace_id, 'WS-9')
  assert.equal(byId.tf_aging, '3')
  assert.equal(byId.related_issues, 'US-1')
})

test('无报告 md 时描述回退 description；module_path 优先', () => {
  const cells = lingjiRow({ ...ROW, latest_report_md: null, module_path: '/src/a.rs' }, DEFAULTS)
  const byId = Object.fromEntries(LINGJI_COLUMNS.map((c, i) => [c.id, cells[i]]))
  assert.equal(byId.gf_description, '原始描述')
  assert.equal(byId.tf_module, '/src/a.rs')
})

test('优先级映射四档 + 未知兜底', () => {
  assert.equal(priorityLabel('urgent'), '紧急')
  assert.equal(priorityLabel('high'), '高（P0）')
  assert.equal(priorityLabel('medium'), '中（P1）')
  assert.equal(priorityLabel('low'), '低（P2）')
  assert.equal(priorityLabel('critical'), '中（P1）')
  assert.equal(priorityLabel(null), '中（P1）')
})

test('来源映射与类型映射', () => {
  assert.equal(bugSourceLabel('api_agent_trial'), '接口自动化')
  assert.equal(bugSourceLabel('custom_api_scan'), '内部发现')
  assert.equal(bugSourceLabel('other'), 'other')
  assert.equal(bugTypeLabel({ is_security: '1', defect_type: 'x' }), '安全漏洞')
  assert.equal(bugTypeLabel({ is_security: '0', defect_type: '功能缺陷' }), '功能缺陷')
})

test('必填默认值校验：留空禁止导出', () => {
  assert.equal(validateLingjiDefaults(DEFAULTS), null)
  assert.match(validateLingjiDefaults({ tf_parentus: '', origin_workspace_id: 'WS-9' }) ?? '', /tf_parentus/)
  assert.match(validateLingjiDefaults({ tf_parentus: 'US', origin_workspace_id: '  ' }) ?? '', /origin_workspace_id/)
})

test('lingjiSheet = 两行表头 + 数据行', () => {
  const sheet = lingjiSheet([ROW, ROW], DEFAULTS)
  assert.equal(sheet.length, 4)
  assert.deepEqual(sheet[0], LINGJI_COLUMNS.map(c => c.id))
  assert.equal(sheet[2].length, 23)
})
