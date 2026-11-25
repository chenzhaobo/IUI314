/**
 * 项目组矩阵下钻映射单测（node:test，无 Vue / 请求依赖）。
 * 编译执行方式同 secNavigation.spec.ts。
 */
/* eslint-disable test/no-import-node-test -- 仓库无 vitest 配置，单测只用 Node 内置 test runner */
import type { ReleaseGroupRow } from '@/types/sechub-release'
import assert from 'node:assert/strict'

import { test } from 'node:test'
import {
  apiResultsLink,
  coverageLink,
  formResultsLink,
  isUnclassifiedRow,
  newCoverageLink,
  UNCLASSIFIED_GROUP,
} from '../groupMatrixLinks'

const scope = { productLine: '星瀚', iterationId: 'it-1' }

function row(code: string): ReleaseGroupRow {
  return { project_group_code: code } as ReleaseGroupRow
}

test('普通行：API 覆盖 / 新增覆盖 / 执行 / FAIL 各带范围与筛选', () => {
  const gl = row('GL')
  assert.deepEqual(coverageLink(gl, scope), {
    name: 'release-coverage',
    query: { product_line: '星瀚', iteration_id: 'it-1', project_group: 'GL' },
  })
  assert.deepEqual(newCoverageLink(gl, scope), {
    name: 'release-coverage',
    query: { product_line: '星瀚', iteration_id: 'it-1', project_group: 'GL', tag: 'new' },
  })
  assert.deepEqual(apiResultsLink(gl, scope), {
    name: 'api-test-results',
    query: { product_line: '星瀚', iteration_id: 'it-1', project_group: 'GL' },
  })
  assert.deepEqual(apiResultsLink(gl, scope, 'FAIL'), {
    name: 'api-test-results',
    query: { product_line: '星瀚', iteration_id: 'it-1', project_group: 'GL', verdict: 'FAIL' },
  })
})

test('普通行：表单下钻带项目组，FAIL 单元格附带判定', () => {
  const gl = row('GL')
  assert.deepEqual(formResultsLink(gl, scope), {
    name: 'form-results',
    query: { product_line: '星瀚', iteration_id: 'it-1', project_group: 'GL' },
  })
  assert.deepEqual(formResultsLink(gl, scope, 'FAIL'), {
    name: 'form-results',
    query: { product_line: '星瀚', iteration_id: 'it-1', project_group: 'GL', verdict: 'FAIL' },
  })
})

test('未分类行：API 侧不可下钻，表单侧带 unclassified=true', () => {
  const orphan = row(UNCLASSIFIED_GROUP)
  assert.equal(isUnclassifiedRow(orphan), true)
  assert.equal(coverageLink(orphan, scope), null)
  assert.equal(newCoverageLink(orphan, scope), null)
  assert.equal(apiResultsLink(orphan, scope, 'FAIL'), null)
  assert.deepEqual(formResultsLink(orphan, scope), {
    name: 'form-results',
    query: { product_line: '星瀚', iteration_id: 'it-1', unclassified: 'true' },
  })
})

test('空范围键省略；空编码行按普通行处理', () => {
  assert.deepEqual(coverageLink(row('GL'), { productLine: '', iterationId: '' }), {
    name: 'release-coverage',
    query: { project_group: 'GL' },
  })
  assert.equal(isUnclassifiedRow(row('')), false)
})
