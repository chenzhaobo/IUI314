/**
 * 「缺陷草稿」页纯规则的单测（node:test，无 Vue / 请求依赖）。
 *
 * 仓库没有 vitest 配置，沿用 `releaseCoverageRules.spec.ts` 的做法：
 * 用临时 tsconfig 交给 tsc 编译到 /tmp，再由 node 的测试运行器执行。
 */
/* eslint-disable test/no-import-node-test -- 仓库无 vitest 配置，单测只用 Node 内置 test runner */
import type { DefectBatchResult, DefectFilters, DefectStatus } from '@/types/sechub-release'
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  canTransition,
  defectActions,
  defectBatchSummary,
  defectContentText,
  defectExportPath,
  defectHandlerOptions,
  defectPriorityLabel,
  defectQueryOf,
  defectSourceLabel,
  defectStatusColor,
  defectStatusLabel,
  defectTitleText,
} from '../defectDraftRules'

test('状态流转与后端 can_transition 矩阵一致', () => {
  const statuses: DefectStatus[] = ['open', 'draft', 'submitted', 'fixed', 'closed']
  for (const from of statuses) {
    for (const to of statuses) {
      const expected = (from === 'draft' && to === 'submitted')
        || (from === 'submitted' && to === 'draft')
        || (from === 'submitted' && to === 'fixed')
        || (from === 'open' && to === 'submitted')
        || to === 'closed'
      assert.equal(canTransition(from, to), expected, `${from} -> ${to}`)
    }
  }
  assert.equal(canTransition('weird' as DefectStatus, 'fixed'), false)
})

test('行操作只给出合法流转，且不包含自我流转', () => {
  assert.deepEqual(defectActions('open').map(action => action.key), ['submit', 'close'])
  assert.deepEqual(defectActions('draft').map(action => action.target), ['submitted', 'closed'])
  assert.deepEqual(defectActions('submitted').map(action => action.key), ['fix', 'draft', 'close'])
  assert.deepEqual(defectActions('fixed').map(action => action.key), ['close'])
  assert.deepEqual(defectActions('closed'), [])

  const submit = defectActions('draft').find(action => action.key === 'submit')
  assert.equal(submit?.needsExternalNo, true)
  assert.equal(submit?.label, '标记已提交')
  assert.equal(defectActions('submitted').find(action => action.key === 'fix')?.needsExternalNo, false)
})

test('查询参数省略空值，关键词与项目组 trim 后下发', () => {
  const filters: DefectFilters = {
    iterationId: 'ITER1',
    projectGroup: ' GL ',
    status: '',
    source: 'release_api',
    domain: '',
    keyword: ' 越权 ',
  }
  assert.deepEqual(defectQueryOf(filters, 2, 50), {
    iteration_id: 'ITER1',
    project_group: 'GL',
    source: 'release_api',
    keyword: '越权',
    page_num: 2,
    page_size: 50,
  })

  const empty = defectQueryOf({ iterationId: '', projectGroup: '', status: '', source: '', domain: '', keyword: '  ' }, 1, 20)
  assert.deepEqual(empty, { page_num: 1, page_size: 20 })
})

test('查询参数带产品线：空值不下发', () => {
  const filters: DefectFilters = {
    productLine: '星瀚',
    iterationId: 'ITER1',
    projectGroup: 'PM013',
    status: '',
    source: '',
    domain: '',
    keyword: '',
  }
  assert.deepEqual(defectQueryOf(filters, 1, 20), {
    product_line: '星瀚',
    iteration_id: 'ITER1',
    project_group: 'PM013',
    page_num: 1,
    page_size: 20,
  })

  const noLine = defectQueryOf({ iterationId: 'ITER1', status: '', source: '', domain: '', keyword: '' }, 1, 20)
  assert.equal('product_line' in noLine, false)
})

test('缺陷查询带上左树范围扩展：领域 / 业务领域 / 应用 / 处理人 / 只看我的', () => {
  const base: DefectFilters = { status: '', source: '', domain: '', keyword: '' }
  assert.deepEqual(
    defectQueryOf(base, 3, 10, {
      product_domains: '__none__',
      business_area: 'BA1',
      app_number: 'A1,A2',
      handler: 'alice',
      mine: true,
    }),
    {
      product_domains: '__none__',
      business_area: 'BA1',
      app_number: 'A1,A2',
      handler: 'alice',
      mine: true,
      page_num: 3,
      page_size: 10,
    },
  )

  const withGroup = defectQueryOf(
    { ...base, projectGroup: ' PG1 ' },
    1,
    20,
    { project_group: 'FROM_SCOPE', mine: true },
  )
  assert.equal(withGroup.project_group, 'PG1')
  assert.equal(withGroup.mine, true)
  assert.equal(defectQueryOf(base, 1, 20).page_num, 1)
})

