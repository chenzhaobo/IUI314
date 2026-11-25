/**
 * 测试结果页下钻范围种子 / 左树映射单测（node:test，无 Vue / 请求依赖）。
 * 编译执行方式同 secNavigation.spec.ts。
 */
/* eslint-disable test/no-import-node-test -- 仓库无 vitest 配置，单测只用 Node 内置 test runner */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  emptyScopeSeeds,
  formTreeScopeParams,
  scopeSeedsFromQuery,
  scopeSeedTags,
  seedQueryParams,
  UNCLASSIFIED_FILTER,
} from '../testResultsRules'

test('scopeSeedsFromQuery 读 snake_case 键并裁剪空白', () => {
  const seeds = scopeSeedsFromQuery({
    product_line: ' 星瀚 ',
    iteration_id: 'it-1',
    project_group: 'GL',
    unclassified: 'true',
    verdict: 'FAIL',
  })
  assert.equal(seeds.product_line, '星瀚')
  assert.equal(seeds.iteration_id, 'it-1')
  assert.equal(seeds.project_group, 'GL')
  assert.equal(seeds.unclassified, true)
  assert.deepEqual(scopeSeedsFromQuery({}), emptyScopeSeeds())
  assert.equal(scopeSeedsFromQuery({ unclassified: '1' }).unclassified, true)
  assert.equal(scopeSeedsFromQuery({ unclassified: 'false' }).unclassified, false)
  assert.equal(scopeSeedsFromQuery({ project_group: ['GL', 'AR'] }).project_group, 'GL')
})

test('seedQueryParams 空值省略，unclassified 只在 true 时下发', () => {
  assert.deepEqual(seedQueryParams(emptyScopeSeeds()), {})
  assert.deepEqual(
    seedQueryParams({ ...emptyScopeSeeds(), product_line: '星瀚', iteration_id: 'it-1', unclassified: true }),
    { product_line: '星瀚', iteration_id: 'it-1', unclassified: true },
  )
})

test('scopeSeedTags：迭代窗口不暴露 id，未分类单独成 tag', () => {
  const tags = scopeSeedTags({ ...emptyScopeSeeds(), product_line: '星瀚', iteration_id: 'it-1', project_group: 'GL', unclassified: true })
  assert.deepEqual(tags, [
    { key: 'product_line', label: '产品线：星瀚' },
    { key: 'project_group', label: '项目组：GL' },
    { key: 'iteration_id', label: '迭代窗口' },
    { key: 'unclassified', label: '未分类表单' },
  ])
  assert.deepEqual(scopeSeedTags(emptyScopeSeeds()), [])
})

test('formTreeScopeParams：group 按维度键，app 维度归 app_number', () => {
  assert.deepEqual(formTreeScopeParams('project_group', { kind: 'group', code: 'GL' }), { project_group: 'GL' })
  assert.deepEqual(formTreeScopeParams('business_area', { kind: 'group', code: '财务共享' }), { business_area: '财务共享' })
  assert.deepEqual(formTreeScopeParams('product_domain', { kind: 'group', code: '集团财务' }), { product_domain: '集团财务' })
  assert.deepEqual(formTreeScopeParams('app', { kind: 'group', code: 'gl' }), { app_number: 'gl' })
})

test('formTreeScopeParams：未分类组 → unclassified，应用下未归类叶子退化为按应用', () => {
  assert.deepEqual(formTreeScopeParams('project_group', { kind: 'group', code: UNCLASSIFIED_FILTER }), { unclassified: true })
  assert.deepEqual(formTreeScopeParams('app', { kind: 'group', code: UNCLASSIFIED_FILTER }), { unclassified: true })
  assert.deepEqual(formTreeScopeParams('app', { kind: 'unclassified', code: 'gl' }), { app_number: 'gl' })
})

test('formTreeScopeParams：app / menu / all / 空编码', () => {
  assert.deepEqual(formTreeScopeParams('app', { kind: 'app', code: 'gl' }), { app_number: 'gl' })
  assert.deepEqual(formTreeScopeParams('app', { kind: 'menu', code: 'bd_bill' }), { form_number: 'bd_bill' })
  assert.deepEqual(formTreeScopeParams('app', { kind: 'all', code: '' }), {})
  assert.deepEqual(formTreeScopeParams('app', null), {})
  assert.deepEqual(formTreeScopeParams('app', { kind: 'app', code: '  ' }), {})
})