test('导出路径保留筛选条件并做 URL 编码，翻页参数不下发', () => {
  const base = '/sechub/release/defects/export.md'
  assert.equal(defectExportPath(base, { page_num: 1, page_size: 20 }), base)
  assert.equal(
    defectExportPath(base, { status: 'draft', keyword: '越权', page_num: 1, page_size: 20 }),
    `${base}?status=draft&keyword=%E8%B6%8A%E6%9D%83`,
  )
  assert.equal(
    defectExportPath(base, { product_line: '星瀚', project_group: 'PM013', page_num: 1, page_size: 20 }),
    `${base}?product_line=%E6%98%9F%E7%80%9A&project_group=PM013`,
  )
  assert.equal(
    defectExportPath(base, {
      priority: 'high',
      domain: 'api',
      product_domains: '集团财务',
      business_area: '共享',
      app_number: 'A1',
      handler: '张三',
      mine: true,
      round_id: 'R1',
      page_num: 1,
      page_size: 20,
    }),
    `${base}?round_id=R1&product_domains=%E9%9B%86%E5%9B%A2%E8%B4%A2%E5%8A%A1&business_area=%E5%85%B1%E4%BA%AB&app_number=A1&handler=%E5%BC%A0%E4%B8%89&mine=true&priority=high&domain=api`,
  )
})

test('优先级筛选与全部筛选字段进入查询', () => {
  const filters: DefectFilters = {
    status: 'open',
    source: 'static_scan_agent',
    domain: 'api',
    priority: 'high',
    keyword: ' 越权 ',
    handler: ' 李四 ',
    mine: true,
    roundId: ' R1 ',
    productDomains: ' 集团财务 ',
    businessArea: ' 共享 ',
    appNumber: ' A1 ',
  }
  assert.deepEqual(defectQueryOf(filters, 1, 20), {
    product_domains: '集团财务',
    business_area: '共享',
    app_number: 'A1',
    handler: '李四',
    mine: true,
    round_id: 'R1',
    status: 'open',
    source: 'static_scan_agent',
    domain: 'api',
    priority: 'high',
    keyword: '越权',
    page_num: 1,
    page_size: 20,
  })
  assert.equal(defectPriorityLabel('critical'), '严重')
  assert.equal(defectPriorityLabel(null), '-')
})

test('处理人下拉：去重后追加「未指定」哨兵', () => {
  assert.deepEqual(defectHandlerOptions([' 张三 ', '张三', '李四', '']), [
    { value: '张三', label: '张三' },
    { value: '李四', label: '李四' },
    { value: '__none__', label: '未指定处理人' },
  ])
})

test('批量结果汇总：成功数 + 失败项编号与原因', () => {
  const result: DefectBatchResult = {
    total: 3,
    success: 1,
    failed: 2,
    items: [
      { id: '1', defect_code: 'D1', ok: true },
      { id: '2', defect_code: 'D2', ok: false, message: '无权限' },
      { id: '3', ok: false, message: '' },
    ],
  }
  assert.deepEqual(defectBatchSummary(result), {
    total: 3,
    success: 1,
    failed: 2,
    failures: [
      { id: '2', defectCode: 'D2', message: '无权限' },
      { id: '3', defectCode: '3', message: '未知原因' },
    ],
  })
})

test('状态与来源的中文名、颜色映射，未知来源回退占位符', () => {
  assert.equal(defectStatusLabel('open'), '待处理')
  assert.equal(defectStatusLabel('draft'), '草稿')
  assert.equal(defectStatusLabel('submitted'), '已提交')
  assert.equal(defectStatusLabel('fixed'), '已修复')
  assert.equal(defectStatusLabel('closed'), '已关闭')
  assert.equal(defectStatusColor('draft'), 'gray')
  assert.equal(defectStatusColor('submitted'), 'arcoblue')
  assert.equal(defectStatusColor('fixed'), 'green')

  assert.equal(defectSourceLabel('release_api'), 'API 回归')
  assert.equal(defectSourceLabel('release_config'), '配置检查')
  assert.equal(defectSourceLabel('static_scan_agent'), '自主审计 Agent')
  assert.equal(defectSourceLabel(''), '-')
})

test('复制文本：标题 trim，内容为空时返回空串', () => {
  assert.equal(defectTitleText({ title: ' [安全][GL] 越权 ' }), '[安全][GL] 越权')
  assert.equal(defectTitleText({ title: '   ' }), '')
  assert.equal(defectContentText({ content: '## 问题概述\n\n正文' }), '## 问题概述\n\n正文')
  assert.equal(defectContentText({ content: null }), '')
})
